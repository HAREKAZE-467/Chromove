// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {locateProtectedPeriodicOwners} from '../surface-design-uv-target.mjs';
import {triangle} from '../public/surface-texels.mjs';
import {inspectRange} from '../surface-range.mjs';
import {configureLocks,checkLayerLocks} from '../layer-protection.mjs';

test('scanline and original half-open point lookup agree, including winding and shared edges',()=>{
  const side=16;
  let seed=11;
  const next=()=>((seed=seed*16807%2147483647)%33)/32;
  for(let i=0;i<100;i++){
    const gameUv=Array.from({length:3},()=>[next(),next()]);
    const shape=triangle(gameUv.map(([u,v])=>[u*side,v*side]));
    for(let y=0;y<side;y++)for(let x=0;x<side;x++){
      const owners=locateProtectedPeriodicOwners([{gameUv}],side,x,y);
      assert.equal(!!shape?.span(y,x,x+1),owners.length>0);
    }
  }
});
test('ninth face and overlapping exclusions count once, independently per slot',()=>{
  const faces=Array.from({length:10},(_,i)=>({id:[0,0,i],material:i===9?'B':'A',
    owner:i,gameUv:[[0,0],[1,0],[0,1]],repeatUvTile:[0,0]}));
  const box=[1024,1024,128,64],guard=[1104,1024,32,64];
  const {groups:[a,b]}=inspectRange({faces,selection:[faces[0],faces[9]],protectedFaces:[faces[8].id],
    items:[{slot:'A',box,guards:[guard]},{slot:'B',box,guards:[guard,guard]}]});
  assert.equal(a.receivers.length,9);
  assert.equal(a.writable,0);assert.equal(a.excluded,8192);
  assert.equal(b.shared,0);assert.equal(b.writable,6144);
  assert.deepEqual(b.masks.writable,[[1024,1024,80,64],[1136,1024,16,64]]);
});
test('locks apply to propagated peers and tolerate an unrelated change',()=>{
  const doc={source:{material:'main'},paint:{layers:[],textureSets:{B:{layers:[
    {id:'peer',kind:'fill',instanceId:'link',values:{color:'#aaaaaa',roughness:.7}}
  ]}}}};
  configureLocks(doc,{slot:'B',layerId:'peer',fields:['material']});
  const next=structuredClone(doc),peer=next.paint.textureSets.B.layers[0];
  peer.values.color='#00ff00';checkLayerLocks(doc,next);
  peer.values.roughness=.5;
  assert.throws(()=>checkLayerLocks(doc,next),{status:423});
});
