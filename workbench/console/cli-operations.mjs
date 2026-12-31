// SPDX-License-Identifier: GPL-3.0-only
import {randomUUID} from 'node:crypto';
import {brief} from './paint-batch.mjs';
import {compile,target,requireAction as check} from './cli-edits.mjs';
import {surfaceAction} from './cli-surface.mjs';

function job(a){
  check(typeof a.jobId==='string'&&/^[\w-]{1,100}$/.test(a.jobId),'invalid_job_id');
  return '/jobs/'+a.jobId;
}
export async function perform(def,a,ctx){
  const {doc,call,revision,requestId,work}=ctx;
  const {paint,source}=doc,name=def.id,base={revision,requestId};
  if(def.mode==='edit'||name==='edit.batch'){
    const steps=name==='edit.batch'?a.steps:[{action:name,args:a}];
    const result=await work({...base,operations:compile(steps,ctx)});
    if(name==='canvas.create')result.documentId=result.refs.canvas0;
    if(name==='canvas.add')result.layerId=result.refs.canvas0;
    return result;
  }
  if(name.startsWith('export.game')||['export.request','export.retry','export.status','export.withdraw'].includes(name))return (await import('./cli-delivery.mjs')).delivery(name,a,ctx);
  if(['design.targets','design.styles','design.tile','design.theme','design.repeat'].includes(name))
    return (await import('./cli-design.mjs')).designAction(name,a,ctx);
  if(name.startsWith('studio.'))return (await import('./cli-studio.mjs')).studioAction(name,a,ctx);
  if(name.startsWith('surface.')||name.startsWith('uv.'))return surfaceAction(name,a,ctx);
  if(name.startsWith('native.'))return (await import('./cli-native.mjs')).nativeAction(name,a,ctx);
  if(name.startsWith('assistant.')||name==='layer.adjust')return (await import('./cli-assistant.mjs')).assistantAction(name,a,ctx);
  if(name.startsWith('collection.')||(name.startsWith('mesh.')&&!['mesh.edit','mesh.status'].includes(name))||name==='render.bookmark')
    return (await import('./cli-geometry.mjs')).geometryAction(name,a,ctx);
  if(name.startsWith('element.')){
    const {search,resolveElement}=await import('./public/element-catalog.mjs');
    if(name==='element.search'){
      const hits=search(a.query),offset=a.offset??0;
      return {total:hits.length,results:hits.slice(offset,offset+24).map(({id,name,category,version})=>({id,name,category,version}))};
    }
    const element={id:a.element,version:a.version??1};
    const {params,viewBox}=resolveElement(element);
    if(name==='element.describe')return {element,params,viewBox};
    const r=await call('/paint/elements',{...base,element,op:'place',documentId:a.documentId,values:a.values??{},
      widthPx:a.widthPx,centerPx:a.centerPx,rotationDeg:a.rotationDeg??0});
    return {revision:r.document?.revision??r.revision,layerIds:r.layerIds,documentId:a.documentId,warnings:r.warnings};
  }
  if(name==='observe.history')return {evidence:await call('/visual')};
  if(name==='observe.release')return call('/visual/release',{});
  if(name.startsWith('observe.')||name==='export.channel'){
    const options=name==='observe.composition'?{kind:'model',views:['front-left','front-right','player'],...a}:
      name==='export.channel'?{size:4096,...a,kind:'channel',bypass:true}:{...a,kind:name.slice(8)};
    if(name==='observe.layer'&&!a.layerId)options.layerId=target({slot:a.textureSet},ctx).id;
    if(name==='observe.canvas')check(a.documentId,'canvas_required',422,{missing:['documentId']});
    return {observation:(await work({revision,since:revision,observe:options})).observation};
  }
  switch(name){
    case 'design.round':return work({round:{...a,...base}});
    case 'design.status':return work({round:{...a,action:'status'}});
    case 'layer.list':return brief(doc,a);
    case 'layer.get':return target(a,ctx);
    case 'scene.collections':return {collections:paint.sceneCollections??{}};
    case 'render.settings':return {camera:paint.renderCamera,lighting:paint.renderLighting,optics:paint.renderOptics,
      appearance:paint.renderAppearance,preset:paint.renderPreset,bookmarks:paint.renderBookmarks,visibility:paint.renderVisibility};
    case 'render.batch':return call('/paint/render-batch',{...a.options,...base});
    case 'render.retry':return {job:await call('/paint/render-retry',{...base,jobId:a.jobId})};
    case 'scene.list':return {scene:await call('/paint/render-objects')};
    case 'material.list':return {primary:source.material,sets:Object.keys(paint.textureSets??{}),
      slots:(await call('/paint/render-objects')).textureSlots};
    case 'mesh.status':{
      const {status,modelSha256,objects,format,error}=await call('/viewport');
      return {status,modelSha256,objects,format,error};
    }
    case 'mesh.edit':{
      const {type,...args}=a.operation;
      check(['buildParts','buildLofts','duplicateObjects'].includes(type),'unsupported_mesh_action');
      const action=type==='buildParts'?'build':type==='buildLofts'?'loft':'mesh';
      return (await import('./cli-assistant.mjs')).assistantAction('assistant.'+action,
        action==='mesh'?{operation:type,axis:'X',count:2,mm:1,...args}:args,ctx);
    }
    case 'asset.list':return {assets:Object.values(paint.assets??{}).map(({id,name,width,height})=>({id,name,width,height}))};
    case 'asset.import':{
      const layer=a.imageLayer;
      const imageLayer=layer?{documentId:layer.documentId,layerId:randomUUID(),x:layer.x,y:layer.y,scale:layer.scale}:undefined;
      const r=await call('/paint/assets?receipt=1',{revision,name:a.name,data:a.data,imageLayer});
      return {revision:r.revision??r.document.revision,asset:r.asset.id,layerId:imageLayer?.layerId,
        changed:r.changed,reused:r.reused};
    }
    case 'canvas.list':return {canvases:Object.entries(paint.imageDocuments??{}).map(([id,d])=>({
      id,name:d.name,width:d.width,height:d.height,layers:d.layers.map(({id,name,kind,locked})=>({id,name,kind,locked}))}))};
    case 'project.dependencies':return {dependencies:await call('/dependencies')};
    case 'project.migrate':return call(job(a)+'/migration',{revision,evidenceIds:a.evidenceIds??[]});
    case 'history.list':return {history:await call('/paint/history')};
    case 'history.undo':
    case 'history.redo':return call('/paint/'+name.slice(8)+'?receipt=1',{revision,steps:a.steps??1});
    case 'history.checkpoint':return call('/paint/save-checkpoint',{revision,name:a.name});
    case 'poster.create':{
      const r=await call('/paint/artboards',{...a.options,...base});
      return {revision:r.document?.revision??r.revision,documentIds:r.documentIds};
    }
    case 'export.backup':
    case 'export.preview':
    case 'render.start':return {job:await call('/paint/'+(name==='render.start'?'render':name.slice(7)),{...a,...base})};
    case 'job.log':return {log:await call(job(a)+'/log')};
    case 'viewport.prepare':return call('/viewport',{});
    case 'viewport.controls':return call('/ui/run',{action:'query',prefix:a.prefix??''});
    case 'viewport.observe':{
      const observation=await call('/ui/run',{action:'observe',options:{...a,revision,kind:'viewport'}});
      check(observation.passed&&observation.revision===revision,observation.error??'viewport_changed',409);
      return {observation};
    }
    case 'job.status':return {job:await call(job(a))};
    case 'job.list':return {jobs:await call('/jobs')};
    case 'job.cancel':return {job:await call('/paint/cancel',{revision,jobId:a.jobId})};
    default:throw Error('unsupported_action');
  }
}
