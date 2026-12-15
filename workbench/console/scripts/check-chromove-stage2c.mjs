// SPDX-License-Identifier: GPL-3.0-only
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cwd=fileURLToPath(new URL('..',import.meta.url));
const tasks=[
  ['--test','tests/chromove-uv.test.mjs','tests/uv-editor.test.mjs'],
  ['tests/chromove-2c-integration.mjs'],
  ['tests/model-import-integration.mjs','--model-update-only'],
  ['tests/model-import-integration.mjs','--source-mark-only'],
  ['tests/hard-surface-integration.mjs']
];
if(process.argv.includes('--full'))tasks.push(['scripts/check-chromove-stage2b.mjs']);
for(const args of tasks){
  console.log('2C',args.join(' '));
  const result=spawnSync(process.execPath,args,{cwd,windowsHide:true,stdio:'inherit'});
  if(result.error)throw result.error;
  if(result.status!==0)process.exit(result.status??1);
}
