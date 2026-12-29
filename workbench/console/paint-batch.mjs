// SPDX-License-Identifier: GPL-3.0-only
import {createHash,randomUUID} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {read} from './store.mjs';
import {checkLayerLocks,layerLocks} from './layer-protection.mjs';
import {layerLockOwner} from './public/paint-layer-tree.mjs';
import {textDefaults,checkedText} from './public/image-text-style.mjs';
import {mergeChannels,batchId,runPaintCommands,withRenderedText,renderedStyle,ensurePaintAsset} from './paint.mjs';

function check(ok,code,status=422,currentRevision){
  if(!ok)throw Object.assign(Error(code),{status,code,currentRevision});
}
const valid=id=>typeof id==='string'&&/^[\w.:-]{1,128}$/.test(id);
const stacks=doc=>[[doc.source.material,doc.paint],...Object.entries(doc.paint.textureSets??{})];
const receipts=doc=>(doc.paintBatchReceipts??[]).filter(r=>r?.project===doc.id);
const find=(doc,id)=>receipts(doc).find(r=>r.requestId===id);
const active=doc=>doc.paint.designSystem?.visualRounds?.findLast(r=>
  r.planId===(doc.paint.designSystem?.versions?.active??'original')&&!['kept','undone'].includes(r.phase));
const key=(slot,id)=>JSON.stringify([slot,id]);
function receipt(doc,r,replayed){
  const {requestId,previousRevision,revision,createdLayers,changed}=r;
  const currentRevision=doc.revision;
  return {id:doc.id,requestId,revision,previousRevision,currentRevision,createdLayers,changed,replayed,refs:r.refs,
    undo:revision===currentRevision?{revision,steps:1,manualOnly:layerLocks(doc).length>0}:null};
}

// Only report deltas with a known immediate predecessor. Intervening manual
// edits, undo, migration, and expired receipts all request a full resync.
export function brief(doc,{requestId,since}={}){
  check(doc.workflowType==='pbr_paint','batch_project');
  const {id,revision,paint}=doc,round=active(doc),locks=layerLocks(doc);
  check(since==null||Number.isSafeInteger(since)&&since>=0,'invalid_since');
  check(requestId==null||valid(requestId),'invalid_request_id');
  const last=receipts(doc).at(-1);
  const delta=since===revision?[]:last?.revision===revision&&last.previousRevision===since?last.changed:null;
  const touched=delta&&new Set(delta.map(x=>key(x.slot,x.id)));
  const ranges=paint.designSystem?.surfaceRanges??[];
  const protectedIds=new Set(ranges.map(x=>key(x.slot,x.layerId)));
  const layers=[];
  for(const [slot,stack] of stacks(doc))for(const l of stack.layers){
    if(touched&&!touched.has(key(slot,l.id)))continue;
    layers.push({slot,id:l.id,name:l.name,kind:l.kind,parentId:l.parentId,visible:l.visible,opacity:l.opacity,
      locked:!!layerLockOwner(stack.layers,l),x:l.x,y:l.y,scale:l.scale,rotation:l.rotation,
      metallic:l.channels?.metallic?l.values?.metallic:undefined,roughness:l.channels?.roughness?l.values?.roughness:undefined,
      ...(l.text?{text:l.text.content.slice(0,100),color:l.text.color}:{image:l.image,color:l.values?.color}),
      ...(protectedIds.has(key(slot,l.id))?{surfaceRange:true}:{}),
      ...(l.projector?{projected:true}:{}),instanceId:l.instanceId});
  }
  const result={id,revision,slot:doc.source.material,layers,locks,
    risks:[...(locks.length?['field_locks']:[]),...(ranges.length?['surface_ranges']:[]),...(round?['round_active']:[])],
    ...(round?{round:{id:round.roundId,phase:round.phase,needsResume:round.lastRevision!==revision||!!round.pendingHuman}}:{}),
    ...(since!=null?{delta:delta!==null,resync:delta===null}:{})};
  if(requestId!=null){
    const r=find(doc,requestId);
    result.receipt=r?receipt(doc,r,true):null;
  }
  return result;
}

// Persist references only. No prompts, edit payloads, pixels or labels are
// copied into history. An undo creates another revision so stale writes fail.
function record(doc,next,requestId,signature){
  // Movement or mask edits on a measured region require a fresh impact token.
  // Compare after propagation so linked edits cannot evade that requirement.
  const guarded=new Set((doc.paint.designSystem?.surfaceRanges??[]).map(r=>key(r.slot,r.layerId)));
  const geometry=['parentId','x','y','scale','rotation','projector','space','uvScale','warp','image',
    'mask','maskBase','maskEnabled','maskStrokes','maskEffects','surfaceBinding','clip','tiling','fillProjection'];
  const before=new Map(stacks(doc));
  const createdLayers=[],changed=[];
  for(const [slot,stack] of stacks(next)){
    const old=new Map(before.get(slot)?.layers.map((l,i)=>[l.id,{layer:l,index:i}]));
    for(const [index,l] of stack.layers.entries()){
      const prior=old.get(l.id);
      const ref={slot,id:l.id};
      if(prior&&guarded.has(key(slot,l.id)))
        check(geometry.every(k=>equal(l[k],prior.layer[k])),'batch_use_surface_impact',409,doc.revision);
      if(!prior)createdLayers.push(ref);
      if(!prior||prior.index!==index||!equal(prior.layer,l))changed.push(ref);
      old.delete(l.id);
    }
    check(!old.size,'batch_removed_target',409);
  }
  const r={project:doc.id,requestId,signature,previousRevision:doc.revision,revision:doc.revision+1,createdLayers,changed};
  next.paintBatchReceipts=[...receipts(doc).slice(-63),r];
  return r;
}
const supported=new Set(['globalStyle','add','addMasked','update','updateMark','move','arrange','stroke','transformUV','clearUV','surface','group','duplicate','image','renameObjects','renderVisibility','shadeObjects',
  'renderLighting','renderOptics','renderAppearance','renderPreset','renderCamera']);
function stage(doc,operations,labels,index,finish){
  for(let i=index;i<operations.length;i++){
    const o=operations[i],edit=o.op==='textureSet'?o.edit:o;
    if(!edit.patch?.text)continue;
    const slot=o.op==='textureSet'?o.name:doc.source.material;
    const old=stacks(doc).find(([s])=>s===slot)?.[1].layers.find(l=>l.id===edit.id);
    check((edit.op==='add'&&edit.kind==='decal'&&edit.patch.space==='uv'||
      edit.op==='update'&&old?.text&&old.space==='uv')&&edit.patch.image===undefined,'batch_text_target');
    const style=checkedText({...(old?.text??textDefaults),...edit.patch.text},doc.paint.textFonts??{});
    return withRenderedText(doc,style,png=>{
      labels.push(png);
      const {text,...patch}=edit.patch;
      edit.patch={...patch,image:png.entry.id};
      edit[renderedStyle]=style;
      return stage(doc,operations,labels,i+1,finish);
    });
  }
  return finish();
}

export async function batch(doc,input,canCommit=()=>true){
  const {revision,requestId,operations}=input;
  check(!['scope','protectedRects','selectionId','guards','protectedFaces','roundId','rect','onlySelection'].some(k=>k in input),'batch_requires_scoped_edit',403);
  check(doc.workflowType==='pbr_paint','batch_project');
  check(valid(requestId),'invalid_request_id');
  check(Number.isSafeInteger(revision)&&revision>=0,'invalid_revision');
  check(Array.isArray(operations)&&operations.length&&operations.length<=128,'batch_operations');
  check(canCommit(),'batch_takeover',409,doc.revision);
  const signature=createHash('sha256').update(JSON.stringify({revision,operations},(_,v)=>
    !v||typeof v!=='object'||Array.isArray(v)?v:Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])))).digest('hex');
  const prior=find(doc,requestId);
  if(prior){
    check(prior.signature===signature,'batch_request_conflict',409,doc.revision);
    return receipt(doc,prior,true);
  }
  check(revision===doc.revision,'batch_revision',409,doc.revision);
  check(!active(doc),'batch_use_visual_round',409,doc.revision);
  const textTargets=new Set();
  for(const o of operations){
    const edit=o?.op==='textureSet'?o.edit:o;
    if(edit?.op==='image')check(['create','addLayer','updateLayer','setClipping','stroke','createMask','invertMask','clear','cutPixels','transform','cropCanvas','resizeImage'].includes(edit.action)&&
      !edit.patch?.locked&&!Object.hasOwn(edit.patch??{},'locked'),'batch_canvas_action');
    if(edit?.op==='globalStyle')check(edit===o&&operations.length===1,'standalone_style');
    check(supported.has(edit?.op),'batch_operation');
    check((edit.op==='surface'?edit.edit:edit)?.patch?.locked===undefined,'locked_manual_only',423);
    if(edit.patch?.text&&edit.op==='update'){
      const target=key(o.op==='textureSet'?o.name:doc.source.material,edit.id);
      check(!textTargets.has(target),'merge_text_edits');
      textTargets.add(target);
    }
    if(edit.op==='surface')check(!edit.edit?.patch?.text,'batch_text_target');
  }
  const labels=[],commands=structuredClone(operations);
  // Bind local names after hashing, before validation. Only the server issues IDs.
  const refs=Object.create(null);
  function resolve(id){
    if(typeof id!=='string'||!id.startsWith('$'))return id;
    check(Object.hasOwn(refs,id.slice(1)),'unknown_batch_reference');
    return refs[id.slice(1)];
  }
  for(const op of commands){
    const edit=op.op==='textureSet'?op.edit:op;
    for(const k of ['id','parentId','anchorId','documentId','layerId'])if(k in edit)edit[k]=resolve(edit[k]);
    if(Array.isArray(edit.ids))edit.ids=edit.ids.map(resolve);
    if(edit.op==='update'&&edit.mergeChannels===true){
      edit[mergeChannels]=true;
      delete edit.mergeChannels;
    }
    const alias=op.as;
    delete op.as;
    const canvas=edit.op==='image'&&['create','addLayer'].includes(edit.action);
    if(canvas){
      const field=edit.action==='create'?'documentId':'layerId';
      check(edit[field]===undefined,'canvas_id_reserved');
      edit[field]=randomUUID();
      if(alias===undefined)continue;
    }
    if(alias===undefined)continue;
    check(typeof alias==='string'&&/^[A-Za-z][\w-]{0,47}$/.test(alias)&&!Object.hasOwn(refs,alias)&&
      (canvas||['add','addMasked','group'].includes(edit.op)),'invalid_batch_alias');
    refs[alias]=canvas?(edit.action==='create'?edit.documentId:edit.layerId):(op[batchId]=randomUUID());
  }
  const commit=async()=>{
    const latest=labels.length?read(doc.id):doc;
    let saved;
    const hooks={
      prepare(next){
        check(canCommit(),'batch_takeover',409,next.revision);
        for(const {entry} of labels)next.paint.assets[entry.id]??=entry;
      },
      record(before,next){
        checkLayerLocks(before,next);
        saved=record(before,next,requestId,signature);
        if(Object.keys(refs).length)saved.refs=refs;
        for(const png of labels)ensurePaintAsset(before,png);
      }
    };
    const output=await runPaintCommands(latest,{revision,operations:commands},{receipt:true,batch:hooks});
    return receipt({...output,id:doc.id,paint:doc.paint},saved,false);
  };
  try{return await stage(doc,commands,labels,0,commit)}
  catch(error){
    // An identical request may have finished while staging text or slot seeds.
    if(error.status===409&&canCommit()){
      const latest=read(doc.id),committed=find(latest,requestId);
      if(committed&&committed.signature===signature)return receipt(latest,committed,true);
    }
    throw error;
  }
}
