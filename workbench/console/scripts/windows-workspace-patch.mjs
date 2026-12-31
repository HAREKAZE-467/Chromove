// SPDX-License-Identifier: GPL-3.0-only
// Produce a cumulative patch against a clean portable installation, never
// against a previous patch. The base remains available across slot changes.
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {checkRelease} from './check-release.mjs';
import {APP_VERSION} from '../public/app-version.mjs';
import {generateUpdate,signingKey} from './update-release.mjs';
import {previewMember,verifyWindowsPreview} from './verify-windows-preview.mjs';
import {compare,ensure,readJson} from '../update-format.mjs';

export async function publishPatch({resources,workspace,output,key,updateKey,channel='preview',notes='',previewArtifact}){
  const base=await readJson(path.join(resources,'build-info.json'));
  ensure(base.platform==='windows-x64'&&base.updateProtocol===2,'旧桌面端请先发布兼容的完整桌面更新');
  ensure(base.updateKey===updateKey,'基线签名公钥不匹配');
  const metadata=await fs.readFile(path.join(workspace,'workbench/console/public/app-version.mjs'),'utf8');
  const version=metadata.match(/^export const APP_VERSION='([^']+)';\r?$/m)?.[1];
  ensure(compare(version,base.version)>0,'补丁版本必须高于桌面基线');
  const target=await fs.realpath(workspace),baseline=await fs.realpath(path.join(resources,'workspace'));
  ensure(target!==baseline,'请使用独立发布工作区');
  if(!previewArtifact){
    const hasWorker=dir=>fs.stat(path.join(dir,previewMember)).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e;});
    ensure(!await hasWorker(baseline)&&!await hasWorker(target),'请指定本次构建的高清预览程序');
  }
  const dest=path.resolve(output);
  for(const dir of [baseline,target]){
    const rel=path.relative(dir,dest);
    ensure(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel),'补丁输出必须在工作区外');
  }
  await fs.mkdir(dest,{recursive:true});
  const host={...base,buildId:randomUUID(),version};
  return generateUpdate({workspace:target,output:dest,host,key,channel,notes,base:{...base,root:baseline},
    validateFiles:previewArtifact?files=>verifyWindowsPreview(previewArtifact,target,files):undefined});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [resources,workspace,output]=process.argv.slice(2);
  ensure(resources&&workspace&&output,'用法：node scripts/windows-workspace-patch.mjs <原版 resources> <目标 workspace> <输出目录>');
  const metadata=await fs.readFile(path.join(workspace,'workbench/console/public/app-version.mjs'),'utf8');
  ensure(metadata.match(/^export const APP_VERSION='([^']+)';\r?$/m)?.[1]===APP_VERSION,'目标工作区与发版源码版本不一致');
  const signed=await signingKey(process.env.CHROMOVE_UPDATE_KEY);
  // Compare the actual index against a separate build, never against the installed worker.
  const previewArtifact=process.env.CHROMOVE_HD_PREVIEW_BUILD||
    path.join(process.env.CARGO_TARGET_DIR||path.resolve(import.meta.dirname,'../native-paint/target'),'release','chromove-hd-preview.exe');
  const m=await publishPatch({resources,workspace,output,...signed,previewArtifact,channel:process.env.CHROMOVE_UPDATE_CHANNEL,notes:checkRelease().summary});
  console.log('Signed cumulative patch',m.baseVersion,'->',m.version,'changed',m.files.filter(f=>f.packed).length,'bytes',m.length);
}
