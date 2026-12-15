// SPDX-License-Identifier: GPL-3.0-only
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cwd=fileURLToPath(new URL('..',import.meta.url));
const tasks=[
  ['--test','tests/chromove-texturing.test.mjs','tests/chromove-library-tools.test.mjs',
   'tests/paint-library.test.mjs','tests/personal-library.test.mjs','tests/image-documents.test.mjs','tests/material-layer-drag.test.mjs'],
  ['tests/chromove-2b-integration.mjs'],
  ['tests/chromove-2b-browser.mjs'],
  ['tests/chromove-studio-integration.mjs']
];
if(process.argv.includes('--full'))tasks.push(['tests/mesh-maps-integration.mjs'],['scripts/check-chromove-stage2a.mjs']);
for(const args of tasks){
  console.log('2B',args.join(' '));
  const result=spawnSync(process.execPath,args,{cwd,windowsHide:true,stdio:'inherit'});
  if(result.error)throw result.error;
  if(result.status!==0)process.exit(result.status??1);
}
