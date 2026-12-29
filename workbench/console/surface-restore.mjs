// SPDX-License-Identifier: GPL-3.0-only
import {isDeepStrictEqual as equal} from 'node:util';
import {read,commitCurrent} from './store.mjs';
import {impactPreview,layersFor,rectangles} from './surface-impact.mjs';
import {digest,requireRange} from './surface-range.mjs';
import {checkLayerLocks} from './layer-protection.mjs';
import {validateProjectPaint} from './paint.mjs';
import {layerLockOwner} from './public/paint-layer-tree.mjs';

const anchors=(layer,id)=>layer.maskEffects?.filter(e=>e.kind==='anchor'&&e.source===id)??[];
const range=(list,slot,id)=>list?.find(r=>r.slot===slot&&r.layerId===id)?.scope;
function standalone(system,l){
  return l.kind==='fill'&&!l.instanceId&&!l.surfaceBinding&&!l.id.startsWith('surface-')&&
    !l.materialId&&!l.maps&&!l.documentMaps&&!l.layerEffects?.length&&
    !system.groups?.some(g=>g.members.includes(l.id))&&!system.tileLinks?.some(g=>g.includes(l.id));
}
export async function localRestore(doc,q,{signal,canCommit}){
  const {id,revision}=doc,{targets,snapshotId,requestId}=q,system=doc.paint.designSystem;
  const receipt=system?.impactReceipts?.find(r=>r.requestId===requestId);
  if(q.action==='restore'&&receipt){
    requireRange(receipt.signature===digest(q),'request_changed',409);
    return {...receipt.result,replayed:true};
  }
  requireRange(q.revision===revision,'revision_changed',409);
  requireRange(Array.isArray(targets)&&targets.length&&targets.length<=32);
  const snapshot=system?.versions?.items.find(v=>v.id===snapshotId)?.state;
  requireRange(snapshot,'snapshot_missing',409);
  const conflicts=[],changes=[],references=[],ranges=[],seen=new Set(),next=structuredClone(doc);
  if(snapshot.uv!==doc.source.uvSha256||snapshot.material!==doc.source.material)conflicts.push({code:'uv_changed'});
  for(const {slot,layerId,effects=[],restoreMask=false} of targets){
    requireRange(typeof slot==='string'&&typeof layerId==='string'&&Array.isArray(effects)&&effects.length<=32&&typeof restoreMask==='boolean');
    const previous=slot===snapshot.material?snapshot.layers:snapshot.textureSets?.[slot]?.layers;
    const current=layersFor(next,slot);
    const oldScope=range(snapshot.surfaceRanges,slot,layerId),scope=range(system.surfaceRanges,slot,layerId);
    const fail=(code,target=layerId)=>conflicts.push({slot,layerId:target,code});
    if(!previous||!current){fail('missing_slot');continue}
    const back=previous.find(l=>l.id===layerId),live=current.find(l=>l.id===layerId);
    if(!back||!live){fail('missing_layer');continue}
    if(!scope||!oldScope){fail('unverified_range');continue}
    if(!equal(scope,oldScope)){fail('scope_changed');continue}
    if(scope.selectionId){
      const saved=doc.paint.surfaceSelections?.find(s=>s.id===scope.selectionId);
      if(!equal(saved?.faces.map(({id,coverage})=>coverage?{id,coverage}:{id}),scope.selection.faces)){fail('selection_changed');continue}
    }
    const before=rectangles(live,scope.side),after=rectangles(back,scope.side);
    if(!before||!after||!live.channels?.color||!back.channels?.color){fail('scope_changed');continue}
    const boxes=restoreMask?[...before,...after]:before;
    if(boxes.length>32){fail('range_complexity');continue}
    try{
      const impact=await impactPreview(doc,{...scope,revision,items:boxes.map(box=>({slot,box}))},signal);
      const g=impact.groups[0];
      ranges.push({slot,layerId,covered:g.covered,excluded:g.excluded,unknown:g.unknown,writable:g.writable,mask:g.masks.writable});
      if(g.excluded||g.unknown){fail('scope_changed');continue}
    }catch(e){signal?.throwIfAborted();fail(e.code??'scope_changed');continue}
    const dependents=new Set([...previous,...current].filter(l=>anchors(l,layerId).length).map(l=>l.id));
    for(const ref of dependents){
      const then=previous.find(l=>l.id===ref),now=current.find(l=>l.id===ref);
      references.push({slot,source:layerId,id:ref,name:now?.name??then?.name,selected:effects.includes(ref)});
      if(!now||!then||!anchors(now,layerId).length||!anchors(then,layerId).length)fail('reference_changed',ref);
      else if(restoreMask&&layerLockOwner(current,now))fail('locked_reference',ref);
    }
    for(const target of [layerId,...effects]){
      const k=JSON.stringify([slot,target]);
      requireRange(typeof target==='string'&&!seen.has(k),'duplicate_target');seen.add(k);
      const src=previous.find(l=>l.id===target),dst=current.find(l=>l.id===target);
      if(!src||!dst){fail('missing_layer',target);continue}
      if(layerLockOwner(current,dst)){fail('locked_layer',target);continue}
      if(!standalone(system,dst)||!standalone(snapshot,src)||src.parentId!==dst.parentId){fail('linked_layer',target);continue}
      const root=target===layerId;
      if(!root){
        const links=anchors(dst,layerId);
        if(!dependents.has(target)||links.length!==1||dst.maskEffects.length!==1||!links[0].enabled||
          links[0].channel!=='coverage'||links[0].blend!=='replace'||!links[0].id||
          !equal(src.maskEffects,dst.maskEffects)||dst.maskEnabled===false||dst.mask||dst.maskStrokes?.length||
          !equal(src.channels,dst.channels)||dst.channels.color){fail('reference_changed',target);continue}
      }
      const keys=root?['color']:Object.keys(dst.channels).filter(k=>dst.channels[k]);
      changes.push({slot,layerId:target,name:dst.name,keys,old:keys.map(k=>dst.values[k]),restore:keys.map(k=>src.values[k]),restoreMask:root&&restoreMask});
      for(const key of keys)dst.values[key]=src.values[key];
      if(root&&restoreMask)dst.maskStrokes=structuredClone(src.maskStrokes);
    }
  }
  try{checkLayerLocks(doc,next)}catch(e){conflicts.push({code:'locked_layer',reason:e.message})}
  const latest=read(id);
  requireRange(latest.revision===revision,'revision_changed',409);
  const report={id,revision,snapshotId,changes,conflicts,references,ranges};
  report.token=digest([report,q.controlId,targets]);
  if(q.action==='restore-preview')return report;
  requireRange(q.token===report.token&&canCommit(),'preview_changed',409);
  requireRange(!conflicts.length,'restore_conflict',409);
  requireRange(typeof requestId==='string'&&/^[\w.:-]{1,128}$/.test(requestId),'request_id');
  signal?.throwIfAborted();
  validateProjectPaint(next);
  const result={revision:revision+1,changes};
  next.paint.designSystem.impactReceipts=[...(system.impactReceipts??[]).slice(-63),{requestId,signature:digest(q),result}];
  commitCurrent(latest,revision,()=>next,'Restore · '+changes.length);
  return result;
}
