// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {createImageServices} from '../model-services.mjs';
import {removeBackdrop} from '../public/chromove-image-tools.mjs';

const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const asset='a'.repeat(64);
const env={CHROMOVE_OPENAI_KEY:'fake-openai',CHROMOVE_COMPAT_KEY:'fake-other',CHROMOVE_COMPAT_URL:'https://example.invalid/v1',
  CHROMOVE_LOCAL_URL:'http://127.0.0.1:6060/v1'};
const text={project:'test',revision:2,provider:'compat',model:'fixture',kind:'generate',prompt:'合成色块'};
function fixture(handler=()=>Response.json({data:[{b64_json:png}]}),options={}){
  const requests=[];
  const owner=crypto.randomUUID();
  const doc={id:'test',revision:2,paint:{assets:{[asset]:{}}}};
  const m=createImageServices({read:()=>doc,env,transport:async(url,req)=>{
    requests.push({url,...req});return handler(url,req);
  },...options});
  const ask=(action,data={})=>m.handle({action,owner,...data});
  return {ask,requests,doc,preview:async (extra={})=>(await ask('preview',{...text,...extra})).ticket,
    send:ticket=>ask('send',{ticket,acceptUsage:true}),close:m.dispose};
}
test('model discovery is explicit and independent of generation capability',async()=>{
  const f=fixture(()=>Response.json({data:[{id:'demo'},{id:'demo'},{id:'not valid'}]}));
  assert.ok(!JSON.stringify(await f.ask('catalog')).includes('fake-'));
  assert.equal(f.requests.length,0);
  assert.deepEqual((await f.ask('probe',{provider:'local'})).models,['demo']);
  assert.equal(f.requests[0].method,'GET');
  assert.equal(f.requests[0].headers.Authorization,undefined);
  assert.ok((await f.ask('catalog')).services.every(s=>!s.verified.length));
  await assert.rejects(f.preview({base:'https://untrusted.invalid'}),/invalid_request/);
  await assert.rejects(f.preview({prompt:'api_key: blocked'}),/sensitive_text/);
  await assert.rejects(f.preview({data:png}),/unexpected_reference/);
  await assert.rejects(f.preview({kind:'vision',asset:'b'.repeat(64),data:png}),/missing_asset/);
  f.close();
});
test('preview is bound to owner, contents and project, no replay after expiry or revision change',async()=>{
  let now=0;
  const f=fixture(undefined,{now:()=>now});
  const old=await f.preview();now+=61000;
  await assert.rejects(f.send(old),/review_expired/);
  const ticket=await f.preview();
  await assert.rejects(f.ask('send',{ticket,acceptUsage:true,provider:'openai'}),/invalid_request/);
  await assert.rejects(f.ask('send',{ticket,acceptUsage:true,owner:crypto.randomUUID()}),/review_expired/);
  await assert.rejects(f.ask('send',{ticket,acceptUsage:false}),/usage_required/);
  f.doc.revision++;
  await assert.rejects(f.send(ticket),/project_changed/);
  assert.equal(f.requests.length,0);
  f.close();
});
test('direct and compatible APIs receive only confirmed payloads with distinct credentials',async()=>{
  const f=fixture();
  const ticket=await f.preview({provider:'openai',kind:'edit',asset,data:png});
  const result=await f.send(ticket);
  assert.equal(result.width,1);
  await assert.rejects(f.send(ticket),/review_expired/);
  await f.send(await f.preview());
  assert.equal(f.requests[0].url,'https://api.openai.com/v1/images/edits');
  assert.equal(f.requests[0].headers.Authorization,'Bearer fake-openai');
  assert.deepEqual([...f.requests[0].body.keys()],['model','prompt','image[]']);
  assert.equal(f.requests[0].body.get('image[]').name,'reference.png');
  assert.equal(f.requests[1].url,'https://example.invalid/v1/images/generations');
  assert.equal(f.requests[1].headers.Authorization,'Bearer fake-other');
  assert.deepEqual(JSON.parse(f.requests[1].body),{model:'fixture',prompt:text.prompt,n:1});
  assert.ok(f.requests.every(r=>r.redirect==='error'));
  const list=(await f.ask('catalog')).services;
  assert.deepEqual(list.find(s=>s.id==='openai').verified,[['edit','fixture']]);
  assert.deepEqual(list.find(s=>s.id==='compat').verified,[['generate','fixture']]);
  f.close();
});
test('reject ambiguous targets and malformed output, never fetch a returned URL or fail over',async()=>{
  for(const url of ['https://x.invalid/v1?key=x','http://example.invalid','https://user:pass@example.invalid','http://127.0.0.1:8080']){
    const f=fixture(undefined,{env:{CHROMOVE_COMPAT_URL:url}});
    await assert.rejects(f.preview(),/service_unconfigured/);assert.equal(f.requests.length,0);
  }
  for(const [handler,reason] of [
    [()=>Response.json({data:[{url:'https://example.invalid'}]}),/invalid_png/],
    [()=>Response.json({data:[{b64_json:png.slice(0,-6)+'QAAAAA'}]}),/invalid_png/],
    [()=>Response.json({error:'secret'},{status:401}),/auth_failed/],
    [()=>Response.json({error:'secret'},{status:429}),/rate_limit/],
    [()=>{throw Error('internal secret');},/service_unavailable/]
  ]){
    const f=fixture(handler);await assert.rejects(f.send(await f.preview()),reason);
    assert.equal(f.requests.length,1);
    assert.ok((await f.ask('catalog')).services.every(s=>!s.verified.length));f.close();
  }
});
test('in-flight cancellation and timeouts suppress late results and never retry',async()=>{
  for(const cancel of [true,false]){
    const f=fixture(async()=>{await wait(60);return Response.json({data:[{b64_json:png}]});},{timeout:25});
    const ticket=await f.preview(),pending=f.send(ticket);
    await assert.rejects(f.send(ticket),/request_busy/);
    if(cancel)await f.ask('cancel',{ticket});
    await assert.rejects(pending,cancel?/cancelled/:/timeout/);
    assert.equal(f.requests.length,1);f.close();
  }
});
test('edge matte preserves enclosed same-colour and translucent foreground pixels',()=>{
  const rgba=new Uint8ClampedArray(5*5*4).fill(255);
  for(const i of [6,7,8,11,13,16,17,18]){rgba[4*i]=50;rgba[4*i+3]=123;}
  assert.equal(removeBackdrop(rgba,5,5,8),16);
  assert.equal(rgba[12*4+3],255);
  assert.equal(rgba[6*4+3],123);
  assert.equal(rgba[3],0);
  assert.throws(()=>removeBackdrop(new Uint8ClampedArray(16).fill(255),2,2,0),/覆盖了整张图/);
});

test('studio preview must match the intended input and does not send without approval',async()=>{
  const f=fixture();
  try{
    const input={kind:'vision',studioSource:'library',data:png};
    await assert.rejects(f.preview({...input,asset}),/unexpected_reference/);
    await assert.rejects(f.preview({...input,kind:'edit'}),/unexpected_reference/);
    await assert.rejects(f.preview({...input,studioSource:'poster'}),/unexpected_reference/);
    await assert.rejects(f.preview({...input,studioSource:'other'}),/unexpected_reference/);
    const ticket=await f.preview(input);
    await assert.rejects(f.ask('send',{ticket,acceptUsage:false}),/usage_required/);
    await f.ask('cancel',{ticket});
    await assert.rejects(f.send(ticket),/review_expired/);
    const region=await f.preview({...input,kind:'edit',studioSource:'region'});
    f.doc.revision++;
    await assert.rejects(f.send(region),/project_changed/);
    assert.equal(f.requests.length,0);
  }finally{f.close();}
});
