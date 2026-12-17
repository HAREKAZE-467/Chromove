// SPDX-License-Identifier: GPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {footprint,sourceUV,mirror,adjustEdge,followSurface} from '../public/chromove-decal-geometry.mjs';
import {containsDecal} from '../public/chromove-decal-adjustment.mjs';

const original={center:[0,0,0],normal:[0,0,1],up:[0,1,0],rotation:0,size:2,depth:1};
const right=new Vector3(1,0,0),aspect=[1,.5];
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8);
test('view projection keeps its saved frame when dragged over a bend',()=>{
  const hit={point:[1,2,3],normal:[0,1,0]};
  const moved=followSurface({...original,mapping:'view'},hit);
  assert.deepEqual(moved,{center:hit.point,normal:original.normal,up:original.up});
  assert.deepEqual(followSurface(original,hit).normal,hit.normal);
});
test('old projectors preserve dimensions, UV sampling and alpha selection',()=>{
  assert.deepEqual(footprint(original,aspect),aspect);
  assert.deepEqual(sourceUV(original,[.15,.85]),[.15,.85]);
  const alpha={w:2,h:1,alpha:[255,0]},img={width:10,height:5};
  const hit={point:[-.4,0,0],normal:[0,0,1]};
  assert.ok(containsDecal(hit,original,img,alpha));
  assert.equal(containsDecal(hit,{...original,...mirror(original,0)},img,alpha),false);
  assert.equal(containsDecal(hit,{...original,crop:[.5,0,1,1]},img,alpha),false);
});
test('edge stretch and crop keep the opposite edge fixed and clamp at source bounds',()=>{
  for(const sign of [-1,1])for(const side of [-1,1]){
    const p={...original,stretch:[sign,1]};
    for(const crop of [false,true]){
      const q={...p,...adjustEdge(p,aspect,0,side,-.6,right,crop)};
      near(q.center[0]-side*footprint(q,aspect)[0],-side);
      near(footprint(q,aspect)[0],.7);
      if(crop){
        const full={...q,...adjustEdge(q,aspect,0,side,20,right,true)};
        near(full.center[0],0);
        assert.deepEqual(full.crop,[0,0,1,1]);
        const point=[(1-side)/2,.5];
        near(sourceUV(q,point)[0],sourceUV(p,point)[0]);
      }
    }
  }
});
test('a vertical flip respects a cropped region without changing the horizontal axis',()=>{
  const p={...original,crop:[.1,.2,.7,.9],stretch:[-2,.5]};
  const q={...p,...mirror(p,1)};
  near(sourceUV(q,[0,.25])[1],sourceUV(p,[0,.75])[1]);
  assert.deepEqual(mirror(q,1).stretch,p.stretch);
  near(footprint(q,aspect)[1],.175);
});
test('surface following transports the tangent over a bend and rejects a back-facing jump',()=>{
  const h={point:[3,4,1],normal:[0,.8,.6]};
  const q=followSurface(original,h);
  near(new Vector3(...q.up).dot(new Vector3(...h.normal)),0);
  near(Math.hypot(...q.up),1);
  const restored=followSurface(q,{point:original.center,normal:original.normal});
  near(new Vector3(...restored.up).distanceTo(new Vector3(...original.up)),0);
  const side=followSurface(original,{point:[1,0,0],normal:[1,0,0]});
  assert.deepEqual(side.normal,[1,0,0]);
  near(new Vector3(...side.up).dot(new Vector3(...side.normal)),0);
  assert.equal(followSurface(original,{normal:[0,0,-1]}),null);
});
