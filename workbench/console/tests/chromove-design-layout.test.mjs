// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {bounds,best} from '../public/chromove-design-layout.mjs';

test('trial frame follows editable pixels and refuses empty masks',()=>{
  const bits=Uint8Array.of(0,0,0,0,0,0,1,0,0,1,0,0);
  assert.deepEqual(bounds(4,bits),{x:1,y:1,w:2,h:2});
  assert.throws(()=>bounds(4,new Uint8Array(12)),/可绘/);
});

test('automatic choice ranks visibility before center and rejects fully protected trials',()=>{
  const pick=(...scores)=>best(scores.map((score,layout)=>({layout,score}))).layout;
  assert.equal(pick(.9,.6,.8),0);
  assert.equal(pick(1,1,1),1);
  assert.equal(pick(.6,.8,.9),2);
  assert.throws(()=>pick(0,0,0),/保护区/);
});
