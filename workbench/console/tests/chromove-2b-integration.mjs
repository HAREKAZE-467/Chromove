import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('chromove-design-');
const data=runDirectory.path;
const socket=net.createServer().listen(0,'127.0.0.1');
await once(socket,'listening');
const port=socket.address().port,base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
const server=spawn(process.execPath,['server.mjs','--port',String(port)],{cwd:new URL('..',import.meta.url),stdio:'inherit',
  env:{...process.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',PYTHONDONTWRITEBYTECODE:'1'}});
let browser;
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
import {finishOps,styleOps,surfacePattern} from '../public/chromove-design-ops.mjs';
import {rename,readFile} from 'node:fs/promises';
import path from 'node:path';
import {newMaskEffect} from '../public/paint-mask-effects.mjs';
import {primitiveGlb} from '../primitive-model.mjs';
try{
  await until(()=>fetch(base+'/api/health').then(r=>r.ok,()=>false),'本地服务');
  let doc=await api('/api/projects',{workflowType:'pbr_paint',modelTemplate:'plane',name:'图案研究'},201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  assert.equal(doc.paint.layers.length,0);
  const commands=async(...operations)=>doc=await api(paint+'/commands',{revision:doc.revision,operations});
  const png='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVR4nO3OMQ0AIBAEsFeCKQwxnQjMQnDAQMLSoXsryXqpzX5rHCUgICAgICAgICAgICAgIPA7sAHTJVpIv2mwBwAAAABJRU5ErkJggg==';
  const newPng='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKklEQVR4nO3NsQ0AAAjDsP5/Gz/BE3SzlDnOTqp17wAAAAAAAAAAAOCxA1SvLGow048dAAAAAElFTkSuQmCC';
  const asset=await api(paint+'/assets',{revision:doc.revision,name:'图标.png',data:png},201);doc=asset.document;
  const image=asset.asset.id;
  await commands(...Array.from({length:5},(_,i)=>({op:'add',kind:'decal',patch:{
    name:'标识 '+(i+1),space:'uv',image,x:.1+.2*i,y:.5,scale:.11+i*.006,rotation:10*i,
    maskEnabled:true,maskBase:.55+i*.1,opacity:1-i*.05,values:{color:'#efb643',roughness:.15*i,metallic:.9}}})));
  const initial=structuredClone(doc.paint.layers),ids=[0,2,4].map(i=>initial[i].id);
  const replace=(targets,revision=doc.revision)=>fetch(base+paint+'/assets',{method:'POST',headers,
    body:JSON.stringify({name:'修改.png',data:newPng,revision,decalTarget:{id:ids[0],ids:targets,image}})});
  for(const keys of [[...ids,'missing'],[...ids,ids[0]],[]])assert.ok(!(await replace(keys)).ok);
  assert.deepEqual((await api(route)).paint,doc.paint);
  await commands({op:'update',id:ids[2],patch:{locked:true}});
  assert.ok(!(await replace(ids)).ok);assert.equal((await api(route)).revision,doc.revision);
  await commands({op:'update',id:ids[2],patch:{locked:false}});
  initial[4].locked=false;
  const response=await replace(ids);const result=await response.json();assert.equal(response.status,201,JSON.stringify(result).slice(0,220));
  doc=result.document;assert.notEqual(image,result.asset.id);
  const changed=initial.map(l=>ids.includes(l.id)?{...l,image:result.asset.id}:l);
  assert.deepEqual(doc.paint.layers,changed);
  doc=await api(paint+'/undo',{revision:doc.revision});assert.deepEqual(doc.paint.layers,initial);
  doc=await api(paint+'/redo',{revision:doc.revision});assert.deepEqual(doc.paint.layers,changed);
  console.log('PASS 3/5 image updates in one revision, rollback, mask, transforms, channels, undo/redo');
  // Only move the fixture's generated PNG, in this run's own temporary project.
  assert.match(doc.id,/^[a-f0-9-]+$/);assert.match(result.asset.id,/^[a-f0-9]{64}$/);
  const file=path.resolve(data,'projects',doc.id,'assets','paint-'+result.asset.id+'.png');
  assert.ok(file.startsWith(path.resolve(data)+path.sep));
  await rename(file,file+'.offline');
  const recovered=await api(paint+'/assets',{revision:doc.revision,name:'找回.png',data:newPng,
    decalTarget:{id:ids[0],image:result.asset.id,ids}},201);
  assert.deepEqual(await readFile(file),await readFile(file+'.offline'));
  assert.equal(recovered.document.revision,doc.revision);
  console.log('PASS missing asset recovered from same source with no revision drift');
  const documentId='logo';
  await commands({op:'image',action:'create',documentId,patch:{name:'设计',width:256,height:256}},
    {op:'image',action:'addLayer',kind:'pixel',layerId:'draw',documentId});
  const link={documentId,source:image,output:result.asset.id,target:{id:ids[0],image:result.asset.id},members:ids};
  await api(paint+'/artwork-links',{revision:doc.revision,link});
  assert.deepEqual((await api(paint+'/artwork-links')).links,[link]);
  const job=await api(paint+'/backup',{revision:doc.revision,requestId:'design-roundtrip'},202);
  const ready=await until(async()=>{const j=await api(route+'/jobs/'+job.id);if(j.status==='failed')throw Error(j.error);return j.status==='completed'&&j;},'迁移');
  const transfer=await api(route+'/jobs/'+ready.id+'/migration',{revision:doc.revision});
  assert.equal(transfer.count,1);
  const bytes=await (await fetch(base+transfer.url)).arrayBuffer();
  const imported=await fetch(base+'/api/projects/paint-import',{method:'POST',headers:{Origin:base,'Content-Type':'application/zip'},body:bytes});
  const copy=await imported.json();assert.equal(imported.status,201,JSON.stringify(copy).slice(0,140));
  assert.deepEqual(copy.paint.layers,changed);
  assert.deepEqual((await api('/api/projects/'+copy.id+'/paint/artwork-links')).links,[link]);
  const migrated=await api('/api/projects/'+copy.id+'/paint/assets',{revision:copy.revision,name:'再次回贴.png',
    data:png,decalTarget:{image:result.asset.id,id:ids[0],ids}},201);
  assert.deepEqual(migrated.document.paint.layers,initial);
  console.log('PASS archive preserves selected members and editable source, reapply after migration');
  const beforeModel=doc;
  const addModel=async()=>fetch(base+paint+'/canvas-model?revision='+doc.revision,{method:'POST',
    headers:{Origin:base,'Content-Type':'model/gltf-binary'},body:await primitiveGlb('cube')});
  const attached=await addModel();doc=await attached.json();assert.equal(attached.status,200,JSON.stringify(doc).slice(0,280));
  assert.equal(doc.id,beforeModel.id);assert.deepEqual(doc.paint,beforeModel.paint);
  assert.notEqual(doc.source.uvSha256,beforeModel.source.uvSha256);
  assert.ok(!(await addModel()).ok);
  doc=await api(paint+'/undo',{revision:doc.revision});assert.deepEqual(doc.source,beforeModel.source);
  doc=await api(paint+'/redo',{revision:doc.revision});assert.deepEqual(doc.paint,beforeModel.paint);
  console.log('PASS attach model, block repeated replacement, undo and redo with the same project');
  const pixels=async()=>{
    const res=await fetch(base+paint+'/live',{method:'POST',headers,body:JSON.stringify({revision:doc.revision,resolution:256,format:'pbr8'})});
    if(!res.ok)throw Error(await res.text());const data=new Uint8Array(await res.arrayBuffer());assert.equal(data.length,256*256*15);return data;
  };
  const before=await pixels();
  const mark=doc.paint.layers[0];
  for(const [mode,key] of [['roughness',4],['height',9]]){
    await commands(...finishOps(mark,mode,.96));
    const next=await pixels();let changed=0;
    for(let i=0;i<before.length;i++)if(before[i]!==next[i]){assert.equal(i%15,key);changed++;}
    assert.ok(changed>0,mode+' must affect rendered pixels');
    doc=await api(paint+'/undo',{revision:doc.revision});assert.deepEqual(await pixels(),before);
  }
  await commands(...finishOps(mark,'gold',1),...styleOps(mark,doc.paint.assets[mark.image],'foil',{
    color:'#ffd040',end:'#ffeedd',angle:45,gradient:true,overlay:true,outline:true,width:2,pattern:image,opacity:.35}));
  assert.equal(doc.paint.imageDocuments.foil.layers.at(-1).clipped,true);
  assert.equal(doc.paint.layers[0].values.metallic,1);
  console.log('PASS isolated roughness and height live pixels and non-destructive outline/overlay/gradient/pattern');
  await commands(...surfacePattern({anchors:[{point:[.1,.2]},{point:[.9,.8]}]},image,7,.05));
  assert.equal(doc.paint.layers.at(-1).name,'图案 · 7');
  const groupName='可复用蒙版';
  await commands({op:'add',kind:'paint',patch:{name:'笔触',anchorPoint:true}});
  const anchor=doc.paint.layers.at(-1).id;
  const effects=[{kind:'anchor',source:anchor,channel:'coverage',enabled:true,opacity:1,blend:'replace'},
    {...newMaskEffect('edgeWear'),blend:'add',width:6},{...newMaskEffect('surfaceNoise'),opacity:.2,blend:'subtract'}];
  await commands({op:'add',kind:'fill',patch:{name:'高光',values:{color:'#cca080',roughness:.3,metallic:.72},
    maskStrokeOrder:'after',maskEnabled:true,maskEffects:effects}});
  const coat=doc.paint.layers.at(-1).id;
  await commands({op:'stroke',target:'mask',id:coat,stroke:{uv:true,rect:[.3,.3,.38,.42],value:0,opacity:1}},
    {op:'group',ids:[anchor,coat],patch:{name:groupName}});
  const savePreset=async(project,group)=>{
    const library=await api('/api/personal-library');
    return api('/api/personal-library/save',{revision:library.revision,projectId:project.id,
      projectRevision:project.revision,resourceId:group.id,kind:'smartMaterials'});
  };
  const recipe=await savePreset(doc,doc.paint.layers.find(l=>l.name===groupName));
  const applyTo=async(template,source)=>{
    const target=await api('/api/projects',{workflowType:'pbr_paint',name:'复用 '+template,modelTemplate:template},201);
    const path='/api/projects/'+target.id+'/paint';
    const result=await api(path+'/library-import',{id:source.item.id,libraryRevision:(await api('/api/personal-library')).revision,revision:target.revision});
    return {path,target:result.document};
  };
  const readings=[];
  for(const template of ['plane','cube']){
    const {path,target}=await applyTo(template,recipe);
    const [,marks,fill]=target.paint.layers;
    assert.notEqual(marks.id,anchor);assert.equal(fill.maskEffects[0].source,marks.id);
    assert.equal(fill.maskStrokes.length,1);
    const live=async d=>{
      const r=await fetch(base+path+'/live',{method:'POST',headers,body:JSON.stringify({revision:d.revision,resolution:256,format:'pbr8'})});
      if(!r.ok)throw Error(await r.text());
      const b=Buffer.from(await r.arrayBuffer());return b.filter((v,i)=>i%15===0);
    };
    const rgb=await live(target);
    const edited=await api(path+'/commands',{revision:target.revision,operations:[{op:'update',id:fill.id,patch:{
      maskEffects:[fill.maskEffects[0],fill.maskEffects[2],{...fill.maskEffects[1],enabled:false}]}}]});
    assert.deepEqual((await api(path.slice(0,-6))).paint,edited.paint);
    const disabled=await live(edited);
    readings.push(rgb.reduce((sum,v,i)=>sum+Number(v!==disabled[i]),0));
  }
  assert.ok(readings[1]>readings[0],JSON.stringify(readings));
  console.log('PASS smart material across models, local anchor IDs, mask repairs, effect reorder and toggle',readings);
  const baked=await api(paint+'/mesh-bake',{revision:doc.revision,resolution:512,idSource:'material'});
  const masked=await api(paint+'/mesh-mask',{revision:baked.revision,mode:'convex',layerId:coat,image:baked.maps.curvature});
  doc=await api(route);assert.equal(doc.revision,masked.revision);
  const meshSource=doc.paint.layers.find(l=>l.id===coat);
  assert.equal(meshSource.meshRecipe.mode,'convex');
  const maskRecipe=await savePreset(doc,doc.paint.layers.find(l=>l.name===groupName));
  const rebound=await applyTo('plane',maskRecipe);
  const liveMask=rebound.target.paint.layers.at(-1);
  assert.equal(liveMask.meshRecipe.mask,liveMask.mask);
  assert.notEqual(liveMask.mask,meshSource.mask);
  assert.equal(liveMask.maskStrokes.length,1);
  const rollback=await api(rebound.path+'/undo',{revision:rebound.target.revision});
  assert.equal(rollback.paint.layers.length,0);
  console.log('PASS curvature mask rebuilt on target mesh with manual strokes, one undo');
  const current=await api(route);
  assert.deepEqual(current.paint,doc.paint);
  await commands(...[0,1,2].map(i=>({op:'add',kind:'decal',patch:{name:'裁切贴花 '+i,image,
    projector:{center:[0,0,0],normal:[0,-1,0],up:[0,0,1],size:1,depth:1,rotation:i*18,
      crop:[i*.1,.15,.9,.93],stretch:[i===1?-1.2:.8,.6+i*.1]}}})));
  const cropped=doc.paint.layers.slice(-3);
  const replaced=await api(paint+'/assets',{revision:doc.revision,name:'裁切换图.png',data:newPng,
    decalTarget:{id:cropped[0].id,image,ids:cropped.map(l=>l.id)}},201);
  assert.deepEqual(replaced.document.paint.layers.slice(-3),cropped.map(l=>({...l,image:result.asset.id})));
  console.log('PASS cropped, stretched and mirrored projectors preserved across replacement');

}finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}

