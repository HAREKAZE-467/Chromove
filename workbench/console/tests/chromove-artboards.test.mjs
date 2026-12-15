// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {planFiles,safeStem} from '../public/chromove-export-plan.mjs';
import {checkedArchive,verifyArchive} from '../public/chromove-wt-archive.mjs';
import {boardPlan} from '../chromove-artboards.mjs';
import {formats,templates,layout} from '../public/chromove-board-layout.mjs';
const options={source:'s',second:'s',formats:['wide','square','tall'],independent:false,template:'poster',
  background:'#123456',accent:'#d49950',title:'标题',subtitle:'说明',alignment:'left',fit:'contain',transparent:false};
test('board admission checks sources, dimensions, duplicates and copy budget',()=>{
  const paint={imageDocuments:{s:{layers:[]}}};
  assert.equal(boardPlan(paint,options).boards.length,3);
  for(const patch of [{source:'__proto__'},{formats:['wide','wide']},{formats:['abc']},{template:'x'},{title:' '}])
    assert.throws(()=>boardPlan(paint,{...options,...patch}));
  for(let i=0;i<12;i++)paint.imageDocuments[i]={layers:[]};
  assert.throws(()=>boardPlan(paint,{...options,independent:true}),/超过/);
  assert.equal(Object.keys(paint.imageDocuments).length,13);
});
test('all clip frames precede their editable subjects and all captions remain in frame',()=>{
  for(const template in templates)for(const format in formats){
    const items=layout({...options,template,fit:'cover'},format);
    for(const [i,item] of items.entries()){
      if(item.clip)assert.ok(items[i-1].fill);
      if(item.key)assert.ok(item.x>=0&&item.x<=1&&item.y>0&&item.y<1);
    }
    assert.equal(items.filter(l=>l.key).length,3);
  }
});
test('Windows-safe collision handling includes Unicode, case and reserved names',()=>{
  const files=planFiles({task:'boards',sources:['A','a','a_2','A','图/案','图:案','con'].map(name=>({name}))});
  assert.equal(new Set(files.map(f=>f.name.toLowerCase())).size,files.length);
  assert.equal(files[5].name,'图_案_2.png');
  assert.equal(safeStem('con.txt'),'_con.txt');
  assert.equal(safeStem('../a:b. '),'.._a_b');
});
test('a partial or corrupt archive is never accepted',async()=>{
  const zip=checkedArchive(['海报.png','附表.json']);
  await zip.add('海报.png',new Uint8Array([1,2,3]));
  await assert.rejects(zip.finish(),/未写完/);
  await zip.add('附表.json',new Uint8Array([4,5,6]));
  const file=await zip.finish();
  await assert.rejects(verifyArchive(file.slice(0,-1),['海报.png','附表.json']));
});