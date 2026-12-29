// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {assistantActions,assistantHelp,assistantRequest} from '../public/cli-assistant.mjs';
import {workbenchTools} from '../public/chromove-workbench-tools.mjs';
import {tools,advisor} from '../agent-studio.mjs';
import {createDialog} from '../agent-dialog.mjs';
import {executeApproved} from '../agent-approved.mjs';
import {assistantAction} from '../cli-assistant.mjs';

test('one schema per GUI bridge action, compact dynamic registration and optional scoped lookup',()=>{
 assert.equal(assistantActions.length,workbenchTools.length);
 assert.equal(new Set(assistantActions.map(a=>a.id)).size,workbenchTools.length);
 assert(assistantHelp('*').length>workbenchTools.length);
 for(const t of workbenchTools){
   const a=assistantActions.find(a=>a.tool===t.name);
   assert.ok(a.title&&a.gui);
   assert.deepEqual(assistantHelp(a.id).params,t.inputSchema.properties);
   assert.deepEqual(assistantHelp(t.name).required,t.inputSchema.required);
 }
 assert(Buffer.byteLength(JSON.stringify(tools))<4000);
 assert(Buffer.byteLength(advisor)<1200);
 assert(assistantHelp('图层').some(([id])=>id==='assistant.layer'));
 assert.equal(assistantRequest({action:'layer.adjust',input:'{}'}).error,'Missing: items');
 assert.equal(assistantRequest({action:'observe.composition',input:'{}'}).arguments.camera,'composition');
});

const report={area:'modeling',writesLeft:2,starter:false,editable:true,revision:3,assets:0,activeSlot:0,layers:[1],slotCount:1,objects:[[0,[0]]],objectCount:1};
const fixture=async({reviewView,workbench=true,project}={})=>{
 let seq=0,n=0;
 const d=createDialog({turn:async()=> 't'+(++n),close(){},reviewView},'mock');
 const call=(action,x={})=>d.handle({action,session:d.session,...x});
 const begin=async()=>{
   const {ticket}=call('preview',{text:'test',project,context:{...(workbench?{workbench}:{}),target:'scene',reference:false}}).draft;
   const {id}=call('send',{ticket,acceptUsage:true}).rounds.at(-1);
   await Promise.resolve();return id;
 };
 await begin();
 const tool=(name,args,x={})=>d.tool({turnId:'t'+n,tool:'chromove_'+name,arguments:args,callId:String(++seq),...x});
 const receipt=(result=report,evidence)=>{
   const {token,id}=call('read').work;
   return call('receipt',{id,token,result,evidence});
 };
 const finish=()=>d.event('turn/completed',{turn:{id:'t'+n,status:'completed'}});
 return {d,call,begin,finish,tool,receipt};
};
const change={action:'layer.opacity',input:'{"opacity":0.6}'};

test('direct actions survive messages, redact errors, reject other namespaces and respect one-use receipts',async t=>{
 const {d,call,tool,receipt,begin,finish}=await fixture();
 t.after(()=>d.dispose());
 const previous=call('read').rounds[0].id;
 assert.equal(tool('discover',{query:'layer.opacity'}).success,true);
 assert.equal(call('read').work,undefined);
 assert.equal(tool('call',change,{namespace:'external'}).success,false);
 for(const bad of [{...change,input:'{"id":"unbound","opacity":0.4}'},{...change,input:'null'},
     {...change,input:'{"__proto__":1,"opacity":0.4}'},{...change,action:'project.open'},
     {...change,action:'constructor'},{...change,approved:true},{...change,input:'[]'}]){
   assert.equal(tool('call',bad).success,false);
 }
 const input={action:'assistant.layer',input:'{"opacity":0.45,"visible":true,"slot":0,"layer":0}'};
 const direct=tool('call',input,{callId:'direct'});
 assert.equal(call('read').work.name,'chromove_layer');
 assert.equal(tool('call',input,{callId:'direct'}),direct);
 assert.equal(tool('call',change).success,false);
 receipt();assert.ok((await direct).success);
 finish();await begin();
 const next=tool('call',input);
 assert.equal(call('read',{after:previous}).rounds.length,1);
 assert.equal(call('read',{after:'stale'}).rounds.length,2);
 assert.equal(call('read').work.name,'chromove_layer');
 receipt('cancelled');assert.equal((await next).success,false);
 assert.equal(tool('call',change).success,false);
 const other=await fixture({workbench:false});t.after(()=>other.d.dispose());
 assert.equal(other.tool('call',change).success,false);
 assert.equal(other.tool('discover',{query:'*'}).success,false);
});

test('combined check consumes only an approved current code, never marks artistic judgment',async t=>{
 // Protocol fixture only. No model, no claim of actual visual comprehension.
 const {d,call,tool,receipt}=await fixture();t.after(()=>d.dispose());
 const image=async()=>{
   const p=tool('call',{action:'observe.composition',input:'{}'});
   const {visualCode}=call('read').work;
   receipt(report,'data:image/jpeg;base64,/9j/2Q==');
   const result=await p;
   assert.ok(result.success);
   assert.equal(JSON.stringify(result).includes(String(visualCode)),false);
   return visualCode;
 };
 const first=await image();
 const status=()=>call('read').rounds[0].visualStatus;
 assert.equal(status().delivery,'unconfirmed');assert.equal(status().readable,null);
 assert.equal(tool('checked_call',{...change,code:first===11111?22222:11111}).success,false);
 assert.equal(status().readable,false);
 assert.equal(tool('checked_call',{...change,code:first}).success,false);
 assert.equal(call('read').work,undefined);
 const code=await image();
 const p=tool('checked_call',{...change,code});
 assert.equal(call('read').work.name,'chromove_selected');
 assert.equal(status().delivery,'confirmed');assert.equal(status().readable,true);
 assert.equal(status().judgment,'unverified');
 receipt({...report,revision:4});
 assert.ok((await p).success);
 assert.equal(tool('checked_call',{...change,code}).success,false);
});

test('steering rejection blocks verification, including during delivery',async t=>{
 let reject;
 const {d,call,tool,receipt}=await fixture({reviewView:()=>new Promise((_,r)=>{reject=r;})});t.after(()=>d.dispose());
 const p=tool('call',{action:'observe.composition',input:'{}'});
 const {visualCode:code}=call('read').work;
 receipt(report,'data:image/jpeg;base64,/9j/2Q==');
 assert.equal(tool('checked_call',{...change,code}).success,false);
 reject(Error('offline'));assert.equal((await p).success,false);
 assert.equal(tool('checked_call',{...change,code}).success,false);
 assert.equal(call('read').rounds[0].visualStatus.delivery,'unconfirmed');
 assert.equal(call('read').work,undefined);
});

test('CLI assistant blocks private and destructive variants, honors locks and forwards the validated batch only',async()=>{
 const doc={id:'p',source:{material:'A'},revision:2,paint:{layers:[{id:'one'}],assets:{}}};
 let writes=0,allowed=true;
 const ctx={doc,project:'p',revision:2,requestId:crypto.randomUUID(),selected:{id:'one',slot:'A'},allowed:()=>allowed,
   call:async path=>{assert.equal(path,'/paint/render-objects');return {objectSlots:[],textureSlots:{A:{}}}},
   work:async body=>{writes++;assert.equal(body.operations[0].id,'one');assert.equal(body.requestId,ctx.requestId);return {revision:3};}};
 const patch={items:[{slot:0,layer:0,patch:'{"opacity":0.4}'}]};
 for(const [action,args] of [['view',{}],['element_info',{element:1000}],['elements',{query:'personal:*'}],
     ['stack',{slot:0,layer:0,anchor:0,label:'layer',operation:'remove'}]]){
   await assert.rejects(assistantAction('assistant.'+action,args,ctx),/human_review_required/);
 }
 await assert.rejects(assistantAction('assistant.selected',{opacity:.6},{...ctx,selected:null}),/selection_required/);
 await assert.rejects(assistantAction('assistant.adjust',patch,{...ctx,revision:1}),/revision_conflict/);
 allowed=false;await assert.rejects(assistantAction('assistant.adjust',patch,ctx),/permission_denied/);
 allowed=true;doc.paint.layers[0].locked=true;
 await assert.rejects(assistantAction('layer.adjust',patch,ctx));
 assert.equal(writes,0);doc.paint.layers[0].locked=false;
 assert.equal((await assistantAction('layer.adjust',patch,ctx)).revision,3);
 assert.equal(writes,1);
});

test('scoped catalog uses canonical schemas, rejects nested unreviewed commands, and never falls back on a bad target',()=>{
 for(const id of ['uv.second','surface.select','surface.unwrap','surface.project','edit.batch','layer.opacity'])
   assert.equal(assistantHelp(id).action,id);
 assert(assistantHelp('选面').some(([id])=>id==='surface.select'));
 assert(assistantHelp('展开').some(([id])=>id==='surface.unwrap'));
 assert(assistantHelp('*',{maxWrites:0}).every(([, ,mode])=>mode==='read'));
 assert.match(assistantHelp('surface.project',{maxWrites:0}).error,/Read only/);
 assert.match(assistantHelp('uv.second',{canvasOnly:true}).error,/Canvas only/);
 assert.equal(assistantRequest({action:'surface.unwrap',input:'{}'}).error,'Missing: selectionId');
 const req=(action,args,scope)=>assistantRequest({action,input:JSON.stringify(args)},scope);
 for(const id of [false,null,'',1])assert(req('layer.opacity',{id,opacity:.4}).error);
 assert.equal(req('layer.opacity',{id:'bad-id',opacity:.8}).tool,'chromove_registered');
 assert.equal(req('layer.opacity',{opacity:.8}).tool,'chromove_selected');
 for(const action of ['export.backup','asset.import','permission.lock','project.open','history.undo','edit.sequence','uv.second'])
   assert(req('edit.sequence',{steps:[{action}]}).error);
 assert(req('edit.batch',{steps:[{action:'layer.fill',args:{revision:3}}]}).error);
 assert(req('edit.sequence',{steps:[{action:'layer.fill'},{action:'layer.fill'}]},{maxWrites:1}).error);
 assert(req('edit.batch',{steps:[{action:'layer.fill',as:'band'},{action:'layer.opacity',args:{id:'$band',opacity:.4}}]}).arguments);
});

test('server-issued tickets bind work and project, reject fake success and expire on disposal',async t=>{
 const {d,call,tool,receipt}=await fixture({project:'test'});t.after(()=>d.dispose());
 const p=tool('call',{action:'layer.opacity',input:'{"id":"a","opacity":0.3}'});
 const w=call('read').work;
 assert.equal(w.name,'chromove_registered');
 assert.equal(w.args.input.id,'a');
 assert.equal(tool('registered',w.args).success,false);
 await assert.rejects(executeApproved('other',{token:w.token,revision:1},{}),/inactive_approval/);
 assert.throws(()=>receipt('confirmed'));
 receipt('cancelled');assert.equal((await p).success,false);
 await assert.rejects(executeApproved('test',{token:w.token,revision:1},{}),/inactive_approval/);
 const b=await fixture({project:'test'});
 const p2=b.tool('call',{action:'uv.second',input:'{}'});
 const {token}=b.call('read').work;b.d.dispose();
 assert.equal((await p2).success,false);
 await assert.rejects(executeApproved('test',{token,revision:1},{}),/inactive_approval/);
});

test('private canvas sessions and optional rounds cannot inject evidence or bypass review through a sequence',()=>{
 const request=(action,body)=>assistantRequest({action,input:JSON.stringify(body)});
 for(const id of ['studio.select','studio.selection','studio.copy','studio.cut','studio.paste','studio.transform','studio.sample','studio.mask','studio.resize','studio.crop','studio.clear','design.round','design.status','design.targets','design.tile','design.styles','design.theme','design.repeat'])
   assert.equal(assistantHelp(id).action,id);
 assert(assistantHelp('studio.viewport').error);
 assert(!('evidence' in assistantHelp('design.round').params));
 assert(request('studio.select',{session:'fake'}).error);
 assert(request('design.round',{action:'takeover'}).error);
 assert(request('design.round',{action:'keep',roundId:'round',evidence:{}}).error);
 assert.equal(request('design.round',{action:'begin'}).error,'Missing: goal, edits');
 assert(request('edit.sequence',{steps:[{action:'studio.clear',args:{}}]}).error);
 assert(request('edit.sequence',{steps:[{action:'design.round',args:{action:'start',goal:'test'}}]}).error);
});
