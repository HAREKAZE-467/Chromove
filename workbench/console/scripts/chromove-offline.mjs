// SPDX-License-Identifier: GPL-3.0-only
// Run with the installed Chromove.exe in Node mode. No download, key import,
// installation overwrite or project edits. The old host verifies the full slot.
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';

async function main(){
  const resources=path.join(path.dirname(process.execPath),'resources');
  const root=path.join(resources,'workspace');
  const load=file=>import(pathToFileURL(path.join(root,'workbench/console',file+'.mjs')));
  const host=JSON.parse(await fs.readFile(path.join(resources,'build-info.json'),'utf8'));
  if(!host.updateKey||host.platform!=='windows-x64')throw Error('请从已签名配置的 Windows 安装目录运行');
  const {desktopUserRoot}=await load('release-paths');
  const {state,slotInfo,compare}=await load('update-format');
  const {offlineIndex}=await load('update-transfer');
  const {updateCenter}=await load('update-center');
  const dir=path.join(desktopUserRoot(),'updates',host.buildId);
  const before=await state(dir);
  if(before.locked||before.pending||before.trial)throw Error('请先在工作台解除锁定或完成待切换的更新');
  const current=await slotInfo(dir,host,before.active);
  const file=path.resolve(process.argv[2]||path.join(import.meta.dirname,'chromove-preview-windows-x64.arcupdate'));
  if(!file.toLowerCase().endsWith('.arcupdate')||!(await fs.lstat(file)).isFile())throw Error('请选择完整的 .arcupdate 更新包');
  const index=await offlineIndex(file,host,before.channel??'preview');
  if(index.protocol!==1||compare(index.version,current.version)<=0)throw Error('需要更高版本的完整更新包');
  console.log('签名通过，正在验证并准备升级',current.version,'->',index.version);
  const center=updateCenter({host,dir,root,version:current.version});
  await center.action({action:'offline'},async(dest,limit)=>{
    if((await fs.stat(file)).size>limit)throw Error('更新包大小异常');
    await fs.copyFile(file,dest,fs.constants.COPYFILE_EXCL);
  });
  for(;;){
    const s=await center.status();
    if(!s.busy){
      if(s.pending?.id!==index.buildId)throw Error(s.message||'未能准备更新');
      console.log('更新已就绪。请启动原 Chromove.exe，按窗口提示完成安装。');return;
    }
    await wait(350);
  }
}
main().catch(e=>{console.error('未完成更新 ·',e.message);process.exitCode=1;});
