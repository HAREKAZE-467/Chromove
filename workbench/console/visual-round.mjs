// SPDX-License-Identifier: GPL-3.0-only
// One transaction per request. No external service, script or path is accepted here.
import {createHash,randomUUID} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {read,commitCurrent} from './store.mjs';
import {impactPreview,rectangles} from './surface-impact.mjs';
import {maskStrokes,rememberRange} from './surface-write.mjs';
import {inspectRange,validBox} from './surface-range.mjs';
import {changeVersion} from './design-versions.mjs';
import {admitEdits} from './design-objects.mjs';
import {applyDraftOperations,validateProjectPaint,withRenderedText,ensurePaintAsset,withDraftFonts} from './paint.mjs';
import {layerLockOwner} from './public/paint-layer-tree.mjs';
import {markEdits,markKinds,markingLayer} from './public/marking-layer.mjs';
import {layoutMarking} from './public/uv-selection-geometry.mjs';
import {textDefaults} from './public/image-text-style.mjs';
import {faces} from './public/element-fonts.mjs';
import {expandElement,movePolygon} from './visual-round-elements.mjs';

const whole=[0,0,1,1];
const terminal=phase=>['kept','undone'].includes(phase);
function check(ok,code,status=422){
  if(!ok)throw Object.assign(Error(code),{status,code});
}
function fields(item,keys){
  check(item&&typeof item==='object'&&!Array.isArray(item)&&Object.keys(item).every(k=>keys.includes(k)),'round_fields');
}
const digest=value=>createHash('sha256').update(JSON.stringify(value,(_,v)=>
  !v||typeof v!=='object'||Array.isArray(v)?v:Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])))).digest('hex');
function label(value,size=100){
  check(typeof value==='string'&&value.trim()&&value.length<=size&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value),'round_label');
  return value.trim();
}
function color(value){
  check(typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value),'round_color');
  return value;
}
const corners=([x,y,w,h])=>[x,y,x+w,y+h];
const extent=([l,t,r,b])=>[l,t,r-l,b-t];
function rect(box){
  check(Array.isArray(box)&&box.length===4&&box.every(Number.isFinite)&&box[2]>0&&box[3]>0,'round_rect');
  return box;
}
function contains(area,box){
  const [x,y,u,v]=corners(area),[l,t,r,b]=corners(box),eps=1e-10;
  return l>=x-eps&&t>=y-eps&&r<=u+eps&&b<=v+eps;
}
function inside(box){
  check(contains(whole,rect(box)),'round_rect');
  return box;
}
function intersects(first,second){
  const [x,y,u,v]=corners(first),[l,t,r,b]=corners(second);
  return l<u&&r>x&&t<v&&b>y;
}
function scopeOf(doc,scope={}){
  fields(scope,['slot','rect','protectedRects','layerIds','allowAdd','assetIds','selectionId']);
  const {slot=doc.source.material,rect:area=whole,protectedRects=[],layerIds=[],allowAdd=false,assetIds=[]}=scope;
  check(slot===doc.source.material||Object.hasOwn(doc.paint.textureSets??{},slot),'round_slot');
  check(typeof slot==='string'&&typeof allowAdd==='boolean'&&[layerIds,assetIds,protectedRects].every(a=>Array.isArray(a)&&a.length<=256),'round_scope');
  const ids=new Set(stack(doc,slot).layers.map(l=>l.id));
  check(layerIds.every(id=>ids.has(id))&&assetIds.every(id=>typeof id==='string'&&Object.hasOwn(doc.paint.assets,id)),'round_scope');
  if(scope.selectionId!==undefined)check(typeof scope.selectionId==='string'&&!!scope.selectionId,'round_selection');
  return {slot,layerIds,allowAdd,assetIds,...(scope.selectionId?{selectionId:scope.selectionId}:{}),rect:inside(area),protectedRects:protectedRects.map(inside)};
}
const stack=(doc,slot)=>slot===doc.source.material?doc.paint:doc.paint.textureSets?.[slot];
const binding=doc=>digest([doc.source.material,doc.source.uvSha256,doc.source.files,doc.modeling?.steps]);
const activePlan=doc=>doc.paint.designSystem?.versions?.active??'original';
const journal=doc=>doc.paint.designSystem?.visualRounds??[];
const hashes=layers=>Object.fromEntries(layers.map(layer=>[layer.id,digest(layer)]));
const linked=(p,l)=>l.instanceId||l.id.startsWith('surface-')||l.surfaceBinding||
  p.designSystem?.groups?.some(g=>g.members?.includes(l.id))||p.designSystem?.tileLinks?.some(g=>g.includes(l.id));
function size(entry,rotation,axes=[1,1]){
  const {width,height}=entry,edge=Math.max(width,height);
  const angle=rotation*Math.PI/180,c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
  const w=width*Math.abs(axes[0])/edge,h=height*Math.abs(axes[1])/edge;
  return [c*w+s*h,s*w+c*h];
}
// Both old and new support must be writable when an object moves. Unknown
// projections, source-linked layers and hand-painted masks are never inferred.
function describe(doc,slot,l){
  const paint=doc.paint;
  const common={id:l.id,name:l.name,locked:!!layerLockOwner(stack(doc,slot).layers,l),visible:l.visible};
  if(l.kind==='decal'&&!l.projector&&l.space==='uv'&&!l.warp&&paint.assets[l.image]){
    const [w,h]=size(paint.assets[l.image],l.rotation??0,l.uvScale).map(v=>v*l.scale);
    return {...common,rect:[l.x-w/2,l.y-h/2,w,h],rotation:l.rotation??0,
      ...l.text?{type:'text',text:l.text.content,color:l.text.color}:{type:'image',image:l.image}};
  }
  const boxes=l.maskStrokes?.length>1&&rectangles(l,4096);
  if(boxes&&l.channels?.color){
    const x=Math.min(...boxes.map(b=>b[0])),y=Math.min(...boxes.map(b=>b[1]));
    const w=Math.max(...boxes.map(b=>b[0]+b[2]))-x,h=Math.max(...boxes.map(b=>b[1]+b[3]))-y;
    return {...common,type:'shape',shape:'rect',rect:[x,y,w,h].map(n=>n/4096),color:l.values.color,clipped:true};
  }
  const mark=markingLayer(l,paint,slot);
  if(l.kind==='fill'&&l.channels?.color&&l.maskStrokes?.length===1&&mark&&!mark.blocked&&
      !l.maskEffects?.length&&!l.mask&&l.maskBase===0&&l.maskEnabled!==false&&!l.maskStrokes[0].feather){
    const first=l.maskStrokes[0];
    if(!mark.request&&first.regions)return {...common,type:'other'};
    return {...common,type:'shape',shape:mark.request?.mark.kind??(first.polygon?'polygon':'rect'),rect:extent(mark.region),color:l.values.color};
  }
  if(l.kind==='fill'&&l.channels?.color&&!l.maskStrokes?.length&&!l.mask&&!l.maskEffects?.length)
    return {...common,type:'fill',color:l.values.color,rect:whole};
  return {...common,type:'other'};
}
function status(doc,r,extra={}){
  const revision=doc.revision,plan=activePlan(doc),slot=r?.scope.slot??doc.source.material;
  const layers=(stack(doc,slot)?.layers??[]).map(l=>describe(doc,slot,l));
  const rounds=journal(doc).map(({roundId,phase,planId,goal,lastRevision})=>({roundId,phase,planId,goal,lastRevision}));
  const base={revision,slot,layers,rounds,created:[],skipped:[],phase:'idle',planId:plan};
  if(!r)return base;
  const {roundId,goal,phase,scope,planId,basePlanId,baseRevision,history,owned,lastRevision,protectedIds}=r;
  return {...base,roundId,goal,phase,scope,planId,basePlanId,baseRevision,history,owned,lastRevision,protectedIds,
    active:plan===planId,needsResume:lastRevision!==revision||r.pendingHuman===true,...extra};
}
function editable(doc,r,id){
  const layers=stack(doc,r.scope.slot).layers,l=layers.find(item=>item.id===id);
  check(l&&(r.scope.layerIds.includes(id)||r.owned.includes(id)),'round_layer',403);
  check(!layerLockOwner(layers,l),'round_locked',423);
  check(!r.protectedIds.includes(id),'round_human',409);
  check(!linked(doc.paint,l)&&!l.reference&&!l.documentMaps?.color,'round_linked',403);
  return l;
}
function prepare(doc,r,edits,parts){
  check(Array.isArray(edits)&&edits.length>0&&edits.length<=(parts?64:32),'round_batch');
  const tasks=[],skipped=[],seen=new Set();
  for(const [index,item] of edits.entries()){
    if(item?.type==='element'){
      fields(item,['type','name','element','values','rect','position']);
      check(r.scope.allowAdd,'round_add',403);
      const area=rect(item.rect);
      if(!contains(r.scope.rect,area)||r.scope.protectedRects.some(p=>intersects(p,area))){
        skipped.push({index,code:'protected_uv'});
        continue;
      }
      const nodes=expandElement(item);
      const group=prepare(doc,r,nodes.map(n=>n.item),nodes);
      check(!group.skipped.length,'round_overflow');
      tasks.push(...group.tasks);
      continue;
    }
    fields(item,['type','id','rect','shape','name','text','color','image','font','rotation','mirrorX','mirrorY','position','mark','material']);
    const updating=item.type==='update';
    check(updating||(!item.id&&['shape','text','image'].includes(item.type)),'round_edit');
    check(updating||r.scope.allowAdd,'round_add',403);
    const old=updating?editable(doc,r,item.id):null;
    if(old){
      check(!seen.has(old.id),'round_duplicate');
      seen.add(old.id);
    }
    const layer=old&&describe(doc,r.scope.slot,old);
    const type=layer?.type??item.type;
    check(type!=='other','round_unsupported');
    const box=rect(item.rect??layer?.rect);
    const footprints=layer?[box,layer.rect]:[box];
    const guarded=r.scope.selectionId||footprints.some(b=>r.scope.protectedRects.some(p=>intersects(p,b)));
    const precise=type==='shape'&&!parts&&!item.mark&&['rect','plate'].includes(item.shape??layer?.shape??'rect');
    if(footprints.some(b=>!contains(r.scope.rect,b))||guarded&&!precise||layer?.clipped&&!guarded){
      skipped.push({index,id:old?.id,code:'protected_uv'});
      continue;
    }
    const name=label(item.name??old?.name??item.text??item.shape??type);
    const ink=type!=='image'&&color(item.color??layer?.color??'#ffffff');
    const part=parts?.[index];
    if(item.material!==undefined){
      fields(item.material,['metallic','roughness']);
      check(!guarded&&type==='shape'&&!old&&Object.values(item.material).every(n=>Number.isFinite(n)&&n>=0&&n<=1),'round_material');
    }
    const task={index,type,old,name,box,guarded,ink,position:item.position,opacity:part?.opacity,material:item.material};
    check(!item.position||(!old&&['top','bottom'].includes(item.position)),'round_position');
    if(guarded){
      task.op=old?{op:'update',id:old.id,patch:{name,values:{...old.values,color:ink}}}:null;
    }else if(type==='fill'){
      check(!item.rect&&!item.shape,'round_fill');
      task.op={op:'update',id:old.id,patch:{name,values:{...old.values,color:ink}}};
    }else if(type==='shape'&&(part?.polygon||layer?.shape==='polygon'&&!item.shape)){
      const polygon=part?.polygon??movePolygon(old,box);
      const plan={stroke:{rect:corners(box),polygon,uv:true,opacity:1,value:1}};
      if(old){
        task.op={op:'update',id:old.id,patch:{name,values:{...old.values,color:ink}}};
        task.stroke=plan.stroke;
      }else [task.op]=markEdits({targets:[{plan}],title:name,color:ink});
    }else if(type==='shape'){
      const shape=item.shape??layer?.shape??'rect',kind=shape==='rect'?'plate':shape;
      check(typeof kind==='string'&&Object.hasOwn(markKinds,kind),'round_shape');
      const params=item.mark??{};
      fields(params,['cut','corners','count','line','ratio','gap','round','slant','majorEvery']);
      const current=old?.maskStrokes?.[0].marking;
      const prior=(!item.shape&&current?.mark.unit==='%')?current.mark:{size:[100,100]};
      const plan=layoutMarking({region:corners(box),mark:{...prior,...params,kind,unit:'%'}});
      check(contains(box,extent(plan.stroke.rect)),'round_overflow');
      const [op]=markEdits({targets:[{plan}],title:name,color:ink,layer:old,convert:!current});
      task.op=op;
    }else{
      const rotation=item.rotation??old?.rotation??0;
      check(Number.isFinite(rotation)&&Math.abs(rotation)<=360,'round_rotation');
      const axes=['mirrorX','mirrorY'].map((key,i)=>{
        const v=old?.uvScale?.[i]??1;
        check(item[key]===undefined||typeof item[key]==='boolean','round_mirror');
        return item[key]===undefined?v:Math.abs(v)*(item[key]?-1:1);
      });
      Object.assign(task,{rotation,axes});
      if(type==='text'&&(!old||[item.color,item.text,item.font].some(v=>v!==undefined))){
        const font=item.font??old?.text.font??'sourceHan';
        check(typeof font==='string'&&(['sourceHan','plexMono'].includes(font)||Object.hasOwn(faces,font)||old?.text?.font===font),'round_font');
        task.style={...textDefaults,...old?.text,...(part?.tracking?{tracking:Math.round(textDefaults.fontSize*part.tracking/100)}:{}),
          content:label(item.text??old?.text.content,256),font,color:ink};
      }else{
        const image=old?.image??item.image;
        check(old||r.scope.assetIds.includes(image),'round_asset',403);
        check(!item.image||item.image===image,'round_replace');
        task.entry=doc.paint.assets[image];
        check(task.entry,'round_asset');
      }
    }
    tasks.push(task);
  }
  check(tasks.length<=64,'round_batch');
  return {tasks,skipped};
}
async function protectTasks(doc,r,tasks,skipped,signal){
  const {slot,selectionId,protectedRects}=r.scope;
  const px=a=>a.map(n=>n*4096);
  const guards=protectedRects.map(px);
  const candidates=tasks.filter(t=>t.guarded),items=[],positions=new Map();
  for(const t of candidates){
    const old=t.old?rectangles(t.old,4096):[];
    const box=px(t.box);
    if(!old||!validBox(box,4096)||!guards.every(g=>validBox(g,4096)))continue;
    positions.set(t,items.length);
    items.push({slot,box,old,layerId:t.old?.id,color:t.ink,guards:items.length?[]:guards});
  }
  const query={selectionId,onlySelection:true,revision:doc.revision,items};
  const plan=!items.length?null:selectionId?await impactPreview(doc,query,signal):
    inspectRange({items,atlasOnly:true,faces:[],selection:[]});
  for(let i=tasks.length-1;i>=0;i--){
    const t=tasks[i];
    if(!t.guarded)continue;
    const result=plan?.items[positions.get(t)];
    if(!result||!result.writable||result.unknown||t.old&&result.excluded&&t.ink!==t.old.values.color){
      skipped.push({index:t.index,id:t.old?.id,code:'protected_uv'});tasks.splice(i,1);continue;
    }
    if(selectionId)t.range={plan,query};
    t.masks=maskStrokes(result,4096);
    check(t.masks.length,'round_empty_move');
    if(!t.old)[t.op]=markEdits({targets:[{plan:{stroke:t.masks[0]}}],title:t.name,color:t.ink});
  }
}
function paintOp(task){
  if(task.op)return task.op;
  const {axes,rotation,entry,old,name,box:[left,top,w,h]}=task;
  const [sx,sy]=size(entry,rotation,axes);
  const scale=Math.min(4,w/sx,h/sy);
  check(scale>=.01,'round_too_small');
  const patch={name,x:left+w/2,y:top+h/2,scale,rotation,uvScale:axes};
  if(!old||task.style)patch.image=entry.id;
  return old?{op:'update',id:old.id,patch}:{op:'add',kind:'decal',patch:{...patch,space:'uv'}};
}
// Stage all label images before reacquiring the latest document. Native storage
// checks the revision again at publication, including concurrent manual edits.
async function stage(doc,tasks,index,pngs,finish){
  for(let i=index;i<tasks.length;i++){
    const task=tasks[i];
    if(!task.style)continue;
    return withRenderedText(doc,task.style,png=>{
      task.entry=png.entry;
      pngs.set(png.entry.id,png);
      return stage(doc,tasks,i+1,pngs,finish);
    },{primaryOverride:task.primary});
  }
  return finish(pngs);
}
function draw(before,doc,r,tasks,pngs){
  if(!tasks.length)return [];
  const slot=r.scope.slot,top=stack(doc,slot),oldLayers=stack(before,slot).layers;
  for(const {entry} of pngs.values())doc.paint.assets[entry.id]??=entry;
  const view=slot===doc.source.material?doc:{...doc,textureSetName:slot,source:{...doc.source,material:slot},
    paint:{...doc.paint,...top,textureSets:undefined,materialGraph:undefined,baseChannels:undefined}};
  const inserted=[],created=[],bottom=[],affected=new Set();
  applyDraftOperations(view,tasks.map(paintOp),undefined,{created:inserted});
  top.layers=view.paint.layers;
  const fresh=inserted.filter(l=>!oldLayers.some(old=>old.id===l.id));
  for(const task of tasks){
    const id=task.old?.id??fresh.shift()?.id;
    const layer=top.layers.find(l=>l.id===id);
    check(layer,'round_layer');
    if(task.style)layer.text=task.style;
    for(const [key,value] of Object.entries(task.material??{})){
      layer.values[key]=value;layer.channels[key]=true;
    }
    if(task.masks)layer.maskStrokes=task.masks;
    if(task.stroke)layer.maskStrokes=[task.stroke];
    if(task.opacity!==undefined)layer.opacity=task.opacity;
    if(!task.old){
      created.push(id);
      r.owned.push(id);
      if(task.position==='bottom')bottom.push(id);
    }
    check(!layerLockOwner(top.layers,layer),'round_locked',423);
    const actual=describe(doc,slot,layer).rect;
    check(task.masks||actual&&contains(task.box,actual),'round_overflow');
    affected.add(id);
    if(!r.originals.some(record=>record.id===id)){
      const range=before.paint.designSystem?.surfaceRanges?.find(s=>s.slot===slot&&s.layerId===id);
      r.originals.push({id,prior:task.old,...(range?{range}:{})});
    }
    if(task.range)rememberRange(doc,slot,id,task.range.plan,task.range.query);
  }
  if(bottom.length)top.layers=[...top.layers.filter(l=>bottom.includes(l.id)),...top.layers.filter(l=>!bottom.includes(l.id))];
  // Reject component propagation and collateral changes even when an underlying
  // operation acquires new behavior in a future runtime.
  const rest=layers=>layers.filter(l=>!affected.has(l.id));
  check(equal(rest(oldLayers),rest(top.layers)),'round_linked',403);
  if(slot!==doc.source.material)check(equal(before.paint.layers,doc.paint.layers),'round_linked',403);
  for(const [name,set] of Object.entries(before.paint.textureSets??{}))
    if(name!==slot)check(equal(set,doc.paint.textureSets[name]),'round_linked',403);
  validateProjectPaint(doc);
  admitEdits(before,doc,before.revision);
  return created;
}
function protectHuman(doc,r){
  const layers=stack(doc,r.scope.slot).layers,current=hashes(layers);
  for(const id of [...r.scope.layerIds,...r.owned]){
    if(current[id]!==r.stamps[id]&&!r.protectedIds.includes(id))r.protectedIds.push(id);
  }
  r.pendingHuman=false;
}
function undo(doc,r){
  const target=stack(doc,r.scope.slot),preserved=[];
  protectHuman(doc,r);
  for(const {id,prior,range} of r.originals){
    const i=target.layers.findIndex(l=>l.id===id);
    const layer=target.layers[i];
    if(!layer||r.protectedIds.includes(id)||layerLockOwner(target.layers,layer)||linked(doc.paint,layer)){
      preserved.push(id);
      continue;
    }
    if(prior)target.layers[i]=prior;
    else target.layers.splice(i,1);
    const system=doc.paint.designSystem;
    if(system.surfaceRanges){
      system.surfaceRanges=system.surfaceRanges.filter(s=>s.slot!==r.scope.slot||s.layerId!==id);
      if(range)system.surfaceRanges.push(range);
      if(!system.surfaceRanges.length)delete system.surfaceRanges;
    }
  }
  validateProjectPaint(doc);
  r.phase='undone';
  r.originals=[];
  return preserved;
}
function start(doc,body){
  const scope=scopeOf(doc,body.scope),goal=label(body.goal,2048),roundId=randomUUID(),basePlanId=activePlan(doc);
  const name=label(body.name??'AI · '+roundId.slice(0,8),80);
  changeVersion(doc,{action:'branch',name});
  const rounds=doc.paint.designSystem.visualRounds??=[];
  const r={roundId,goal,scope,basePlanId,baseRevision:doc.revision,planId:activePlan(doc),
    binding:binding(doc),history:[],phase:'running',owned:[],protectedIds:[],originals:[]};
  rounds.push(r);
  return r;
}
function record(doc,r,body,signature,result){
  const {action,requestId,reason,evidence}=body;
  const revision=doc.revision+1;
  const event={action,requestId,signature,revision,time:new Date().toISOString(),...result};
  if(reason!==undefined&&reason!=='')event.reason=label(reason,2048);
  if(action==='evidence'||evidence!==undefined){
    fields(evidence,['id','revision','view','note']);
    check(evidence.revision===doc.revision,'round_evidence_revision',409);
    event.evidence={id:label(evidence.id,256),revision:evidence.revision};
    if(evidence.view)event.evidence.view=label(evidence.view,128);
    if(evidence.note)event.evidence.note=label(evidence.note,2048);
  }
  if(action==='apply'||action==='begin')event.changed=body.edits.filter((e,i)=>e.id&&!result.skipped.some(x=>x.index===i)).map(e=>e.id);
  r.history.push(event);
  if(!r.pendingHuman){
    const permitted=new Set([...r.scope.layerIds,...r.owned]);
    r.stamps=hashes(stack(doc,r.scope.slot).layers.filter(l=>permitted.has(l.id)));
  }
  r.lastRevision=revision;
  check(Buffer.byteLength(JSON.stringify(journal(doc)))<=8*1024*1024,'round_storage');
}
export async function visualRound(id,body={},{canCommit=()=>true,signal}={}){
  const doc=read(id);
  check(doc.workflowType==='pbr_paint'&&doc.paint,'round_project');
  const {action='status',requestId,roundId,revision}=body;
  const rounds=journal(doc),current=rounds.find(r=>r.roundId===roundId);
  if(action==='status'){
    check(!roundId||current,'round_missing',404);
    const selected=current??(requestId?rounds.find(r=>r.history.some(e=>e.requestId===requestId)):rounds.findLast(r=>r.planId===activePlan(doc)));
    return status(doc,selected);
  }
  check(['begin','start','apply','pause','resume','takeover','undo','keep','evidence'].includes(action),'round_action');
  check(typeof requestId==='string'&&/^[\w.:-]{1,128}$/.test(requestId),'round_request_id');
  const signature=digest(body);
  for(const r of rounds){
    const receipt=r.history.find(e=>e.requestId===requestId);
    if(receipt){
      check(receipt.signature===signature,'round_request_conflict',409);
      return status(doc,r,{replayed:true,committedRevision:receipt.revision,created:receipt.created,skipped:receipt.skipped});
    }
  }
  check(doc.revision===revision,'round_revision',409);
  const starting=action==='start'||action==='begin';
  if(starting){
    check(!rounds.some(r=>!terminal(r.phase)&&r.planId===activePlan(doc)),'round_busy',409);
  }else{
    check(current&&current.planId===activePlan(doc),'round_inactive',409);
    check(current.binding===binding(doc)&&stack(doc,current.scope.slot),'round_binding',409);
    check(!terminal(current.phase)||action==='undo'&&current.phase==='kept','round_finished',409);
    if(action==='apply'||action==='evidence'){
      check(current.phase==='running','round_paused',409);
      check(current.lastRevision===revision&&!current.pendingHuman,'round_human',409);
    }
    if(action==='keep')check(current.lastRevision===revision&&!current.pendingHuman,'round_human',409);
    check(current.history.length<128||['undo','keep','pause','takeover','resume'].includes(action),'round_limit');
  }
  // Resolve the initial edit against the parent. Fork only inside commitCurrent.
  const author=action==='begin'?{scope:scopeOf(doc,body.scope),owned:[],protectedIds:[]}:current;
  const {tasks,skipped}=action==='apply'||action==='begin'?prepare(doc,author,body.edits):{tasks:[],skipped:[]};
  if(tasks.some(t=>t.guarded))await protectTasks(doc,author,tasks,skipped,signal);
  if(body.evidence?.revision===revision&&/^[a-f0-9-]{36}$/.test(body.evidence.id)){
    const {pinEvidence}=await import('./visual-evidence.mjs');
    const ids=[body.evidence.id,...(String(body.evidence.note??'').match(/[a-f0-9-]{36}/g)??[]).slice(0,12)];
    await pinEvidence(id,ids,true);
  }
  return withDraftFonts(doc,tasks,installFonts=>stage(doc,tasks,0,new Map(),pngs=>{
    signal?.throwIfAborted();
    check(canCommit(),'round_takeover',409);
    const latest=read(id);
    check(latest.revision===revision,'round_revision',409);
    const result={created:[],skipped};
    let targetId;
    const saved=commitCurrent(latest,revision,next=>{
      const r=starting?start(next,body):journal(next).find(item=>item.roundId===roundId);
      targetId=r.roundId;
      switch(action){
        case 'begin':
        case 'apply':
          installFonts(next);
          result.created=draw(latest,next,r,tasks,pngs);
          break;
        case 'pause':
        case 'takeover':
          r.phase=action==='pause'?'paused':'takeover';
          if(r.lastRevision!==revision)r.pendingHuman=true;
          break;
        case 'resume':protectHuman(next,r);r.phase='running';break;
        case 'keep':r.phase='kept';break;
        case 'undo':result.preserved=undo(next,r);break;
      }
      record(next,r,body,signature,result);
      for(const png of pngs.values())ensurePaintAsset(latest,png);
      return next;
    },'Visual · '+action);
    return status(saved,journal(saved).find(r=>r.roundId===targetId),result);
  }));
}
