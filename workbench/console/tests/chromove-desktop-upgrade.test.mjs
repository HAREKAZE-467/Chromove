// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {createTestRun} from './test-run-directory.mjs';
import {generateDesktopUpdate} from '../scripts/windows-desktop-update.mjs';
import {decode,checkTree,walk,digest} from '../update-format.mjs';
import {stage,plan} from '../update-transfer.mjs';
import {boot} from '../update-boot.mjs';

test('Windows portable update through a protocol 1 workspace preserves old install and all portable files',async()=>{
  await using run=await createTestRun('chromove-desktop-upgrade-');
  const root=run.path,output=path.join(root,'output'),bundle=path.join(root,'new');
  const {privateKey:key,publicKey}=generateKeyPairSync('ed25519');
  const old={platform:'windows-x64',version:'0.1.5',buildId:randomUUID(),
    updateKey:publicKey.export({type:'spki',format:'pem'})};
  const host={...old,version:'0.1.6',buildId:randomUUID()};
  const write=async(base,f,data=f)=>{await fs.mkdir(path.dirname(path.join(base,f)),{recursive:true});await fs.writeFile(path.join(base,f),data);};
  const prefix='resources/workspace/workbench/console/';
  for(const item of ['Chromove.exe','bin/arachne.exe','resources/runtime/browser/chrome-headless-shell.exe',
    'resources/app/package.json','resources/app/preload.cjs','resources/app/main.mjs','resources/licenses/test.txt',
    'resources/workspace/workspace-paths.json'])await write(bundle,item);
  for(const file of ['server.mjs','arachne-paint-tools.exe','arachne_paint.dll','arachne.exe','chromove-wt.exe',
    'chromove-camo.exe','wt-extensions.json','public/paint.html','public/app-version.mjs','work-storage.mjs',
    'seed/projects/d79dcdd3-fd07-4482-842e-1aba21cf2332/project.json'])await write(bundle,prefix+file);
  await write(bundle,'resources/build-info.json',JSON.stringify(host));
  await write(bundle,prefix+'update-format.mjs',await fs.readFile(new URL('../update-format.mjs',import.meta.url)));
  const result=await generateDesktopUpdate({bundle,output,host,key});
  const m=decode(result.bytes,old,'preview'),dir=path.join(root,'updates'),signal=new AbortController().signal;
  const base=path.join(root,'previous');
  await write(base,'workspace-paths.json','resources/workspace/workspace-paths.json');
  assert((await plan(base,m,signal)).bytes<m.length);
  await stage({dir,root:base,m,offline:path.join(output,'chromove-preview-windows-x64.arcupdate'),signal,progress(){}});
  const workspace=path.join(dir,'slots',host.buildId,'workspace');
  const {pathToFileURL}=await import('node:url');
  const {installPortable}=await import(pathToFileURL(path.join(workspace,'workbench/console/desktop-install.mjs')));
  const install=()=>installPortable({workspace,host:old,parent:root});
  const out=await install();
  assert.deepEqual((await walk(out)).sort(),(await walk(bundle)).sort());
  for(const f of await walk(bundle))assert.equal(await digest(path.join(bundle,f)),await digest(path.join(out,f)),f);
  await assert.rejects(install,/同名/);
  await checkTree(workspace,m);
  await fs.writeFile(path.join(workspace,'desktop/Chromove.exe'),'broken');
  const parent=path.join(root,'failed');await fs.mkdir(parent);
  await assert.rejects(installPortable({workspace,host:old,parent}),/校验失败/);
  assert.deepEqual(await fs.readdir(parent),[]);
  assert.equal(await fs.readFile(path.join(base,'workspace-paths.json'),'utf8'),'resources/workspace/workspace-paths.json');
  assert.equal(await boot(dir,old,'current'),null);
});
