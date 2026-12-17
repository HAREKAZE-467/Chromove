// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import {createTestRun} from './test-run-directory.mjs';
import {setTimeout as delay} from 'node:timers/promises';

await using runDirectory=await createTestRun('chromove-4k-');
const data=runDirectory.path;
const socket=net.createServer().listen(0,'127.0.0.1');await once(socket,'listening');
const port=socket.address().port,base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
const server=spawn(process.execPath,['server.mjs','--port',String(port)],{cwd:new URL('..',import.meta.url),stdio:'inherit',
  env:{...process.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',PYTHONDONTWRITEBYTECODE:'1'}});
const headers={Origin:base,'Content-Type':'application/json'};
const request=(route,body)=>fetch(base+route,body===undefined?{}:{method:'POST',headers,body:JSON.stringify(body)});
async function api(route,body,status=200){
  const response=await request(route,body),value=await response.json();
  assert.equal(response.status,status,JSON.stringify(value).slice(0,400));return value;
}
async function until(read,label){
  for(let i=0;i<500;i++){const result=await read();if(result)return result;await delay(100);}
  throw Error('等待超时 '+label);
}
import {chromium} from 'playwright-core';
try{
  await until(()=>fetch(base+'/api/health').then(r=>r.ok,()=>false),'临时服务');
  let doc=await api('/api/projects',{workflowType:'pbr_paint',name:'组件回归',modelTemplate:'plane'},201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  const commands=async(...operations)=>{doc=await api(paint+'/commands',{revision:doc.revision,operations});};
  const png='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVR4nO3OMQ0AIBAEsFeCKQwxnQjMQnDAQMLSoXsryXqpzX5rHCUgICAgICAgICAgICAgIPA7sAHTJVpIv2mwBwAAAABJRU5ErkJggg==';
  const asset=await api(paint+'/assets',{revision:doc.revision,name:'图标.png',data:png},201);doc=asset.document;
  const image=asset.asset.id;
  await commands(...Array.from({length:5},(_,i)=>({op:'add',kind:'decal',patch:{
    name:'标识 '+(i+1),space:'uv',image,x:.1+.2*i,y:.5,scale:.11+i*.006,rotation:10*i,
    maskEnabled:true,maskBase:.55+i*.1,opacity:1-i*.05,values:{color:'#efb643',roughness:.15*i,metallic:.9}}})));
  const [a,b]=doc.paint.layers;
  await commands({op:'group',ids:[a.id,b.id]});
  const master=doc.paint.layers.find(l=>l.kind==='group').id;
  const component=(action,id=master)=>({op:'component',action,id});
  await commands(component('create'),component('copy'),component('copy'),component('copy'));
  const groups=()=>doc.paint.designSystem.groups;
  const layer=id=>doc.paint.layers.find(l=>l.id===id);
  const [first,second,third]=groups()[0].instances.map(links=>links.find(l=>l.source===a.id).target);
  const update=(id,patch)=>({op:'update',id,patch});
  await commands(update(first,{x:.64,rotation:43,values:{...a.values,color:'#123456'}}),component('detach',third));
  const detached=structuredClone(layer(third));
  await commands(update(a.id,{x:.39,rotation:21,opacity:.72,values:{...a.values,color:'#aa4455',metallic:.25}}));
  assert.equal(layer(first).x,.64);
  assert.equal(layer(first).rotation,43);
  assert.equal(layer(first).values.color,'#123456');
  for(const id of [first,second]){
    assert.equal(layer(id).opacity,.72);
    assert.equal(layer(id).values.metallic,.25);
  }
  assert.equal(layer(second).x,.39);
  assert.equal(layer(second).values.color,'#aa4455');
  assert.deepEqual(layer(third),detached);
  doc=await api(route);
  assert.equal(groups()[0].instances.length,2);
  const bad=await request(paint+'/commands',{revision:doc.revision,operations:[{op:'remove',id:a.id}]});
  assert.ok(!bad.ok);
  await commands(component('reset',first));
  assert.equal(layer(first).rotation,21);
  assert.equal(layer(first).values.color,'#aa4455');
  doc=await api(paint+'/undo',{revision:doc.revision});
  assert.equal(layer(first).rotation,43);
  await commands(component('detach'),{op:'remove',id:a.id});
  assert.equal(groups().length,0);
  console.log('PASS 4K two linked instances, detach, partial overrides, topology guard, reset, undo and reload');
}finally{
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
