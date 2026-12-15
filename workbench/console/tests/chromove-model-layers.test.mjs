// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {viewKey,planView} from '../chromove-model-layers.mjs';
import {viewFor,defaults,reconcileViews,validateViews,viewSettings} from '../public/chromove-model-layers.mjs';
import {imageDocumentOperation} from '../public/image-documents.mjs';

const sample=()=>({source:{format:'glb',material:'表面',files:{model:'abc'},reviewSource:'model'},
  paint:{workingColorSpace:'srgb',layers:[{id:'coat',name:'涂装',values:{color:'#ff9900'}}],
    assets:{},imageDocuments:{}}});
const key=(doc,settings=defaults)=>viewKey(doc,settings,()=>1);
test('排版、改标题和参考层不影响机位，镜头、模型与涂装修改按需失效',()=>{
  const doc=sample(),initial=key(doc);
  doc.paint.imageDocuments.poster={name:'显示',layers:[{id:'title',x:.2}]};
  doc.paint.layers.push({reference:true});
  assert.equal(key(doc),initial);
  const white={...defaults,finish:'clay'},plain=key(doc,white);
  doc.paint.layers[0].values.color='#000099';
  assert.notEqual(key(doc),initial);assert.equal(key(doc,white),plain);
  assert.notEqual(key(doc,{...white,lens:24}),plain);
  doc.source.files.model='def';assert.notEqual(key(doc,white),plain);
  for(const input of [{lens:0},{pitch:91},{light:Infinity},{size:8192},{finish:'x'},{extra:'unsafe'}])
    assert.throws(()=>viewSettings(input));
});
test('图层独立开关，锁定阻止替换，删除主体解除绑定',()=>{
  const doc=sample(),paint=doc.paint,a='a'.repeat(64),b='b'.repeat(64),c='c'.repeat(64);
  for(const id of [a,b,c])paint.assets[id]={width:1024,height:1024};
  const input={settings:{...defaults,transparent:false},key:key(doc)};
  const {ops,result}=planView(doc,input,a,b,c);
  for(const op of ops)imageDocumentOperation(paint,op);
  paint.modelViews=[result];validateViews(paint);
  const {documentId,layerId}=result,layers=paint.imageDocuments[documentId].layers;
  assert.equal(viewFor(paint,documentId,result.shadowId),result);
  const layer=layers.find(l=>l.id===layerId);
  layer.locked=true;
  assert.throws(()=>planView(doc,result,a,b,c),/解锁/);
  delete layer.locked;
  const refresh=planView(doc,{...result,settings:{...defaults,shadow:false}},c,null,null);
  for(const op of refresh.ops)imageDocumentOperation(paint,op);
  paint.modelViews=[refresh.result];reconcileViews(paint);validateViews(paint);
  assert.equal(paint.modelViews[0].asset,c);
  imageDocumentOperation(paint,{op:'image',action:'removeLayer',documentId,layerId});
  reconcileViews(paint);assert.equal(paint.modelViews,undefined);
});
