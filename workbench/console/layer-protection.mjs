// SPDX-License-Identifier: GPL-3.0-only
import {isDeepStrictEqual as equal} from 'node:util';
import {requireRange} from './surface-range.mjs';

export const layerLocks=doc=>doc.paint?.designSystem?.layerLocks??[];
const stack=(doc,slot)=>doc.source?.material===slot?doc.paint:doc.paint?.textureSets?.[slot];
const fields=['position','content','material','surface'];
const transforms=['x','y','z','scale','rotation','uvScale','warp','projector','space','tiling','fillProjection','parentId'];
const coverage=['mask','maskBase','maskEnabled','maskStrokes','maskEffects','surfaceBinding','uvGroup','projection','clip'];
const channels=['values','channels','maps','documentMaps'];
const pick=(l,keys)=>keys.map(k=>l[k]);
const binding=d=>[d.source?.material,d.source?.uvSha256,d.source?.files?.[d.source?.reviewSource],d.modeling?.steps,d.paint.uvTransfers];
const linked=(doc,layer)=>[layer.instanceId,layer.kind,layer.parentId,
  doc.paint.designSystem?.groups?.filter(g=>g.members?.includes(layer.id)),
  doc.paint.designSystem?.tileLinks?.filter(g=>g.includes(layer.id))];

export function configureLocks(doc,{slot,layerId,fields:requested}){
  requireRange(stack(doc,slot)?.layers?.some(l=>l.id===layerId),'missing_layer',409);
  requireRange(Array.isArray(requested)&&requested.length<=fields.length&&requested.every(k=>fields.includes(k)),'invalid_locks');
  const list=layerLocks(doc).filter(l=>l.slot!==slot||l.layerId!==layerId);
  if(requested.length)list.push({slot,layerId,fields:fields.filter(k=>requested.includes(k))});
  if(list.length)(doc.paint.designSystem??={}).layerLocks=list;
  else delete doc.paint.designSystem?.layerLocks;
  return doc;
}
function values(layer,field,doc){
  if(field==='position')return pick(layer,transforms).concat([layer.maskStrokes?.map(s=>s.rect)]);
  if(field==='surface')return [binding(doc),pick(layer,coverage),pick(layer,transforms),layer.strokes];
  const color=field==='content';
  const planes=channels.map(k=>Object.fromEntries(Object.entries(layer[k]??{}).filter(([name])=>(name==='color')===color)));
  const documents=Object.values(planes[3]).map(id=>doc.paint.imageDocuments?.[id]);
  const shared=[...pick(layer,['opacity','visible','blend','reference','materialId']),layer.layerEffects?.filter(e=>((e.channel??'color')==='color')===color)];
  if(color)return [planes,documents,shared,pick(layer,['image','text','strokes','filters','colorFilters','effects']),doc.paint.assets?.[layer.image]];
  // Linked material shares the colour mask and sampler. Moving the mask
  // or replacing the decal also changes a protected material's coverage.
  const linkedCoverage=Object.entries(layer.channels??{}).some(([k,v])=>k!=='color'&&v)
    ?[pick(layer,coverage),pick(layer,transforms),layer.image]:null;
  return [planes,documents,shared,linkedCoverage,pick(layer,['shader','material','materialEffects','normal','height','strokes'])];
}
// Compare the actual post-propagation document, not client-provided edit keys.
// All writers, including future component refreshes, must pass through here.
export function checkLayerLocks(before,next){
  for(const {slot,layerId,fields} of layerLocks(before)){
    const a=stack(before,slot)?.layers,b=stack(next,slot)?.layers;
    const old=a?.find(l=>l.id===layerId),current=b?.find(l=>l.id===layerId);
    const fail=field=>requireRange(false,'locked_'+field+' · '+slot+' / '+layerId,423);
    if(!old||!current||!equal(linked(before,old),linked(next,current)))fail('target');
    for(const field of fields){
      if(!equal(values(old,field,before),values(current,field,next)))fail(field);
      if(old.kind==='group'){
        const children=(layers,doc)=>{
          const ids=new Set([layerId]),result=[];
          for(const l of layers)if(ids.has(l.parentId)){ids.add(l.id);result.push([l.id,values(l,field,doc)])}
          return result;
        };
        if(!equal(children(a,before),children(b,next)))fail(field);
      }
    }
  }
}
