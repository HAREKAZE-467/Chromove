// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {paintToolsExecutable} from '../paint-tools.mjs';
import {createNativeChannel} from '../project-storage-worker.mjs';
import {loftBuffer} from '../public/uv-selection-geometry.mjs';
import {colorMask,raster,repair} from '../public/chromove-design-pixels.mjs';
import {packMaterial} from '../public/chromove-wt-maps.mjs';
import {encodeDDS} from '../public/chromove-dds.mjs';

const channel=createNativeChannel('compute-worker');
function frame(meta,...planes){
  const header=Buffer.from(JSON.stringify(meta)),size=Buffer.alloc(4);
  size.writeUInt32BE(header.length);
  return Buffer.concat([size,header,...planes]);
}
function compute(meta,...planes){
  const input=frame(meta,...planes),command='design-job-v1';
  const r=spawnSync(paintToolsExecutable(),[command],{input,timeout:15000,windowsHide:true});
  assert.equal(r.status,0,r.stderr?.toString());
  const bytes=channel.call(command,input,15000);
  assert.equal(bytes[0],0);
  assert.deepEqual(bytes.subarray(1),r.stdout);
  return r.stdout;
}
try{
  const sections=[[0,0,0,5,8],[0,20,0,7,10],[3,40,-2,4,6]],position=[.1,0,0];
  const raw=compute({op:'loft',sections,position,segments:8,count:3,twist:15});
  const points=loftBuffer(sections,8,3,position,15);
  assert.equal(raw.length,8*points.length);
  for(const [i,v] of points.entries())assert.ok(Math.abs(v-raw.readDoubleLE(i*8))<1e-9);
  const size={width:1,height:32},src=Buffer.from(Array.from({length:128},(_,i)=>i+1));
  const image=raster(1,32,src),holes=compute({op:'select',...size,seed:3,tolerance:6,connected:true},src);
  assert.deepEqual(holes,Buffer.from(colorMask(image,3,6,true)));
  assert.deepEqual(compute({op:'repair',...size},src,holes),Buffer.from(repair(image,holes).data));
  const cfg={op:'material',...size,flags:9,flip_y:true,strength:1.2};
  const height=src.subarray(0,32);
  assert.deepEqual(compute(cfg,src,holes,height),Buffer.from(packMaterial(1,32,{
    base:src,roughness:holes,height,strength:1.2,flipY:true})));
  const dds={op:'dds',...size,verify:false},chain=compute(dds,src);
  assert.deepEqual(chain,Buffer.from(encodeDDS(src,1,32).subarray(128)));
  assert.equal(compute({...dds,verify:true},src,chain).toString(),'ok');
  chain[chain.length-1]^=1;
  for(const bad of [frame({...dds,verify:true},src,chain),frame(cfg,src),frame(dds,src,src),
      frame({...dds,height:8192}),frame({op:'write'}),Buffer.from([255,255,255,255])]){
    assert.equal(channel.call('design-job-v1',bad,5000)[0],1);
  }
  assert.equal(compute(dds,src).length,chain.length);
  console.log('PASS native CLI, persistent binary jobs and WASM agree, malformed inputs isolated');
}finally{channel.stop();}
