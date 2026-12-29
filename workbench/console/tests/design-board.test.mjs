// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {boardPoint,distanceToPath} from '../public/board-space.mjs';
import {checkLayerLocks} from '../layer-protection.mjs';
import {reliefMap,checkProfile} from '../board-relief.mjs';
import {unpack} from '../surface-decal-overlap.mjs';

test('manual seam and mirrored panels share design units at unequal densities',()=>{
  const left={box:[0,0,32,32],origin:[0,0],span:[16,16]};
  const right={box:[0,0,64,64],origin:[16,0],span:[16,16],flipX:true};
  assert.deepEqual(boardPoint(left,32,8),boardPoint(right,64,16));
  assert.equal(distanceToPath([[0,0],[0,0],[20,0]],10,3),3);
  assert.equal(distanceToPath([[0,0],[20,0]],23,4),5);
});

test('material lock covers the shared mask of an active material',()=>{
  const layer={id:'band',kind:'fill',channels:{color:true,metallic:true},maskStrokes:[]};
  const old={source:{material:'slot'},paint:{layers:[layer],designSystem:{
    layerLocks:[{slot:'slot',layerId:'band',fields:['material']}]
  }}};
  const next=structuredClone(old);
  next.paint.layers[0].maskStrokes.push({uv:true,rect:[0,0,1,1]});
  assert.throws(()=>checkLayerLocks(old,next),/locked_material/);
  old.paint.layers[0].channels.metallic=next.paint.layers[0].channels.metallic=false;
  checkLayerLocks(old,next);
});

test('tangent direction follows the receiving panel and respects exclusion',async()=>{
  const item={width:8,points:[[8,0],[8,16]],relief:{kind:'raised',bevel:3,depth:1}};
  const panel={box:[0,0,16,16],origin:[0,0],span:[16,16]};
  checkProfile(item);
  assert.throws(()=>checkProfile({...item,relief:{...item.relief,depth:0}}));
  async function map(flipX){
    return unpack(await reliefMap(item,{...panel,flipX},[[0,0,16,8]],16),16);
  }
  const a=await map(false),b=await map(true);
  assert.equal(a[1+4*5]+b[1+4*10],255);
  assert.notEqual(a[1+4*5],128);
  assert.equal(a[65*10+1+4*5],128);
});
