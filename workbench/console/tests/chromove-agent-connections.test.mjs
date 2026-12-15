// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {setTimeout as wait} from 'node:timers/promises';
import {openCodex} from '../agent-codex.mjs';
import {configureAgent,createAgentManager} from '../agent-connections.mjs';
import {createTestRun} from './test-run-directory.mjs';

const owner=crypto.randomUUID();
const request=(action='status')=>({action,owner});
const env={CHROMOVE_CODEX_BIN:process.execPath,PATH:''};
test('missing executable, explicit local override, no HTTP path and no fallback on bad override',async()=>{
  await using box=await createTestRun('agents-');
  const m=createAgentManager(box.path,{env:{PATH:''}});
  assert.ok((await m.handle(request())).every(a=>!a.found));
  configureAgent(box.path,'codex',process.execPath);
  const rows=await m.handle(request());
  assert.equal(rows[0].source,'configured');
  assert.ok(rows[0].found&&!JSON.stringify(rows).includes('node'));
  const bad=createAgentManager(box.path,{env:{PATH:'',CHROMOVE_CODEX_BIN:'relative'}});
  assert.equal((await bad.handle(request('connect')))[0].state,'invalid_path');
  await assert.rejects(m.handle({...request('connect'),file:'bad'}),/invalid_request/);
  configureAgent(box.path,'codex',null);
  assert.ok(!(await m.handle(request()))[0].found);
});
test('detection is passive, login does not imply model capabilities, connection expires',async()=>{
  await using box=await createTestRun('agents-');
  let starts=0,launches=0,login='signed_out';
  const m=createAgentManager(box.path,{env,lifetime:120,connect:()=>{
    launches++;
    return {close(){},async initialize(){return {version:'1.0.0',login};},async start(){starts++;}};
  }});
  await m.handle(request());
  assert.equal(launches,0);
  for(login of ['signed_out','unknown','key'])assert.equal((await m.handle(request('connect')))[0].state,'checked');
  login='chatgpt';
  const check=(await m.handle(request('check')))[0];
  assert.equal(starts,0);
  assert.ok(Object.values(check.capabilities).every(v=>v==='unverified'));
  assert.equal((await m.handle(request('connect')))[0].state,'connected');
  assert.equal(starts,1);
  await assert.rejects(m.handle({...request('connect'),owner:crypto.randomUUID()}),/in_use/);
  await wait(170);
  assert.equal((await m.handle(request()))[0].state,'found');
  m.dispose();
});
test('interrupted handshakes cannot create a late session',async()=>{
  await using box=await createTestRun('agents-');
  let reply,late=false;
  const m=createAgentManager(box.path,{env,connect:()=>({
    initialize:()=>new Promise(resolve=>{reply=resolve;}),start(){late=true;},close(){}
  })});
  const pending=m.handle(request('connect'));
  await m.handle(request('disconnect'));
  reply({login:'chatgpt'});
  await pending;
  assert.equal(late,false);
  assert.equal((await m.handle(request()))[0].state,'found');
});
function fake(onEvent,visual=false){
  const process=new EventEmitter();
  process.stdout=new PassThrough();process.stdin=new PassThrough();
  process.exitCode=0;
  const lines=[];
  process.stdin.on('data',s=>lines.push(JSON.parse(s)));
  const c=openCodex('mock','empty',{launch:()=>process,timeout:350,onEvent,visual});
  const answer=(id,result)=>process.stdout.write(JSON.stringify({id,result})+'\n');
  return {process,c,lines,answer};
}
test('wire protocol discloses no profile data, rejects server tool requests and never begins a turn',async()=>{
  const {process,c,lines,answer}=fake();
  const handshake=c.initialize();
  answer(1,{userAgent:'codex-cli/0.177.4',codexHome:'hidden'});
  await wait(1);
  process.stdout.write('{"id":2,"method":"item/commandExecution/requestApproval"}\n');
  answer(2,{account:{type:'chatgpt',email:'hidden'}});
  assert.deepEqual(await handshake,{version:'0.177.4',login:'chatgpt'});
  assert.equal(lines.at(-1).error.code,-32601);
  const started=c.start();
  answer(3,{thread:{id:'temp',ephemeral:true},modelProvider:'openai',sandbox:{type:'readOnly'},approvalPolicy:'never'});
  await started;c.close();
  assert.deepEqual(lines.filter(l=>l.method).map(l=>l.method),['initialize','initialized','account/read','thread/start']);
  assert.equal(lines.at(-1).params.sandbox,'read-only');
  assert.ok(!JSON.stringify(lines).includes('hidden'));
});
test('bad response, timeout and unexpected exit cancel pending work',async()=>{
  for(const reason of ['protocol_error','timeout','exited']){
    const {process,c}=fake();
    const pending=c.initialize();
    if(reason==='exited')process.emit('close');
    if(reason==='protocol_error')process.stdout.write('BAD-REPLY\n');
    await assert.rejects(pending,new RegExp(reason));
    c.close();
  }
});

test('turn, public replies and interruption are scoped to the verified thread',async()=>{
  const events=[];
  const {process,c,lines,answer}=fake((...args)=>events.push(args));
  const start=c.start();
  answer(1,{thread:{id:'example',ephemeral:true},modelProvider:'openai',sandbox:{type:'readOnly'},approvalPolicy:'never'});
  await start;
  const turn=c.turn('suggest a move');
  assert.deepEqual(lines.at(-1).params,{threadId:'example',input:[{type:'text',text:'suggest a move'}],environments:[],approvalPolicy:'never'});
  answer(2,{turn:{id:'r'}});
  assert.equal(await turn,'r');
  for(const threadId of ['other','example'])process.stdout.write(JSON.stringify({method:'item/agentMessage/delta',params:{threadId,turnId:'r',delta:'hello'}})+'\n');
  assert.equal(events.length,1);
  const stop=c.interrupt('r');
  assert.deepEqual(lines.at(-1).params,{threadId:'example',turnId:'r'});
  answer(3,{});await stop;c.close();
});

test('visual protocol filters catalog, handles repeated cursors and forwards the selected turn options',async()=>{
  const {c,lines,answer}=fake(()=>{},true);
  const catalog=c.catalog();
  answer(1,{data:[{model:'shown',displayName:'Shown',defaultReasoningEffort:'low',
    supportedReasoningEfforts:[{reasoningEffort:'low'}],inputModalities:['text','image']},
    {model:'excluded',hidden:true},{}],nextCursor:'second'});
  await wait(1);answer(2,{data:[{model:'shown'},{model:'textonly'}],nextCursor:'second'});
  await wait(1);answer(3,{imageGeneration:true});
  const result=await catalog;
  assert.equal(result.imageGeneration,true);
  assert.deepEqual(result.models.map(m=>[m.model,m.vision]),[['shown',true],['textonly',false]]);
  const start=c.start();
  answer(4,{thread:{id:'mock',ephemeral:true},modelProvider:'openai',sandbox:{type:'readOnly'},approvalPolicy:'never'});
  await start;
  const turn=c.turn('sample',{model:'shown',effort:'low',image:{b:Buffer.from('png')}});
  const request=lines.at(-1);
  assert.equal(request.method,'turn/start');
  assert.equal(request.params.model,'shown');
  assert.equal(request.params.effort,'low');
  assert.deepEqual(request.params.input[1],{type:'image',url:'data:image/png;base64,cG5n'});
  answer(5,{turn:{id:'mock-turn'}});assert.equal(await turn,'mock-turn');c.close();
});
