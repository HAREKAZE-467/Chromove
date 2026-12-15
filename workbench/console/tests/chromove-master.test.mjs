import test from 'node:test';
import assert from 'node:assert/strict';
import {checkMaster,sourceWarnings} from '../public/chromove-master.mjs';
test('master replacement cannot rescale content or downgrade a source',()=>{
  const orig={width:1024,height:512};
  checkMaster(orig,{width:4096,height:2048});
  assert.throws(()=>checkMaster(orig,{width:2048,height:2048}),/宽高比/);
  assert.throws(()=>checkMaster(orig,{width:512,height:256}),/较低/);
});
test('warn once per visible source in exported sets only',()=>{
  const l={name:'A',kind:'decal',image:'a',id:'1',projector:{}};
  const doc={source:{material:'a'},paint:{layers:[l,{...l,id:'2'}],assets:{a:{width:512,height:512}},textureSets:{b:{layers:[{...l,visible:false}]}}}};
  assert.deepEqual(sourceWarnings(doc,['b']),[]);
  assert.deepEqual(sourceWarnings(doc,['a','b']),['A · 512 × 512']);
});

import {checkColorName} from '../public/chromove-readback.mjs';
import {checkDDS,encodeDDS} from '../public/chromove-dds.mjs';
test('DDS readback checks target slot and ignores unrelated entries',()=>{
  const tpl='replace_tex{from:t="test_c*" to:t="art.dds"}\nreplace_tex{from:t="test_n*" to:t="normal.dds"}';
  const slot={name:'test',slot:'Shell'};
  checkColorName('art.dds',slot,tpl);
  assert.throws(()=>checkColorName('normal.dds',slot,tpl),/映射/);
  assert.throws(()=>checkColorName('test_n.dds',slot,''),/通道/);
});
test('readback rejects changes in tiny mips',()=>{
  const pixels=new Uint8Array(8*4*4).map((_,i)=>i);
  const bytes=encodeDDS(pixels,8,4);
  assert.equal(checkDDS(bytes,pixels,8,4),4);
  bytes[bytes.length-1]^=1;
  assert.throws(()=>checkDDS(bytes,pixels,8,4),/Mip/);
});
