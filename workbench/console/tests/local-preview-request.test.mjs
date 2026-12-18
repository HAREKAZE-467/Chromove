// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {localRequest,previewBytes} from '../public/local-preview-request.mjs';

const url='/api/projects/a/jobs/b/files/paint/color.png';
const location=new URL('http://127.0.0.1:18766/paint.html');
function mockLocal(t,handler){
  const old=Object.getOwnPropertyDescriptor(globalThis,'location');
  Object.defineProperty(globalThis,'location',{value:location,configurable:true});
  t.after(()=>{if(old)Object.defineProperty(globalThis,'location',old);else delete globalThis.location;});
  t.mock.method(globalThis,'fetch',handler);
}
test('lost preview read, truncated transfer and hash verification',async t=>{
  let calls=0;
  const bytes=Uint8Array.of(1,2,3),hash=createHash('sha256').update(bytes).digest('hex');
  mockLocal(t,async address=>{
    assert.equal(address.href,location.origin+url);
    calls++;
    if(calls===1)throw new TypeError('Failed to fetch');
    if(calls===2)return new Response(bytes.slice(0,1),{headers:{'content-length':'3'}});
    return new Response(bytes);
  });
  assert.deepEqual(await previewBytes(url,hash,'Shell · color'),bytes);
  assert.equal(calls,3);
  await assert.rejects(previewBytes(url,'f'.repeat(64),'Shell · color'),/校验失败/);
  assert.equal(calls,4);
});
test('do not retry missing previews, off-origin requests, edits or cancellations',async t=>{
  let calls=0;
  mockLocal(t,async()=>{calls++;return new Response('',{status:404});});
  await assert.rejects(previewBytes(url,null,'Shell · color'),/Shell · color.*404/);
  await assert.rejects(previewBytes('https://example.invalid',null,'Shell'),/本机/);
  await assert.rejects(localRequest('/paint/commands',{method:'POST',body:'{}'},'',()=>{}),/本机/);
  await assert.rejects(localRequest('/paint/preview',{method:'POST',body:'{}'},'',()=>{}),/本机/);
  await assert.rejects(localRequest(url,{signal:AbortSignal.abort()},'',()=>{}),{name:'AbortError'});
  assert.equal(calls,1);
});
test('persistent local connection failure identifies the affected texture',async t=>{
  mockLocal(t,async()=>{throw new TypeError('Failed to fetch');});
  await assert.rejects(previewBytes(url,null,'Wing · roughness'),/Wing · roughness.*连接中断/);
});
