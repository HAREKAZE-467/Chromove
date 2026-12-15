// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createAgentManager} from '../agent-connections.mjs';
import {createImageServices} from '../model-services.mjs';
import {creativeService,configureAPI} from '../creative-service.mjs';
import {storageController,cacheLocation,scratch} from '../work-storage.mjs';
import {blendRGB} from '../public/chromove-candidate.mjs';
import {selectModel} from '../agent-dialog.mjs';
import {visualTurn} from '../agent-visual.mjs';

const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const models=[{model:'example',levels:['medium'],vision:true}];
test('bind Codex capabilities, model, effort and consent to a single session',async t=>{
  const owner=crypto.randomUUID(),agentOwner=crypto.randomUUID();
  const calls=[];
  const agents=createAgentManager('.',{
    env:{CHROMOVE_CODEX_BIN:process.execPath,PATH:''},
    connect:(_,cwd,{onEvent,visual})=>({
      async initialize(){return {login:'chatgpt'};},
      async catalog(){return {models,imageGeneration:true};},
      async start(){return {model:'example'};},
      async turn(text,options){
        assert.equal(visual,true);calls.push(options);
        onEvent('item/completed',{turnId:'other',item:{type:'imageGeneration',status:'completed',result:'wrong'}});
        onEvent('item/completed',{turnId:'t',item:{type:'imageGeneration',status:'completed',result:png}});
        onEvent('turn/completed',{turn:{id:'t',status:'completed'}});
        return 't';
      },close(){}
    })
  });
  const service=creativeService({read:()=>({id:'test',revision:2,paint:{}}),agents});
  t.after(()=>{service.dispose();agents.dispose();});
  const list=await agents.handle({action:'connect',owner:agentOwner,provider:'codex'});
  const {session}=list.find(v=>v.id==='codex');
  assert.ok(session);
  const preview={action:'preview',agentOwner,session,owner,kind:'edit',model:'example',effort:'medium',provider:'codex',
    project:'test',revision:2,studioSource:'region',data:png,prompt:'模拟图像'};
  await assert.rejects(service.handle({...preview,session:'other'}),/session_changed/);
  await assert.rejects(service.handle({...preview,effort:'bad'}),/invalid_model/);
  const {ticket}=await service.handle(preview);
  await assert.rejects(service.handle({action:'send',owner,ticket}),/usage_required/);
  assert.equal(calls.length,0);
  const output=await service.handle({action:'send',owner,ticket,acceptUsage:true});
  assert.equal(output.width,1);assert.equal(output.data,png);assert.equal(calls.length,1);
  assert.equal(calls[0].image.b.toString('base64'),png);
  assert.equal(calls[0].effort,'medium');
  await assert.rejects(service.handle({action:'send',owner,ticket,acceptUsage:true}),/review_expired/);
  await assert.rejects(service.handle({action:'probe',owner,provider:'compat'}),/capability_unavailable/);
});
test('image thread ignores output paths and aborts without retries',async()=>{
  const c=new AbortController();
  const open=(_a,_b,{onEvent})=>({async initialize(){return {login:'chatgpt'};},async start(){},close(){},
    async turn(){onEvent('item/completed',{turnId:'a',item:{type:'imageGeneration',savedPath:'not-permitted',status:'completed'}});
      onEvent('turn/completed',{turn:{id:'a',status:'completed'}});return 'a';}});
  await assert.rejects(visualTurn(open,{}, {},c.signal),/image_reference_only/);
  c.abort();await assert.rejects(visualTurn(open,{}, {},c.signal),/cancelled/);
  assert.throws(()=>selectModel(models,{model:'unlisted'}),/invalid_model/);
});
test('API rejects bad destinations before native confirmation, cancellation writes nothing',async()=>{
  const p={base:'http://example.invalid',llm:'test',image:'test'};
  let confirmed=false;
  await assert.rejects(configureAPI('.',p,()=>{confirmed=true;}),/invalid_address/);
  assert.equal(confirmed,false);
  assert.equal(await configureAPI('.',{...p,base:'https://example.invalid/v1'},()=>false),false);
});
test('approved API text call excludes attachments and cannot switch providers',async()=>{
  const owner=crypto.randomUUID(),service=createImageServices({env:{CHROMOVE_COMPAT_URL:'https://example.invalid/v1'},
    approved:'compat',read:()=>({id:'test',revision:1}),transport:async(url,opts)=>{
      assert.equal(url,'https://example.invalid/v1/chat/completions');
      assert.deepEqual(JSON.parse(opts.body),{model:'chat',messages:[{role:'user',content:'你好'}]});
      return Response.json({choices:[{message:{content:'ok'}}]});
    }});
  const q={action:'preview',owner,model:'chat',kind:'chat',provider:'compat',prompt:'你好',project:'test',revision:1};
  await assert.rejects(service.handle({...q,data:png}),/unexpected_reference/);
  const {ticket}=await service.handle(q);
  assert.equal((await service.handle({action:'send',owner,ticket,acceptUsage:true})).text,'ok');
  service.dispose();
});
test('preview only blends RGB, original and remaining PBR components unchanged',()=>{
  for(const stride of [6,15]){
    const source=new Uint8Array(4*stride).fill(25);
    const out=blendRGB(source,2,[255,25,25,128,255,255,255,0],2,1,0,1);
    assert.ok(source.every(v=>v===25));assert.equal(out[stride*2],140);
    assert.ok(out.every((n,i)=>i===stride*2||n===25));
  }
});
test('scratch priority, removed first disk, low-space stop and directory grants',async()=>{
  await using tmp=await fs.promises.mkdtempDisposable(path.join(os.tmpdir(),'chromove-store-'));
  const root=fs.realpathSync(tmp.path),next=path.join(root,'other');
  let dir=next;
  fs.mkdirSync(dir);
  const control=storageController(root,async()=>dir);
  const q={action:'save',cache:root,drives:[next,root],limit:2,reserve:0};
  await assert.rejects(control(q),/invalid_directory/);
  await control({action:'choose'});dir=root;await control({action:'choose'});
  await control(q);
  const prefs=await control({action:'read'});
  assert.equal(path.dirname(await scratch('sample-',prefs)),next);
  fs.renameSync(next,path.join(root,'gone'));
  assert.equal(path.dirname(await scratch('sample-',prefs)),root);
  assert.equal(cacheLocation('test',root)[1],2*1024**3);
  await assert.rejects(scratch('sample-',{drives:[root],reserve:1e9}),/暂存盘/);
});

test('native opt-in binds a synthetic key to one address, disabling blocks old profile', {skip:process.platform!=='win32'},async()=>{
  await using tmp=await fs.promises.mkdtempDisposable(path.join(os.tmpdir(),'chromove-native-config-'));
  const yes=async()=>true,secret='testonly-'+crypto.randomUUID(),owner=crypto.randomUUID();
  const cfg={base:'https://example.invalid/v1',llm:'language',image:'image'};
  await configureAPI(tmp.path,{...cfg,secret},yes);
  const service=creativeService({folder:tmp.path}),catalog=await service.handle({action:'catalog',owner});
  assert.equal(catalog.services.length,1);
  assert.deepEqual(catalog.services[0].models,{chat:'language',vision:'language',generate:'image',edit:'image'});
  assert.ok(!JSON.stringify(catalog).includes(secret));
  for(const name of ['creative-api.json','creative-keys/credential-compat.json']){
    assert.ok(!fs.readFileSync(path.join(tmp.path,name),'utf8').includes(secret));
  }
  await assert.rejects(configureAPI(tmp.path,{...cfg,base:'https://other.invalid/v1'},yes),/key_required/);
  await configureAPI(tmp.path,{disable:true},yes);
  assert.notEqual((await service.handle({action:'catalog',owner})).services[0].state,'ready');
  assert.equal(creativeService({folder:tmp.path}).api,false);
  service.dispose();
});
