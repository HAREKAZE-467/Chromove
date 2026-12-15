// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {check,loadLocal,saveLocal} from './task-record.mjs';
const GiB=1024**3;
const filename=root=>path.join(root,'storage-settings.json');
const defaults=()=>({cache:'',limit:1,drives:[],reserve:2});
export function settings(root){
  try{return root?loadLocal(filename(root))||defaults():defaults();}catch{return defaults();}
}
// The source shell uses a private child-process IPC channel. Installed builds use the supervised stdin channel.
export const desktop=(process.env.ARACHNE_SERVICE_STDIN==='1'||
  process.env.CHROMOVE_SOURCE_HOST==='1'&&process.connected===true&&!process.env.ARACHNE_BUILD_ID)
  ?process.env.ARACHNE_USER_DATA_DIR:null;
function local(dir){
  return typeof dir==='string'&&path.isAbsolute(dir)&&!/^[/\\]{2}/.test(dir)&&fs.realpathSync(dir)===dir&&fs.statSync(dir).isDirectory();
}
function free(dir){
  const s=fs.statfsSync(dir);return Math.floor(s.bavail*s.bsize/GiB*10)/10;
}
export function cacheLocation(data,root=desktop){
  const {cache,limit}=settings(root);
  let location=data;
  if(cache)try{
    check(local(cache),'invalid_directory');
    const dir=path.join(cache,'Chromove-Preview-'+createHash('sha256').update(data).digest('hex').slice(0,12));
    fs.mkdirSync(dir,{recursive:true});
    check(local(dir),'invalid_directory');
    fs.accessSync(dir,fs.constants.W_OK);
    location=dir;
  }catch{/* Disconnected drives must not prevent startup. */}
  return [location,GiB*([1,2,4,8,16,32,64].includes(limit)?limit:1)];
}
export async function scratch(prefix,config=settings(desktop),fallback=os.tmpdir()){
  check(/^[a-z0-9-]+$/.test(prefix),'invalid_prefix');
  for(const folder of [...(Array.isArray(config.drives)?config.drives:[]),fallback]){
    try{
      if(folder!==fallback&&!local(folder))continue;
      if(config.reserve>0&&free(folder)<config.reserve)continue;
      return await fs.promises.mkdtemp(path.join(folder,prefix));
    }catch{/* Next candidate. */}
  }
  throw Error('暂存盘不可写或剩余空间不足，请检查暂存盘设置');
}
export function storageController(root,choose){
  const grants=new Set();
  let value=settings(root);
  function report(){
    const volumes=[...new Set([value.cache,...value.drives,os.tmpdir()].filter(Boolean))].map(folder=>{
      try{
        if(!local(folder))throw Error();
        fs.accessSync(folder,fs.constants.W_OK);
        return {folder,free:free(folder)};
      }catch{return {folder,free:null};}
    });
    return {...value,volumes,system:os.tmpdir()};
  }
  return async q=>{
    if(q.action==='read')return report();
    if(q.action==='choose'){
      const picked=await choose();
      if(!picked)return null;
      const dir=fs.realpathSync(picked);
      check(local(dir),'invalid_directory');
      fs.accessSync(dir,fs.constants.W_OK);
      grants.add(dir);
      return {folder:dir,free:free(dir)};
    }
    const {drives,cache,limit,reserve}=q;
    check(q.action==='save'&&Array.isArray(drives)&&drives.length<=6&&new Set(drives).size===drives.length&&
      [1,2,4,8,16,32,64].includes(limit)&&Number.isInteger(reserve)&&reserve>=0&&reserve<=512&&typeof cache==='string','invalid_settings');
    for(const item of [...drives,...(cache?[cache]:[])]){
      check(item&&(grants.has(item)||value.cache===item||value.drives.includes(item)),'invalid_directory');
    }
    const next={cache,drives,limit,reserve};
    saveLocal(filename(root),next);value=next;grants.clear();return report();
  };
}
