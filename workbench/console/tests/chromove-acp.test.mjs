// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {setTimeout as delay} from 'node:timers/promises';
import path from 'node:path';
import fs from 'node:fs';
import {openACP} from '../agent-acp.mjs';
import {createAgentManager,configureAgent} from '../agent-connections.mjs';
import {createTestRun} from './test-run-directory.mjs';

function mock(provider='antigravity'){
  const proc=new EventEmitter(),out=[],events=[];
  proc.stdin=new PassThrough();proc.stdout=new PassThrough();proc.exitCode=0;
  proc.stdin.on('data',chunk=>out.push(JSON.parse(chunk)));
  const pipe=openACP('fixture',process.cwd(),{provider,timeout:1200,launch(file,args,options){
    assert.equal(options.shell,false);
    assert.deepEqual(args,provider==='dsh'?['--profile','acp']:['acp','--process-per-session','--sandbox','--disable-telemetry']);
    return proc;
  },onEvent:(...e)=>events.push(e)});
  const packet=data=>proc.stdout.write(JSON.stringify({jsonrpc:'2.0',...data})+'\n');
  const reply=result=>packet({id:out.at(-1).id,result});
  const update=(text,sessionId='session',sessionUpdate='agent_message_chunk')=>packet({
    method:'session/update',params:{sessionId,update:{sessionUpdate,content:{type:'text',text}}}
  });
  return {pipe,out,events,packet,reply,update};
}
for(const provider of ['antigravity','dsh'])test(provider+' v1 handshake, public text only, prompt completion, cancellation and close',async()=>{
  const {pipe,out,events,packet,reply,update}=mock(provider);
  const handshake=pipe.initialize();
  assert.equal(out[0].jsonrpc,'2.0');
  assert.deepEqual(out[0].params.clientCapabilities,{});
  reply({protocolVersion:1,agentCapabilities:{sessionCapabilities:{close:{}},auth:{status:{}}},
    agentInfo:{name:'hidden',version:'1.2.3'}});
  await delay(0);assert.equal(out.at(-1).method,'auth/status');
  reply({state:'authenticated',accounts:[{name:'hidden'}]});
  assert.deepEqual(await handshake,{login:'authenticated',version:'1.2.3'});
  const start=pipe.start();
  assert.deepEqual(out.at(-1).params,{cwd:process.cwd(),mcpServers:[]});
  reply({sessionId:'session',configOptions:[{id:'model',currentValue:'model-one'}]});
  assert.deepEqual(await start,{model:'model-one'});
  const id=pipe.turn('first');
  assert.throws(()=>pipe.turn('second'),/session_unverified/);
  assert.deepEqual(out.at(-1).params,{sessionId:'session',prompt:[{type:'text',text:'first'}]});
  update('hidden','other');update('hidden','session','agent_thought_chunk');update('first');update(' second');
  reply({stopReason:'end_turn'});await delay(0);
  assert.equal(events.length,3);
  assert.deepEqual(events.slice(0,2).map(e=>e[1].delta),['first',' second']);
  assert.deepEqual(events.at(-1),['turn/completed',{turn:{id,status:'completed'}}]);
  update('hidden');
  const stop=pipe.turn('third'),request=out.at(-1);
  pipe.interrupt(stop);pipe.interrupt(stop);
  assert.deepEqual(out.at(-1),{jsonrpc:'2.0',method:'session/cancel',params:{sessionId:'session'}});
  assert.equal(out.filter(o=>o.method==='session/cancel').length,1);
  update('hidden');
  packet({id:request.id,result:{stopReason:'cancelled'}});await delay(0);
  assert.equal(events.at(-1)[1].turn.status,'interrupted');
  assert.ok(!JSON.stringify(events).includes('hidden'));
  pipe.close();assert.equal(out.at(-1).method,'session/close');reply({});
});
test('ACP never grants tool, filesystem or terminal requests',async()=>{
  const {pipe,out,packet}=mock();
  packet({id:1,method:'session/request_permission',params:{options:[{kind:'allow_once',optionId:'ok'},{kind:'reject_once',optionId:'no'}]}});
  assert.deepEqual(out.at(-1).result.outcome,{outcome:'selected',optionId:'no'});
  packet({id:2,method:'session/request_permission',params:{options:[{kind:'allow_always',optionId:'ok'}]}});
  assert.equal(out.at(-1).result.outcome.outcome,'cancelled');
  for(const method of ['fs/read_text_file','fs/write_text_file','terminal/create']){
    packet({id:3,method,params:{path:'hidden'}});
    assert.equal(out.at(-1).error.code,-32601);
  }
  assert.ok(!JSON.stringify(out).includes('hidden'));
  pipe.close();
});
test('unsupported protocol and missing authorization fail closed',async()=>{
  const a=mock();const ready=a.pipe.initialize();a.reply({protocolVersion:2});
  await assert.rejects(ready,/protocol_error/);a.pipe.close();
  const b=mock();const init=b.pipe.initialize();b.reply({protocolVersion:1});await init;
  assert.equal(b.out.length,1);
  const start=b.pipe.start();b.packet({id:2,error:{code:-32000,message:'hidden'}});
  await assert.rejects(start,/^Error: auth_required$/);b.pipe.close();
});
test('explicit disconnect needed to change provider, no owner or ticket reuse',async()=>{
  await using box=await createTestRun('switch-agent-');
  const calls=[],owner=crypto.randomUUID(),env={CHROMOVE_DSH_BIN:process.execPath,CHROMOVE_ANTIGRAVITY_BIN:process.execPath,PATH:''};
  const m=createAgentManager(box.path,{env,acp(_,cwd,{provider}){
    calls.push(provider);
    return {close(){},async initialize(){return {login:'unknown'};},async start(){return {model:'demo'};}};
  }});
  const query=(action,provider)=>m.handle({action,provider,owner});
  try{
    await assert.rejects(query('connect','__proto__'),/invalid_request/);
    const rows=await query('connect','dsh');
    assert.equal(rows[2].state,'connected');
    const session=rows[2].session;
    const {draft}=m.dialog({owner,session,action:'preview',text:'first'});
    await assert.rejects(query('connect','antigravity'),/disconnect_first/);
    await query('disconnect','dsh');
    const next=(await query('connect','antigravity'))[1].session;
    assert.throws(()=>m.dialog({owner,session,action:'read'}),/session_changed/);
    assert.throws(()=>m.dialog({owner,session:next,action:'send',ticket:draft.ticket,acceptUsage:true}),/review_expired/);
    assert.equal(m.dialog({owner,session:next,action:'read'}).provider,'antigravity');
    assert.deepEqual(calls,['dsh','antigravity']);
  }finally{m.dispose();}
});
test('DSH package starts a real isolated stdio fixture, validates declared binary and no shell shim',async()=>{
  await using box=await createTestRun('dsh-package-');
  const dir=path.join(box.path,'sample');
  fs.mkdirSync(dir);
  const pkg=bin=>fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({name:'@deepseek-ai/dsh',bin:{dsh:bin}}));
  const owner=crypto.randomUUID();
  fs.writeFileSync(path.join(box.path,'outside.mjs'),'');
  pkg('../outside.mjs');
  assert.throws(()=>configureAgent(box.path,'dsh',dir),/invalid_executable/);
  pkg('bin.mjs');
  fs.writeFileSync(path.join(dir,'bin.mjs'),[
    "import readline from 'node:readline';",
    "if(process.argv.slice(2).join(' ')!=='--profile acp')process.exit(1);",
    "const write=d=>console.log(JSON.stringify({jsonrpc:'2.0',...d}));",
    "for await(const line of readline.createInterface({input:process.stdin})){",
    "const {method,id,params}=JSON.parse(line);",
    "if(method==='initialize')write({id,result:{protocolVersion:1}});",
    "if(method==='session/new'&&params.cwd===process.cwd())write({id,result:{sessionId:'demo'}});",
    "if(method==='session/prompt'){",
    "write({method:'session/update',params:{sessionId:'demo',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:params.prompt[0].text}}}});",
    "write({id,result:{stopReason:'end_turn'}});}",
    "}"
  ].join('\n'));
  configureAgent(box.path,'dsh',dir);
  const m=createAgentManager(box.path,{env:{PATH:''}});
  try{
    const rows=await m.handle({owner,action:'connect',provider:'dsh'});
    assert.equal(rows[2].state,'connected');
    const ask=(action,extra={})=>m.dialog({owner,session:rows[2].session,action,...extra});
    const {draft}=ask('preview',{text:'test'});
    ask('send',{ticket:draft.ticket,acceptUsage:true});
    for(let i=0;i<100&&ask('read').rounds[0].status!=='completed';i++)await delay(20);
    assert.equal(ask('read').rounds[0].reply,'test');
    assert.equal(ask('read').rounds[0].status,'completed');
  }finally{m.dispose();}
});
