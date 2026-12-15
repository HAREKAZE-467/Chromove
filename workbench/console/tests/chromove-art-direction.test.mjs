// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {ballot,directionPrompt,posterPrompt} from '../public/chromove-art-direction.mjs';
import {classifyRequest} from '../public/chromove-composer.mjs';
import {boardPlan} from '../chromove-artboards.mjs';

test('poster handoff can follow design without overriding a photo-only request',()=>{
  assert.equal(classifyRequest('设计贴花再拍一张海报'),'art-poster');
  assert.equal(classifyRequest('制作一张海报'),'poster');
});
test('direction and poster references are distinct and constrained',()=>{
  assert.throws(()=>directionPrompt(' ','space',false));
  assert.throws(()=>directionPrompt('a','constructor',true));
  assert.match(directionPrompt('海浪','space',true),/右半幅仅作风格参考/);
  assert.doesNotMatch(directionPrompt('海浪','rhythm',false),/右半幅/);
  assert.match(posterPrompt('雾蓝'),/移除前景/);
});
const entries=[{name:'A0',technical:'high'},{name:'A1',technical:'low'}];
const ratings=[[1,2,3,4,5],[5,5,5,5,5]];
test('blind review maps the author choice to the original despite order and scores',()=>{
  const record=ballot('design',entries,[1,0],0,ratings);
  assert.equal(record.choice,1);
  assert.equal(record.selected,'A');
  assert.equal(record.options[0].source,'A1');
  assert.deepEqual(record.options[0].ratings,ratings[0]);
});
test('missing votes, invalid scores and duplicate slots cannot be saved',()=>{
  const vote=(choice,scores,order=[0,1])=>ballot('poster',entries,order,choice,scores);
  assert.throws(()=>vote(-1,ratings));
  assert.throws(()=>vote(0,ratings,[1,1]));
  for(const v of [0,6,NaN,1.5,'3'])assert.throws(()=>vote(0,[ratings[0],[1,2,3,4,v]]));
});
test('background creation requires the matching transparent view and full poster framing',()=>{
  const paint={imageDocuments:{photo:{layers:[]}},modelViews:[{documentId:'photo',settings:{transparent:true}}]};
  const options={source:'photo',second:'photo',template:'poster',formats:['square'],fit:'contain',alignment:'center',
    independent:false,transparent:false,title:'Tide',subtitle:'Sea',background:'#334455',accent:'#ffaabb',artwork:'scene'};
  assert.doesNotThrow(()=>boardPlan(paint,options));
  for(const change of [{template:'card'},{fit:'cover'},{transparent:true},{artwork:{}}])
    assert.throws(()=>boardPlan(paint,{...options,...change}),/透明主图/);
  for(const view of [{documentId:'photo',settings:{transparent:false}},{documentId:'another',settings:{transparent:true}}])
    assert.throws(()=>boardPlan({...paint,modelViews:[view]},options),/透明主图/);
});
