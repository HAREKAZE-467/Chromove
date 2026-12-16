// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {createDialog} from '../agent-dialog.mjs';
import {validAction} from '../public/chromove-workbench-tools.mjs';
import {shadingOnly} from '../public/chromove-workbench.mjs';
import {primitiveGlb} from '../primitive-model.mjs';
import {evaluateMesh,meshHistory} from '../hard-surface.mjs';
import {unpack} from '../mesh-glb.mjs';

test('only shading can be adopted without a new authorization',()=>{
 const a={id:'x',revision:4,source:{material:'s'},paint:{layers:[]}};
 const b={...a,revision:5,paint:{...a.paint,objectShading:{0:{mode:'auto',angle:30}}}};
 assert.ok(shadingOnly(a,b));
 for(const v of [{revision:6},{id:'other'},{source:{material:'w'}},{paint:{...b.paint,layers:[1]}}])
  assert.ok(!shadingOnly(a,{...b,...v}));
});
test('failed non-write requires reinspection, no call count cutoff, unread image never verified',async()=>{
 const d=createDialog({turn:async()=> 't',close(){}},'mock');
 try{
 const call=(action,p={})=>d.handle({action,session:d.session,...p});
 const {ticket}=call('preview',{text:'test',context:{workbench:true,target:'scene',reference:false}}).draft;
 const {id}=call('send',{ticket,acceptUsage:true}).rounds[0];
 await Promise.resolve();
 let i=0;
 const ask=(tool,args={})=>d.tool({turnId:'t',tool:'chromove_'+tool,arguments:args,callId:String(++i)});
 const report={area:'modeling',writesLeft:129,starter:true,editable:true,revision:0,assets:0,activeSlot:0,layers:[0],slotCount:1,objects:[[0,[0]]],objectCount:1};
 const respond=(result=report,evidence)=>call('receipt',{id,token:call('read').work.token,result,evidence});
 for(let n=0;n<82;n++){const p=ask('scene');respond();assert.ok((await p).success);}
 const a={camera:'turnaround',yaw:0,pitch:0,distance:5,rig:'soft',intensity:1};
 const p=ask('view',a);respond('revise');assert.equal((await p).success,false);
 assert.equal(ask('view',a).success,false);
 const re=ask('scene');respond();await re;
 const img=ask('view',a);respond(report,'data:image/jpeg;base64,/9j/2Q==');await img;
 assert.equal(ask('view_check',{code:0}).success,false);
 assert.equal(call('read').rounds[0].modelReview.currentSheet,false);
 const reject=ask('scene');respond('cancelled');await reject;
 assert.equal(ask('scene').success,false);
 }finally{d.dispose();}
});
test('high resolution lofts retain per-part resolution and old defaults',async()=>{
 const p={name:'curve',position:[0,0,0],color:'#234567',twist:0,sections:Array.from({length:66},(_,i)=>({center:[0,0,i*.02],radii:[.05,.04]}))};
 const parts=[p,{...p,segments:36,subdivisions:8}];
 const spec={replaceStarter:true,parts};
 assert.ok(validAction('chromove_loft',spec));
 assert.ok(validAction('chromove_loft',{...spec,parts:Array(14).fill(p)}));
 const bytes=(await evaluateMesh(await primitiveGlb('cube'),{operation:{type:'buildLofts',...spec}})).bytes;
 const {doc}=unpack(bytes);
 const count=i=>doc.accessors[doc.meshes[doc.nodes[i].mesh].primitives[0].indices].count;
 assert.ok(count(1)>count(0));
 assert.equal(meshHistory(bytes)[1].design.subdivisions,8);
 assert.ok(!validAction('chromove_loft',{...spec,parts:[{...p,segments:-1}]}));
});
