// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {planWork} from '../public/chromove-workbench.mjs';
import {validAction} from '../public/chromove-workbench-tools.mjs';
import {createDialog} from '../agent-dialog.mjs';
import {primitiveGlb} from '../primitive-model.mjs';
import {evaluateMesh,meshHistory} from '../hard-surface.mjs';
import {unpack} from '../mesh-glb.mjs';

test('assembly history accepts 54 + 47 parts, reopens and continues beyond 256 without truncation',async()=>{
  let bytes=await primitiveGlb('cube'),total=0;
  for(const count of [54,47,64,64,28]){
    const parts=Array.from({length:count},(_,i)=>({...part,name:'Part'+(total+i),shape:'cube'}));
    const operation={type:'buildParts',replaceStarter:!total,parts};
    ({bytes}=await evaluateMesh(bytes,{operation}));
    total+=count;
    assert.equal(meshHistory(bytes).length,total);
    assert.equal(unpack(bytes).doc.nodes.length,total);
  }
  const next=await evaluateMesh(bytes,{operation:{type:'duplicateObjects',node:256,nodes:[256],offset:[1,0,0]}});
  assert.equal(meshHistory(next.bytes).length,258);
  assert.equal(unpack(next.bytes).doc.nodes.length,258);
});
test('only the reference reviewed for a vision-capable chat can enter its turn',async()=>{
  const {createHash}=await import('node:crypto');
  const png='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVR4nO3OMQ0AIBAEsFeCKQwxnQjMQnDAQMLSoXsryXqpzX5rHCUgICAgICAgICAgICAgIPA7sAHTJVpIv2mwBwAAAABJRU5ErkJggg==';
  const digest=createHash('sha256').update(Buffer.from(png,'base64')).digest('hex');
  let input;
  const d=createDialog({turn:async(text,options)=>{input=options.image.b;return 't';},close(){}},'mock',
    {models:[{model:'mock',levels:[],vision:true},{model:'blind',levels:[],vision:false}]});
  const call=(action,more)=>d.handle({action,session:d.session,...more});
  const meta={text:'model',context:{reference:true,target:'scene',workbench:true},attachment:{digest,width:32,height:32}};
  assert.throws(()=>call('preview',{...meta,model:'blind'}));
  const {ticket}=call('preview',meta).draft;
  assert.equal(input,undefined);
  assert.throws(()=>call('send',{ticket,acceptUsage:true,png:png.slice(0,-8)}));
  const state=call('send',{ticket,acceptUsage:true,png});
  assert.equal(input.toString('base64'),png);
  assert.deepEqual(state.rounds[0].picture,[32,32]);
  assert.ok(!JSON.stringify(state).includes(png));
  d.dispose();
});
const part={name:'衣服',shape:'sphere',color:'#156aff',position:[.1,.2,.4],size:[1,.5,1.5],rotation:[0,25,0]};
test('parts replay with colors, UVs and axis conversion after a native mesh edit',async()=>{
  const input=await primitiveGlb('cube');
  const operation={type:'buildParts',replaceStarter:true,parts:[part,{...part,shape:'cube',name:'袖口'}]};
  const built=await evaluateMesh(input,{operation});
  const {doc}=unpack(built.bytes);
  assert.equal(doc.nodes.length,2);
  assert.deepEqual(doc.nodes[0].translation,[.1,.4,-.2]);
  assert.deepEqual(doc.nodes[0].scale,[.5,.75,.25]);
  assert.equal(doc.nodes[0].rotation.length,4);
  assert.equal(doc.materials[0].pbrMetallicRoughness.baseColorFactor[2],1);
  assert.ok(Number.isInteger(doc.meshes[doc.nodes[0].mesh].primitives[0].attributes.TEXCOORD_0));
  const next=await evaluateMesh(built.bytes,{operation:{type:'duplicateObjects',node:1,nodes:[1],offset:[3,0,0]}});
  assert.deepEqual(unpack(next.bytes).doc.nodes[0],doc.nodes[0]);
  assert.equal(meshHistory(next.bytes).length,3);
  await assert.rejects(evaluateMesh(built.bytes,{operation}));
});
test('reject untrusted arguments, invalid sizes, arbitrary targets and duplicate slot edits',()=>{
  for(const bad of [{node:4},{color:'rgb(3,2,1)'},{name:'C:/abc'},{position:[0,0,Infinity]},{size:[1,0,1]}])
    assert.ok(!validAction('chromove_build',{replaceStarter:false,parts:[{...part,...bad}]}));
  assert.ok(!validAction('chromove_scene',{project:'x'}));
  assert.ok(!validAction('chromove_decal',{asset:0,slots:[1,1],x:.5,y:.5,scale:.4}));
  assert.throws(()=>planWork({revision:5},{},{name:'chromove_build',args:{replaceStarter:true,parts:[part]}}));
  assert.throws(()=>planWork({paint:{layers:[{locked:true}]},source:{material:'A'}},{names:['A'],slots:{A:{}}},
    {name:'chromove_layer',args:{slot:0,layer:0,visible:false,opacity:.5}}));
});
test('turn-scoped work receipts exclude private fields, deduplicate tool calls and release on interruption',async()=>{
  const d=createDialog({turn:async()=> 't',interrupt:async()=>{},close(){}},'mock');
  const call=(action,params={})=>d.handle({action,session:d.session,...params});
  const draft=call('preview',{text:'test',context:{workbench:true,target:'scene',reference:false}}).draft;
  const {id}=call('send',{ticket:draft.ticket,acceptUsage:true}).rounds[0];
  await Promise.resolve();
  const ask=(tool,callId,args={})=>d.tool({callId,tool,arguments:args,turnId:'t'});
  assert.equal(ask('chromove_build','bad',{parts:[],replaceStarter:false}).success,false);
  const first=ask('chromove_scene','a');
  assert.equal(first,ask('chromove_scene','a'));
  const {token}=call('read').work;
  const result={area:'modeling',writesLeft:1,starter:true,editable:true,revision:0,assets:0,activeSlot:0,layers:[0],slotCount:1,objects:[[0,[0]]],objectCount:1};
  assert.throws(()=>call('receipt',{id,token,result:{...result,name:'private'}}));
  assert.throws(()=>call('receipt',{id,token:'bad',result}));
  assert.throws(()=>call('receipt',{id,token,result:{...result,writesLeft:-1}}));
  call('receipt',{id,token,result});assert.equal((await first).success,true);
  assert.throws(()=>call('receipt',{id,token,result}));
  const build=ask('chromove_build','b',{parts:[part],replaceStarter:false});
  call('interrupt',{id});
  assert.equal((await build).success,false);
  assert.equal(call('read').work,undefined);d.dispose();
});
test('an inherited collection lock blocks transforms and editable slots stay independent',()=>{
  const d={source:{material:'main',reviewSource:'model',files:{model:'sha'}},
    paint:{assets:{pic:{purpose:'image'}},sceneCollections:{collections:[{id:'a',selectable:false}],members:{cap:'a'}}}};
  const scene={names:['main','cap'],objects:[{nodeIndex:2,name:'cap'}],slots:{main:{},cap:{}},binding:{modelSha256:'sha',key:'binding'}};
  const change={name:'chromove_transform',args:{node:2,rotation:[0,0,90],pivot:[1,0,0],scale:[1,1,1],offset:[0,1,1]}};
  assert.throws(()=>planWork(d,scene,change),/不可编辑/);
  d.paint.sceneCollections.collections[0].selectable=true;
  const step=planWork(d,scene,change).body.modeling.steps[0];
  assert.deepEqual(step.targets,[{id:2}]);
  assert.deepEqual(step.matrix.slice(12).map(Math.round),[1,0,1,1]);
  const decals=planWork(d,scene,{name:'chromove_decal',args:{asset:0,slots:[1],x:.5,y:.5,scale:.6}});
  assert.deepEqual(decals.body.operations.map(o=>o.name),['cap']);
});

test('explicit opacity skips discovery, honors locks and emits timing without user content',async()=>{
  const samples=[];
  const d=createDialog({turn:async()=> 't',close(){}},'mock',{onTiming:s=>samples.push(s)});
  const call=(action,params={})=>d.handle({action,session:d.session,...params});
  const draft=call('preview',{text:'private',context:{workbench:true,target:'scene',reference:false}}).draft;
  const {id}=call('send',{ticket:draft.ticket,acceptUsage:true}).rounds[0];
  await Promise.resolve();
  const reply=d.tool({tool:'chromove_selected',arguments:{opacity:.6},callId:'change',turnId:'t'});
  const work=call('read').work;
  const doc={source:{material:'Hull'},paint:{layers:[{id:'a',opacity:1}]}};
  const scene={names:['Hull'],slots:{Hull:{}},selectedSlot:'Hull',selected:'a'};
  assert.deepEqual(planWork(doc,scene,work).body.operations,[{op:'update',id:'a',patch:{opacity:.6}}]);
  doc.paint.layers[0].locked=true;
  assert.throws(()=>planWork(doc,scene,work));
  const result={area:'material',writesLeft:1,starter:false,editable:true,revision:1,assets:0,activeSlot:0,layers:[1],slotCount:1,objects:[[0,[0]]],objectCount:1};
  call('receipt',{id,token:work.token,result});assert((await reply).success);
  d.dispose();
  assert.deepEqual(samples.map(s=>s.phase),['firstResponse','toolReceipt','turn']);
  for(const sample of samples)assert.deepEqual(Object.keys(sample),['id','phase','ms']);
});
