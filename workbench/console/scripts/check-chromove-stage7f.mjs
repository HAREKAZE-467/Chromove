// SPDX-License-Identifier: GPL-3.0-only
import {spawnSync} from 'node:child_process';
const env={...process.env};
for(const key of Object.keys(env)){
  if(/^(CHROMOVE_TEST_CODEX|CHROMOVE_STYLE_CHECK|OPENAI_|ANTHROPIC_|GEMINI_|CODEX_|DSH_|ANTIGRAVITY_)/i.test(key))delete env[key];
}
function run(...args){
  const test=spawnSync(process.execPath,args,{env,cwd:new URL('..',import.meta.url),stdio:'inherit',windowsHide:true,timeout:900000});
  if(test.error)throw test.error;
  if(test.status!==0)process.exit(test.status??1);
}
run('--test','--test-concurrency=3',...[
  'project-legacy-validation','project-history-store','window-state','chromove-usage','chromove-dialog',
  'chromove-image-services','chromove-agent-connections','chromove-acp','chromove-tasks','chromove-design-layout'
].map(s=>'tests/'+s+'.test.mjs'));
run('tests/chromove-manual-acceptance.mjs');
run('tests/chromove-decal-cli-integration.mjs','--joint');
if(process.argv.includes('--full')){
  for(const stage of ['7a','7b','7c','7e'])run('scripts/check-chromove-stage'+stage+'.mjs');
}
console.log('PASS 7F local acceptance. Live providers, physical displays and release builds require independent checks.');
