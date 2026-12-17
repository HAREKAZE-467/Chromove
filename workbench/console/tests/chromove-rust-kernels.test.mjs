// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {loftMesh} from '../mesh-loft.mjs';
import {colorMask,raster,repair} from '../public/chromove-design-pixels.mjs';
import {packMaterial} from '../public/chromove-wt-maps.mjs';
import {encodeDDS,checkDDS} from '../public/chromove-dds.mjs';

test('loft keeps editable seam corners, unit side normals and flat caps',()=>{
  const params={sections:[[0,0,0,10,20],[0,40,0,10,20],[0,80,0,10,20]],
    position:[0,0,0],segments:8,count:4,twist:90,cap:true};
  const {faces,nextVertex}=loftMesh(params);
  assert.equal(nextVertex,72);
  const first=faces.get(0)[0],last=faces.get(7)[1];
  assert.equal(first.id,last.id);
  assert.notEqual(first.uv.x,last.uv.x);
  assert.equal(first.p.x,.01);
  assert.ok(Math.abs(first.n.length()-1)<1e-10);
  assert.equal(faces.get(64)[0].n,undefined);
  assert.throws(()=>loftMesh({...params,sections:[[0,0,0,1,2],[0,2e7,0,1,2]]}));
});

test('selection respects transparent islands and repair never changes its source',()=>{
  const src=raster(3,2,new Uint8ClampedArray([1,2,3,0, 9,9,9,255, 4,5,6,0,
    0,0,0,0, 7,7,7,255, 8,8,8,0]));
  const before=src.data.slice();
  assert.deepEqual([...colorMask(src,0,0,true)],[1,0,0,1,0,0]);
  assert.deepEqual([...colorMask(src,0,0,false)],[1,0,1,1,0,1]);
  const mask=new Uint8Array([1,0,1,1,0,1]);
  assert.deepEqual([...repair(src,mask).data.slice(12,16)],[7,7,7,255]);
  assert.deepEqual(src.data,before);
  assert.equal(mask[0],1);
  assert.throws(()=>repair(src,new Uint8Array(6).fill(1)),/没有相邻/);
});

test('DDS keeps data alpha and verifies the last level of narrow mip chains',()=>{
  for(const [w,h] of [[1,1],[1,64],[32,1],[16,2]]){
    const base=Uint8Array.from({length:4*w*h},(_,i)=>i%256);
    const rgba=packMaterial(w,h,{base,metallic:new Uint8Array(w*h).fill(201)});
    assert.ok(rgba.every((v,i)=>v===(i%4===2?201:base[i])));
    const bytes=encodeDDS(rgba,w,h);
    assert.equal(checkDDS(bytes,rgba,w,h),1+Math.log2(Math.max(w,h)));
    bytes[bytes.length-1]^=1;
    assert.throws(()=>checkDDS(bytes,rgba,w,h,'_n'),/Mip|法线 Y/);
  }
});
