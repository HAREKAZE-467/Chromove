// SPDX-License-Identifier: GPL-3.0-only
import {createHash,randomUUID} from 'node:crypto';
import {viewFor} from './public/chromove-model-layers.mjs';
import {layerLockOwner} from './public/paint-layer-tree.mjs';

const stable=(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
  Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v;
export function viewKey(doc,settings,materialKey){
  const {source,paint,modeling}=doc;
  if(source.format!=='glb')throw Error('请先为工程选择 GLB 模型');
  const painted=settings.finish==='paint';
  const materials=painted?[source.material,...Object.keys(paint.textureSets??{}).sort()]
    .map(name=>{
      const {base,baseChannels,layers,materialGraph}=name===source.material?paint:paint.textureSets[name];
      return [name,materialKey(name),base,baseChannels,materialGraph,
        layers.filter(l=>!l.reference).map(({name,locked,...appearance})=>appearance)];
    }):null;
  // The canvas is not an input unless it is used as a material map.
  return createHash('sha256').update(JSON.stringify({version:settings.sea?3:2,settings,modeling,workingSpace:painted?paint.workingColorSpace:null,
    glb:source.files?.[source.reviewSource],uv:source.uvSha256,materials,
    overrides:painted?paint.sourceMaterials:null,uvTransfers:painted?paint.uvTransfers:null,
    visibility:paint.renderVisibility},stable)).digest('hex');
}

export function planView(doc,{documentId,layerId,settings,key},main,shadow,background){
  const {paint}=doc,ops=[];
  const target=documentId?paint.imageDocuments?.[documentId]:null;
  if(documentId&&!target)throw Error('找不到目标画布');
  if(layerId&&!target)throw Error('请选择模型图层所在画布');
  const id=documentId||randomUUID(),layers=target?.layers??[];
  const previous=layerId?viewFor(paint,id,layerId):null;
  if(layerId&&(!previous||previous.layerId!==layerId))throw Error('模型图层已变化，请重新打开');
  const command=(action,rest)=>ops.push({op:'image',documentId:id,action,...rest});
  if(!target)command('create',{patch:{name:'摄影棚',width:settings.size,height:settings.size,colorSpace:'srgb'}});
  const body=previous?.layerId||randomUUID();
  const title='模型视图 '+((paint.modelViews?.length??0)+1);
  const side=Math.min(target?.width??settings.size,target?.height??settings.size);
  const anchor=layers.find(l=>l.id===body);
  const pose=anchor?Object.fromEntries(['x','y','scale','stretch','rotation'].filter(k=>anchor[k]!=null).map(k=>[k,anchor[k]])):
    {x:.5,y:.5,scale:side/4096};
  function change(id,asset){
    const layer=layers.find(l=>l.id===id);
    if(!layer)throw Error('找不到模型图层');
    if(layerLockOwner(layers,layer))throw Error('请先解锁模型或阴影图层');
    if(asset)command('updateLayer',{layerId:id,patch:{asset}});
    else command('removeLayer',{layerId:id});
  }
  const result={documentId:id,layerId:body,key,settings,asset:main};
  if(background){
    const bid=previous?.backgroundId||randomUUID();
    result.backgroundId=bid;result.backgroundAsset=background;
    if(previous?.backgroundId)change(bid,background);
    else{
      const below=layers.find(l=>l.id===previous?.shadowId)??anchor;
      command('addLayer',{layerId:bid,kind:'image',patch:{name:'摄影棚背景',asset:background,...pose},
        ...(below?{index:layers.indexOf(below),...(below.parentId?{parentId:below.parentId}:{})}:{})});
    }
  }else if(previous?.backgroundId)change(previous.backgroundId);
  if(shadow){
    const sid=previous?.shadowId||randomUUID(),passName=settings.sea?'海面与投影':'投影';
    result.shadowId=sid;result.shadowAsset=shadow;
    if(previous?.shadowId){
      change(sid,shadow);
      const previousName=layers.find(l=>l.id===sid)?.name;
      if(['投影','海面与投影'].includes(previousName)&&previousName!==passName)command('updateLayer',{layerId:sid,patch:{name:passName}});
    }
    else command('addLayer',{layerId:sid,kind:'image',patch:{name:passName,asset:shadow,...pose},
      ...(anchor?{index:layers.indexOf(anchor)+Number(!!background)-Number(!!previous.backgroundId),...(anchor.parentId?{parentId:anchor.parentId}:{})}:{})});
  }else if(previous?.shadowId)change(previous.shadowId);
  if(previous)change(body,main);
  else{
    command('addLayer',{layerId:body,kind:'image',patch:{name:title,asset:main,...pose}});
    if(shadow||background)command('groupLayers',{layerId:randomUUID(),layerIds:[result.backgroundId,result.shadowId,body].filter(Boolean)});
  }
  return {ops,result};
}
