// SPDX-License-Identifier: GPL-3.0-only
import {checkProfile,reliefMap} from './board-relief.mjs';
import {freezeMaterial} from './linked-material.mjs';
import {sources,resolveItem,textSample,planPrints} from './board-instances.mjs';
import fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {setImmediate as yieldTask} from 'node:timers/promises';
import {read,commitCurrent,ROOT} from './store.mjs';
import path from 'node:path';
import {paintToolsExecutable} from './paint-tools.mjs';
import {fileVersion} from './file-fingerprint.mjs';
import {prepareTextureSetMaps,installSlotSeeds,applyDraftOperations,validateProjectPaint,withRenderedText,withDesignAssets} from './paint.mjs';
import {renderSceneObjects} from './render-scene-objects.mjs';
import {admitEdits} from './design-objects.mjs';
import {markEdits} from './public/marking-layer.mjs';
import {layerLockOwner} from './public/paint-layer-tree.mjs';
import {layerLocks} from './layer-protection.mjs';
import {compact,digest,requireRange as check} from './surface-range.mjs';
import {impactPreview,layersFor} from './surface-impact.mjs';
import {textDefaults,textFonts} from './public/image-text-style.mjs';
import {unpack} from './surface-decal-overlap.mjs';
import {boardPoint,distanceToPath} from './public/board-space.mjs';

const numeric=n=>Number.isFinite(n)&&Math.abs(n)<=1e7;
const tuple=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(numeric);
const identifier=s=>typeof s==='string'&&/^[\w.:-]{1,80}$/.test(s);
const stamp=({locked,...layer})=>digest(layer);
const scopeOf=panels=>panels.map(({slot,box})=>({slot,box}));
function validate(panels,items){
  check(Array.isArray(panels)&&panels.length&&panels.length<=32&&Array.isArray(items)&&items.length&&items.length*panels.length<=128);
  for(const [i,p] of panels.entries()){
    check(tuple(p.origin,2)&&tuple(p.span,2)&&p.span.every(n=>n>0)&&tuple(p.box,4),'panel_dimensions');
    const [x,y,w,h]=p.box;
    for(const {slot,box:[u,v,a,b]} of panels.slice(0,i))
      check(slot!==p.slot||x>=u+a||u>=x+w||y>=v+b||v>=y+h,'overlapping_uv');
  }
  check(new Set(items.map(i=>i.id)).size===items.length,'duplicate_item');
  for(const i of items){
    check(identifier(i.id)&&/^#[\da-f]{6}$/i.test(i.color),'invalid_item');
    checkProfile(i);
    check(i.colorEnabled===undefined||typeof i.colorEnabled==='boolean','invalid_color');
    check(i.visible===undefined||typeof i.visible==='boolean','invalid_visibility');
    check([i.opacity,i.material?.roughness,i.material?.metallic].every(n=>n===undefined||numeric(n)&&n>=0&&n<=1),'invalid_material');
    check(!i.scope||tuple(i.scope,4)&&i.scope[2]>0&&i.scope[3]>0,'invalid_scope');
    if(i.text!==undefined)check(typeof i.text==='string'&&i.text.trim()&&i.text.length<=64&&tuple(i.box,4)&&i.box.slice(2).every(n=>n>0),'invalid_text');
    else check(Array.isArray(i.points)&&i.points.length>=2&&i.points.length<=128&&i.points.every(a=>tuple(a,2))&&numeric(i.width)&&i.width>0,'invalid_path');
  }
}
// Board text uses only bundled faces. Reuse rasterized glyphs between
// preview, print and commit, never the writable masks or approval token.
const glyphs=new Map();
const glyphVersion=()=>[paintToolsExecutable(),...[
  textFonts.plexMono.paths[1],textFonts.sourceHan.paths[0]
].map(file=>path.join(ROOT,'public',file))].map(fileVersion);
async function ink(doc,item,signal){
  const scope=item.scope;
  if(!item.text)return (x,y)=>(!scope||x>=scope[0]&&x<scope[0]+scope[2]&&y>=scope[1]&&y<scope[1]+scope[3])&&
    distanceToPath(item.points,x,y)<=item.width/2;
  const style={...textDefaults,font:'plexMono',fontSize:96,weight:700,content:item.text,color:item.color};
  signal?.throwIfAborted();
  const version=glyphVersion(),key=digest([doc.id,style,version]);
  const hit=version.every(Boolean)&&glyphs.get(key);
  if(hit)return textSample(item,hit.data,hit.w,hit.h);
  return withRenderedText(doc,style,async({entry:{width:w,height:h}},file)=>{
    const data=unpack(await fs.readFile(file),w,h);
    signal?.throwIfAborted();
    if(data.length<=2*1024**2&&version.every(Boolean)&&digest(glyphVersion())===digest(version)){
      if(glyphs.size>=8)glyphs.delete(glyphs.keys().next().value);
      glyphs.set(key,{w,h,data});
    }
    return textSample(item,data,w,h);
  },{signal});
}
async function raster(panel,mask,test,signal){
  const rows=[];
  let budget=0;
  for(const [l,t,w,h] of mask){
    for(let y=t;y<t+h;y++){
      if((budget+=w)>65536){await yieldTask();signal?.throwIfAborted();budget=0}
      let start;
      for(let x=l;x<=l+w;x++){
        if(x<l+w&&test(...boardPoint(panel,x+.5,y+.5)))start??=x;
        else if(start!==undefined){
          rows.push([start,y,x-start,1]);start=undefined;
          check(rows.length<=65536,'mask_complexity');
        }
      }
    }
  }
  const rects=compact(rows);
  check(rects.length<=4096,'mask_complexity');
  return rects;
}
const key=o=>o.itemId+'@'+o.panel;
function operations(doc,old,outputs,side){
  const prior=new Map(old?.outputs.map(o=>[key(o),o]));
  const edits=[];
  for(const out of outputs){
    const {itemId,slot,rects,color}=out,o=prior.get(key(out));
    prior.delete(key(out));
    if(!o&&!rects.length)continue;
    const strokes=rects.map(([x,y,w,h])=>({uv:true,value:1,opacity:1,rect:[x/side,y/side,(x+w)/side,(y+h)/side]}));
    const [add]=markEdits({targets:[{plan:{stroke:strokes[0]}}],title:itemId,color});
    const {material,opacity,visible}=out;
    const patch={opacity,visible,channels:{color:out.colorEnabled,normal:!!out.relief,metallic:material?.metallic!=null,roughness:material?.roughness!=null},
      values:{color,metallic:material?.metallic??0,roughness:material?.roughness??.5}};
    if(!Object.values(patch.channels).some(Boolean)){
      patch.visible=false;patch.channels.color=true;
    }
    Object.assign(add.patch,patch);
    edits.push({out,o,slot,add,patch,strokes,source:digest(out)});
  }
  for(const o of prior.values())edits.push({slot:o.slot,o});
  for(const e of edits){
    const {slot,o,out,source,add}=e;
    if(o){
      const layers=layersFor(doc,slot),layer=layers?.find(l=>l.id===o.id);
      check(layer&&stamp(layer)===o.stamp,'instance_changed',409);
      if(o.source===source){e.skip=true;continue}
      check(!layerLockOwner(layers,layer),'layer_locked',423);
      check(!doc.paint.designSystem?.groups?.some(g=>g.members.includes(o.id))&&
        !doc.paint.designSystem?.tileLinks?.some(g=>g.includes(o.id)),'linked_layer',409);
      const locks=layerLocks(doc).find(l=>l.layerId===o.id&&l.slot===slot)?.fields??[];
      check(!locks.includes('content')||out&&layer.values.color===out.color&&digest(layer.maskStrokes)===digest(e.strokes),'locked_content · '+slot+' / '+o.id,423);
    }
    e.op={op:'textureSet',name:slot,edit:!o?add:out?{op:'update',id:o.id,patch:e.patch}:{op:'remove',id:o.id}};
  }
  return edits;
}
export async function editBoard(doc,q,{signal,canCommit}){
  if(q.action==='canvas')return withDesignAssets(doc,signal,(prepare,install)=>build(doc,q,{signal,canCommit,prepare,install}));
  return build(doc,q,{signal});
}
async function build(doc,q,{signal,canCommit,prepare,install}){
  const {revision,id}=doc,{requestId,panels}=q;
  const system=doc.paint.designSystem??{},boards=system.boards??[],receipts=system.boardReceipts??[];
  const signature=digest(q),preview=q.action==='canvas-preview';
  if(!preview){
    check(identifier(requestId),'request_id');
    const previous=receipts.find(r=>r.requestId===requestId);
    if(previous){
      check(previous.signature===signature,'request_changed',409);
      return {...previous.result,replayed:true,currentRevision:revision};
    }
  }
  check(revision===q.revision,'revision_changed',409);
  const old=boards.find(b=>b.id===q.boardId);
  check(!q.boardId||old,'missing_board',409);
  const stateDraft=sources(doc,old,q),items=stateDraft.items.map(i=>resolveItem(i,stateDraft.masters));
  validate(panels,items);
  check(!old||digest(scopeOf(old.panels))===digest(scopeOf(panels)),'scope_changed',409);
  const binding=old?.binding??{selection:q.selection,protectedFaces:q.protectedFaces??[],guards:q.guards??[]};
  const freeze=q.freeze??[];
  check(Array.isArray(freeze)&&freeze.every(id=>old?.items.some(i=>i.id===id&&i.material)&&items.some(i=>i.id===id&&!i.material)),'invalid_detach');
  const range=await impactPreview(doc,{...binding,revision,onlySelection:true,controlId:q.controlId,items:scopeOf(panels)},signal);
  check(range.items.every(r=>r.writable&&(!r.unknown||r.unknown===r.reasons.no_receiver)),'unknown_coverage',409);
  const coverage=digest(range.items.map(r=>r.masks.writable));
  check(!old||coverage===old.coverage,'coverage_changed',409);
  const outputs=[];
  let budget=256e6;
  for(const i of items){
    const sample=await ink(doc,i,signal);
    const test=i.text?(x,y)=>sample(x,y)>=128:sample;
    for(const [panel,p] of panels.entries()){
      const r=range.items[panel];
      check((budget-=r.writable*(i.points?.length??1))>=0,'board_complexity');
      const rects=await raster(p,r.masks.writable,test,signal);
      outputs.push({slot:p.slot,itemId:i.id,panel,color:i.color,rects,material:i.material,opacity:i.opacity??1,visible:i.visible??true,
        colorEnabled:i.colorEnabled!==false,relief:i.relief,shape:i.relief?digest([i.points,i.width,p]):undefined});
    }
  }
  const edits=operations(doc,old,outputs,range.side);
  check(edits.some(e=>e.out),'empty_mask');
  const token=digest([range.token,q.boardId,panels,stateDraft,freeze,outputs]);
  if(!preview)check(q.token===token,'preview_changed',409);
  const prints=await planPrints(doc,old,stateDraft,i=>ink(doc,i,signal),prepare);
  if(preview)return {revision,token,prints:prints.changes,outputs,excluded:range.items.map(r=>r.excluded),unknown:range.items.map(r=>r.unknown)};
  for(const e of edits){
    signal?.throwIfAborted();
    if(e.skip||!e.out)continue;
    const {itemId,panel,rects,relief}=e.out;
    if(relief){
      const source=items.find(i=>i.id===itemId);
      signal?.throwIfAborted();
      // Material-only changes reuse the previous normal texture.
      const prior=old?.items.find(i=>i.id===itemId);
      const shape=(i,p)=>[i.points,i.width,i.relief,p];
      const layer=e.o&&layersFor(doc,e.slot).find(l=>l.id===e.o.id);
      if(layer?.maps?.normal&&prior&&digest(shape(prior,old.panels[panel]))===digest(shape(source,panels[panel]))&&
        digest(layer.maskStrokes)===digest(e.strokes))continue;
      const bytes=await reliefMap(source,panels[panel],rects,range.side,signal);
      e.op.edit.patch.maps={normal:await prepare(bytes,itemId+' · N')};
    }else if(e.o&&layersFor(doc,e.slot).find(l=>l.id===e.o.id)?.maps?.normal)e.op.edit.patch.maps={};
  }
  const registered=await renderSceneObjects(doc);
  const seeds=await prepareTextureSetMaps(doc,{revision,operations:edits.filter(e=>!e.skip).map(e=>e.op)},registered);
  try{
    signal?.throwIfAborted();check(canCommit(),'takeover',409);
    const latest=read(id),boardId=old?.id??randomUUID(),result={revision:revision+1,boardId};
    commitCurrent(latest,revision,next=>{
      const publish=install(next);
      prints.install(next.paint);
      const links=[];
      for(const {op,slot,o,skip,out,source,strokes} of edits){
        if(skip){links.push(o);continue}
        if(o&&freeze.includes(o.itemId))freezeMaterial(next,slot,o.id,registered);
        const created=[];
        applyDraftOperations(next,[op],registered,{textureSeeds:seeds,created});
        if(!out)continue;
        const layer=o?layersFor(next,slot).find(l=>l.id===o.id):created[0];
        layer.maskStrokes=strokes;
        links.push({slot,itemId:out.itemId,panel:out.panel,id:layer.id,source,stamp:stamp(layer)});
      }
      const state=next.paint.designSystem??={};
      const board={id:boardId,panels,...stateDraft,coverage,outputs:links,
        binding:{...binding,modelSha256:range.modelSha256,uvSha256:range.uvSha256}};
      state.boards=boards.filter(b=>b.id!==boardId).concat(board);
      check(Buffer.byteLength(JSON.stringify(state.boards))<=8*1024*1024,'board_storage');
      state.boardReceipts=[...receipts.slice(-63),{requestId,signature,result}];
      validateProjectPaint(next);admitEdits(latest,next,revision);
      installSlotSeeds(next,seeds);publish();
      return next;
    },'UV · '+boardId.slice(0,8));
    return result;
  }finally{if(seeds)await fs.rm(seeds.folder,{recursive:true,force:true})}
}
