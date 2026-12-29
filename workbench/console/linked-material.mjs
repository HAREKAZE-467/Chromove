// SPDX-License-Identifier: GPL-3.0-only
import {commitCurrent,read} from './store.mjs';
import {applyDraftOperations,validateProjectPaint} from './paint.mjs';
import {admitEdits} from './design-objects.mjs';
import {renderSceneObjects} from './render-scene-objects.mjs';
import {layersFor} from './surface-impact.mjs';
import {layerLockOwner} from './public/paint-layer-tree.mjs';
import {digest,requireRange as check} from './surface-range.mjs';

const keys=['roughness','metallic'];
const scalar=l=>keys.some(k=>l.channels[k]);
const simple=l=>['fill','decal'].includes(l.kind)&&!l.materialId&&!l.instanceId&&!l.surfaceBinding&&
  !l.id.startsWith('surface-')&&!l.layerEffects?.length&&!l.clipped&&!l.anchorPoint&&
  !Object.entries(l.channels).some(([k,v])=>v&&!['color',...keys].includes(k))&&
  !keys.some(k=>l.maps?.[k]||l.documentMaps?.[k]);
export function freezeMaterial(doc,slot,id,registered){
  const layers=layersFor(doc,slot),known=new Set(layers.map(l=>l.id));
  const edit=edit=>applyDraftOperations(doc,[{op:'textureSet',name:slot,edit}],registered);
  edit({op:'duplicate',id});
  const copy=layersFor(doc,slot).find(l=>!known.has(l.id));
  check(copy,'missing_copy');
  edit({op:'update',id:copy.id,patch:{channels:{...copy.channels,color:false,normal:false},name:copy.name.slice(0,78)+' · PBR'}});
  return copy.id;
}
// Move explicit scalar effects onto the original native colour layer. The
// compositor owns alpha, visibility and coverage, including after later edits.
export async function linkedMaterial(doc,q,{signal,canCommit}){
  const {slot,layerId,snapshotId,detach,revision}=q;
  check(doc.revision===revision,'revision_changed',409);
  const layers=layersFor(doc,slot);
  function find(id){
    const l=layers?.find(l=>l.id===id);
    check(l&&simple(l),'unsupported_layer');
    check(!layerLockOwner(layers,l),'layer_locked',423);
    check(!doc.paint.designSystem?.groups?.some(g=>g.members.includes(l.id))&&
      !doc.paint.designSystem?.tileLinks?.some(g=>g.includes(l.id)),'linked_layer',409);
    check(!doc.paint.designSystem?.boards?.some(b=>b.outputs.some(o=>o.id===l.id)),'use_board');
    return l;
  }
  const target=find(layerId),snapshot=snapshotId&&find(snapshotId);
  check(target.channels.color&&(!detach||scalar(target)&&!snapshot),'invalid_source');
  if(snapshot)check(!snapshot.channels.color&&scalar(snapshot)&&snapshot.visible===target.visible&&
    (snapshot.opacity===1||snapshot.opacity===target.opacity)&&snapshot.parentId===target.parentId&&snapshot.blend==='normal','unsupported_snapshot');
  const material=snapshot?Object.fromEntries(keys.filter(k=>snapshot.channels[k]).map(k=>[k,snapshot.values[k]])):q.material;
  check(detach===true||material&&keys.some(k=>material[k]!=null)&&keys.every(k=>material[k]===undefined||
    Number.isFinite(material[k])&&material[k]>=0&&material[k]<=1),'invalid_material');
  const patch={channels:{...target.channels},values:{...target.values}};
  for(const k of keys){
    patch.channels[k]=!detach&&material[k]!==undefined;
    if(patch.channels[k])patch.values[k]=material[k];
  }
  const token=digest([doc.id,revision,q.controlId,slot,target,snapshot,detach,patch]);
  if(q.action==='material-preview')return {revision,token,layerId,snapshotId,patch,detach};
  check(token===q.token,'preview_changed',409);
  const registered=await renderSceneObjects(doc);
  signal?.throwIfAborted();check(canCommit(),'takeover',409);
  const latest=read(doc.id),result={revision:revision+1};
  commitCurrent(latest,revision,next=>{
    if(detach)result.snapshotId=freezeMaterial(next,slot,layerId,registered);
    const edit=edit=>applyDraftOperations(next,[{op:'textureSet',name:slot,edit}],registered);
    if(snapshot)edit({op:'remove',id:snapshotId});
    edit({op:'update',id:layerId,patch});
    validateProjectPaint(next);admitEdits(latest,next,revision);
    return next;
  },'PBR · '+slot);
  return result;
}
