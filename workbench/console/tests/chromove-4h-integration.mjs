// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import {createTestRun} from './test-run-directory.mjs';
import {setTimeout as delay} from 'node:timers/promises';

await using runDirectory=await createTestRun('chromove-4h-');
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
// Three front panels across two sets. The second set has a back-facing
// duplicate just behind the middle panel, with a separate UV island.
function shell(){
  const arrays=[],accessors=[],bufferViews=[],meshes=[];
  let offset=0;
  function add(array,type,bounds={}){
    const id=arrays.length;
    arrays.push(Buffer.from(array.buffer));
    bufferViews.push({buffer:0,byteOffset:offset,byteLength:array.byteLength});
    offset+=array.byteLength;
    accessors.push({bufferView:id,type,componentType:type==='SCALAR'?5123:5126,count:type==='SCALAR'?6:4,...bounds});
    return id;
  }
  function quad(x,material,start,reverse=false){
    const z=reverse?-.02:0,s=reverse?-1:1;
    const POSITION=add(new Float32Array([x,-.5,z,x+1,-.5,z,x+1,.5,z,x,.5,z]),'VEC3',{min:[x,-.5,z],max:[x+1,.5,z]});
    const NORMAL=add(new Float32Array([0,0,s,0,0,s,0,0,s,0,0,s]),'VEC3');
    const end=start+.375;
    const TEXCOORD_0=add(new Float32Array([start,1,end,1,end,0,start,0]),'VEC2');
    const indices=add(new Uint16Array(reverse?[0,2,1,0,3,2]:[0,1,2,0,2,3]),'SCALAR');
    meshes.push({primitives:[{material,indices,attributes:{POSITION,NORMAL,TEXCOORD_0}}]});
  }
  quad(-1,0,.0625);quad(0,1,.0625);quad(1,0,.5625);quad(0,1,.5625,true);
  const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0,1,2,3]}],
    nodes:meshes.map((_,mesh)=>({mesh,name:['A','B','C','Reverse'][mesh]})),meshes,
    materials:['Outer','Core'].map(name=>({name,doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[.24,.24,.24,1]}})),
    buffers:[{uri:'shell.bin',byteLength:offset}],accessors,bufferViews};
  const form=new FormData();form.append('model',new Blob([JSON.stringify(gltf)]),'shell.gltf');
  form.append('attachment',new Blob([Buffer.concat(arrays)]),'shell.bin');
  return form;
}
try{
  await until(()=>fetch(base+'/api/health').then(r=>r.ok,()=>false),'临时服务');
  const {default:sharp}=await import('sharp');
  const {encodeDDS,checkDDS,referenceDDS}=await import('../public/chromove-dds.mjs');
  const response=await fetch(base+'/api/projects/gltf-import?name=Shell',{method:'POST',headers:{Origin:base},body:shell()});
  let doc=await response.json();assert.equal(response.status,201,doc.error);
  const paint='/api/projects/'+doc.id+'/paint',names=['Outer','Core'];
  const png=await sharp({create:{width:256,height:256,channels:4,background:'#ff0088'}}).png().toBuffer();
  const asset=await api(paint+'/assets',{revision:doc.revision,name:'band.png',data:png.toString('base64')},201);
  const projector={center:[.5,0,0],normal:[0,-1,0],up:[0,0,1],size:3,depth:.5,rotation:0,stretch:[1,.125]};
  doc=await api(paint+'/commands',{revision:asset.document.revision,operations:[
    {op:'surface',names,edit:{op:'add',kind:'decal',patch:{image:asset.asset.id,projector}}}
  ]});
  const id=doc.paint.layers.at(-1).id;
  assert.equal(doc.paint.textureSets.Core.layers.at(-1).id,id);
  async function check(n){
    const images=[];
    for(const textureSet of names){
      const r=await request(paint+'/live',{revision:doc.revision,textureSet,resolution:n,format:'pbr8'});
      if(!r.ok)throw Error(await r.text());
      const bytes=new Uint8Array(await r.arrayBuffer()),pixels=new Uint8Array(n*n*4);
      assert.equal(bytes.length,n*n*15);
      for(let i=0;i<n*n;i++){
        pixels.set(bytes.subarray(i*15,i*15+3),i*4);pixels[i*4+3]=bytes[i*15+13];
      }
      const dds=encodeDDS(pixels,n,n);
      checkDDS(dds,pixels,n,n);
      images.push(referenceDDS(dds,n,n));
    }
    const col=(im,x)=>Array.from({length:n},(_,y)=>Array.from(images[im].slice((y*n+x)*4,(y*n+x+1)*4)));
    const band=c=>c.flatMap(([r,g],i)=>r>220&&g<35?[i]:[]);
    const a=col(0,n*7/16-1),b=col(1,n/16),c=col(1,n*7/16-1),d=col(0,n*9/16);
    console.log(n,'front, back',[a,b,c,d,col(1,3*n/4)].map(x=>band(x).length));
    assert.deepEqual(a,b);assert.deepEqual(c,d);
    assert.ok(Math.abs(band(a).length-n*.375)<=2);
    assert.equal(band(col(1,3*n/4)).length,0);
    return band(a)[0];
  }
  const top=await check(256);await check(512);
  doc=await api(paint+'/commands',{revision:doc.revision,operations:[
    {op:'textureSet',name:'Core',edit:{op:'update',id,patch:{projector:{...projector,center:[.5,0,.0625]}}}}
  ]});
  assert.equal(Math.abs((await check(256))-top),16);
  doc=await api(paint+'/undo',{revision:doc.revision});
  assert.equal(await check(256),top);
  console.log('PASS three front objects, two sets, two UV seams, no back projection and linked edit');
}finally{
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
