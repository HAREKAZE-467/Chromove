// SPDX-License-Identifier: GPL-3.0-only
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const cwd=fileURLToPath(new URL('..',import.meta.url));
const cli=process.env.CHROMOVE_CLI||path.join(cwd,process.platform==='win32'?'arachne.exe':'arachne');
function check(command,args,inherited=false){
  const result=spawnSync(command,args,{cwd,windowsHide:true,timeout:180000,encoding:'utf8',
    stdio:inherited?'inherit':'pipe'});
  if(result.error)throw result.error;
  if(result.status!==0)throw Error(result.stderr||args.join(' ')+' failed');
  return result.stdout;
}
console.log(cli,check(cli,['--version']).trim());
for(const name of ['list','select','transform','batch','events','trace','undo','serve']){
  const usage=check(cli,['decal',name,'--help']);
  assert.ok(usage.includes('decal '+name),name);
}
check(process.execPath,['--test','tests/cli-workbench.test.mjs','tests/chromove-skill-catalog.test.mjs'],true);
check(process.execPath,['tests/chromove-decal-cli-integration.mjs'],true);
