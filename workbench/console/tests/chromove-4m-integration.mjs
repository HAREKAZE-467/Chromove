// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import {createTestRun} from './test-run-directory.mjs';
import {setTimeout as delay} from 'node:timers/promises';

await using runDirectory=await createTestRun('chromove-4m-');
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
  let doc=await api('/api/projects',{workflowType:'pbr_paint',name:'方案回归',modelTemplate:'plane'},201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  const commands=async(...operations)=>{doc=await api(paint+'/commands',{revision:doc.revision,operations});};
  const png='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVR4nO3OMQ0AIBAEsFeCKQwxnQjMQnDAQMLSoXsryXqpzX5rHCUgICAgICAgICAgICAgIPA7sAHTJVpIv2mwBwAAAABJRU5ErkJggg==';
  const asset=await api(paint+'/assets',{revision:doc.revision,name:'图标.png',data:png},201);doc=asset.document;
  const image=asset.asset.id;
  await commands(...Array.from({length:5},(_,i)=>({op:'add',kind:'decal',patch:{
    name:'标识 '+(i+1),space:'uv',image,x:.1+.2*i,y:.5,scale:.11+i*.006,rotation:10*i,
    maskEnabled:true,maskBase:.55+i*.1,opacity:1-i*.05,values:{color:'#efb643',roughness:.15*i,metallic:.9}}})));
  const original=structuredClone(doc.paint.layers);
  const id=original[0].id;
  const version=(action,options={})=>commands({op:'version',action,...options});
  const book=()=>doc.paint.designSystem.versions;
  const entry=name=>book().items.find(i=>i.name===name);
  const current=()=>doc.paint.layers.find(l=>l.id===id);
  const move=x=>commands({op:'update',id,patch:{x}});
  await version('snapshot',{name:'原版'});
  await version('branch',{name:'B'});
  await move(.42);
  await version('branch',{name:'C'});
  await move(.83);
  doc=await api(route);
  assert.equal(Object.keys(doc.paint.assets).filter(k=>k===image).length,1);
  assert.equal(entry('B').state.layers.find(l=>l.id===id).x,.42);
  assert.ok(!entry('B').state.assets);
  assert.equal(current().x,.83);
  await version('copy',{id:entry('B').id,layerId:id});
  assert.equal(doc.paint.layers.length,6);
  assert.ok(doc.paint.layers.some(l=>l.id!==id&&l.x===.42&&l.image===image));
  await version('open',{id:'original'});
  assert.deepEqual(doc.paint.layers,original);
  await version('delete',{id:entry('B').id});
  assert.ok(!entry('B'));
  assert.equal(entry('C').state.layers.length,6);
  await version('fork',{id:entry('原版').id,name:'D'});
  assert.deepEqual(doc.paint.layers,original);
  await move(.15);
  assert.deepEqual(entry('原版').state.layers,original);
  doc=await api(paint+'/undo',{revision:doc.revision});
  assert.deepEqual(doc.paint.layers,original);
  assert.equal(entry('C').state.layers.find(l=>l.id===id).x,.83);
  console.log('PASS 4M three independent plans, shared image, immutable checkpoint, copy, fork, remove, reopen and undo');
}finally{
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
