// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {createDialog} from '../agent-dialog.mjs';
import {createAgentManager} from '../agent-connections.mjs';
import {createTestRun} from './test-run-directory.mjs';

function fixture({deadline,turn}={}){
  const sent=[],stops=[];
  let clock=0,closed=false;
  const d=createDialog({
    turn(text){sent.push(text);return turn?turn(text):'t'+sent.length;},
    interrupt(id){stops.push(id);},close(){closed=true;}
  },'example',{now:()=>clock,deadline});
  const ask=(action='read',extra={})=>d.handle({action,session:d.session,...extra});
  const preview=text=>ask('preview',{text}).draft.ticket;
  const approve=ticket=>ask('send',{ticket,acceptUsage:true});
  const delta=(turnId,delta)=>d.event('item/agentMessage/delta',{turnId,itemId:'a',delta});
  const finish=(id,status='completed')=>d.event('turn/completed',{turn:{id,status}});
  return {ask,preview,approve,delta,finish,sent,stops,d,expire(){clock+=60001;},closed:()=>closed};
}
test('one-use preview is bound to exact text, approval, expiry and session',()=>{
  const f=fixture();
  const ticket=f.preview('说明缩放');
  assert.throws(()=>f.ask('send',{ticket,acceptUsage:false}),/usage_required/);
  assert.throws(()=>f.ask('send',{ticket,acceptUsage:true,text:'different'}),/invalid_request/);
  assert.throws(()=>f.ask('send',{ticket,acceptUsage:true,session:'different'}),/session_changed/);
  f.ask('reject',{ticket});
  assert.throws(()=>f.approve(ticket),/review_expired/);
  const expired=f.preview('q');f.expire();
  assert.throws(()=>f.approve(expired),/review_expired/);
  assert.deepEqual(f.sent,[]);
  const valid=f.preview('new');f.approve(valid);
  assert.throws(()=>f.approve(valid),/dialog_busy/);
  assert.deepEqual(f.sent,['new']);f.d.dispose();
});
test('rejects paths, secrets, hidden direction and oversized text before preview',()=>{
  const f=fixture();
  for(const text of ['C:\\work\\image.png','/home/demo/a','Bearer 0123456789','密钥：abcd','abc\u202Edef','x'.repeat(2049)])
    assert.throws(()=>f.preview(text),/sensitive_text|invalid_text/);
  assert.equal(f.ask().draft,null);
});
test('early events buffered, final replaces deltas, token counts are per-turn, no reasoning or raw errors',async()=>{
  const f=fixture();f.approve(f.preview('一'));
  f.delta('wrong','other');f.delta('t1','hello');
  await wait(0);
  assert.equal(f.ask().rounds[0].reply,'hello');
  f.d.event('item/reasoning/textDelta',{turnId:'t1',delta:'hidden'});
  f.d.event('item/completed',{turnId:'t1',item:{id:'a',type:'agentMessage',text:'final'}});
  f.d.event('thread/tokenUsage/updated',{turnId:'t1',tokenUsage:{last:{inputTokens:13,outputTokens:2,extra:'hidden'}}});
  f.finish('t1');
  const first=f.ask().rounds[0];
  assert.ok(Number.isFinite(first.startedAt)&&first.elapsedMs>=0);
  assert.equal(first.reply,'final');
  assert.deepEqual(first.tokens,{input:13,output:2});
  first.reply='edited';
  f.approve(f.preview('二'));f.delta('t1','hidden');f.finish('t1');
  await wait(0);
  f.d.event('turn/completed',{turn:{id:'t2',status:'failed',error:'hidden'}});
  assert.ok(!JSON.stringify(f.ask()).includes('hidden'));
  assert.equal(f.ask().rounds[0].reply,'final');
  assert.equal(f.ask().blocked,true);
});
test('stop before turn id, duplicate stop and late output never trigger a retry',async()=>{
  let ready;
  const f=fixture({turn:()=>new Promise(resolve=>{ready=resolve;})});
  const {id}=f.approve(f.preview('test')).rounds[0];
  assert.throws(()=>f.ask('interrupt',{id:'other'}),/turn_changed/);
  f.ask('interrupt',{id});f.ask('interrupt',{id});
  ready('t1');await wait(0);
  assert.deepEqual(f.stops,['t1']);
  f.delta('t1','ignored');f.finish('t1','interrupted');f.delta('t1','ignored');
  assert.equal(f.ask().rounds[0].status,'interrupted');
  assert.equal(f.ask().rounds[0].reply,'');
  assert.deepEqual(f.sent,['test']);
});
test('deadline and overlong answer close the pipe, never repeat the turn',async()=>{
  for(const flood of [true,false]){
    const f=fixture({deadline:30});f.approve(f.preview('q'));
    if(flood)f.delta('t1','x'.repeat(16385));
    await wait(70);
    assert.equal(f.closed(),true);
    assert.equal(f.ask().rounds[0].status,'unknown');
    assert.equal(f.sent.length,1);
  }
});
test('another owner cannot read reviews, and reconnect drops pending authorization',async()=>{
  await using box=await createTestRun('dialog-');
  const owner=crypto.randomUUID();
  const m=createAgentManager(box.path,{env:{CHROMOVE_CODEX_BIN:process.execPath},connect:()=>({
    initialize:async()=>({login:'chatgpt'}),start:async()=>({model:'test'}),close(){}
  })});
  const [{session}]=await m.handle({owner,action:'connect'});
  const q={session,owner,action:'read'};
  const {ticket}=m.dialog({...q,action:'preview',text:'private'}).draft;
  assert.throws(()=>m.dialog({...q,owner:crypto.randomUUID()}),/session_changed/);
  assert.ok(!JSON.stringify(await m.handle({owner,action:'status'})).includes('private'));
  await m.handle({owner,action:'disconnect'});
  const [{session:next}]=await m.handle({owner,action:'connect'});
  assert.throws(()=>m.dialog({...q,action:'send',ticket,acceptUsage:true}),/session_changed/);
  assert.equal(m.dialog({...q,session:next}).draft,null);m.dispose();
});
