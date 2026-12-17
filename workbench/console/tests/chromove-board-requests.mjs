// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {initialMaps,boardScheduler} from '../public/board-scheduler.mjs';
import {sharedPreview} from '../public/material-preview-requests.mjs';
import {scopeTitle} from '../public/unified-layers.mjs';
const slots=Object.fromEntries([500,150,10,0,120].map((triangleCount,i)=>[
  '00000000-0000-0000-0000-00000000000'+i,{triangleCount,textured:true}]));
const names=Object.keys(slots),[a,b,c,,e]=names;
assert.deepEqual(initialMaps(slots,a,[],null),[a,b,e]);
assert.deepEqual(initialMaps(slots,a,[c],null),[a,b,c]);
assert.deepEqual(initialMaps(slots,a,[],[a,e]),[a,e]);
assert.equal(scopeTitle([e],names),'贴图 05');
const many=Object.fromEntries(Array.from({length:50},(_,i)=>['n'+i,{triangleCount:i,textured:true}]));
for(const saved of [null,Object.keys(many)]){
  const kept=initialMaps(many,'n0',Object.keys(many),saved);
  assert.deepEqual(kept,Object.keys(many));
}
assert.deepEqual(initialMaps(many,'n0',[],['n22','n39']),['n22','n39']);
assert.deepEqual(initialMaps(many,'n0',[],null,Object.keys(many).map(n=>[n,null])),Object.keys(many));
let calls=0;
const send=sharedPreview(async (_,init)=>{
  calls++;init.signal.throwIfAborted();
  return new Response(init.body);
});
const read=(body,signal)=>send('/paint/live',{body,signal}).then(r=>r.text());
const controller=new AbortController();
const dropped=read('r1',controller.signal),first=read('r1'),second=read('r1');
controller.abort();
await assert.rejects(dropped,{name:'AbortError'});
assert.deepEqual(await Promise.all([first,second,read('r2')]),['r1','r1','r2']);
assert.equal(calls,2);
let retries=0;
const recover=boardScheduler(async()=>new Response(null,{status:++retries<3?503:200}),async()=>{});
assert.equal((await recover('/paint/live',{signal:new AbortController().signal})).status,200);
assert.equal(retries,3);
const fail=boardScheduler(async()=>new Response(null,{status:409}));
assert.equal((await fail('/paint/live',{})).status,409);
console.log('PASS board selection, slot numbers, shared requests, cancellation, 503 and 409');
