// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import {createTestRun} from './test-run-directory.mjs';
import {setTimeout as delay} from 'node:timers/promises';

await using runDirectory=await createTestRun('chromove-4r-');
const data=runDirectory.path;
const socket=net.createServer().listen(0,'127.0.0.1');await once(socket,'listening');
const port=socket.address().port,base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
const start=folder=>spawn(process.execPath,['server.mjs','--port',String(port)],{cwd:new URL('..',import.meta.url),stdio:'inherit',
  env:{...process.env,ARACHNE_DATA_DIR:folder,ARACHNE_ALLOW_EXTERNAL_DATA:'1',PYTHONDONTWRITEBYTECODE:'1'}});
await using clean=await createTestRun('chromove-4r-offline-');
let server=start(data);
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
  let doc=await api('/api/projects',{workflowType:'pbr_paint',name:'工程恢复',modelTemplate:'plane'},201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  const commands=async(...operations)=>{doc=await api(paint+'/commands',{revision:doc.revision,operations});};
  const png='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVR4nO3OMQ0AIBAEsFeCKQwxnQjMQnDAQMLSoXsryXqpzX5rHCUgICAgICAgICAgICAgIPA7sAHTJVpIv2mwBwAAAABJRU5ErkJggg==';
  const asset=await api(paint+'/assets',{revision:doc.revision,name:'图标.png',data:png},201);doc=asset.document;
  const image=asset.asset.id;
  await commands(...Array.from({length:5},(_,i)=>({op:'add',kind:'decal',patch:{
    name:'标识 '+(i+1),space:'uv',image,x:.1+.2*i,y:.5,scale:.11+i*.006,rotation:10*i,
    maskEnabled:true,maskBase:.55+i*.1,opacity:1-i*.05,values:{color:'#efb643',roughness:.15*i,metallic:.9}}})));
  const {createHash}=await import('node:crypto');
  process.env.ARACHNE_DATA_DIR=data;process.env.ARACHNE_ALLOW_EXTERNAL_DATA='1';
  const {paintInput}=await import('../paint.mjs');
  const [one,two]=doc.paint.layers;
  await commands({op:'group',ids:[one.id,two.id]});
  const master=doc.paint.layers.find(l=>l.kind==='group');
  await commands({op:'component',action:'create',id:master.id},{op:'component',action:'copy',id:master.id});
  await commands(...Array.from({length:50-doc.paint.layers.filter(l=>l.kind==='decal').length},(_,i)=>({
    op:'add',kind:'decal',patch:{space:'uv',image,x:.5,y:.5,scale:.35,rotation:i*3}})));
  const version=(action,name,id)=>commands({op:'version',action,name,id});
  await version('snapshot','检查点');
  await version('branch','橙');
  await version('branch','紫');
  const {items}=doc.paint.designSystem.versions;
  await commands({op:'update',id:one.id,patch:{opacity:.24}});
  const timings=[];
  for(let i=0;i<9;i++){
    const t=performance.now();
    await version('open',undefined,items[[0,2,3][i%3]].id);
    timings.push(Math.round(performance.now()-t));
  }
  const median=timings.toSorted((a,b)=>a-b)[4];
  assert.equal(doc.paint.layers.find(l=>l.id===one.id).opacity,.24);
  assert.ok(!paintInput(doc,'test',true).paint.designSystem);
  console.log('50 decals, 3 plans, 1 checkpoint, switch ms',timings,'median',median);
  async function pixels(d,resolution){
    const t=performance.now();
    const response=await request('/api/projects/'+d.id+'/paint/live',{revision:d.revision,resolution,format:'pbr8'});
    if(!response.ok)throw Error(await response.text());
    const hash=createHash('sha256');let size=0,received;
    for await(const chunk of response.body){
      received??=Math.round(performance.now()-t);
      size+=chunk.length;
      if(resolution!==4096)hash.update(chunk);
    }
    assert.equal(size,resolution*resolution*15);
    console.log('preview',resolution,'first chunk ms',received,'total ms',Math.round(performance.now()-t),'bytes',size);
    return hash.digest('hex');
  }
  const before=await pixels(doc,256);
  if(!process.env.CHROMOVE_SKIP_FULL)await pixels(doc,4096);
  await api(paint+'/save-checkpoint',{revision:doc.revision});
  const job=await api(paint+'/backup',{revision:doc.revision,requestId:crypto.randomUUID()},202);
  const ready=await until(async()=>{
    const j=await api(route+'/jobs/'+job.id);
    if(j.status==='failed')throw Error(j.error);
    return j.status==='completed'&&j;
  },'归档');
  const file=await request(ready.archiveUrl);
  assert.ok(file.ok);
  const zip=await file.arrayBuffer();
  const stop=async()=>{const done=once(server,'exit');server.kill();await done;};
  const again=async folder=>{
    await stop();
    server=start(folder);
    await until(()=>fetch(base+'/api/health').then(r=>r.ok,()=>false),'重启');
  };
  const checkpoint=structuredClone(doc);
  await commands({op:'update',id:one.id,patch:{opacity:.17}});
  await again(data);
  const recovered=await api(route);
  assert.ok([checkpoint.revision,doc.revision].includes(recovered.revision));
  const expected=recovered.revision===doc.revision?doc:checkpoint;
  assert.deepEqual(recovered.paint.layers,expected.paint.layers);
  assert.deepEqual(recovered.paint.designSystem,expected.paint.designSystem);
  console.log('restarted after queued update, checkpoint',checkpoint.revision,'recovered',recovered.revision);
  await again(clean.path);
  const result=await fetch(base+'/api/projects/paint-import',{method:'POST',headers:{Origin:base,'Content-Type':'application/zip'},body:zip});
  const copy=await result.json();
  assert.ok(result.ok,copy.error);
  assert.deepEqual(copy.paint.designSystem,checkpoint.paint.designSystem);
  assert.equal(await pixels(copy,256),before);
  const opened=await api('/api/projects/'+copy.id+'/paint/commands',{revision:copy.revision,
    operations:[{op:'version',action:'open',id:'original'}]});
  assert.equal(opened.paint.layers.find(l=>l.id===one.id).opacity,one.opacity);
  console.log('PASS 4R clean profile offline migration, same pixels, linked components, alternate plan and crash recovery');
}finally{
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
