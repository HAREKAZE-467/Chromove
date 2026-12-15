// SPDX-License-Identifier: GPL-3.0-only
import {spawnSync} from 'node:child_process';
function run(...args){
  const result=spawnSync(process.execPath,args,{cwd:new URL('..',import.meta.url),windowsHide:true,stdio:'inherit',timeout:180000});
  if(result.error)throw result.error;
  if(result.status!==0)process.exit(result.status??1);
}
run('--test','tests/chromove-assistant.test.mjs','tests/chromove-agent-connections.test.mjs','tests/chromove-dialog.test.mjs','tests/chromove-acp.test.mjs','tests/chromove-image-services.test.mjs','tests/chromove-usage.test.mjs','tests/chromove-tasks.test.mjs','tests/window-state.test.mjs','tests/windows-close-check.test.mjs');
run('tests/chromove-decal-cli-integration.mjs','--assistant');
run('tests/chromove-decal-cli-integration.mjs','--images');
if(process.env.CHROMOVE_ELECTRON)run('tests/chromove-decal-cli-integration.mjs','--assistant-windows');
else console.log('SKIP Windows desktop host. Point CHROMOVE_ELECTRON to the development runtime to enable it.');
