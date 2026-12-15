// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {bendCoordinate,sourceUV} from '../public/chromove-decal-geometry.mjs';
import {guarded,guardSlice} from '../public/chromove-decal-guards.mjs';
test('guard footprints intersect a receiver and preserve UV edges',()=>{
  const quad=[[-1,-1,0,0,0],[1,-1,0,1,0],[1,1,0,1,1],[-1,1,0,0,1]];
  const ring=guardSlice(quad,[.85,0,0],.4);
  assert.ok(ring.length>=12);
  for(const [x,y,,u,v] of ring){
    assert.ok(guarded({guards:[[.85,0,0,.4001]]},[x,y,0]));
    assert.ok(Math.abs(u-(x+1)/2)<1e-7&&Math.abs(v-(y+1)/2)<1e-7);
  }
  assert.deepEqual(guardSlice(quad,[0,0,1],.3),[]);
});
test('arc compensation preserves edges, centre and inverse',()=>{
  for(const a of [0,15,45,85]){
    for(const t of [0,.5,1])assert.ok(Math.abs(bendCoordinate(t,a)-t)<1e-10);
    let prev=-1;
    for(let j=0;j<=100;j++){
      const t=j/100,x=bendCoordinate(t,a);
      assert.ok(x>prev);prev=x;
      assert.ok(Math.abs(bendCoordinate(x,-a)-t)<1e-10);
    }
  }
});
test('arc length precedes crop and mirror on each local axis',()=>{
  const p={stretch:[-1,1],crop:[.2,.1,.8,.9],bend:[60,-45]};
  const [u,v]=sourceUV(p,[.25,.75]);
  assert.ok(u<.65&&u>.60&&v>.70&&v<.74);
  assert.deepEqual(sourceUV({},[.25,.75]),[.25,.75]);
});
