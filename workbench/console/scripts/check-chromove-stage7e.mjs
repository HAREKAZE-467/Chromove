// SPDX-License-Identifier: GPL-3.0-only
import {spawnSync} from 'node:child_process';
const cwd=new URL('..',import.meta.url);
function run(...args){
  const test=spawnSync(process.execPath,args,{cwd,stdio:'inherit',windowsHide:true,timeout:360000});
  if(test.error)throw test.error;
  if(test.status!==0)process.exit(test.status??1);
}
run('--test','--test-concurrency=3','tests/chromove-*.test.mjs','tests/paint-library.test.mjs',
  'tests/personal-library.test.mjs','tests/image-documents.test.mjs');
run('tests/chromove-decal-cli-integration.mjs','--design');
for(const name of ['surface-pen','seam-pen','curve','wt','wt-multi'])run('tests/chromove-'+name+'-integration.mjs');
