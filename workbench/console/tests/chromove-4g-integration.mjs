// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import {createTestRun} from './test-run-directory.mjs';
import {setTimeout as delay} from 'node:timers/promises';

await using runDirectory=await createTestRun('chromove-4g-');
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
const op=(action,fields={})=>({op:'image',documentId:'design',action,...fields});
const update=(layerId,patch)=>op('updateLayer',{layerId,patch});
try{
  await until(()=>fetch(base+'/api/health').then(r=>r.ok,()=>false),'临时服务');
  let doc=await api('/api/projects',{workflowType:'pbr_paint',name:'局部变形回归',modelTemplate:'plane'},201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  const commands=async(...operations)=>{doc=await api(paint+'/commands',{revision:doc.revision,operations});};
  const layer=id=>doc.paint.imageDocuments.design.layers.find(l=>l.id===id);

  const {deflateSync,crc32}=await import('node:zlib');
  function art(size){
    const int=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
    const chunk=(kind,data)=>{const all=Buffer.concat([Buffer.from(kind),data]);return Buffer.concat([int(data.length),all,int(crc32(all))]);};
    const row=Buffer.alloc(4*size+1);row.fill(Buffer.from([135,80,210,255]),1);
    return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
      chunk('IHDR',Buffer.concat([int(size),int(size),Buffer.from([8,6,0,0,0])])),
      chunk('IDAT',deflateSync(Buffer.concat(Array(size).fill(row)))),chunk('IEND',Buffer.alloc(0))]).toString('base64');
  }
  await commands(op('create'));
  const {createSmoothMesh}=await import('../public/image-warp.mjs');
  const {createImageWarpDraft}=await import('../public/uv-selection-geometry.mjs');
  const logo='logo';
  const source=await api(paint+'/assets',{revision:doc.revision,name:'低清标志',data:art(128),
    imageLayer:{documentId:'design',layerId:logo,x:.5,y:.5,scale:.28}},201);
  doc=source.document;
  const warp=createSmoothMesh(4);
  warp.points[0]=[-.08,-.09];
  warp.pins=[6,7,8,11,12,13,16,17,18];
  await commands(update(logo,{warp}));
  assert.deepEqual(layer(logo).warp,warp);
  const high=await api(paint+'/assets',{revision:doc.revision,name:'高清标志',data:art(1024)},201);
  doc=high.document;
  await commands(update(logo,{asset:high.asset.id}));
  doc=await api(route);
  assert.deepEqual(layer(logo).warp,warp);
  assert.equal(layer(logo).asset,high.asset.id);
  const session=createImageWarpDraft({mode:'distort',original:layer(logo).warp});
  try{
    session.command({action:'startDrag',index:24,point:[1,1]});
    const next=session.move([1.04,.98],false);
    assert.ok(!next.invalid&&next.changed);
    for(const i of warp.pins)assert.deepEqual(next.warp.points[i],warp.points[i]);
    await commands(update(logo,{warp:next.warp}));
    doc=await api(paint+'/undo',{revision:doc.revision});
    assert.deepEqual(layer(logo).warp,warp);
    doc=await api(paint+'/redo',{revision:doc.revision});
    assert.deepEqual(layer(logo).warp,next.warp);
    console.log('PASS editable grid, protected patch, 128 to 1024 replacement, reopen, further edit, undo and redo');
  }finally{session.close();}
}finally{
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
