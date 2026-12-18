// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFile,copyFile,lstat,constants} from 'node:fs/promises';

// Keep the trust root and the slot selector in the original portable host.
// The renderer never supplies a path, a key, an address or an executable.
export async function startDesktop({resources,baseRoot,launch,signal}){
  const host=JSON.parse(await readFile(path.join(resources,'build-info.json'),'utf8'));
  if(!host.updateKey)return {service:await launch({signal})};
  const base=path.join(resources,'workspace');
  const module=name=>import(pathToFileURL(path.join(base,'workbench/console',name)).href);
  const [{boot},{updateCenter},{ensure,uuid,state}]=await Promise.all([
    module('update-boot.mjs'),module('update-center.mjs'),module('update-format.mjs')]);
  ensure(uuid.test(host.buildId),'安装版本信息损坏');
  const dir=path.join(baseRoot,'updates',host.buildId);
  async function run(slot){
    const root=slot?path.join(dir,'slots',slot.buildId,'workspace'):base;
    const service=await launch({signal,workspace:root});
    try{
      const expected=slot??host;
      ensure(service.version===expected.version,'工作台版本与更新包不符');
      // The Rust supervisor has already verified both version and build UUID.
      const center=updateCenter({host,dir,root,baseRoot:base,version:expected.version});
      return {service,center,root,confirm:async()=>{
        if(slot&&(await state(dir)).trial===slot.buildId)await boot(dir,host,'confirm');
      }};
    }catch(e){await service.stop();throw e;}
  }
  const slot=await boot(dir,host,'select');
  try{return await run(slot);}
  catch(error){
    if(!slot||signal.aborted)throw error;
    const s=await state(dir);
    if(s.trial!==slot.buildId)throw error;
    console.error('工作台更新启动失败，回退至上一版本',error.message);
    return run(await boot(dir,host,'reject'));
  }
}

export function bindUpdates({win,ipcMain,trust,center,restart}){
  let timer,initial,stopped=false;
  const tick=()=>{if(!stopped)void center.auto().catch(console.error);};
  ipcMain.handle('chromove:updates',async(event,action)=>{
    if(stopped||!trust(event)||!center)return {enabled:false};
    if(action==='status')return center.status();
    if(!win.isFocused())throw Error('请返回工作台操作');
    if(action==='offline'){
      const {dialog}=await import('electron');
      const pick=await dialog.showOpenDialog(win,{title:'选择签名更新包',properties:['openFile'],
        filters:[{name:'Chromove 更新包',extensions:['arcupdate','arcpatch']}]});
      if(pick.canceled||!pick.filePaths.length||stopped||!trust(event))return center.status();
      const file=pick.filePaths[0];
      await center.action({action:'offline'},async(dest,limit)=>{
        const info=await lstat(file);
        if(!info.isFile()||info.size>limit)throw Error('更新包文件无效');
        await copyFile(file,dest,constants.COPYFILE_EXCL);
      });
    }else if(action==='restart'){
      const s=await center.status();
      if(!s.pending||s.busy)throw Error('请先完成更新下载');
      restart();
    }else if(['manual','check-mode','auto','unlock'].includes(action)){
      const {settings}=await center.status();
      const mode=action==='unlock'?settings.mode:action==='check-mode'?'check':action;
      await center.action({...settings,action:'configure',mode,locked:false});
    }else if(['check','pause','download','full','cancel','rollback'].includes(action)){
      await center.action({action});
    }else throw Error('未知更新操作');
    return center.status();
  });
  return {
    start(){
      if(!center||stopped)return;
      initial=setTimeout(tick,12000);
      timer=setInterval(tick,3600000);
    },
    stop(){
      stopped=true;clearTimeout(initial);clearInterval(timer);center?.stop();
    }
  };
}
