// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import {createTestRun} from './test-run-directory.mjs';
import {setTimeout as delay} from 'node:timers/promises';

await using runDirectory=await createTestRun('chromove-4l-');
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
  let doc=await api('/api/projects',{workflowType:'pbr_paint',name:'全局样式',modelTemplate:'plane'},201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  const commands=async(...operations)=>{doc=await api(paint+'/commands',{revision:doc.revision,operations});};
  const png='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVR4nO3OMQ0AIBAEsFeCKQwxnQjMQnDAQMLSoXsryXqpzX5rHCUgICAgICAgICAgICAgIPA7sAHTJVpIv2mwBwAAAABJRU5ErkJggg==';
  const asset=await api(paint+'/assets',{revision:doc.revision,name:'图标.png',data:png},201);doc=asset.document;
  const image=asset.asset.id;
  await commands(...Array.from({length:5},(_,i)=>({op:'add',kind:'decal',patch:{
    name:'标识 '+(i+1),space:'uv',image,x:.1+.2*i,y:.5,scale:.11+i*.006,rotation:10*i,
    maskEnabled:true,maskBase:.55+i*.1,opacity:1-i*.05,values:{color:'#efb643',roughness:.15*i,metallic:.9}}})));
  const {paletteDefaults}=await import('../public/chromove-global-styles.mjs');
  await commands(...['A','B','C'].map(name=>({op:'add',kind:'fill',patch:{name}})));
  const [a,b,c]=doc.paint.layers.filter(l=>l.kind==='fill').map(l=>l.id);
  const layer=id=>doc.paint.layers.find(l=>l.id===id);
  const original=structuredClone(layer(c));
  const documentId='design';
  const imageOp=(action,fields)=>({op:'image',action,documentId,...fields});
  await commands(imageOp('create',{patch:{width:1024,height:1024,name:'画布'}}),
    ...['art','border'].map(layerId=>imageOp('addLayer',{layerId,kind:'image',
      patch:{asset:image,x:.5,y:.5,scale:.26}})));
  const label=await api(paint+'/text',{documentId,revision:doc.revision,placement:{x:.5,y:.5},
    text:{content:'A17',font:'sourceHan',fontSize:72,weight:500,tracking:2,color:'#dd0088',align:'left'}},201);
  doc=label.document;
  const pic=id=>doc.paint.imageDocuments[documentId].layers.find(l=>l.id===id);
  const bindings=[{id:a,mode:'primary'},{id:b,mode:'accent'},{documentId,id:'art',mode:'gradient'},
    {documentId,id:'border',mode:'outline'},{documentId,id:label.layerId,mode:'text'}];
  const apply=(primary,accent,tracking,reset=false)=>commands({op:'globalStyle',
    palette:{...paletteDefaults,primary,accent,tracking},bindings:bindings.map(b=>({...b,reset}))});
  await apply('#110022','#330055',6);
  assert.equal(layer(a).values.color,'#110022');
  assert.equal(pic('border').styles.outline.color,'#330055');
  assert.equal(pic('art').styles.gradient.start,'#110022');
  await commands({op:'update',id:b,patch:{values:{...layer(b).values,color:'#114488'}}});
  const rev=doc.revision;
  await apply('#223344','#556677',14);
  assert.equal(doc.revision,rev+1);
  doc=await api(route);
  assert.equal(pic(label.layerId).text.content,'A17');
  assert.equal(pic(label.layerId).text.tracking,14);
  assert.equal(pic(label.layerId).text.color,'#223344');
  assert.equal(pic('art').asset,image);
  assert.equal(pic('art').styles.gradient.end,'#556677');
  assert.equal(layer(b).values.color,'#114488');
  assert.deepEqual(layer(c),original);
  await apply('#778899','#667788',15,true);
  assert.equal(layer(b).values.color,'#667788');
  doc=await api(paint+'/undo',{revision:doc.revision});
  assert.equal(layer(b).values.color,'#114488');
  assert.equal(pic(label.layerId).text.tracking,14);
  console.log('PASS 4L linked palette, gradient, outline, typography, override reset, original asset identity and single undo');
}finally{
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
