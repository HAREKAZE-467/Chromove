// SPDX-License-Identifier: GPL-3.0-only
// Run after npm run setup:win. Only the generated GLB fixture is used.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {sourceService} from '../scripts/chromove-source-service.mjs';
import {nativeDemoProjectId} from '../demo-source.mjs';
import {createTestRun} from './test-run-directory.mjs';

await using run=await createTestRun('hd-preview-');
process.env.ARACHNE_USER_DATA_DIR=run.path;
process.env.ARACHNE_DATA_DIR=path.join(run.path,'data');
process.env.ARACHNE_ALLOW_EXTERNAL_DATA='1';
process.env.CHROMOVE_NODE=process.execPath;
execFileSync(process.execPath,['scripts/seed-native-demo.mjs'],{
  cwd:path.join(import.meta.dirname,'..'),windowsHide:true
});
const service=await sourceService({signal:AbortSignal.timeout(90000)});
try{
  const url=new URL('/api/projects/'+nativeDemoProjectId+'/paint/live',service.url);
  for(const resolution of [1024,2048]){
    const response=await fetch(url,{
      method:'POST',
      headers:{'Content-Type':'application/json',Origin:url.origin},
      body:JSON.stringify({revision:0,operation:null,uvGuide:true,resolution,format:'pbr8'}),
      signal:AbortSignal.timeout(45000)
    });
    if(!response.ok)throw Error(resolution+' px: '+(await response.text()).slice(0,200));
    assert.equal(response.status,200);
    assert.equal(response.headers.get('X-Paint-Resolution'),String(resolution));
    assert.equal(response.headers.get('Content-Type'),'application/octet-stream');
    const data=await response.arrayBuffer();
    assert.equal(data.byteLength,resolution * resolution * 15);
    console.log(resolution,'px',data.byteLength,'bytes');
  }
}finally{await service.stop()}
