// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {measure,examine} from '../public/visual-analysis.mjs';

test('empty frames are rejected and transparent margins are excluded',()=>{
  const pixels={width:4,height:4,data:new Uint8ClampedArray(64)};
  assert.throws(()=>measure(pixels),/Empty frame/);
  pixels.data.set([240,240,240,255],20);
  const result=measure(pixels);
  assert.equal(result.coverage,1/16);
  assert.equal(result.mean,240);
  assert.equal(result.contrast,0);
  assert.equal(result.grid[0].mean,null);
  assert.equal(result.grid[5].mean,240);
  assert.deepEqual(result.palette,[{rgb:'#f0f0f0',fraction:1}]);
});

test('matched comparisons locate changed pixels and preserve the original',()=>{
  const before=new Uint8ClampedArray(4*8*4).fill(255);
  const after=before.slice(),pixels={width:8,height:4,data:after};
  assert.deepEqual(measure(pixels,before).delta,{fraction:0,rect:null});
  after.set([0,0,0,255],4*(8+2));
  after.set([0,0,0,255],4*(16+3));
  const result=measure(pixels,before);
  assert.deepEqual(result.delta,{fraction:1/16,rect:[.25,.25,.25,.5]});
  assert(result.detail>0&&result.contrast>0);
  assert(before.every(x=>x===255));
});

test('a blocked lettering sample stays tied to its camera, slot and layer',()=>{
  const pixels={width:8,height:8,data:new Uint8ClampedArray(8*8*4).fill(255)};
  const target={kind:'text',rect:[0,0,1,.25],surface:'panel',slot:'body',layerId:'number'};
  const meta={width:100,height:40,view:'rear-left',points:[
    {xy:[.125,.125],uv:[.1,.1],surface:'panel',slot:'body'},
    {xy:[.25,.125],uv:[.2,.1],surface:'guard',slot:'trim'},
    {xy:[.25,.75],uv:[.2,.4],surface:'fender',slot:'body'}
  ]};
  const [finding]=examine(meta,[target],pixels);
  assert.deepEqual(finding.px,[100,10]);
  assert.equal(finding.samples,2);
  assert.equal(finding.blockedSamples,1);
  assert.equal(finding.view,meta.view);
  for(const key of ['slot','layerId','surface'])assert.equal(finding[key],target[key]);
  for(const note of ['check-occlusion','check-text-size','check-contrast'])assert(finding.notes.includes(note));
  assert.throws(()=>examine(meta,[{...target,rect:[0,0,2,1]}],pixels),/Invalid region/);
});
