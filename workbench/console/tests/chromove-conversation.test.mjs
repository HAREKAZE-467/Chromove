// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {setTimeout as pause} from 'node:timers/promises';
import {openCodex} from '../agent-codex.mjs';
import {createAgentManager} from '../agent-connections.mjs';
import {createDialog} from '../agent-dialog.mjs';
import {visualTurn} from '../agent-visual.mjs';
import {destination,currentTarget} from '../public/chromove-agent-candidates.mjs';

const context={target:'region',reference:false};
const pattern={style:'grid',background:'#112233',foreground:'#ffffff',count:12,angle:25,quietRight:.1};
const text='帮我制作一个贴图';
function chat(){
  const pipe={async turn(){return 't';},async interrupt(){},close(){}};
  const d=createDialog(pipe,'demo');
  const call=(action,q)=>d.handle({session:d.session,action,...q});
  async function submit(){
    const {ticket}=call('preview',{text,context}).draft;
    const {rounds}=call('send',{ticket,acceptUsage:true});
    await pause(1);
    return rounds[0].id;
  }
  const tool=(callId,args=pattern,extra={})=>d.tool({turnId:'t',callId,tool:'chromove_pattern',arguments:args,...extra});
  return {call,submit,tool,d};
}
test('candidate is bound to the reviewed context and terminal turn; model cannot select files or locations',async()=>{
  const {call,submit,tool,d}=chat();
  assert.throws(()=>call('preview',{text,context:{...context,path:'/tmp/foo'}}),/invalid_request/);
  assert.equal(tool('not-started').success,false);
  await submit();
  assert.equal(tool('foreign',pattern,{turnId:'other'}).success,false);
  assert.equal(tool('extra',{...pattern,path:'no'}).success,false);
  assert.equal(tool('huge',{...pattern,count:1e8}).success,false);
  assert.equal(tool('mistake',{}, {tool:'run_shell'}).success,false);
  assert.equal(tool('ref',{operation:'edit',prompt:'调整'}, {tool:'chromove_image'}).success,false);
  assert.equal(tool('stage').success,true);
  assert.equal(tool('stage').success,true);
  assert.equal(tool('another').success,false);
  assert.equal(call('read').rounds[0].proposal,undefined);
  d.event('turn/completed',{turn:{id:'t',status:'completed'}});
  assert.deepEqual(call('read').rounds[0].proposal,{kind:'pattern',...pattern});
  assert.equal(tool('late').success,false);
  d.dispose();
});
test('stop discards staged candidates even on late successful completion',async()=>{
  const {call,submit,tool,d}=chat();
  const id=await submit();
  assert.equal(tool('edit',{operation:'generate',prompt:'做一张图'},{tool:'chromove_image'}).success,true);
  call('interrupt',{id});
  assert.equal(tool('late').success,false);
  d.event('turn/completed',{turn:{id:'t',status:'completed'}});
  const row=call('read').rounds[0];
  assert.equal(row.status,'unknown');assert.equal(row.proposal,undefined);d.dispose();
});
test('bridge permits only scoped tool RPC; disables inherited MCP and verifies again',async()=>{
  const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:new PassThrough(),exitCode:0});
  const requests=[],emit=data=>child.stdout.write(JSON.stringify(data)+'\n');
  let n=0,calls=0,persistent=false;
  child.stdin.on('data',line=>{
    const q=JSON.parse(line);requests.push(q);
    if(q.method==='turn/steer')emit({id:q.id,result:{turnId:q.params.expectedTurnId}});
    if(q.method==='thread/start')emit({id:q.id,result:{thread:{id:'t'+(++n),ephemeral:true},
      modelProvider:'openai',approvalPolicy:'never',sandbox:{type:'readOnly'}}});
    if(q.method==='config/read')emit({id:q.id,result:{config:{mcp_servers:{configured:{url:'https://example.invalid'}}}}});
    if(q.method==='mcpServerStatus/list')emit({id:q.id,result:{data:[{name:'configured',runtimeStatus:n===1?'connected':'disabled'},{name:'dummy',runtimeStatus:n===1||persistent?'connected':'disabled'}]}});
  });
  const bridge=openCodex('mock','empty',{launch:()=>child,onTool:()=>{calls++;return {success:true,contentItems:[]};}});
  await bridge.start();await bridge.verifyIsolation();
  const [first,second]=requests.filter(q=>q.method==='thread/start');
  assert.equal(first.params.config.features.image_generation,false);
  assert.deepEqual(first.params.dynamicTools.map(t=>t.name).sort(),[
    'asset','brush','build','component','context','copy_layer','decal','deliver','edit_mesh','gap','geometry','image','index','layer','loft',
    'mesh','paint','pattern','photo','plan','poster','project','save_plan','scene','stack','transform','uv','view','view_check'].map(k=>'chromove_'+k));
  await bridge.reviewView('turn-1','data:image/jpeg;base64,/9j/2Q==');
  const view=requests.at(-1);
  assert.equal(view.method,'turn/steer');assert.equal(view.params.threadId,'t2');
  assert.equal(view.params.expectedTurnId,'turn-1');assert.equal(view.params.input[1].type,'image');
  await assert.rejects(bridge.reviewView('turn-1','https://example.invalid'));
  assert.deepEqual(second.params.config.mcp_servers,{configured:{enabled:false},dummy:{enabled:false,command:'chromove-disabled'}});
  for(const threadId of ['t1','t2'])emit({id:'x',method:'item/tool/call',params:{threadId}});
  assert.equal(calls,1);
  emit({id:'approve',method:'item/commandExecution/requestApproval',params:{threadId:'t2'}});
  assert.equal(requests.at(-1).error.code,-32601);
  persistent=true;
  await assert.rejects(bridge.verifyIsolation(),/external_tools/);bridge.close();
});
test('timeouts apply while idle but not during a running conversation',async t=>{
  const owner=crypto.randomUUID();
  const manager=createAgentManager('.',{env:{CHROMOVE_CODEX_BIN:process.execPath},lifetime:80,
    connect:()=>({initialize:async()=>({login:'chatgpt'}),start:async()=>({model:'mock'}),turn:async()=>'t',close(){}})});
  t.after(()=>manager.dispose());
  const [{session}]=await manager.handle({owner,action:'connect'});
  const {ticket}=manager.dialog({owner,session,action:'preview',text,context}).draft;
  manager.dialog({owner,session,action:'send',ticket,acceptUsage:true});
  await pause(180);
  assert.equal((await manager.handle({owner,action:'status'}))[0].session,session);
});
test('inline PNG in turn.items, opaque reference, quota and missing data are distinguished without resends',async()=>{
  let calls=0;
  function visual(value){
    const open=(_f,_c,{onEvent})=>({initialize:async()=>({login:'chatgpt'}),start:async()=>{},close(){},
      async turn(){
        calls++;
        onEvent('turn/completed',{turn:{id:'t',status:'completed',items:[{type:'imageGeneration',status:'completed',...value}]}});
        return 't';
      }});
    return visualTurn(open,{}, {kind:'generate',prompt:'example'},new AbortController().signal);
  }
  assert.deepEqual(await visual({result:'data:image/png;base64,aGVsbG8='}),{data:'aGVsbG8='});
  await assert.rejects(visual({fileId:'opaque',savedPath:'arbitrary.png'}),/image_reference_only/);
  await assert.rejects(visual({failure:{type:'usageLimitExceeded'}}),/rate_limit/);
  await assert.rejects(visual({}),/image_missing/);assert.equal(calls,4);
});
test('target binds project, revision, selection, image and active texture slot locally',()=>{
  const layer={id:'d',image:'original'};
  const doc={id:'p',revision:1,paint:{assets:{},layers:[layer]}};
  const hooks={read:()=>doc,layer:()=>layer.id};
  const goal=destination(hooks,layer,null,null);
  assert.deepEqual(goal.context,{target:'decal',reference:true});
  assert.equal(currentTarget(hooks,goal),true);
  layer.image='other';assert.equal(currentTarget(hooks,goal),false);
  layer.image='original';doc.textureSetName='secondary';assert.equal(currentTarget(hooks,goal),false);
  hooks.selection=()=>[.2,.3,.6,.7];
  const region=destination(hooks,layer,null,null);
  assert.equal(region.decal,null);
  doc.revision++;assert.equal(currentTarget(hooks,region),false);
  doc.revision--;hooks.selection=()=>null;assert.equal(currentTarget(hooks,region),false);
});
test('turn/start and scoped tool requests in one stdio read wait for the authoritative id',async()=>{
  const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:new PassThrough(),exitCode:0});
  const lines=[],frame=(...data)=>child.stdout.write(data.map(d=>JSON.stringify(d)).join('\n')+'\n');
  child.stdin.on('data',line=>lines.push(JSON.parse(line)));
  const pipe=openCodex('mock','empty',{launch:()=>child,onTool:q=>d.tool(q)});
  const d=createDialog(pipe,'demo');
  try{
    const started=pipe.start();
    frame({id:1,result:{thread:{id:'a',ephemeral:true},modelProvider:'openai',approvalPolicy:'never',sandbox:{type:'readOnly'}}});
    await started;
    const call=(action,q)=>d.handle({session:d.session,action,...q});
    const {ticket}=call('preview',{text,context}).draft;
    call('send',{ticket,acceptUsage:true});
    const invoke=(turnId,id)=>({id,method:'item/tool/call',
      params:{threadId:'a',callId:id,turnId,tool:'chromove_pattern',arguments:pattern}});
    frame({id:2,result:{turn:{id:'accepted'}}},invoke('wrong','x'),invoke('accepted','y'));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(lines.find(l=>l.id==='x').result.success,false);
    assert.equal(lines.find(l=>l.id==='y').result.success,true);
    d.event('turn/completed',{turn:{id:'accepted',status:'completed'}});
    assert.deepEqual(call('read').rounds[0].proposal,{kind:'pattern',...pattern});
  }finally{d.dispose();pipe.close();}
});
