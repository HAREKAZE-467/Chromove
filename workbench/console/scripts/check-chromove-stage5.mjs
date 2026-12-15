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
  'chromove-work-directory','chromove-migration','project-history-store','project-legacy-validation',
  'personal-library','paint-library','release-paths','chromove-skill-catalog','image-documents'
].map(name=>'tests/'+name+'.test.mjs'));
run('tests/chromove-manual-acceptance.mjs','--migration');
run('tests/chromove-curve-integration.mjs');
if(env.CHROMOVE_ELECTRON)run('tests/chromove-decal-cli-integration.mjs','--assistant-windows');
else console.log('SKIP native desktop fixture. Set CHROMOVE_ELECTRON for the desktop test.');
console.log('PASS stage 5 isolated data and project migration');
