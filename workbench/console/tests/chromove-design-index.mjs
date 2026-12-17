// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {unzipSync} from 'three/addons/libs/fflate.module.js';
import {paintToolsExecutable} from '../paint-tools.mjs';
import {unifyProjectImageColors} from '../public/image-color-spaces.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const query=doc=>JSON.parse(execFileSync(paintToolsExecutable(),['design-index'],{
  input:JSON.stringify(doc),windowsHide:true,maxBuffer:32*1024*1024
}));
for(const id of ['tide-station-r17','tidewing-04','mavic-4-pro-studio','mavic-4-pro']){
  const file=new URL(id+'.zip',pathToFileURL(path.resolve(process.env.CHROMOVE_TEST_EXAMPLES??'../../examples')+path.sep));
  const bytes=await readFile(file), before=hash(bytes);
  const name='editable/manifest.json';
  const doc=JSON.parse(new TextDecoder().decode(unzipSync(bytes,{filter:e=>e.name===name})[name]));
  const original={id,revision:doc.revision,paint:doc.paint};
  const result=query(original);
  assert.deepEqual(query(original),result);
  const view=structuredClone(original);
  unifyProjectImageColors(view.paint);
  assert.equal(query(view).semanticSha256,result.semanticSha256);
  const stacks=[doc.paint,...Object.values(doc.paint.textureSets??{}),...Object.values(doc.paint.imageDocuments??{})];
  assert.equal(result.layers.length,stacks.reduce((sum,item)=>sum+item.layers.length,0));
  assert.equal(hash(await readFile(file)),before);
  console.log('PASS',id,result.revision,result.logicalCount,before,result.semanticSha256);
}
