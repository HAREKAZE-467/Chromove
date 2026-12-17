// SPDX-License-Identifier: GPL-3.0-only
// Workbench is the single writer. Never open project files from the CLI while it is online.
import {isDeepStrictEqual as equal} from 'node:util';
import {layerLockOwner,layerIsVisible,materialMaskFields} from './public/paint-layer-tree.mjs';
import {projectionIsCurrent} from './public/paint-surface-state.mjs';
import {designIndex,planTransforms} from './design-objects.mjs';
import {editPaint} from './paint.mjs';
import {read,travel} from './store.mjs';

function reject(code,message,status=422){
  throw Object.assign(Error(message),{decalCode:code,status});
}
function fields(value,allowed){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!allowed.includes(k)))
    reject('usage','未支持的命令字段');
}
const isImage=l=>l.kind==='decal'&&!l.text&&!!l.image&&(!!l.projector||l.space==='uv');
function scope(doc,slot){
  if(slot===doc.source.material)return doc;
  const sets=doc.paint.textureSets??{};
  if(typeof slot!=='string'||!Object.hasOwn(sets,slot)||!Array.isArray(sets[slot].layers))
    reject('wrong_slot','目标贴图组不存在',404);
  const {[slot]:selected,...remaining}=sets;
  return {...doc,source:{...doc.source,material:slot},paint:{...doc.paint,layers:selected.layers,
    textureSets:{...remaining,[doc.source.material]:{layers:doc.paint.layers}}}};
}
function otherStacks(doc,slot){
  return [[doc.source.material,doc.paint.layers],...Object.entries(doc.paint.textureSets??{}).map(([name,set])=>[name,set.layers])]
    .filter(([name])=>name!==slot);
}
const find=(doc,id)=>doc.paint.layers.find(l=>l.id===id);
// A scoped view is an immutable snapshot for the duration of one request.
const projectionGroups=new WeakMap();
function linkedReceivers(doc,id){
  if(!id.startsWith('surface-'))return [];
  return otherStacks(doc,doc.source.material).filter(([,stack])=>stack.some(item=>item.id===id));
}
function blocked(doc,l){
  const layers=doc.paint.layers;
  const receivers=linkedReceivers(doc,l.id);
  if(receivers.length){
    if(!projectionGroups.has(doc))projectionGroups.set(doc,designIndex(doc).projections);
    const group=projectionGroups.get(doc).find(keys=>keys.some(k=>k.scope==='main'&&k.id===l.id));
    if(!group||group.length!==receivers.length+1)return 'linked_surface';
    for(const [name,stack] of receivers){
      if(!group.some(k=>k.scope==='texture'&&k.name===name))return 'linked_surface';
      const item=stack.find(v=>v.id===l.id);
      if(layerLockOwner(stack,item))return 'locked';
      if(!layerIsVisible(stack,item))return 'hidden';
      if(!projectionIsCurrent(doc,item))return 'stale_projection';
    }
  }
  if(layerLockOwner(layers,l))return 'locked';
  if(!layerIsVisible(layers,l))return 'hidden';
  if(l.projector&&!projectionIsCurrent(doc,l))return 'stale_projection';
  return null;
}
function position(l){
  return l.projector?{space:'projector',center:l.projector.center,size:l.projector.size,depth:l.projector.depth,image:l.image}:
    {space:'uv',x:l.x,y:l.y,scale:l.scale,image:l.image};
}
function operation(doc,m){
  fields(m,['id','space','scaleBy','delta','image']);
  const l=find(doc,m.id);
  if(!l||!isImage(l))reject('not_found','当前贴图组中没有此图片贴花',404);
  const reason=blocked(doc,l);
  if(reason)reject(reason,'图层已锁定、隐藏或模型绑定已变化');
  const {space,scaleBy:k=1,delta:d=[0,0,0],image}=m;
  if(space!==position(l).space||!Number.isFinite(k)||k<=0||!Array.isArray(d)||
     d.length!==3||!d.every(Number.isFinite)||(space==='uv'&&d[2]!==0))
    reject('usage','请检查坐标系、偏移量和缩放倍数');
  const patch={};
  if(image!=null){
    if(typeof image!=='string'||!Object.hasOwn(doc.paint.assets,image))reject('not_found','图片不属于本工程',404);
    patch.image=image;
  }

  if(k===1&&d.every(n=>!n)&&(!patch.image||patch.image===l.image))
    reject('usage','没有有效的变换');
  return {id:l.id,patch,movement:{scaleBy:k,delta:d}};
}

function targets(doc,ids){
  return ids.map(id=>({id,slots:[doc.source.material,...linkedReceivers(doc,id).map(([name])=>name)]}));
}
function describe(original,saved,ids,slot){
  const before=scope(original,slot),after=scope(saved,slot);
  const changes=[];
  for(const id of ids){
    const old=find(before,id),next=find(after,id);
    const left=position(old),right=position(next);
    for(const key of Object.keys(left)){
      if(!equal(left[key],right[key]))changes.push({id,field:key,before:left[key],after:right[key]});
    }
  }
  const untouched=doc=>doc.paint.layers.filter(l=>!ids.includes(l.id));
  const recipients=targets(before,ids);
  const unrelated=doc=>otherStacks(doc,slot).map(([name,layers])=>[name,
    layers.filter(l=>!recipients.some(r=>r.id===l.id&&r.slots.includes(name)))]);
  return {changes,recipients,verification:{
    nonRecipientsUnchanged:equal(unrelated(original),unrelated(saved)),
    maskUnchanged:recipients.every(({id,slots})=>slots.every(name=>{
      const a=find(scope(original,name),id),b=find(scope(saved,name),id);
      return a&&b&&materialMaskFields.every(key=>equal(a[key],b[key]));
    })),
    otherLayersUnchanged:equal(untouched(before),untouched(after)),
    otherSlotsUnchanged:equal(otherStacks(original,slot),otherStacks(saved,slot))
  }};
}

// Bounded, per-process journal. A restart loses replay details but the revision guard remains.
export function createDecalCommands(announce,notify){
  const journal=new Map(),logs=new Map();
  const validId=value=>typeof value==='string'&&/^[-\w.]{1,96}$/.test(value);
  return function execute(project,q){
    const log=logs.get(project)??{cursor:0,events:[]};
    if(q?.action==='trace'){
      fields(q,['action','cursor','requestId']);
      if(!Number.isSafeInteger(q.cursor)||q.cursor<0||q.requestId!=null&&!validId(q.requestId))
        reject('usage','请核对游标和请求编号');
      const reset=q.cursor>log.cursor||q.cursor<log.cursor-log.events.length;
      const events=log.events.filter(e=>(reset||e.cursor>q.cursor)&&(!q.requestId||e.requestId===q.requestId));
      return {project,cursor:log.cursor,reset,events};
    }
    try{
      const result=processRequest(project,q);
      if(!result.replayed&&['select','plan','transform','undo'].includes(result.action))
        publish(result.action,result.revision,result.layerId??result.operations[0].id,undefined,result.slot);
      return result;
    }catch(error){
      if(validId(q?.requestId))publish('failed',undefined,undefined,error.decalCode??'invalid_edit');
      throw error;
    }
    function publish(phase,revision,layerId,code,slot){
      const event={project,slot,cursor:++log.cursor,requestId:q.requestId,phase,revision,layerId,code};
      log.events.push(event);
      if(log.events.length>128)log.events.shift();
      logs.delete(project);
      logs.set(project,log);
      if(logs.size>32)logs.delete(logs.keys().next().value);
      notify(event);
    }
  };
  function processRequest(project,q){
    const original=read(project);
    if(original.id!==project||!original.paint)reject('not_found','工程不可用',404);
    const {revision}=original;
    const history=journal.get(project)??[];
    const slot=q?.action==='undo'?history.findLast(h=>h.result.action==='transform'&&h.q.requestId===q.requestId)?.result.slot??original.source.material:
      q?.slot===undefined?original.source.material:q.slot;
    const doc=scope(original,slot);
    if(q?.action==='list'){
      fields(q,['action','slot']);
      return {project,revision,slot,slots:[original.source.material,...Object.keys(original.paint.textureSets??{})],layers:doc.paint.layers.filter(isImage).map(l=>({
        id:l.id,name:l.name,...position(l),blocked:blocked(doc,l)
      }))};
    }
    if(q?.action==='events'){
      fields(q,['action','since']);
      if(!Number.isSafeInteger(q.since)||q.since<0)reject('usage','修订号无效');
      return {project,revision,events:history.filter(h=>h.result.revision>q.since).map(h=>h.result)};
    }
    if(q?.action==='select'){
      fields(q,['action','revision','requestId','id','slot']);
      if(!validId(q.requestId))reject('usage','请提供请求编号');
      if(q.revision!==revision)reject('conflict','工程已变化',409);
      const layer=find(doc,q.id);
      if(!layer||!isImage(layer))reject('not_found','目标贴花不存在',404);
      return {action:'select',slot,project,revision,requestId:q.requestId,layerId:q.id};
    }
    const undo=q?.action==='undo';
    if(!undo&&q?.action!=='transform')reject('usage','不支持的操作');
    fields(q,undo?['action','requestId','revision']:['action','requestId','revision','moves','dryRun','slot']);
    if(!validId(q.requestId)||
      !Number.isSafeInteger(q.revision)||q.revision<0||('dryRun' in q&&typeof q.dryRun!=='boolean'))
      reject('usage','请提供有效的请求编号和修订号');
    const prior=history.find(h=>h.q.requestId===q.requestId&&h.q.action===q.action);
    if(prior){
      if(!equal(prior.q,q))reject('conflict','该请求编号已有其他用途',409);
      return {...prior.result,replayed:true,currentRevision:revision};
    }
    if(revision!==q.revision)reject('conflict','工程修订已变化，请重新读取',409);
    let ids,saved;
    if(undo){
      const last=history.at(-1)?.result;
      if(last?.action!=='transform'||last.revision!==revision||last.requestId!==q.requestId)
        reject('conflict','只能撤销当前修订对应的贴花操作',409);
      ids=last.layerIds;
      saved=travel(project,revision,'undo',1);
    }else{
      if(!Array.isArray(q.moves)||q.moves.length<1||q.moves.length>128)reject('usage','请指定 1 至 128 张贴花');
      const moves=q.moves.map(move=>operation(doc,move));
      ids=moves.map(op=>op.id);
      if(new Set(ids).size!==ids.length)reject('usage','同一批次不可重复指定图层');
      const ops=planTransforms(doc,q.revision,moves);
      if(q.dryRun)return {project,revision,slot,action:'plan',requestId:q.requestId,operations:ops,recipients:targets(doc,ids)};
      const operations=slot===original.source.material?ops:ops.map(edit=>({op:'textureSet',name:slot,edit}));
      saved=editPaint(original,{revision,operations});
    }
    const result={project,revision:saved.revision,previousRevision:revision,slot:doc.source.material,
      layerId:ids[0],layerIds:ids,layer:find(scope(saved,slot),ids[0]).name,action:q.action,requestId:q.requestId,
      ...describe(original,saved,ids,slot)};
    history.push({q,result});
    if(history.length>64)history.shift();
    journal.delete(project);
    journal.set(project,history);
    if(journal.size>32)journal.delete(journal.keys().next().value);
    announce(result);
    return result;
  };
}
