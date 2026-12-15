// SPDX-License-Identifier: GPL-3.0-only
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cwd=fileURLToPath(new URL('..',import.meta.url));
const tasks=[
  ['--test','tests/chromove-artboards.test.mjs','tests/chromove-model-layers.test.mjs','tests/image-documents.test.mjs'],
  ['tests/chromove-2d-views.mjs','--4k'],
  ['tests/chromove-2d-delivery.mjs'],
  ['tests/chromove-2d-textures.mjs'],
  ['tests/texture-sets-integration.mjs','--commands-only','--glb-smoke'],
  ['tests/chromove-wt-integration.mjs'],
  ['tests/chromove-wt-multi-integration.mjs']
];
if(process.argv.includes('--full'))tasks.push(['tests/texture-sets-integration.mjs']);
for(const args of tasks){
  console.log('2D',args.join(' '));
  const result=spawnSync(process.execPath,args,{cwd,windowsHide:true,stdio:'inherit'});
  if(result.error)throw result.error;
  if(result.status!==0)process.exit(result.status??1);
}