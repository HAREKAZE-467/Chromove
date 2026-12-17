import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
await using runDirectory=await createTestRun('chromove-4b-');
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
import {panels} from './chromove-slot-fixture.mjs';
try{
  await until(()=>fetch(base+'/api/health').then(res=>res.ok,()=>false),'本地服务');
  const imported=await fetch(base+'/api/projects/gltf-import?name=Panels',{method:'POST',headers:{Origin:base},body:panels()});
  let doc=await imported.json();assert.equal(imported.status,201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';

  const slots=['Shell','Latch','Handle'], layers=(name,d=doc)=>name===d.source.material?d.paint.layers:d.paint.textureSets[name].layers;
  const edit=async(...operations)=>doc=await api(paint+'/commands',{revision:doc.revision,operations});
  const travel=async kind=>doc=await api(paint+'/'+kind,{revision:doc.revision});
  const shot=async(name)=>{
    const r=await fetch(base+paint+'/live',{method:'POST',headers,body:JSON.stringify({revision:doc.revision,textureSet:name,resolution:256,format:'pbr8'})});
    if(!r.ok)throw Error(await r.text());return Buffer.from(await r.arrayBuffer());
  };
  const {default:sharp}=await import('sharp');
  const png=async(width,background)=>(await sharp({create:{width,height:width,channels:4,background}}).png().toBuffer()).toString('base64');
  const master=await png(2048,'#ff0088'),proxy=await png(256,'#1199ff');
  const upload=(data,decalTarget)=>api(paint+'/assets',{revision:doc.revision,name:'source.png',data,decalTarget},201);
  const unchanged=async(path,payload,status,pattern)=>{
    const history=await api(paint+'/history');
    const rejected=await api(paint+path,payload,status);
    if(pattern)assert.match(rejected.error,pattern);
    const current=await api(route);
    assert.equal(current.revision,doc.revision);
    assert.deepEqual(current.paint,doc.paint);
    assert.deepEqual(await api(paint+'/history'),history);
  };
  const src=await upload(master);doc=src.document;
  const image=src.asset.id;
  await edit({op:'add',kind:'decal',patch:{space:'uv',image,x:.5,y:.5,scale:.25}});
  const id=doc.paint.layers.at(-1).id,target={id,image};
  const move={op:'update',id,patch:{x:.35,y:.6}};
  const before=doc,initial=await shot(doc.source.material);
  const references=()=>api(paint+'/assets/'+image+'/references');
  const report=await references();
  assert.equal(report.integrity,'verified');
  assert.equal(report.users[0].id,id);
  assert.deepEqual(report.references,[['layers','0','image']]);
  const folder=path.join(data,'projects',doc.id,'assets');
  assert.equal(await fs.realpath(folder),folder);
  const file=path.join(folder,'paint-'+image+'.png');
  const history=await api(paint+'/history');
  await fs.rename(file,path.join(data,'detached.png'));
  assert.equal((await references()).integrity,'missing');
  await fs.writeFile(file,Buffer.from(proxy,'base64'),{flag:'wx'});
  assert.equal((await references()).integrity,'changed');
  const reconnected=await upload(master,target);
  assert.equal(reconnected.document.revision,doc.revision);
  assert.deepEqual(await references(),report);
  assert.deepEqual(await api(paint+'/history'),history);
  assert.ok(initial.equals(await shot(doc.source.material)));
  console.log('PASS 4C embedded PNG missing/changed detection, deduplicated reconnect, stable history and pixels');
  await edit(move);
  const moved=doc;
  await unchanged('/commands',{revision:before.revision,operations:[move]},409);
  await travel('undo');assert.deepEqual(doc.paint,before.paint);
  assert.ok(initial.equals(await shot(doc.source.material)));
  await travel('redo');assert.deepEqual(doc.paint,moved.paint);
  await unchanged('/assets',{revision:doc.revision,name:'proxy.png',data:proxy,decalTarget:target},400,/禁止降低/);
  const previous=doc;
  doc=(await upload(proxy,{...target,confirmDowngrade:true})).document;
  assert.equal(doc.revision,previous.revision+1);
  const small=doc.paint.layers.at(-1).image;
  assert.equal(doc.paint.assets[small].width,256);
  assert.ok(Buffer.from(await (await fetch(base+paint+'/assets/'+image)).arrayBuffer()).equals(Buffer.from(master,'base64')));
  await travel('undo');assert.deepEqual(doc.paint,previous.paint);
  await travel('redo');assert.equal(doc.paint.layers.at(-1).image,small);
  await edit({op:'update',id,patch:{image}});
  await unchanged('/commands',{revision:doc.revision,operations:[{op:'update',id,patch:{image:small}}]},400,/禁止降低/);
  console.log('PASS 4B.08 move, stale, 2048/256, original bytes, raw command, undo/redo, preview');
  const replaceImage={op:'update',id,patch:{image:small}};
  const approval={slot:doc.source.material,id,from:image,to:small};
  for(const invalid of [{id:'other'},{slot:'other'},{from:small},{to:image}]){
    await unchanged('/commands',{revision:doc.revision,operations:[replaceImage],confirmedReplacements:[{...approval,...invalid}]},400,/禁止降低/);
  }
  await edit(move);
  const state=doc;
  doc=await api(paint+'/commands',{revision:doc.revision,operations:[replaceImage],confirmedReplacements:[approval]});
  assert.equal(doc.paint.layers.find(l=>l.id===id).image,small);
  await travel('undo');assert.deepEqual(doc.paint,state.paint);
  const projector={center:[0,0,0],normal:[0,-1,0],up:[0,0,1],size:3,depth:1,rotation:12,crop:[.1,.05,.8,.95],bend:[3,5],stretch:[1,1.1]};
  await edit({op:'surface',names:slots,edit:{op:'add',kind:'decal',patch:{image,projector}}});
  const key=layers('Shell').at(-1).id;
  const index=await api(paint+'/design-index');
  assert.equal(index.projections.find(group=>group[0].id===key).length,3);
  assert.equal(index.assets.find(a=>a.id===image).users.length,4);
  const cli=async(...args)=>{
    const {stdout}=await promisify(execFile)(process.env.CHROMOVE_CLI??path.resolve('arachne.exe'),
      ['--json','--project',doc.id,'decal',...args],{windowsHide:true,timeout:30000,
        env:{...process.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',CHROMOVE_DEV_WORKSPACE:path.resolve('../..')}});
    return JSON.parse(stdout);
  };
  const originalLayers=slots.map(s=>layers(s).at(-1));
  const args=['transform','--slot','Latch','--layer-id',key,'--space','projector','--scale-by','0.8','--dx','0.1',
    '--if-revision',String(doc.revision),'--request-id','linked-move'];
  const plan=await cli(...args,'--dry-run');
  assert.ok(Math.abs(plan.operations[0].patch.projector.depth-.8)<1e-9);
  const done=await cli(...args);
  assert.deepEqual(plan.recipients,done.recipients);
  assert.deepEqual(done.recipients[0].slots.sort(),[...slots].sort());
  assert.ok(done.verification.maskUnchanged&&done.verification.nonRecipientsUnchanged);
  doc=await api(route);
  for(const slot of slots)assert.deepEqual(layers(slot).at(-1).projector,plan.operations[0].patch.projector);
  await cli('undo','--if-revision',String(doc.revision),'--request-id','linked-move');
  doc=await api(route);
  for(const [i,name] of slots.entries())assert.deepEqual(layers(name).at(-1),originalLayers[i]);
  console.log('PASS linked CLI transform from secondary receiver, preview matches all three, single undo');
  await edit({op:'update',id:key,patch:{locked:true}});
  const locked=await api(paint+'/history');
  await assert.rejects(cli('transform','--slot','Handle','--layer-id',key,'--space','projector','--dx','.1',
    '--if-revision',String(doc.revision),'--request-id','locked-move'),error=>JSON.parse(error.stderr).code==='locked');
  assert.deepEqual(await api(paint+'/history'),locked);
  assert.deepEqual((await api(route)).paint,doc.paint);
  await travel('undo');
  const highRevision=doc.revision;
  const hi=await upload(await png(3072,'#22ffcc'),{id:key,image});
  doc=hi.document;
  assert.equal(doc.revision,highRevision+1);
  for(const [i,name] of slots.entries())assert.deepEqual(layers(name).at(-1),{...originalLayers[i],image:hi.asset.id});
  assert.equal(doc.paint.layers.find(l=>l.id===id).image,image);
  assert.equal((await api(paint+'/assets/'+hi.asset.id+'/references')).users.length,3);
  await travel('undo');
  for(const [i,name] of slots.entries())assert.deepEqual(layers(name).at(-1),originalLayers[i]);
  console.log('PASS 4C high-resolution relink preserves three transforms, crop, bend and independent image');
  const change={op:'textureSet',name:'Latch',edit:{op:'update',id:key,patch:{projector:{...projector,size:1.5,depth:.5}}}};
  const prior=doc;
  const receipt=await api(paint+'/commands?receipt=design',{revision:doc.revision,operations:[change]});
  assert.deepEqual(receipt.changes.map(c=>c.slot).sort(),[...slots].sort());
  assert.ok(receipt.changes.every(c=>c.before.projector.depth===1&&c.after.projector.depth===.5));
  doc=await api(route);
  assert.equal(doc.revision,prior.revision+1);
  for(const name of slots)assert.equal(layers(name).at(-1).projector.depth,.5);
  await travel('undo');assert.deepEqual(doc.paint,prior.paint);
  await travel('redo');
  const add={op:'add',kind:'fill',patch:{name:'capacity'}};
  const count=64-layers('Handle').length;
  await edit(...Array.from({length:count},()=>({op:'textureSet',name:'Handle',edit:add})));
  assert.equal(layers('Handle').length,64);
  await unchanged('/commands',{revision:doc.revision,operations:[{op:'update',id,patch:{x:.7}},{op:'surface',names:slots,edit:{op:'add',kind:'paint'}}]},400);
  await travel('undo');assert.equal(layers('Handle').length,64-count);
  console.log('PASS 4B.09 three receivers, scoped read, full final stack rejects without history or revision drift');
}finally{
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
