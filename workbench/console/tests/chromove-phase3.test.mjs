// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {classifyRequest} from '../public/chromove-composer.mjs';
import {activityJournal} from '../chromove-activity.mjs';
import {layerNames,layerInstruction,buildRow,composite,inspectRedraw} from '../public/chromove-semantic.mjs';
import {raster} from '../public/chromove-design-pixels.mjs';

test('composer distinguishes discussion, local actions, analysis, image operations and split',()=>{
  for(const [text,attached,expected] of [
    ['请解释如何生成海报',false,'text'],['写一份改图提示词',true,'vision'],
    ['帮我绘制一张海报',false,'generate'],['生成一张贴图',true,'edit'],['制作海报',false,'poster'],['设计贴花再拍一张海报',false,'art-poster'],
    ['先分析这张图，再把紫色改成蓝色',true,'edit'],['这张有什么问题',true,'vision'],
    ['请拆分图层',false,'layers'],['去除纯色背景',false,'cutout'],['右移 5%',false,'local']
  ])assert.equal(classifyRequest(text,attached),expected,text);
});

test('project journal persists bounded receipts and excludes prompts and raw image data',t=>{
  const dir=mkdtempSync(path.join(tmpdir(),'chromove-timeline-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const first=activityJournal(dir,()=>{});
  assert.throws(()=>first.get('../elsewhere'));
  for(let i=0;i<68;i++)first.record('demo',{revision:i,source:'外部 Agent',label:'调整图层',prompt:'secret',data:'private'});
  first.control('demo',68,true);
  const second=activityJournal(dir,()=>{});
  const {rows}=second.get('demo');
  assert.equal(second.held('demo'),true);
  assert.equal(second.held('another'),false);
  assert.equal(rows.length,64);
  assert.equal(rows[0].revision,5);
  assert.equal(new Set(rows.map(r=>r.id)).size,64);
  assert.doesNotMatch(JSON.stringify(rows),/secret|private/);
});

test('semantic layer requests use an ordered foreground list with an inferred base',()=>{
  const names=layerNames('底纹、 人物，字标');
  assert.deepEqual(names,['补全底图','底纹','人物','字标']);
  assert.throws(()=>layerNames('人物、人物'));
  assert.throws(()=>layerNames(''));
  assert.match(layerInstruction(names,0,''),/重绘所有被遮挡区域/);
  assert.match(layerInstruction(names,2,'保留发丝'),/「人物」.*Alpha/);
});
test('protected pixels stay on the original base and cannot leak into a foreground',()=>{
  const image=a=>raster(3,1,new Uint8ClampedArray(a));
  const anchor=image([0,20,60,255,20,30,40,255,0,0,0,0]);
  const allowed=Uint8Array.of(0,1,1);
  const base=buildRow(anchor,image([55,0,0,255,55,0,0,255,255,0,0,255]),'底',0,allowed);
  const front=buildRow(anchor,image([40,20,30,255,20,30,40,255,0,0,0,0]),'纹',1,allowed);
  assert.deepEqual([...front.mask],[0,1,0]);
  assert.equal(inspectRedraw(anchor,[base,front]).qc.changed,0);
});

test('RGBA overlapping pixels are composited in painter order, including soft edges',()=>{
  const image=a=>raster(2,1,new Uint8ClampedArray(a));
  const base=image([255,0,0,255,0,0,0,0]),overlay=image([0,0,255,128,0,0,0,0]);
  const anchor=image([127,0,128,255,0,0,0,0]);
  const rows=[buildRow(anchor,base,'底',0),buildRow(anchor,overlay,'前景',1)];
  const {qc}=inspectRedraw(anchor,rows);
  assert.equal(qc.changed,0);
  rows[1].visible=false;
  assert.deepEqual(composite(rows),base);
  assert.deepEqual(composite(rows,true),anchor);
  assert.equal(inspectRedraw(base,rows).qc.changed,1);
  assert.throws(()=>buildRow(anchor,raster(1,1),'错幅',1));
  assert.throws(()=>buildRow(anchor,raster(2,1),'空',1));
  assert.throws(()=>buildRow(anchor,image([0,0,0,255,0,0,0,255]),'不透明',1));
});
