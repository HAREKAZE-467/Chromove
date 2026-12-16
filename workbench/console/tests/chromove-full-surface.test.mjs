// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import {BufferGeometry,Float32BufferAttribute,Mesh,MeshBasicMaterial} from 'three';
import {surfaceChunks,surfaceIssues} from '../public/chromove-surface-checks.mjs';
import {modelUploadLimit,planFileUpload} from '../public/uv-selection-geometry.mjs';
import {fileURLToPath} from 'node:url';
const tri=(x,y,z,right=false,continuous=false)=>{
  const coords=right?[[1,0],[1,1],[0,1]]:[[0,0],[1,0],[0,1]];
  return coords.map(([a,b])=>[a+x,b+y,z,(right&&!continuous ? .6:0)+a*.4,(right&&!continuous ? .6:0)+b*.4]);
};
export function sample(order){
  const g=new BufferGeometry(),positions=[],uv=[];
  const rows=[tri(0,0,0),tri(0,0,0,true),tri(2,0,0),tri(2,0,0,true,true),tri(4,0,0),tri(4,0,1,true)];
  for(let i=0;i<60001;i++)rows.push(tri(i*2+10,0,0));
  if(order==='last')rows.reverse();
  if(order==='split')rows.push(...rows.splice(1,1));
  if(order==='shuffle'){
    let seed=42;
    for(let i=rows.length-1;i>0;i--){seed=seed*16807%2147483647;const j=seed%(i+1);[rows[i],rows[j]]=[rows[j],rows[i]];}
  }
  g.addGroup(0,rows.length*3,0);g.addGroup(rows.length*3,3,1);
  rows.push(tri(4,0,0,true));
  for(const t of rows)for(const [x,y,z,u,v] of t){positions.push(x,y,z);uv.push(u,v);}
  g.setAttribute('position',new Float32BufferAttribute(positions,3));g.setAttribute('uv',new Float32BufferAttribute(uv,2));
  const mesh=new Mesh(g,['A','B'].map(name=>Object.assign(new MeshBasicMaterial(),{name})));
  const data=new Uint8Array(256*256*15);
  for(let i=0;i<65536;i++){data[i*15+5]=3;if(i%256>128)data[i*15]=200;}
  return [mesh,'A',()=>true,[],data];
}
test('no prefix cut, stable physical edges across chunks, CLI and WASM agree',()=>{
  let expected;
  for(const order of ['first','last','split','shuffle']){
    const args=sample(order),issues=[],t=performance.now();
    const report={...surfaceIssues(...args,(...r)=>issues.push(r)),issues};
    const ms=performance.now()-t;
    assert.equal(report.count,60007);assert.equal(report.truncated,false);
    assert.equal(issues.length,1);assert.equal(issues[0][2],'接缝色差风险');
    expected??=report;assert.deepEqual(report,expected);
    const chunks=[];
    for(const data of surfaceChunks(...args)){
      const prefix=Buffer.alloc(4);prefix.writeUInt32LE(data.byteLength);
      chunks.push(prefix,data);
    }
    const input=Buffer.concat([...chunks,Buffer.alloc(4)]),start=performance.now();
    const r=spawnSync(process.env.CHROMOVE_CLI||fileURLToPath(new URL('../arachne'+(process.platform==='win32'?'.exe':''),import.meta.url)),['--json','surface-check'],{input,windowsHide:true});
    assert.equal(r.status,0,r.stderr?.toString());assert.deepEqual(JSON.parse(r.stdout),report);
    console.log(order,'wasm ms',Math.round(ms),'cli ms',Math.round(performance.now()-start),'node peak KiB',process.resourceUsage().maxRSS);
  }
});
test('model upload and texture image budgets are independent',()=>{
  assert.equal(modelUploadLimit(),0xffffffff);
  assert.throws(()=>planFileUpload({operation:'materialFiles',images:[
    {name:'a.png',bytes:67108864},{name:'b.png',bytes:67108865}
  ]}),/128 MiB/);
  for(const bytes of [134217727,134217728,134217729]){
    assert.equal(planFileUpload({operation:'files',format:'obj',models:[{name:'one.obj',bytes}],attachments:[]}).input,'incoming.obj');
  }
  assert.throws(()=>planFileUpload({operation:'files',format:'obj',models:[{name:'one.obj',bytes:2**32}],attachments:[]}),/4294967296/);
});
