// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createTestRun} from './test-run-directory.mjs';
import {stageWorkbench} from '../scripts/stage-workbench.mjs';
import {paintToolsName,paintKernelName} from '../paint-tools.mjs';
await using temporary=await createTestRun('chromove-release-stage-');
const workspace=path.join(temporary.path,'resources','workspace');
const root=path.resolve(import.meta.dirname,'..');
const cwd=await stageWorkbench(workspace);
for(const name of [paintToolsName(),paintKernelName()])await fs.copyFile(path.join(root,name),path.join(cwd,name));
const paths=(await fs.readdir(workspace,{recursive:true})).map(n=>n.replaceAll('\\','/'));
assert.deepEqual(paths.filter(n=>n.endsWith('SKILL.md')),['skills/chromove-workbench/SKILL.md']);
assert.ok(paths.every(n=>!/(^|\/)(?:UserData|test-data|\.codex|\.agents|\.env|\.git|automation|private-skills|registry.json|credentials.json|usage.json)(\/|$)/i.test(n)));
for(const file of ['LICENSE','THIRD_PARTY.md','workspace-paths.json','workbench/console/public/chromove-art-direction.mjs'])
  assert.ok(paths.includes(file),file);
const env={...process.env};
for(const key of Object.keys(env))if(/^(CHROMOVE_|OPENAI_|ANTHROPIC_|GEMINI_|CODEX_|DSH_|ANTIGRAVITY_|ARACHNE_|NODE_PATH|NODE_OPTIONS|MODEL$|SKIN$|OUT$|WB$)/i.test(key))delete env[key];
env.CHROMOVE_ACCEPT_STAGE=cwd;
env.ARACHNE_BUILD_ID=crypto.randomUUID();
console.log('PASS shared Windows workspace stage',paths.length,'entries, one public guide, no user files');
for(const file of ['chromove-manual-acceptance.mjs','chromove-wt-multi-integration.mjs']){
  const start=Date.now();
  const child=spawn(process.execPath,[path.join(import.meta.dirname,file)],{env,cwd:root,stdio:'inherit',windowsHide:true});
  const [code]=await once(child,'exit');
  console.log('staged',file,code,Math.round((Date.now()-start)/1000),'s');
  assert.equal(code,0,file);
}
