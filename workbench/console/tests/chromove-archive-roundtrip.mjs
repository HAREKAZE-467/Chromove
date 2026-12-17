// SPDX-License-Identifier: GPL-3.0-only
// Run from workbench/console with the built CLI and the unmodified examples.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {unzipSync} from 'three/addons/libs/fflate.module.js';
import {createTestRun} from './test-run-directory.mjs';

const exec=promisify(execFile);
const cli=process.env.CHROMOVE_CLI;
assert.ok(cli);
const meta=async file=>JSON.parse(new TextDecoder().decode(unzipSync(await readFile(file),{
  filter:entry=>entry.name==='editable/manifest.json'
})['editable/manifest.json']));
const failures=[];
for(const name of ['tide-station-r17','mavic-4-pro-studio','mavic-4-pro','tidewing-04']){
  await using source=await createTestRun('cli-source-');
  await using reopened=await createTestRun('cli-reopen-');
  const call=async(dir,...args)=>JSON.parse((await exec(cli,['--json','--data-dir',dir.path,...args],{
    env:{...process.env,ARACHNE_DATA_DIR:dir.path,ARACHNE_ALLOW_EXTERNAL_DATA:'1',CHROMOVE_DEV_WORKSPACE:path.resolve('../..')}
  })).stdout);
  const file=path.resolve(process.env.CHROMOVE_TEST_EXAMPLES||'../../examples',name+'.zip'),out=path.join(source.path,'copy.arcd');
  try{
    const {project}=await call(source,'project','open',file);
    await call(source,'--project',project,'project','save','--output',out);
    const opened=await call(reopened,'project','open',out);
    assert.equal(opened.opened,true);
    const a=await meta(file),b=await meta(out);
    assert.deepEqual(a.paint.surfaceBindings,b.paint.surfaceBindings);
    assert.deepEqual(a.modeling,b.modeling);
    assert.deepEqual(a.paint.layers.map(x=>x.id),b.paint.layers.map(x=>x.id));
    assert.deepEqual(a.paint.imageDocuments,b.paint.imageDocuments);
    console.log('PASS',name,'open/save/fresh reopen, model, bindings, layer order and image documents');
  }catch(e){console.error(name,String(e).slice(0,450));failures.push(name);}
}
assert.deepEqual(failures,[]);