// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {raster,rectMask,autoRegions,region,colorMask,split,stack,audit,combine,repair,extend,extract,repaint} from '../public/chromove-design-pixels.mjs';
import {restoreEdit,pack} from '../public/chromove-design-io.mjs';
import {recipe,defaults,storeKey} from '../public/chromove-design-flow.mjs';
import {coveragePng} from '../design-mask.mjs';
import {inflateSync} from 'node:zlib';
import {encodeDDS,checkDDS} from '../public/chromove-dds.mjs';

function sample(){
  const a=raster(9,5);
  for(let i=0;i<45;i++)a.data.set([70,110,180,255],i*4);
  for(const i of [10,11,19,20,39])a.data.set([244,78,36,255],i*4);
  a.data[11*4+3]=109;a.data[3]=0;return a;
}
test('one source, same coordinates, real alpha, visible vs inferred and hidden layer',()=>{
  const a=sample(),layers=autoRegions(a,4).map(mask=>({name:'accent',mask}));
  assert.equal(layers.length,1);
  const p=split(a,layers);
  assert.equal(p.inferred,4);
  assert.equal(p.edges[11],1);
  assert.equal(p.rows[1].image.data[47],109);
  assert.equal(audit(a,stack(p.rows,true)).changed,0);
  p.rows[1].visible=false;
  assert.equal(audit(a,stack(p.rows)).changed,5);
  assert.deepEqual([...stack(p.rows).data.slice(40,44)],[70,110,180,255]);
  assert.equal(stack(p.rows).data[47],0);
  assert.equal(split(a,layers,false).inferred,0);
});
test('seven layer fixture, independent masks and a single rebuilt layer',()=>{
  const a=sample();
  const layers=Array.from({length:6},(_,i)=>({name:String(i),mask:Uint8Array.from({length:45},(_,j)=>+(j===12+i))}));
  const p=split(a,layers);assert.equal(p.rows.length,7);
  for(const i of [5,6]){
    p.rows[i].visible=false;
    assert.equal(audit(a,stack(p.rows,true)).changed,0);
    assert.equal(p.rows[i].mask.reduce((n,b)=>n+b),1);
    p.rows[i].visible=true;
  }
  layers[3].mask[31]=1;
  const b=split(a,layers);
  for(const i of [1,2,3,5,6])assert.deepEqual(p.rows[i],b.rows[i]);
  assert.equal(audit(a,stack(b.rows)).changed,0);
});
test('connected and global picking, explicit protection and local source preservation',()=>{
  const a=sample(),before=a.data.slice(),wand=colorMask(a,10,0,true),all=colorMask(a,10,0);
  assert.equal(wand[39],0);assert.equal(all[39],1);
  const allowed=region(a,{selection:all,protect:wand});
  const b=repair(a,allowed);
  assert.equal(audit(a,b,allowed).outside,0);
  assert.deepEqual(audit(a,b).first,[3,4]);
  assert.deepEqual(a.data,before);
  const c=combine(a,repaint(a,all,[100,120,130],1),allowed);
  assert.equal(audit(a,c).changed,1);
  assert.equal(extract(a,all).data[47],109);
  assert.throws(()=>region(a,{selection:all,protect:all}),/没有可编辑/);
});
test('transformed edit returns only to the allowed subsection',()=>{
  const a=sample(),selection=rectMask(a,[2/9,.2,6/9,.8]);
  const protect=rectMask(a,[3/9,.4,5/9,.6]);
  const m=region(a,{selection,protect});
  const b=restoreEdit(a,m,{x:2,y:1,w:4,h:3},raster(4,3));
  const qc=audit(a,b,m);
  assert.equal(qc.outside,0);assert.equal(qc.changed,10);assert.equal(qc.alpha,10);
  assert.throws(()=>audit(a,raster(5,9)),/尺寸/);
});
test('misregistration and protected pixel changes report a location',()=>{
  const a=sample(),wrong=raster(9,5,a.data.slice());
  wrong.data.copyWithin(8,4,176);
  const report=audit(a,wrong,new Uint8Array(45));
  assert.ok(report.outside>0);assert.deepEqual(report.first,[1,1]);
  assert.ok(report.diff.data[43]);assert.ok(report.alpha);
});
test('canvas expansion preserves every source pixel and enforces dimensions',()=>{
  const a=sample(),b=extend(a,2);
  for(let j=0;j<5;j++)assert.deepEqual(a.data.slice(j*36,(j+1)*36),b.data.slice(((j+2)*13+2)*4,((j+2)*13+11)*4));
  assert.throws(()=>extend(a,2048),/4096/);
});
test('native mask encoding offsets source pixels within the 4K editing grid',async()=>{
  const mask=Uint8Array.of(1,0,1,0,1,0);
  const file=await coveragePng(pack(mask),[2046,2047,3,2]);
  const raw=inflateSync(file.subarray(41,41+file.readUInt32BE(33)));
  const i=2047*4097+2047;
  assert.deepEqual([...raw.subarray(i,i+3)],[255,0,255]);
  assert.deepEqual([...raw.subarray(i+4097,i+4100)],[0,255,0]);
  await assert.rejects(coveragePng('x',[0,0,4,4]),/蒙版/);
});
test('recipe excludes secrets, instructions, paths and unknown executable fields',()=>{
  const step={op:'edit',params:{...defaults,model:'fixture',stop:false}};
  assert.deepEqual(recipe([step]),[step]);
  for(const patch of [{model:'sk-test'},{model:'c:/test'},{key:'xx'},{prompt:'private'},{tone:-1},{service:'outside'}])
    assert.throws(()=>recipe([{...step,params:{...step.params,...patch}}]));
  assert.throws(()=>recipe([{...step,op:'shell'}]));
  assert.notEqual(storeKey('one','prefs'),storeKey('two','prefs'));
  assert.notEqual(storeKey('one','prefs'),storeKey(null,'prefs'));
});
test('incorrect material channel identifies both channel and pixel',()=>{
  const rgba=new Uint8Array(64),file=encodeDDS(rgba,4,4);
  file[128+4*6+1]=13;
  assert.throws(()=>checkDDS(file,rgba,4,4,'_n'),/法线 X.*2, 1/);
});
