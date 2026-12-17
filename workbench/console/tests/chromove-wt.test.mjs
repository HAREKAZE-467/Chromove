// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {designColor,packMaterial,skinNames} from '../public/chromove-wt-maps.mjs';
const u=(...a)=>new Uint8Array(a);
test('design retains RGB even at zero alpha',()=>{
  assert.deepEqual(designColor(2,1,u(10,22,33,255,44,55,66,0),u(0,137)),u(10,22,33,0,44,55,66,137));
  assert.throws(()=>designColor(1,1,u(1,2),u(255)),/尺寸/);
});
test('WT packs inverted roughness, normal X, metallic and normal Y',()=>{
  const src={roughness:u(10),normal:u(90,140,255,255),metallic:u(123)};
  assert.deepEqual(packMaterial(1,1,src),u(245,90,123,140));
  assert.deepEqual(packMaterial(1,1,{...src,flipY:true}),u(245,90,123,115));
});
test('imported WT uses A for X, G for DirectX Y, and preserves both in a metal edit',()=>{
  const base=packMaterial(1,1,{roughness:u(10),normal:u(90,140,255,255),metallic:u(123),wtLayout:true,flipY:true});
  assert.deepEqual(base,u(245,115,123,90));
  assert.deepEqual(packMaterial(1,1,{base,wtLayout:true,metallic:u(11)}),u(245,115,11,90));
});
test('partial edit preserves unchecked bytes without modifying the reference',()=>{
  const base=u(52,18,33,44);
  assert.deepEqual(packMaterial(1,1,{base,metallic:u(155)}),u(52,18,155,44));
  assert.deepEqual(base,u(52,18,33,44));
  assert.throws(()=>packMaterial(1,1,{metallic:u(155)}),/保留/);
});
test('height changes slopes only',()=>{
  const base=u(30,128,77,128,80,128,55,128);
  const r=packMaterial(2,1,{base,height:u(0,255),strength:3});
  assert.ok(r[1]<128&&r[5]<128);
  assert.ok(r.every((v,i)=>i%4===1||v===base[i]));
  assert.deepEqual(packMaterial(2,1,{base,height:u(56,56),strength:4}),base);
});
test('BLK names and files use DDS only',()=>{
  const job=skinNames('demo_C.DDS');
  assert.deepEqual(job.files,['demo_c.dds','demo_n.dds']);assert.ok(!job.blk.includes('tga'));
  assert.ok(!skinNames('demo',false).blk.includes('_n'));
  for(const name of ['../x','x.tga','a"b','NUL',''])assert.throws(()=>skinNames(name));
});
import {encodeDDS,referenceDDS,checkDDS} from '../public/chromove-dds.mjs';
import {gameArchive} from '../public/chromove-wt-archive.mjs';
import {inflateRawSync,crc32} from 'node:zlib';
test('uncompressed DDS preserves all four bytes and writes complete rectangular mip chains',()=>{
  for(const [w,h] of [[1,1],[1,8],[8,1],[8,4],[4,8],[16,16]]){
    const data=Uint8Array.from({length:w*h*4},(_,i)=>(i*37)%256);
    const bytes=encodeDDS(data,w,h);
    assert.equal(checkDDS(bytes,data,w,h),Math.log2(Math.max(w,h))+1);
    assert.deepEqual(referenceDDS(bytes,w,h),data);
    assert.throws(()=>referenceDDS(bytes,w*2,h),/尺寸/);
    assert.throws(()=>checkDDS(bytes.slice(0,-1),data,w,h),/不完整|Mip/);
    bytes[131]^=1;assert.throws(()=>checkDDS(bytes,data,w,h),/回读/);
  }
  assert.throws(()=>encodeDDS([],3,4),/次幂/);
});
test('DDS mip filtering does not multiply material RGB by the normal Y channel',()=>{
  const a=encodeDDS(u(10,25,0,0,30,35,100,200),2,1);
  assert.deepEqual([...a.slice(-4)],[50,30,20,100]);
});
test('reads a DXT5 block including separate alpha and colour indices',()=>{
  const file=encodeDDS(new Uint8Array(64),4,4).slice(0,144);
  const view=new DataView(file.buffer);
  view.setUint32(80,4,true);view.setUint32(84,0x35545844,true);
  file.set([50,70,8,0,0,0,0,0,0,248,31,0,4,0,0,0],128);
  assert.deepEqual([...referenceDDS(file,4,4).slice(0,8)],[255,0,0,50,0,0,255,70]);
  file[84]=1;assert.throws(()=>referenceDDS(file,4,4),/DXT5/);
});
test('colour only ZIP references no normal map and has valid entries and directory',async()=>{
  const plan=skinNames('sample',false),zip=gameArchive(plan),dds=encodeDDS(u(51,12,82,33),1,1);
  await zip.add(plan.files[0],dds);
  const b=Buffer.from(await (await zip.finish()).arrayBuffer()),end=b.length-22;
  assert.equal(b.readUInt32LE(end),0x06054b50);assert.equal(b.readUInt16LE(end+10),2);
  let dir=b.readUInt32LE(end+16);
  for(const file of ['sample_c.dds','sample.blk']){
    assert.equal(b.readUInt32LE(dir),0x02014b50);
    const offset=b.readUInt32LE(dir+42),start=offset+30+file.length;
    assert.equal(b.toString('utf8',dir+46,dir+46+file.length),file);
    const decoded=inflateRawSync(b.subarray(start,start+b.readUInt32LE(dir+20)));
    assert.equal(crc32(decoded),b.readUInt32LE(dir+16));
    if(file.endsWith('.blk'))assert.equal(decoded.toString(),plan.blk);
    else assert.deepEqual([...decoded],[...dds]);
    dir+=46+file.length;
  }
  assert.equal(dir,end);
});
test('ZIP cannot accept TGA or an incomplete texture set',async()=>{
  const plan=skinNames('sample');
  await assert.rejects(gameArchive(plan).add('sample_c.tga',u(0)),/引用/);
  await assert.rejects(gameArchive(plan).finish(),/引用/);
});
