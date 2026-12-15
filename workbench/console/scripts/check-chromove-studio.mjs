// SPDX-License-Identifier: GPL-3.0-only
// Run with the development kernels and Playwright browser installed.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cwd=fileURLToPath(new URL('..',import.meta.url));
function check(args){
  const result=spawnSync(process.execPath,args,{cwd,env:process.env,windowsHide:true,stdio:'inherit'});
  if(result.error)throw result.error;
  if(result.status!==0)process.exit(result.status??1);
}
check(['scripts/check-chromove-stage4.mjs']);
for(const name of ['wt','wt-multi','studio'])check(['tests/chromove-'+name+'-integration.mjs']);
