// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs/promises';
import {read,commitCurrent} from './store.mjs';
import {prepareTextureSetMaps,installSlotSeeds,applyDraftOperations,validateProjectPaint} from './paint.mjs';
import {renderSceneObjects} from './render-scene-objects.mjs';
import {admitEdits} from './design-objects.mjs';
import {markEdits} from './public/marking-layer.mjs';
import {layerLockOwner} from './public/paint-layer-tree.mjs';
import {compact,digest,requireRange} from './surface-range.mjs';
import {impactPreview,layersFor} from './surface-impact.mjs';

export function maskStrokes(item,side){
  const rects=[];
  // A move is a replacement only on permitted pixels. Outside the write mask
  // the existing coverage survives (including the old position).
  for(const [masks,areas] of [[item.masks.writable,[item.box]],[item.masks.excluded,item.old]]){
    for(const [x,y,w,h] of masks)for(const [u,v,a,b] of areas){
      const left=Math.max(x,u),top=Math.max(y,v),right=Math.min(x+w,u+a),bottom=Math.min(y+h,v+b);
      if(right>left&&bottom>top)rects.push([left,top,right-left,bottom-top]);
    }
  }
  const boxes=compact(rects.sort((a,b)=>a[1]-b[1]||a[0]-b[0]));
  requireRange(boxes.length<=4096,'mask_complexity');
  return boxes.map(([x,y,w,h])=>({uv:true,rect:[x/side,y/side,(x+w)/side,(y+h)/side],value:1,opacity:1}));
}
// Persist the verified selection rather than a screen rectangle. Missing
// optional keys must serialize identically before and after reopening.
export function rememberRange(doc,slot,layerId,plan,q){
  const system=doc.paint.designSystem??={};
  const scopes=(system.surfaceRanges??[]).filter(r=>layersFor(doc,r.slot)?.some(l=>l.id===r.layerId));
  const selection=q.selectionId?doc.paint.surfaceSelections.find(s=>s.id===q.selectionId):q.selection;
  const guards=plan.targets.filter(v=>v.slot===slot).flatMap(v=>v.guards);
  const scope={modelSha256:plan.modelSha256,uvSha256:plan.uvSha256,side:plan.side,...(q.selectionId?{selectionId:q.selectionId}:{}),
    selection:{faces:selection.faces.map(({id,coverage})=>coverage?{id,coverage}:{id})},onlySelection:q.onlySelection===true,
    protectedFaces:q.protectedFaces??[],guards:[...new Map(guards.map(b=>[b.join(','),b])).values()]};
  system.surfaceRanges=scopes.filter(s=>s.layerId!==layerId||s.slot!==slot).concat({slot,layerId,scope});
  requireRange(Buffer.byteLength(JSON.stringify(system.surfaceRanges))<=8*1024*1024,'range_storage');
}
function targets(doc,plan){
  const seen=new Set(),edits=[];
  for(const [i,t] of plan.targets.entries()){
    const item=plan.items[i];
    requireRange(!item.unknown,'unknown_coverage',409);
    if(!item.writable)continue;
    const layers=layersFor(doc,t.slot),layer=layers?.find(l=>l.id===t.layerId);
    const strokes=maskStrokes(item,plan.side);
    const color=t.color??layer?.values.color??'#337abc';
    if(layer){
      requireRange(!seen.has(layer.id),'duplicate_target');
      seen.add(layer.id);
      requireRange(!layerLockOwner(layers,layer),'layer_locked',423);
      requireRange(!layer.instanceId&&!layer.id.startsWith('surface-')&&!layer.surfaceBinding&&
        !doc.paint.designSystem?.groups?.some(g=>g.members.includes(layer.id))&&
        !doc.paint.designSystem?.tileLinks?.some(g=>g.includes(layer.id)),'linked_layer',409);
      requireRange(layer.channels.color&&!Object.entries(layer.channels).some(([k,v])=>k!=='color'&&v),'unknown_channels');
      requireRange(!item.excluded||layer.values.color.toLowerCase()===color.toLowerCase(),'protected_color',409);
      requireRange(strokes.length,'empty_move',409);
    }
    requireRange(strokes.length,'empty_mask');
    const [add]=markEdits({targets:[{plan:{stroke:strokes[0]}}],title:t.name??'UV',color});
    edits.push({t,strokes,color,op:{op:'textureSet',name:t.slot,edit:layer?
      {op:'update',id:layer.id,patch:{values:{...layer.values,color}}}:add}});
  }
  return edits;
}
export async function commitImpact(doc,q,{signal,canCommit}){
  const {id,revision}=doc,{requestId}=q;
  requireRange(typeof requestId==='string'&&/^[\w.:-]{1,128}$/.test(requestId),'request_id');
  const signature=digest(q),receipts=doc.paint.designSystem?.impactReceipts??[];
  const prior=receipts.find(r=>r.requestId===requestId);
  if(prior){
    requireRange(prior.signature===signature,'request_changed',409);
    return {...prior.result,replayed:true,currentRevision:revision};
  }
  const plan=await impactPreview(doc,q,signal);
  requireRange(q.token===plan.token,'preview_changed',409);
  requireRange(q.onlySelection===true||!plan.groups.some(g=>g.shared&&g.writable)||q.syncShared===true,'shared_confirmation',409);
  const edits=targets(doc,plan),created=[],updated=[];
  const result={revision,created,updated,writable:plan.groups.map(g=>[g.slot,g.writable])};
  if(!edits.length)return result;
  const registered=await renderSceneObjects(doc);
  const seeds=await prepareTextureSetMaps(doc,{revision,operations:edits.map(e=>e.op)},registered);
  try{
    signal?.throwIfAborted();
    requireRange(canCommit(),'takeover',409);
    const latest=read(id);
    commitCurrent(latest,revision,next=>{
      for(const {t,op,strokes,color} of edits){
        requireRange(typeof color==='string'&&/^#[\da-f]{6}$/i.test(color),'invalid_color');
        const added=[];
        applyDraftOperations(next,[op],registered,{textureSeeds:seeds,created:added});
        const layer=t.layerId?layersFor(next,t.slot).find(l=>l.id===t.layerId):added[0];
        layer.maskStrokes=strokes;
        rememberRange(next,t.slot,layer.id,plan,q);
        (t.layerId?updated:created).push({slot:t.slot,id:layer.id});
      }
      validateProjectPaint(next);
      admitEdits(latest,next,revision);
      result.revision=revision+1;
      (next.paint.designSystem??={}).impactReceipts=[...receipts.slice(-63),{requestId,signature,result}];
      installSlotSeeds(next,seeds);
      return next;
    },'UV · '+edits.length);
    return result;
  }finally{
    if(seeds)await fs.rm(seeds.folder,{recursive:true,force:true});
  }
}
