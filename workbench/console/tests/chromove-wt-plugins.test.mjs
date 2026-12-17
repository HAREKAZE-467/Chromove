// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {createTestRun} from './test-run-directory.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {stagePlugins} from '../scripts/stage-wt-plugins.mjs';
import {runtime,verifyPlugin} from '../release-support/windows/native-plugins.mjs';

test('only allow listed adapters and signed binary bytes with a matching protocol',async()=>{
  await using dir=await createTestRun('wt-plugins-');
  const place=name=>path.join(dir.path,name);
  const [app,folder,licenses,source]=['app','console','licenses','input'].map(place);
  await fs.mkdir(folder);await fs.mkdir(source);
  await fs.writeFile(path.join(source,'chromove-wt.exe'),'fixture');
  await fs.writeFile(path.join(source,'secret.json'),'fixture');
  const key=generateKeyPairSync('ed25519').privateKey;
  const result=await stagePlugins({app,folder,licenses,source,key});
  assert.deepEqual(result.extensions,['wt']);
  assert.deepEqual((await fs.readdir(folder)).sort(),['chromove-wt.exe','wt-extensions.json']);
  let calls=0;
  const invoke=async()=>{calls++;return {stdout:JSON.stringify({plugin:'wt',version:'1.2.3',protocol:1,
    features:['catalog','build','inspect','acquire','skin-list','skin-build','install']})};};
  const checked=await verifyPlugin(folder,'wt',result.pluginKey,invoke);
  assert.equal(checked.verified,true);assert.equal(calls,1);
  await assert.rejects(verifyPlugin(folder,'wt',result.pluginKey,async()=>({stdout:'{"protocol":2}'})),/PROTOCOL/);
  await assert.rejects(verifyPlugin(folder,'camo',result.pluginKey,invoke),/ENOENT/);
  await assert.rejects(verifyPlugin(folder,'../other',result.pluginKey,invoke),/PLUGIN_ID/);
  await fs.appendFile(path.join(folder,'chromove-wt.exe'),'change');
  await assert.rejects(verifyPlugin(folder,'wt',result.pluginKey,invoke),/DIGEST/);
  const file=path.join(folder,'wt-extensions.json'),index=JSON.parse(await fs.readFile(file,'utf8'));
  index.payload+=' ';
  await fs.writeFile(file,JSON.stringify(index));
  await assert.rejects(verifyPlugin(folder,'wt',result.pluginKey,invoke),/SIGNATURE/);
  assert.equal(calls,1);
});
test('an editor without native extensions is valid',async()=>{
  await using dir=await createTestRun('wt-empty-');
  assert.deepEqual(await stagePlugins({app:dir.path}),{});
  assert.ok((await fs.readdir(dir.path)).includes('native-textures.mjs'));
});
if(process.env.CHROMOVE_CHECK_BINARIES==='1')test('verify both real adapters in an independent offline directory',async()=>{
  await using dir=await createTestRun('wt-probe-');
  const info=await stagePlugins({app:path.join(dir.path,'app'),folder:dir.path,licenses:path.join(dir.path,'licenses'),source:process.cwd()});
  await fs.writeFile(path.join(dir.path,'build-info.json'),JSON.stringify(info));
  for(const id of ['wt','camo']){
    const status=await runtime(path.join(dir.path,'tools.exe'),id,dir.path);
    assert.ok(status.verified);assert.ok(status.version);
  }
});
