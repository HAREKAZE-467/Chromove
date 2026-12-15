// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {changeMeta,extendSelection,orderImages,readMeta,writeMeta} from '../public/chromove-library-tools.mjs';

const original={alias:'花瓣',favorite:true,category:'纹样',tags:['WING','夏季']};
const apply=(mode,tags,changes={})=>changeMeta(original,{mode,tags,category:'',...changes});

test('personal metadata round trips through the shared category tag',()=>{
  const saved=writeMeta(original);
  assert.deepEqual(saved.tags,['分类：纹样','WING','夏季']);
  assert.deepEqual(readMeta(saved),original);
  assert.equal(writeMeta({}).name,undefined);
});
test('batch tag operations preserve independent names and categories',()=>{
  assert.deepEqual(apply('append',' ＷＩＮＧ、冬季；冬季'),{...original,tags:['WING','夏季','冬季']});
  assert.deepEqual(apply('remove','wing'),{...original,tags:['夏季']});
  assert.deepEqual(apply('replace','', {clear:true}),{...original,tags:[],category:''});
  assert.deepEqual(apply('replace','樱花',{category:'装饰'}),{...original,tags:['樱花'],category:'装饰'});
});
test('single edits clear an alias, and invalid bulk inputs leave originals intact',()=>{
  assert.deepEqual(apply('append','',{single:true,alias:' '}),{category:'',tags:[],alias:'',favorite:true});
  assert.throws(()=>apply('append','分类：测试'));
  assert.throws(()=>apply('append','',{category:'两个，类别'}));
  assert.throws(()=>apply('replace',Array.from({length:12},(_,i)=>i).join(',')));
  assert.deepEqual(original.tags,['WING','夏季']);
});
test('range and toggle selection use visible order only',()=>{
  const ids=['a','d','b','c'],chosen=new Set(['c']);
  assert.equal(extendSelection(ids,chosen,'d','c',true),'c');
  assert.deepEqual([...chosen].sort(),['b','c','d']);
  assert.equal(extendSelection(ids,chosen,'b','c',false),'b');
  assert.deepEqual([...chosen],['c','d']);
  assert.equal(extendSelection(ids,chosen,'hidden','d',true),'d');
  assert.equal(chosen.size,2);
});
test('ordering by name, size or favorites does not mutate default order',()=>{
  const items=[{name:'A10',pixels:12},{name:'A2',pixels:10},{name:'B',pixels:2,favorite:true}];
  const names=sort=>orderImages(items,sort,x=>x).map(x=>x.name);
  assert.deepEqual(names('name'),['A2','A10','B']);
  assert.deepEqual(names('stars'),['B','A2','A10']);
  assert.deepEqual(names('size'),['A10','A2','B']);
  assert.deepEqual(names('default'),['A10','A2','B']);
});
