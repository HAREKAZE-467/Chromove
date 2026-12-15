// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {createTestRun} from './test-run-directory.mjs';
import {createUsage} from '../automation-usage.mjs';
import {createCredentials} from '../automation-credentials.mjs';
import {createDialog} from '../agent-dialog.mjs';
import {createImageServices} from '../model-services.mjs';

const snapshot=u=>u.handle({action:'status'});
const update=(u,changes)=>u.handle({action:'settings',version:snapshot(u).version,policy:{...snapshot(u).policy,...changes}});
const send=(u,provider='codex',kind='chat',budget=u.quote(provider,kind))=>
  u.start({provider,kind,budget,chars:5});
const owner=crypto.randomUUID(),prompt='private-text',project='example';
const preview={action:'preview',owner,project,revision:1,provider:'local',kind:'generate',prompt,model:'private-model'};
const url='http://127.0.0.1:8765/v1';
const image=(usage,transport,options={})=>createImageServices({usage,read:()=>({id:project,revision:1}),
  env:{CHROMOVE_LOCAL_URL:url},transport,...options});
const sendImage=async s=>{
  const {ticket}=await s.handle(preview);
  return s.handle({owner,action:'send',ticket,acceptUsage:true});
};
test('reservations are atomic across previews, bounded, durable and never reset by history cleanup',async()=>{
  await using box=await createTestRun('usage-');
  let now=new Date(2026,11,14,23,59).getTime();
  const u=createUsage(box.path,{now:()=>now});
  const old=u.quote('codex','chat');
  const rates={chat:25,generate:50,vision:null,edit:null};
  update(u,{calls:3,limit:60,rates});
  assert.throws(()=>send(u,'codex','chat',old),/usage_changed/);
  const a=u.quote('codex','chat'),b=u.quote('local','generate');
  const id=send(u,'codex','chat',a);
  assert.throws(()=>send(u,'local','generate',b),/budget_limit/);
  assert.throws(()=>send(u,'local','edit'),/usage_unpriced/);
  u.handle({action:'clear',version:snapshot(u).version,confirm:true});
  assert.equal(snapshot(u).rows.length,1);
  u.finish(id,'completed',{input:8,output:7,extra:prompt});
  u.finish(id,'completed',{input:9,output:8});
  assert.deepEqual(snapshot(u).total,{calls:1,reserved:25,unpriced:0,input:8,output:7,reported:1});
  u.handle({action:'clear',version:snapshot(u).version,confirm:true});
  assert.equal(snapshot(u).rows.length,0);
  assert.equal(snapshot(createUsage(box.path,{now:()=>now})).total.reserved,25);
  now+=120000;
  assert.equal(snapshot(u).total.calls,0);
  assert.throws(()=>send(u,'codex','chat',a),/usage_changed/);
  assert.equal(snapshot(u).policy.limit,60);
});
test('lost process and stale approvals force review before another request',async()=>{
  await using box=await createTestRun('usage-restart-');
  const before=createUsage(box.path);
  send(before);
  const u=createUsage(box.path);
  const s=snapshot(u);
  assert.equal(s.holds.codex,'restarted');
  assert.throws(()=>send(u),/usage_paused/);
  assert.throws(()=>u.handle({action:'resume',provider:'codex',version:s.version}),/review_required/);
  u.handle({action:'resume',reviewed:true,provider:'codex',version:s.version});
  assert.throws(()=>u.handle({action:'clear',version:s.version,confirm:true}),/usage_changed/);
  assert.equal(snapshot(u).total.calls,1);
  update(u,{calls:1});assert.throws(()=>send(u),/usage_limit/);
  update(u,{calls:null,stopUnpriced:true});assert.throws(()=>send(u),/usage_unpriced/);
  update(u,{stopUnpriced:false,limit:0});assert.throws(()=>send(u),/budget_limit/);
});
test('dialog and image share the same allowance, count real dispatch only and redact all body data',async()=>{
  await using box=await createTestRun('usage-chat-');
  const usage=createUsage(box.path);
  update(usage,{calls:1});
  let sent=0;
  const dialog=createDialog({turn:async()=>{sent++;return '1';},close(){}},'private-model',{usage});
  const q=(action,extra)=>dialog.handle({session:dialog.session,action,...extra});
  const img=image(usage,()=>{throw Error('unexpected call');});
  const prepared=await img.handle(preview);
  const {ticket}=q('preview',{text:prompt}).draft;
  assert.equal(snapshot(usage).total.calls,0);
  q('send',{ticket,acceptUsage:true});await wait(1);
  await assert.rejects(img.handle({action:'send',owner,ticket:prepared.ticket,acceptUsage:true}),/usage_limit/);
  dialog.event('item/agentMessage/delta',{turnId:'1',itemId:'i',delta:'private-reply'});
  dialog.event('thread/tokenUsage/updated',{turnId:'1',tokenUsage:{last:{inputTokens:7,outputTokens:3}}});
  dialog.event('turn/completed',{turn:{id:'1',status:'completed'}});
  assert.equal(snapshot(usage).total.input,7);
  assert.equal(sent,1);
  assert.doesNotMatch(fs.readFileSync(path.join(box.path,'usage.json'),'utf8'),/private-|example|8765/);
  dialog.dispose();img.dispose();
});
for(const reason of ['service_unavailable','timeout','rate_limit'])test(reason+' pauses only one provider and never resends',async()=>{
  await using box=await createTestRun('usage-net-');
  const usage=createUsage(box.path);
  let count=0;
  const s=image(usage,async()=>{
    count++;
    if(reason==='service_unavailable')throw Error('unexpected raw secret');
    if(reason==='timeout'){await wait(40);return Response.json({});}
    return Response.json({},{status:429});
  },{timeout:15});
  await assert.rejects(sendImage(s),new RegExp(reason));
  await assert.rejects(sendImage(s),/usage_paused/);
  const v=snapshot(usage);assert.equal(v.holds.local,reason);
  assert.equal(v.total.calls,1);assert.equal(count,1);
  usage.quote('openai','generate');
  usage.handle({action:'resume',provider:'local',reviewed:true,version:v.version});
  await s.handle(preview);assert.equal(count,1);
  s.dispose();
});
test('bad accounting data cannot silently reset a budget',async()=>{
  await using box=await createTestRun('usage-bad-');
  for(const raw of ['{','null','{}']){
    fs.writeFileSync(path.join(box.path,'usage.json'),raw);
    assert.throws(()=>send(createUsage(box.path)),/usage_storage/);
  }
});
test('a blocked chat send releases the draft without spending a turn or reusing consent',async()=>{
  await using box=await createTestRun('usage-stale-');
  const usage=createUsage(box.path);
  const dialog=createDialog({turn:()=>assert.fail(),close(){}},'fixture',{usage});
  const q=(action,extra)=>dialog.handle({action,session:dialog.session,...extra});
  const {ticket}=q('preview',{text:prompt}).draft;
  update(usage,{calls:2});
  assert.throws(()=>q('send',{ticket,acceptUsage:true}),/usage_changed/);
  assert.equal(q('read').draft,null);
  assert.equal(q('read').rounds.length,0);
  assert.equal(snapshot(usage).total.calls,0);
  assert.notEqual(q('preview',{text:prompt}).draft.ticket,ticket);
  dialog.dispose();
});
test('temporary credential does not reach disk, catalog or history and a change invalidates preview',async()=>{
  await using box=await createTestRun('usage-keys-');
  const vault=createCredentials(box.path),usage=createUsage(box.path);
  const secret=crypto.randomUUID();
  const s=image(usage,async(_,req)=>{
    assert.equal(req.headers.Authorization,'Bearer '+secret);
    return Response.json({data:[]});
  },{vault});
  const stale=await s.handle(preview);
  const key={action:'save',provider:'local',base:url,storage:'session',confirmed:true,secret};
  await assert.rejects(s.credentials({...key,base:'http://127.0.0.1:8766/v1'}),/invalid_request/);
  await s.credentials(key);
  await assert.rejects(s.handle({action:'send',owner,acceptUsage:true,ticket:stale.ticket}),/review_expired/);
  assert.ok(!JSON.stringify(await s.handle({action:'catalog',owner})).includes(secret));
  await s.handle({action:'probe',owner,provider:'local'});
  assert.equal(fs.readdirSync(box.path).filter(x=>x.includes('credential')).length,0);
  s.dispose();
  assert.equal(vault.status({id:'local',base:url}),'none');
});
test('Windows user credential round trip, destination binding and removal',{skip:process.platform!=='win32'},async()=>{
  await using box=await createTestRun('usage-win-');
  const profile={id:'compat',base:'https://example.invalid/v1'};
  const v=createCredentials(box.path),secret=crypto.randomUUID();
  await v.update(profile,{action:'save',storage:'windows',secret});
  const file=path.join(box.path,'credential-compat.json');
  const stored=fs.readFileSync(file,'utf8');
  assert.ok(!stored.includes(secret)&&!stored.includes(Buffer.from(secret).toString('base64')));
  const second=createCredentials(box.path);
  assert.equal(second.status(profile),'saved');
  assert.ok(await second.key(profile)===secret);
  await assert.rejects(second.key({...profile,base:profile.base+'2'}),/vault_failed/);
  await second.update(profile,{action:'forget'});
  assert.equal(await second.key(profile),'');
  assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),{cleared:true});
});
