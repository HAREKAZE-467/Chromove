// SPDX-License-Identifier: GPL-3.0-only
import {surfaceDesignBinding} from './surface-design-service.mjs';
import {registeredTargetUv} from './surface-design-uv-target.mjs';
import {layerLockOwner} from './public/paint-layer-tree.mjs';
import {digest,inspectRange,key,requireRange,validBox} from './surface-range.mjs';
import {configureLocks,layerLocks} from './layer-protection.mjs';
import {read,commitCurrent,currentProjectRevision} from './store.mjs';

export const layersFor=(doc,slot)=>slot===doc.source.material?doc.paint.layers:
  Object.hasOwn(doc.paint.textureSets??{},slot)?doc.paint.textureSets[slot].layers:undefined;

function rectanglePath(s){
  if(!s.polygon)return true;
  if(s.polygon.length!==4)return false;
  const [x,y,r,b]=s.rect;
  const corners=[[x,y],[r,y],[r,b],[x,b]];
  return corners.every(([u,v],i)=>u===s.polygon[i][0]&&v===s.polygon[i][1]);
}
export function rectangles(layer,side){
  if(layer.kind!=='fill'||layer.mask||layer.maskEffects?.length||layer.maskBase!==0||
    layer.maskEnabled===false||!layer.maskStrokes?.length||layer.fillProjection||layer.maps)return;
  const boxes=[];
  for(const s of layer.maskStrokes){
    if(!s.uv||!s.rect||s.feather||s.value!==1||s.opacity!==1||!rectanglePath(s)||s.regions||
        s.marking&&s.marking.mark?.kind!=='plate')return;
    const [x,y,r,b]=s.rect.map(n=>n*side);
    const box=[x,y,r-x,b-y];
    if(!validBox(box,side))return;
    boxes.push(box);
  }
  return boxes;
}
function bounds(rows,side){
  let l=side,t=side,r=0,b=0;
  try{
    for(const f of rows)for(const [x,y] of registeredTargetUv(f,f.material)){
      l=Math.min(l,Math.floor(x*side));t=Math.min(t,Math.floor(y*side));
      r=Math.max(r,Math.ceil(x*side));b=Math.max(b,Math.ceil(y*side));
    }
  }catch{return [0,0,side,side]}
  return r>l&&b>t?[l,t,r-l,b-t]:[0,0,side,side];
}
const faceId=id=>Array.isArray(id)&&id.length===3&&id.every(n=>Number.isSafeInteger(n)&&n>=0);
export async function impactPreview(doc,q,signal){
  const {id,revision,paint,canvas}=doc,side=canvas.width;
  requireRange(revision===q.revision,'revision_changed',409);
  requireRange(side===canvas.height&&side===4096&&(!q.side||q.side===side),'resolution_changed',409);
  requireRange(q.onlySelection===undefined||typeof q.onlySelection==='boolean','invalid_selection');
  requireRange(q.guards===undefined||Array.isArray(q.guards)&&q.guards.length<=128,'invalid_guards');
  const selection=q.selectionId?paint.surfaceSelections?.find(s=>s.id===q.selectionId):q.selection;
  const rows=selection?.faces,protectedFaces=q.protectedFaces??[];
  requireRange(Array.isArray(rows)&&rows.length>0&&rows.length<=300000&&rows.every(f=>faceId(f.id))&&
    Array.isArray(protectedFaces)&&protectedFaces.every(faceId),'missing_selection');
  const ids=new Map([...rows.map(f=>f.id),...protectedFaces].map(id=>[key(id),id]));
  let binding,problem;
  try{binding=await surfaceDesignBinding(doc,[...ids.values()],{includeOwners:true,validateSampler:true,signal})}
  catch(e){
    signal?.throwIfAborted();
    binding=await surfaceDesignBinding(doc,[...ids.values()],{includeOwners:true,signal});
    problem='missing_sampler';
  }
  const {modelSha256,uvSha256,faces}=binding;
  const selected=new Set(rows.map(f=>key(f.id)));
  for(const f of faces)ids.delete(key(f.id));
  requireRange(!ids.size,'unknown_face',409);
  for(const source of [selection,q]){
    requireRange(!source.modelSha256||source.modelSha256===modelSha256,'model_changed',409);
    requireRange(!source.uvSha256||source.uvSha256===uvSha256,'uv_changed',409);
  }
  const slots=new Map();
  for(const f of faces)if(selected.has(key(f.id))){
    if(!slots.has(f.material))slots.set(f.material,[]);
    slots.get(f.material).push(f);
  }
  const targets=q.items??Array.from(slots,([slot,rows])=>({slot,box:q.box??bounds(rows,side),color:q.color}));
  requireRange(Array.isArray(targets)&&targets.length<=32);
  const items=targets.map(({slot,box,guards=[],layerId,color,name})=>{
    requireRange(slots.has(slot)&&Array.isArray(guards)&&guards.length<=128,'missing_slot');
    const layer=layerId&&layersFor(doc,slot)?.find(l=>l.id===layerId);
    requireRange(!layerId||layer,'missing_layer',409);
    const old=layer?rectangles(layer,side):[];
    const unknown=!!layer&&(!old||layer.documentMaps||layer.layerEffects?.length||layer.reference||
      paint.uvTransfers?.some(r=>r.material===slot&&r.layers.some(l=>l.id===layerId)));
    const component=paint.designSystem?.groups?.find(g=>g.members?.includes(layerId));
    const transform=layer&&Object.fromEntries(['x','y','scale','rotation','uvScale','projector','warp'].filter(k=>k in layer).map(k=>[k,layer[k]]));
    const locks=layerLocks(doc).find(l=>l.slot===slot&&l.layerId===layerId)?.fields??[];
    const moving=old&&(old.length!==1||JSON.stringify(old[0])!==JSON.stringify(box));
    const locked=!!layer&&(!!layerLockOwner(layersFor(doc,slot),layer)||moving&&(locks.includes('position')||locks.includes('surface'))||
      locks.includes('content')&&color!=null&&color!==layer.values.color);
    return {slot,box,guards:[...(q.guards??[]),...guards],layerId,color,name,old:old??[],locked,transform,
      problem:unknown?'unknown_coverage':undefined,componentId:component?.id,instanceId:layer?.instanceId,
      asset:layer?.image,assetVersion:layer?.image&&digest(paint.assets[layer.image]??null),
      stamp:layer&&digest(layer)};
  });
  const identity={id,revision,modelSha256,uvSha256,selectionId:selection.id,controlId:q.controlId,side};
  const result=inspectRange({...identity,problem,faces,selection:rows,items,protectedFaces,onlySelection:q.onlySelection===true});
  requireRange(currentProjectRevision(id)===revision,'revision_changed',409);
  return {...identity,...result,targets:items};
}
export async function surfaceImpact(id,q,options={}){
  if(['material','material-preview'].includes(q?.action)){
    const {linkedMaterial}=await import('./linked-material.mjs');
    return linkedMaterial(read(id),q,options);
  }
  if(['canvas','canvas-preview'].includes(q?.action)){
    const {editBoard}=await import('./design-board.mjs');
    return editBoard(read(id),q,options);
  }
  if(['restore-preview','restore'].includes(q?.action)){
    const {localRestore}=await import('./surface-restore.mjs');
    return localRestore(read(id),q,options);
  }
  if(q?.action==='locks'){
    requireRange(options.manual,'impact_permission',403);
    const doc=read(id);
    requireRange(options.canCommit(),'takeover',409);
    const saved=commitCurrent(doc,q.revision,next=>configureLocks(next,q),'Layer protection');
    return {revision:saved.revision,locks:layerLocks(saved)};
  }
  if(q?.action==='commit'){
    const {commitImpact}=await import('./surface-write.mjs');
    return commitImpact(read(id),q,options);
  }
  requireRange(q?.action==='preview','invalid_action');
  return impactPreview(read(id),q,options.signal);
}
