// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {inspectSkin} from '../public/skin-readback.mjs';
import {checkedArchive} from '../public/chromove-wt-archive.mjs';

const blk='replace_tex { from:t="Hull_c*" to:t="Hull_c.dds" }';
const binding={side:4,textureSets:[{slot:'Hull',expected:{color:'Hull_c.dds'}}]};
function bc3(change){
  const bytes=new Uint8Array(128+3*16),v=new DataView(bytes.buffer);
  for(const [offset,n] of [[0,0x20534444],[4,124],[8,0xa1007],[12,4],[16,4],[20,16],[28,3],[76,32],[80,4],[84,0x35545844],[108,0x401008]])v.setUint32(offset,n,true);
  for(let level=0;level<3;level++){
    const at=128+16*level;
    bytes[at]=level===change?100:255;
    v.setUint16(at+8,0xf800,true);
  }
  return bytes;
}
const pack=async change=>{
  const zip=checkedArchive(['Hull.blk','Hull_c.dds']);
  await zip.add('Hull.blk',new TextEncoder().encode(blk));await zip.add('Hull_c.dds',bc3(change));
  return [new File([await zip.finish()],'Hull.zip')];
};
test('BC3 reports one altered block in the exact mip including 1×1 alpha',async()=>{
  const reference=await pack();
  assert((await inspectSkin(reference,{binding,reference})).report.verified);
  const {report}=await inspectSkin(await pack(2),{binding,reference});
  const [row]=report.rows;
  assert.deepEqual(row.diff.map(d=>d.blocks),[0,0,1]);
  assert.deepEqual(row.diff[2].channels,[0,0,0,1]);
  assert.equal(report.verified,false);
});
test('reference is required for semantic assurance and duplicate names fail closed',async()=>{
  const files=[new File([blk],'a.blk'),new File([bc3()],'Hull_c.dds')];
  assert.equal((await inspectSkin(files,{binding})).report.verified,false);
  await assert.rejects(inspectSkin([...files,new File([],'Hull_C.dds')]),/duplicate_file/);
});

function rgba(name,w,h,alpha,full=false){
  const levels=[];
  for(let x=w,y=h;;x=Math.max(1,x>>1),y=Math.max(1,y>>1)){
    levels.push(x*y);
    if(!full||x*y===1)break;
  }
  const bytes=new Uint8Array(128+4*levels.reduce((a,b)=>a+b)),v=new DataView(bytes.buffer);
  for(const [i,n] of [[0,0x20534444],[4,124],[8,full?0x2100f:0x100f],[12,h],[16,w],[20,w*4],
    [28,full?levels.length:0],[76,32],[80,65],[88,32],[92,255],[96,65280],[100,0xff0000],[104,0xff000000],
    [108,full?0x401008:0x1000]])v.setUint32(i,n,true);
  for(let i=0;i<w*h;i++)bytes.set([i%w,Math.floor(i/w),95,alpha(i)],128+i*4);
  return new File([bytes],name);
}
const plan=rows=>new File([rows.map(([from,to])=>'replace_tex { from:t="'+from+'*" to:t="'+to+'.dds" }').join('\n')],'demo.blk');
const maps=()=>({color:{},normal:{},scalar:{}});
test('rectangular samples preserve normalized coordinates, WT channels and separate comparison states',async()=>{
  const files=[plan([['Hull_c','Hull_c'],['Hull_n','Hull_n']]),rgba('Hull_c.dds',16,8,i=>i*2),rgba('Hull_n.dds',8,4,()=>128,true)];
  const binding={textureSets:[{slot:'Hull',expected:{color:'Hull_c.dds',material:'Hull_n.dds'}}]};
  const skin=await inspectSkin(files,{binding,reference:files}),out=maps();
  const {report}=skin;
  assert.equal(report.content,'equal');assert.equal(report.files,'single');
  assert.equal(report.verified,false);assert.equal(report.model,'not_rendered');assert.equal(report.client,'untested');
  assert.equal(skin.textureBytes,4*(128+64));skin.validate(['Hull']);
  assert.deepEqual(await skin.paint('Hull',out),{transparent:true,material:true});
  const {width,height,data}=out.color.image;
  assert.deepEqual([width,height],[16,8]);
  for(let y=0;y<8;y++)for(let x=0;x<16;x++){
    const i=y*16+x;
    assert.deepEqual(Array.from(data.subarray(i*4,i*4+4)),[x,y,95,i*2]);
  }
  assert.deepEqual([out.scalar.image.width,out.normal.image.height],[8,4]);
  assert.deepEqual([...out.scalar.image.data.slice(-4)],[255,248,95,255]);
  assert.deepEqual([...out.normal.image.data.slice(-4,-2)],[128,252]);
  const changed=await inspectSkin([files[0],rgba('Hull_c.dds',16,8,i=>i*2+(i===113)),files[2]],{binding,reference:files});
  assert.equal(changed.report.content,'different');
  assert.deepEqual(changed.report.rows[0].diff[0].bounds,[1,7,1,7]);
});
test('three known color aliases share a fully transparent file without inventing material maps',async()=>{
  const slots=['A','B','C'],files=[plan(slots.map(s=>[s,'deck'])),rgba('deck.dds',8,4,()=>0,true)];
  const binding={textureSets:slots.map(slot=>({slot,sources:{color:slot,material:slot+'_n'},optionalMaterial:true}))};
  const skin=await inspectSkin(files,{binding});
  skin.validate(slots);
  assert.throws(()=>skin.validate(['A','C']),/slot_mismatch/);
  for(const slot of slots){
    const out=maps();
    assert.deepEqual(await skin.paint(slot,out),{transparent:true,material:false});
    assert(!out.normal.image&&!out.scalar.image);
    assert(out.color.image.data.every((v,i)=>i%4!==3||v===0));
  }
  assert.equal(skin.report.content,'no_reference');assert(!skin.report.verified);
  const unknown=await inspectSkin(files);assert.throws(()=>unknown.validate(slots),/no_binding/);
});
test('bad bindings, absent sources and truncated mip chains never start a comparison',async()=>{
  const file=rgba('Hull_c.dds',4,4,()=>255,true);
  const base=[new File([blk],'test.blk'),file];
  const cases=[
    [plan([['Hull_c','bad']]),new File([file],'bad.dds')],
    [plan([['new','Hull_c']]),file],
    [base[0]],
    [base[0],new File([file.slice(0,-4)],file.name)]
  ];
  for(const files of cases){
    const skin=await inspectSkin(files,{binding,reference:base});
    assert.throws(()=>skin.validate(['Hull']));
    assert(!skin.report.verified);assert.equal(skin.report.model,'not_rendered');
  }
  const two={textureSets:[{slot:'Hull',expected:{color:'Hull_c.dds',material:'Hull_n.dds'}}]};
  const missing=await inspectSkin(base,{binding:two});
  assert.throws(()=>missing.validate(['Hull']),/missing_source/);
});
test('an explicit square contract and equal-size alias targets cannot be bypassed',async()=>{
  const rect=await inspectSkin([new File([blk],'test.blk'),rgba('Hull_c.dds',4,2,()=>255,true)],{binding});
  assert.throws(()=>rect.validate(['Hull']),/dimensions/);
  const slots=['Port','Starboard'];
  const manifest={textureSets:slots.map(slot=>({slot,sources:{color:slot+'_src'},expected:{color:slot+'.dds'}}))};
  const maps=slots.map(slot=>rgba(slot+'.dds',8,4,()=>255,true));
  const pair=reverse=>[plan(slots.map((slot,i)=>[slot+'_src',slots[reverse?1-i:i]])),...maps];
  const swapped=await inspectSkin(pair(true),{binding:manifest,reference:pair(false)});
  assert(!swapped.report.verified);
  assert.equal(swapped.report.content,'different');
  assert(swapped.report.rows.every(row=>row.issues.includes('wrong_binding')&&!row.diff[0].changed));
  assert.throws(()=>swapped.validate(slots),/wrong_binding/);
  const duplicate={textureSets:[manifest.textureSets[0],manifest.textureSets[0]]};
  await assert.rejects(inspectSkin(pair(false),{binding:duplicate}),/ambiguous_slot/);
});
