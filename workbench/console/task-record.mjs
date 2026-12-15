// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

export function check(ok,code,status=422){
  if(!ok)throw Object.assign(Error(code),{taskCode:code,status});
}
export function loadLocal(file,missing=null){
  try{
    const info=fs.lstatSync(file);
    check(info.isFile()&&info.nlink===1&&info.size<=2097152,'invalid_local_record');
    return JSON.parse(fs.readFileSync(file,'utf8'));
  }catch(e){
    if(e.code==='ENOENT')return missing;
    check(false,'invalid_local_record');
  }
}
export function saveLocal(file,data){
  const json=JSON.stringify(data);
  check(Buffer.byteLength(json)<=2097152,'record_full');
  const tmp=file+'.'+randomUUID()+'.tmp';
  fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
  try{
    fs.writeFileSync(tmp,json,{flag:'wx',mode:0o600,flush:true});
    fs.renameSync(tmp,file);
  }finally{fs.rmSync(tmp,{force:true});}
}
