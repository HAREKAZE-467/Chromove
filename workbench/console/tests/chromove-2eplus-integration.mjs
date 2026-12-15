// SPDX-License-Identifier: GPL-3.0-only
import {panels} from './chromove-slot-fixture.mjs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import fs from 'node:fs/promises';
import {textureDisk} from '../texture-disk-cache.mjs';
import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
await using runDirectory=await createTestRun('chromove-2eplus-');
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
  const imported=await fetch(base+'/api/projects/gltf-import?name=Panels',{method:'POST',headers:{Origin:base},body:panels()});
  let doc=await imported.json();assert.equal(imported.status,201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';

  const slots=['Shell','Latch','Handle'], layers=(name,d=doc)=>name===d.source.material?d.paint.layers:d.paint.textureSets[name].layers;
  const edit=async(...operations)=>doc=await api(paint+'/commands',{revision:doc.revision,operations});
  const png='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVR4nO3OMQ0AIBAEsFeCKQwxnQjMQnDAQMLSoXsryXqpzX5rHCUgICAgICAgICAgICAgIPA7sAHTJVpIv2mwBwAAAABJRU5ErkJggg==';
  const img=await api(paint+'/assets',{revision:doc.revision,name:'badge.png',data:png},201);doc=img.document;
  const name='Latch',slot=edit=>({op:'textureSet',name,edit});
  await edit(slot({op:'add',kind:'fill',patch:{values:{color:'#884400',metallic:.1,roughness:.4}}}));
  await edit(slot({op:'add',kind:'decal',patch:{image:img.asset.id,space:'uv',x:.45,y:.5,scale:.25}}));
  const bin=process.env.CHROMOVE_CLI||path.resolve('arachne.exe');
  const env={...process.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',CHROMOVE_DEV_WORKSPACE:path.resolve('../..')};
  async function cli(...args){
    const {stdout}=await promisify(execFile)(bin,['--json','--project',doc.id,'decal',...args],{env,windowsHide:true,timeout:30000});
    return JSON.parse(stdout);
  }
  const id=layers(name).at(-1).id,original=structuredClone(doc.paint.layers);
  const listed=await cli('list','--slot',name);
  assert.equal(listed.layers[0].id,id);
  assert.equal(listed.slot,name);
  const cmd=['transform','--layer-id',id,'--space','uv','--dx','0.125','--request-id','plus-one','--if-revision',String(doc.revision)];
  await assert.rejects(cli(...cmd),e=>JSON.parse(e.stderr).code==='not_found');
  await assert.rejects(cli(...cmd,'--slot','invalid'),e=>JSON.parse(e.stderr).code==='wrong_slot');
  const plan=await cli(...cmd,'--slot',name,'--dry-run');
  assert.equal(plan.revision,doc.revision);
  const result=await cli(...cmd,'--slot',name);
  assert.ok(result.verification.otherSlotsUnchanged&&result.verification.maskUnchanged);
  assert.equal(result.slot,name);
  doc=await api(route);
  assert.deepEqual(doc.paint.layers,original);
  assert.equal(layers(name).at(-1).x,.575);
  await cli('undo','--request-id','plus-one','--if-revision',String(doc.revision));
  doc=await api(route);
  assert.equal(layers(name).at(-1).x,.45);
  console.log('PASS secondary slot list, denied implicit move, preflight, commit, isolation and undo');
  const cache=textureDisk(data,100);
  const key='a'.repeat(64);
  await cache.save(key,Buffer.from('ok'));
  assert.equal((await cache.read(key)).toString(),'ok');
  await fs.writeFile(path.join(data,'.texture-cache-v1',key+'.gz'),Buffer.from('corrupt'));
  assert.equal(await cache.read(key),null);
  assert.equal(await cache.read('../invalid'),null);
  assert.deepEqual((await api(route)).paint.layers,original);
  console.log('PASS derived cache corruption isolated');
  await edit({op:'textureLayout',layout:{[name]:{size:8192,tiles:[]}}});
  const exportOne=revision=>fetch(base+paint+'/texture-export',{method:'POST',headers,body:JSON.stringify({revision,textureSet:name,channel:'color'})});
  assert.ok(!(await exportOne(doc.revision-1)).ok);
  const start=Date.now();
  const image=await exportOne(doc.revision);
  if(!image.ok)throw Error(await image.text());
  const bytes=Buffer.from(await image.arrayBuffer());
  assert.equal(bytes.readUInt32BE(16),8192);assert.equal(bytes.readUInt32BE(20),8192);
  const file=path.join(data,'roundtrip.png');await fs.writeFile(file,bytes);
  await promisify(execFile)(process.env.ARACHNE_PYTHON||'python',['-c','import sys;from PIL import Image;i=Image.open(sys.argv[1]);i.load();assert i.size==(8192,8192);assert len(set(i.resize((128,128)).getdata()))>1',file],{windowsHide:true});
  assert.equal((await api(route)).revision,doc.revision);
  console.log('PASS 8K GLB channel PNG, stale revision rejected, decoded',bytes.length,Date.now()-start,'ms');
  const proposal=path.join(data,'review.json');
  await fs.writeFile(proposal,JSON.stringify([{id,space:'uv',delta:[.02,0,0]}]));
  const submit=['propose','--slot',name,'--file',proposal,'--request-id','plus-review','--if-revision',String(doc.revision)];
  const review=await cli(...submit);
  assert.equal(review.state,'paused');assert.equal(review.writes,0);
  assert.equal((await cli(...submit)).replayed,true);
  assert.equal((await cli('progress','--request-id','plus-review')).writes,0);
  const pending=(await api(route+'/tasks',{action:'status'})).task;
  assert.equal(pending.context.slot,name);
  assert.equal((await api(route)).revision,doc.revision);
  assert.deepEqual((await api(route)).paint.layers,original);
  console.log('PASS secondary slot collaborative proposal, no mutation, idempotent submission');
}finally{
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
