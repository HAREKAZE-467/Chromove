// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {checkRelease} from './check-release.mjs';
import {APP_VERSION} from '../public/app-version.mjs';
import {generateUpdate,signingKey} from './update-release.mjs';
import {ensure,readJson} from '../update-format.mjs';

// Keep ordinary workspace paths so protocol 1 clients can reuse unchanged
// members. The remaining portable files travel as signed desktop/ members.
export async function generateDesktopUpdate({bundle,output,host,key,channel='preview',notes=''}) {
  await fs.mkdir(output,{recursive:true});
  const stage=await fs.mkdtemp(path.join(output,'.portable-'));
  const workspace=path.join(bundle,'resources/workspace');
  try{
    const desktop=path.join(stage,'desktop');
    await fs.cp(workspace,stage,{recursive:true});
    await fs.cp(bundle,desktop,{recursive:true,filter:src=>src!==workspace});
    const storage='workbench/console/work-storage.mjs';
    await fs.mkdir(path.join(desktop,'resources/workspace/workbench/console'),{recursive:true});
    await fs.copyFile(path.join(workspace,storage),path.join(desktop,'resources/workspace',storage));
    const file=path.join(stage,storage);
    await fs.copyFile(file,path.join(stage,'workbench/console/work-storage-base.mjs'));
    // Protocol 1 hosts initialize the active slot's native storage controller
    // once per window. Offer the side-by-side install only from this adapter.
    await fs.writeFile(file,[
      "export * from './work-storage-base.mjs';",
      "import {storageController as storage} from './work-storage-base.mjs';",
      "export function storageController(...args){",
      "  if(process.type==='browser')void import('./desktop-install.mjs').then(m=>m.offerDesktopUpdate()).catch(async e=>{",
      "    const {dialog}=await import('electron');dialog.showErrorBox('桌面更新未完成',e.message);",
      "  });",
      "  return storage(...args);",
      "}"
    ].join('\n'));
    await fs.copyFile(path.join(import.meta.dirname,'desktop-install.mjs'),path.join(stage,'workbench/console/desktop-install.mjs'));
    return await generateUpdate({workspace:stage,output,host,key,channel,notes});
  }finally{await fs.rm(stage,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const bundle=path.resolve(process.argv[2]),output=path.resolve(process.argv[3]);
  const host=await readJson(path.join(bundle,'resources/build-info.json'));
  ensure(host.version===APP_VERSION,'目标桌面与发版源码版本不一致');
  const {key,updateKey}=await signingKey(process.env.CHROMOVE_UPDATE_KEY);
  ensure(host.updateKey===updateKey&&host.platform==='windows-x64','更新签名公钥或平台不匹配');
  const m=await generateDesktopUpdate({bundle,output,host,key,channel:process.env.CHROMOVE_UPDATE_CHANNEL,notes:checkRelease().summary});
  console.log('Signed desktop',m.version,m.buildId,m.files.length,m.total,m.length);
}
