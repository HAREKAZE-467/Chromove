// SPDX-License-Identifier: GPL-3.0-only
// This module runs only in the desktop main process of a signed update slot.
// The portable host remains untouched. No paths, keys or commands come from the page.
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {decode,checkTree,ensure,readJson,renameUpdate,verified,compare} from './update-format.mjs';

const label=m=>m.version==='0.1.7-alpha.1'?'0.1.6 v2':m.version;
const storage='workbench/console/work-storage.mjs';
const installer='workbench/console/desktop-install.mjs';
export function portableFiles(m){
  const target=[],seen=new Set();
  for(const file of m.files){
    const src=file.name;
    if(src===installer||src===storage||src==='workbench/console/work-storage-base.mjs')continue;
    const name=src.startsWith('desktop/')?src.slice(8):'resources/workspace/'+src;
    const key=name.toLowerCase().normalize('NFC');
    ensure(!seen.has(key),'重复的桌面文件');seen.add(key);
    target.push({...file,src,name});
  }
  for(const name of ['Chromove.exe','bin/arachne.exe','resources/app/main.mjs','resources/app/preload.cjs',
    'resources/app/package.json','resources/build-info.json','resources/runtime/browser/chrome-headless-shell.exe',
    'resources/workspace/'+storage])ensure(seen.has(name.toLowerCase()),'桌面更新缺少 '+name);
  return target;
}
export async function installPortable({workspace,host,parent,progress=()=>{}}){
  const m=decode(await fs.readFile(path.join(workspace,'../index.json')),host);
  ensure(m.platform==='windows-x64'&&compare(m.version,host.version)>0&&
    path.basename(path.dirname(workspace))===m.buildId,'桌面版本不匹配');
  const files=portableFiles(m);
  const folder=await fs.realpath(parent);
  ensure(path.isAbsolute(folder)&&!/^[/\\]{2}/.test(folder)&&
    (await fs.lstat(folder)).isDirectory(),'请选择本机文件夹');
  const output=path.join(folder,'Chromove-'+label(m).replaceAll(' ','-')+'-Windows-x64');
  ensure(!await fs.lstat(output).catch(e=>{if(e.code!=='ENOENT')throw e;}),'该目录已有同名版本，请选择其他位置');
  const vol=await fs.statfs(folder);
  ensure(vol.bavail*vol.bsize>m.total,'可用空间不足，请更换安装位置');
  const stage=await fs.mkdtemp(path.join(folder,'.chromove-install-'));
  try{
    let done=0;
    for(const f of files){
      const dest=path.join(stage,f.name);
      await fs.mkdir(path.dirname(dest),{recursive:true});
      await fs.copyFile(path.join(workspace,f.src),dest,constants.COPYFILE_EXCL);
      done+=f.size;progress(done/m.total);
    }
    await checkTree(stage,{files});
    const info=await readJson(path.join(stage,'resources/build-info.json'));
    ensure(info.buildId===m.buildId&&info.version===m.version&&info.platform===m.platform&&
      info.updateKey===host.updateKey,'桌面包与更新清单不一致');
    await renameUpdate(stage,output);
    return output;
  }catch(e){
    await fs.rm(stage,{recursive:true,force:true}).catch(()=>{});
    throw e;
  }
}

export async function offerDesktopUpdate(){
  if(process.type!=='browser'||process.platform!=='win32')return;
  const {app,dialog,BrowserWindow,shell}=await import('electron');
  if(!app.isPackaged)return;
  const win=BrowserWindow.getAllWindows().find(w=>!w.isDestroyed());
  if(!win)return;
  const workspace=path.resolve(import.meta.dirname,'../..');
  const host=await readJson(path.join(process.resourcesPath,'build-info.json'));
  const m=decode(await fs.readFile(path.join(workspace,'../index.json')),host);
  if(compare(m.version,host.version)<=0)return;
  if(!win.isVisible())await new Promise(resolve=>{win.once('show',resolve);win.once('closed',resolve);});
  if(win.isDestroyed())return;
  const answer=await dialog.showMessageBox(win,{type:'info',title:'Chromove 桌面更新',
    message:'完成 Chromove '+label(m)+' 桌面更新',
    detail:'新版桌面和插件已下载。请选择安装位置，在新文件夹中安装并校验。旧版和工程会保留。暂不安装时，当前窗口仍使用旧桌面，部分功能不可用。重开应用可继续。',
    buttons:['选择安装位置','稍后'],defaultId:0,cancelId:1,noLink:true});
  if(answer.response!==0)return;
  while(!win.isDestroyed()){
    const pick=await dialog.showOpenDialog(win,{title:'选择新版所在的上级目录',defaultPath:path.dirname(path.dirname(process.execPath)),properties:['openDirectory','createDirectory']});
    if(pick.canceled||!pick.filePaths.length)return;
    let output;
    try{
      win.setProgressBar(0);
      output=await installPortable({workspace,host,parent:pick.filePaths[0],progress:r=>{if(!win.isDestroyed())win.setProgressBar(r);}});
    }catch(e){
      if(win.isDestroyed())return;
      const retry=await dialog.showMessageBox(win,{type:'error',message:'未完成安装，旧版已保留',detail:e.message,buttons:['重选目录','取消'],cancelId:1});
      if(retry.response===0)continue;
      return;
    }finally{if(!win.isDestroyed())win.setProgressBar(-1);}
    if(win.isDestroyed())return;
    const exe=path.join(output,'Chromove.exe');
    const ready=await dialog.showMessageBox(win,{type:'info',message:'新版已校验，是否关闭旧版并启动新版？',
      detail:'以后请使用新版目录内的 Chromove.exe，旧快捷方式仍指向原目录。\n'+output,
      buttons:['启动新版','打开文件夹'],defaultId:0,cancelId:1,noLink:true});
    if(ready.response!==0){shell.showItemInFolder(exe);return;}
    // Use the host's normal close guard. Never force-close an edited document.
    if(!await verified(output,portableFiles(m).find(f=>f.name==='Chromove.exe')))throw Error('启动文件发生变化');
    win.once('closed',()=>app.relaunch({execPath:exe,args:[]}));
    win.close();
    return;
  }
}
