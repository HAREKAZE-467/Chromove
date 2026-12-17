// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
await using runDirectory=await createTestRun('chromove-stripes-');
const data=runDirectory.path;
const socket=net.createServer().listen(0,'127.0.0.1');
await once(socket,'listening');
const port=socket.address().port,base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
const server=spawn(process.execPath,['server.mjs','--port',String(port)],{cwd:new URL('..',import.meta.url),stdio:'inherit',
  env:{...process.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',PYTHONDONTWRITEBYTECODE:'1'}});
const headers={Origin:base,'Content-Type':'application/json'};
async function until(read,label){
  for(let i=0;i<300;i++){const result=await read();if(result)return result;await delay(100);}
  throw Error('等待超时：'+label);
}
async function api(route,body,status=200){
  const response=await fetch(base+route,body===undefined?{}:{method:'POST',headers,body:JSON.stringify(body)});
  const result=await response.json();
  assert.equal(response.status,status,JSON.stringify(result).slice(0,500));
  return result;
}
try{
  await until(()=>fetch(base+'/api/health').then(res=>res.ok,()=>false),'本地服务');
  let doc=await api('/api/projects',{workflowType:'pbr_paint',name:'UV 路径绘制',modelTemplate:'plane'},201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  const {surfacePathOps}=await import('../public/chromove-surface-pen.mjs');
  const ink={stroke:'#ff0000',strokeWidth:96,dash:[256,256,0],outlineWidth:64,outlineColor:'#0000ff'};
  const geometry={closed:false,anchors:[{point:[.125,.5]},{point:[.5,.5]},{point:[.875,.5]}]};
  const ops=surfacePathOps(geometry,ink,'4F stripe');
  const {documentId,layerId}=ops[1];
  const save=async operations=>doc=await api(paint+'/commands',{revision:doc.revision,operations});
  await save(ops);
  const getLayer=()=>doc.paint.imageDocuments[documentId].layers.find(l=>l.id===layerId);
  const update=shape=>({op:'image',action:'updateLayer',documentId,layerId,patch:{shape}});
  const read=async()=>{
    const response=await fetch(base+paint+'/live',{method:'POST',headers,
      body:JSON.stringify({revision:doc.revision,resolution:256,format:'pbr8'})});
    if(!response.ok)throw Error(await response.text());
    const bytes=Buffer.from(await response.arrayBuffer());assert.equal(bytes.length,256*256*15);
    return bytes;
  };
  const color=(frame,x,y)=>[...frame.subarray((y*256+x)*15,(y*256+x)*15+3)];
  const initial=await read(),original=structuredClone(getLayer());
  const red=(x,y)=>assert.deepEqual(color(initial,x,y),[255,0,0]);
  red(40,128);red(72,128);red(136,128);
  assert.deepEqual(color(initial,40,132),[0,0,255]);
  assert.deepEqual(color(initial,56,128),color(initial,5,128));
  const history=await api(paint+'/history');
  for(const bad of [{dash:[0,1,0]},{dash:[2,3,4097]},{outlineWidth:257},{outlineColor:'red'},{motif:['wave',0,0,0]},{motif:['bead',128,0,100]},
    {motif:['bad',64,0,0]},{lineCap:'flat'},{lineJoin:'tip'},{bands:[]},
    {bands:[[0,'#ffffff']]},{bands:Array(4).fill([8,'#111111'])},{bands:[[3,'rgb']]},{radialFill:true}]){
    await api(paint+'/commands',{revision:doc.revision,operations:[update({...original.shape,...bad})]},400);
    assert.equal((await api(route)).revision,doc.revision);
    assert.deepEqual(await api(paint+'/history'),history);
  }
  await save([update({...original.shape,dash:[256,256,256]})]);
  const shifted=await read();
  assert.deepEqual(color(shifted,40,128),color(initial,5,128));
  assert.deepEqual(color(shifted,56,128),[255,0,0]);
  doc=await api(paint+'/undo',{revision:doc.revision});
  assert.deepEqual(getLayer(),original);assert.ok((await read()).equals(initial));
  doc=await api(paint+'/redo',{revision:doc.revision});
  assert.ok((await read()).equals(shifted));
  const advanced={...original.shape,lineCap:'butt',lineJoin:'bevel',bands:[[32,'#00ff00'],[32,'#ffff00'],[32,'#00ffff']]};
  await save([update(advanced)]);
  const flat=await read();
  // Half-width 3 px, first border 4 px, then three 2 px bands.
  assert.deepEqual(color(flat,40,132),[0,0,255]);
  assert.deepEqual(color(flat,40,135),[0,255,0]);
  assert.deepEqual(color(flat,40,137),[255,255,0]);
  assert.deepEqual(color(flat,40,139),[0,255,255]);
  assert.deepEqual(color(flat,30,128),color(initial,5,128));
  await save([update({...advanced,lineCap:'square'})]);
  assert.deepEqual(color(await read(),30,128),[255,0,0]);
  doc=await api(paint+'/undo',{revision:doc.revision});
  assert.ok((await read()).equals(flat));
  const solid={...original.shape,strokeWidth:160};
  delete solid.dash;delete solid.outlineColor;delete solid.outlineWidth;
  const custom={samples:Array.from({length:32},(_,i)=>i>=9&&i<25?255:0)};
  for(const kind of ['diamond','wave','bead',custom]){
    await save([update({...solid,motif:[kind,512,0,0]})]);
    const row=await read();
    // Path starts at x=32, one 32px cycle, centreline at y=128.
    for(const x of [48,80,144])assert.deepEqual(color(row,x,131),[255,0,0]);
    for(const x of [64,96,128])assert.deepEqual(color(row,x,131),color(initial,5,128));
    await save([update({...solid,motif:[kind,512,-256,0]})]);
    const moved=await read();
    assert.deepEqual(color(moved,64,131),[255,0,0]);
    assert.deepEqual(color(moved,48,131),color(initial,5,128));
    doc=await api(paint+'/undo',{revision:doc.revision});
    assert.ok((await read()).equals(row));
  }
  console.log('PASS repeating diamond, wave, bead and custom alpha profile pixels, signed phase and undo');
  console.log('PASS 4F native pixels, dash interval, outer border, phase, invalid parameters and byte-exact undo/redo');
}finally{
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
