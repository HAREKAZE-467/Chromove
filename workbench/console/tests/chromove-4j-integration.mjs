// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import {createTestRun} from './test-run-directory.mjs';
import {setTimeout as delay} from 'node:timers/promises';

await using runDirectory=await createTestRun('chromove-4j-');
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
  let doc=await api('/api/projects',{workflowType:'pbr_paint',name:'工程引用',modelTemplate:'plane'},201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  const commands=async(...operations)=>{doc=await api(paint+'/commands',{revision:doc.revision,operations});};
  const png='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVR4nO3OMQ0AIBAEsFeCKQwxnQjMQnDAQMLSoXsryXqpzX5rHCUgICAgICAgICAgICAgIPA7sAHTJVpIv2mwBwAAAABJRU5ErkJggg==';
  const asset=await api(paint+'/assets',{revision:doc.revision,name:'图标.png',data:png},201);doc=asset.document;
  const image=asset.asset.id;
  await commands(...Array.from({length:5},(_,i)=>({op:'add',kind:'decal',patch:{
    name:'标识 '+(i+1),space:'uv',image,x:.1+.2*i,y:.5,scale:.11+i*.006,rotation:10*i,
    maskEnabled:true,maskBase:.55+i*.1,opacity:1-i*.05,values:{color:'#efb643',roughness:.15*i,metallic:.9}}})));
  const lib='/api/personal-library';
  const saved=await api(lib+'/saveImages',{projectId:doc.id,projectRevision:doc.revision,revision:0,
    patches:{[image]:{favorite:true,tags:['分类：作品']}}});
  const id=saved.ids[0],item=saved.state.items[id],revision=saved.state.revision;
  const second=await api('/api/projects',{workflowType:'pbr_paint',name:'同源',modelTemplate:'plane'},201);
  const copy=await api('/api/projects/'+second.id+'/paint/library-import',{revision:second.revision,libraryRevision:revision,ids:[id]});
  const result=await api(lib+'/'+id+'/references');
  assert.deepEqual(result.unreadable,[]);
  assert.equal(result.matches.length,2);
  assert.equal(result.matches.find(m=>m.id===doc.id).layers.length,5);
  assert.equal(result.matches.find(m=>m.id===second.id).layers.length,0);
  const browser=await chromium.launch({executablePath:process.env.ARACHNE_BROWSER});
  try{
    const context=await browser.newContext();
    const pages=await Promise.all([context.newPage(),context.newPage()]);
    for(const page of pages)await page.goto(base+'/api/health');
    const transfer=await pages[0].evaluate(async({doc,item,revision})=>{
      const drag=await import('/chromove-library-drag.mjs');
      const dt=new DataTransfer();
      drag.startPersonalImage(dt,doc,revision,item);
      return Object.fromEntries(dt.types.map(k=>[k,dt.getData(k)]));
    },{doc,item,revision});
    for(const page of pages){
      const check=await page.evaluate(async({doc,transfer,state})=>{
        const drag=await import('/chromove-library-drag.mjs'),dt=new DataTransfer();
        for(const [k,v] of Object.entries(transfer))dt.setData(k,v);
        return [drag.readTicket(dt,doc,state)?.item.id,drag.readTicket(dt,doc,null)?.item.id,
          drag.readTicket(dt,{...doc,revision:0},state),drag.readTicket(dt,doc,{...state,revision:-1})];
      },{doc,transfer,state:saved.state});
      assert.deepEqual(check,[id,id,null,null]);
    }
  }finally{await browser.close();}
  await api(lib+'/remove',{revision,id});
  assert.ok((await api('/api/projects/'+second.id)).paint.assets[image]);
  console.log('PASS 4J two same-origin windows, stale rejection, same-source project references and independent copy');
}finally{
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
