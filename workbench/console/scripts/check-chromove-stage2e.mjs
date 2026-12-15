// SPDX-License-Identifier: GPL-3.0-only
import {spawnSync} from 'node:child_process';
const env={...process.env};
for(const key of Object.keys(env)){
  if(/^(CHROMOVE_TEST_|CHROMOVE_STYLE_CHECK|OPENAI_|ANTHROPIC_|GEMINI_|CODEX_|DSH_|ANTIGRAVITY_)/i.test(key))delete env[key];
}
function run(...args){
  const test=spawnSync(process.execPath,args,{env,cwd:new URL('..',import.meta.url),stdio:'inherit',windowsHide:true,timeout:900000});
  if(test.error)throw test.error;
  if(test.status!==0)process.exit(test.status??1);
}
const fixture='tests/chromove-decal-cli-integration.mjs';
run('--test',...['chromove-tasks','chromove-assistant','chromove-agent-connections','chromove-dialog',
  'chromove-acp','chromove-image-services','chromove-usage','window-state'].map(name=>'tests/'+name+'.test.mjs'));
run('tests/chromove-manual-acceptance.mjs');
run('tests/chromove-manual-acceptance.mjs','--migration');
for(const action of ['tasks','proposal','joint','offline-tools','images','design'])run(fixture,'--'+action);
if(process.argv.includes('--dual')){
  if(!env.CHROMOVE_ELECTRON)throw Error('需要 Windows 桌面开发宿主和两块显示器');
  run(fixture,'--assistant-windows','--dual');
}
if(process.argv.includes('--codex-check'))env.CHROMOVE_TEST_CODEX='1';
run(fixture,'--assistant');
console.log('PASS 2E local checks. Provider turns and separate external CLI observations are not simulated by this runner.');
