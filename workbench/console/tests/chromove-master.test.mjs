import test from 'node:test';
import assert from 'node:assert/strict';
import {checkMaster,sourceWarnings,submitArtwork,confirmReplacements} from '../public/chromove-master.mjs';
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
test('downgrade retry is explicit, bounded and retains original revision and target',async()=>{
  const input={revision:7,decalTarget:{id:'a',ids:['a','b'],image:'old'}};
  const calls=[];
  const send=async body=>{
    calls.push(body);
    if(!body.decalTarget.confirmDowngrade)throw Error('禁止降低原稿分辨率');
    return true;
  };
  await assert.rejects(submitArtwork(send,input,()=>false),/禁止降低/);
  assert.equal(calls.length,1);
  assert.equal(await submitArtwork(send,input,()=>true),true);
  assert.equal(calls.length,3);
  assert.deepEqual(calls.at(-1),{revision:7,decalTarget:{id:'a',ids:['a','b'],image:'old',confirmDowngrade:true}});
  assert.equal(input.decalTarget.confirmDowngrade,undefined);
  await assert.rejects(submitArtwork(async()=>{throw Error('工程已变化')},input,()=>assert.fail()),/工程已变化/);
});

test('a downgrade approval only covers the selected slot, old image and new image',()=>{
  const doc={revision:8,source:{material:'a'},paint:{
    assets:{hi:{width:512,height:512},lo:{width:512,height:256}},
    layers:[{id:'same',image:'lo'}],textureSets:{b:{layers:[{id:'same',image:'hi'}]}}
  }};
  const edit={op:'update',id:'same',patch:{image:'lo'}};
  const request={revision:8,operations:[edit,{op:'textureSet',name:'b',edit}]};
  assert.throws(()=>confirmReplacements(doc,request,()=>false),/取消/);
  const result=confirmReplacements(doc,request,()=>true);
  assert.deepEqual(result.confirmedReplacements,[{slot:'b',id:'same',from:'hi',to:'lo'}]);
  assert.equal(request.confirmedReplacements,undefined);
  assert.equal(confirmReplacements({...doc,revision:9},request,assert.fail),request);
  const move={revision:8,operations:[{op:'update',id:'same',patch:{x:.45}}]};
  assert.equal(confirmReplacements(doc,move,assert.fail),move);
});
