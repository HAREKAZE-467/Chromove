import {drawingLayerLimit} from './public/uv-selection-geometry.mjs';
import {imageLayerDefaults} from './public/image-documents.mjs';
// SPDX-License-Identifier: GPL-3.0-only
import {randomUUID,createHash} from 'node:crypto';
import {search,resolveElement,plan,thumbnail} from './public/element-catalog.mjs';
import {documentFrame,editingSide as grid} from './public/image-document-size.mjs';
import {imageDocumentOperation} from './public/image-documents.mjs';
import {pathPatch} from './public/chromove-vector.mjs';

import {glyphWarnings} from './element-glyphs.mjs';
import {linked,detach} from './element-links.mjs';
const receipts=new Map(),pending=new Map();
const conflict=()=>Object.assign(Error('工程或请求已变化，请刷新后重试'),{status:409});
const ensure=(ok,msg)=>{if(!ok)throw Error(msg);};
const labels={plate:'底板',stripe:'色带',pin:'圆点',band1:'边线 1',band2:'主色带',band3:'边线 2'};
function dense(target,body,p){
 const capacity=drawingLayerLimit(),chunks=[];
 const local={...target,layers:[]};
 for(let i=0;i<p.nodes.length;i+=capacity-1){
  const id=randomUUID(),part=p.nodes.slice(i,i+capacity-1);
  chunks.push({id,inner:adapter(local,{...body,documentId:id},{...p,nodes:part})});
 }
 const view={documentId:body.documentId,layerId:randomUUID()};
 return {view,nodes:chunks.flatMap(t=>t.inner.nodes),sheets:chunks.map(t=>t.id),install(paint,documentId=body.documentId){
   const parent=paint.imageDocuments[documentId],[ox,oy,w,h]=documentFrame(parent);
   const layers=[];
   for(const [i,{id,inner}] of chunks.entries()){
    const name=p.def.name['zh-CN'].slice(0,32)+' · '+(i+1);
    imageDocumentOperation(paint,{op:'image',action:'create',documentId:id,patch:{name,width:parent.width,height:parent.height,colorSpace:parent.colorSpace}});
    if(parent.frame)paint.imageDocuments[id].frame=structuredClone(parent.frame);
    inner.install(paint,id);
    const layerId=chunks.length===1?view.layerId:randomUUID();
    layers.push(layerId);
    parent.layers.push({...imageLayerDefaults,id:layerId,name,kind:'image',x:(ox+w/2)/grid,y:(oy+h/2)/grid,scale:Math.max(w,h)/grid,
      stretch:[1,1],rotation:0,embedded:{documentId:id,width:parent.width,height:parent.height}});
   }
   if(layers.length>1)imageDocumentOperation(paint,{op:'image',action:'groupLayers',documentId,layerId:view.layerId,
    layerIds:layers,patch:{name:p.def.name['zh-CN']}});
 }};
}
function adapter(target,body,p){
 if((target.layers?.length??0)+p.nodes.length+Number(p.nodes.length>1)>drawingLayerLimit())return dense(target,body,p);
 const [ox,oy,W,H]=documentFrame(target),sx=W/target.width,sy=H/target.height;
 const point=xy=>{const [x,y]=p.map(xy);return [(ox+x*sx)/grid,(oy+y*sy)/grid];};
 const locale=['en','ja'].includes(body.language)?body.language:'zh-CN';
 const name=p.def.name[locale],nodes=p.nodes.map(n=>{
  const layerId=randomUUID(),label=n.content||(locale==='zh-CN'?(labels[n.key]??(name+' '+(Number(n.key.slice(4))+1||n.key))):name+' · '+n.key);
  if(n.points){
   const anchors=n.points.map((a,i)=>{
    const q=point(a),o={point:q};
    for(const f of ['incoming','outgoing'])if(n.handles?.[i]?.[f])o[f]=point(a.map((v,j)=>v+n.handles[i][f][j])).map((v,j)=>v-q[j]);
    return o;
   });
   const shape=pathPatch({closed:true,anchors},{fill:n.fill,stroke:null,strokeWidth:0});
   return {key:n.key,layerId,kind:'shape',patch:{name:label,...shape,opacity:n.opacity??1}};
  }
  const [u,v,a,b]=n.box,[x,y]=point([u+a/2,v+b/2]);
  const width=Math.max(1,Math.round(a*p.scale*sx)),height=Math.max(1,Math.round(b*p.scale*sy));
  const base={key:n.key,layerId,patch:{name:label,x,y,rotation:((p.rotation+(n.angle??0)+540)%360)-180,opacity:n.opacity??1}};
  if(n.kind==='picture')return {...base,kind:'image',width,height,picture:p.def.assets[n.asset]};
  if(n.kind==='text'){
   const units=[...n.content].reduce((m,t)=>m+(t.codePointAt(0)>255?1.1:.85)+(n.tracking||0)/100,0);
   const fontSize=Math.max(12,Math.min(512,height,Math.floor(3500/units)));
   return {...base,kind:'image',width,height,style:{font:n.font,content:n.content,color:n.fill,weight:n.weight,fontSize,tracking:Math.round((n.tracking||0)*fontSize/100)}};
  }
  return {...base,kind:'shape',patch:{...base.patch,scale:Math.max(width,height)/grid,
   shape:{kind:n.kind==='rect'?'rectangle':'ellipse',width,height,fill:n.fill,stroke:null,strokeWidth:0,cornerRadius:0}}};
 });
 const layerId=nodes.length===1?nodes[0].layerId:randomUUID(),documentId=body.documentId;
 const view={documentId,layerId};
 return {view,nodes,install(paint,documentId=body.documentId){
  const run=(action,data)=>imageDocumentOperation(paint,{op:'image',action,documentId,...data});
  for(const n of nodes){
   const {kind,layerId,patch}=n;
   if(n.style||n.picture){
    const {id,width,height}=n.entry;
    if(n.picture)patch.stretch=[n.width/width/Math.min(n.width/width,n.height/height),n.height/height/Math.min(n.width/width,n.height/height)];
    patch.asset=id;patch.scale=Math.max(1,Math.max(width,height)*Math.min(n.width/width,n.height/height))/grid;
   }
   run('addLayer',{kind,layerId,patch});
   if(n.style)paint.imageDocuments[documentId].layers.find(l=>l.id===layerId).text=n.style;
  }
  if(nodes.length>1)run('groupLayers',{layerId,layerIds:nodes.map(n=>n.layerId),patch:{name}});
 }};
}
export async function elements(doc,body,write,renderText,store,assistant=false){
 ensure(body&&typeof body==='object'&&!Array.isArray(body),'元素请求无效');
 const {op,revision,documentId,requestId}=body;
 if(op==='search')return {items:search(body.query).map(({id,version,category,name})=>({id,version,category,name}))};
 const user=typeof body.element?.id==='string'&&body.element.id.startsWith('personal.')?await store.resolve(body.element,assistant):null;
 if(op==='describe'){const {nodes,assets,...d}=user??resolveElement(body.element);return d;}
 ensure(op==='preview'||op==='place','未知元素操作');
 ensure(Object.keys(body).every(k=>['op','revision','documentId','element','values','widthPx','rotationDeg','mode','centerPx','requestId','language','sourceId','also','layerId','items','replaceRequestId'].includes(k)),'元素字段无效');
 const key=doc.id+'/'+requestId;
 const digest=createHash('sha256').update(JSON.stringify(body)).digest('hex');
 if(op==='place'){
  ensure(typeof requestId==='string'&&/^[a-zA-Z0-9_-]{8,80}$/.test(requestId),'请输入唯一的请求编号');
  const saved=receipts.get(key);
  if(saved){
   if(digest!==saved.digest||doc.revision!==saved.revision)throw conflict();
   return {...saved.result,document:doc,replayed:true};
  }
  if(pending.has(key)){
   if(pending.get(key).digest!==digest)throw conflict();
   return pending.get(key).task;
  }
 }
 if(doc.revision!==revision)throw conflict();
 const assetPreview=op==='preview'&&documentId===undefined&&!assistant;
 ensure(assetPreview||typeof documentId==='string'&&Object.hasOwn(doc.paint.imageDocuments??{},documentId),'请选择现有素材文档');
 const target=assetPreview?{width:4096,height:4096,colorSpace:'srgb',layers:[]}:doc.paint.imageDocuments[documentId];
 let p,a,summary={revision,warnings:[],layerCount:1};
 if(body.items!==undefined){
  ensure(op==='place'&&Array.isArray(body.items)&&body.items.length>=1&&body.items.length<=12&&
   Object.keys(body).every(k=>['op','revision','documentId','requestId','items','language','replaceRequestId'].includes(k)),'一次只可组合 1 到 12 个元素');
  const parts=[],local={...target,layers:[...target.layers]};
  let remove=null;
  if(body.replaceRequestId!==undefined){
   const last=receipts.get(doc.id+'/'+body.replaceRequestId);
   ensure(assistant&&last?.batch&&last.revision===revision&&last.result.views.every(v=>v.documentId===documentId),'只能重排本轮刚置入的组合');
   ensure(!last.result.sheets?.length,'内嵌画布请在源稿内编辑');
   const layerIds=last.result.views.map(v=>v.layerId);
   remove={op:'image',action:'removeLayers',documentId,layerIds};
   const scratch=structuredClone(doc.paint);
   imageDocumentOperation(scratch,remove);
   local.layers=scratch.imageDocuments[documentId].layers;
  }
  const baseline=local.layers.length;
  let total=0,bytes=0;
  for(const item of body.items){
   ensure(item&&typeof item==='object'&&Object.keys(item).every(k=>['element','values','widthPx','centerPx','rotationDeg'].includes(k)),'组合参数无效');
   const ref=item.element;
   const custom=typeof ref?.id==='string'&&ref.id.startsWith('personal.')?await store.resolve(ref,assistant):null;
   const layout=plan(target,item,custom);
   total+=layout.nodes.length;
   bytes+=Object.values(custom?.assets??{}).reduce((n,v)=>n+v.length,0);
   ensure(total<=512&&bytes<=64*1024*1024,'组合过大，请分次置入');
   const part=adapter(local,{...item,documentId,language:body.language},layout);
   const count=part.sheets?.length??part.nodes.length;
   local.layers.length+=count+Number(count>1);
   ensure(local.layers.length<=drawingLayerLimit(),'请先释放画布图层空间或分开置入');
   parts.push(part);
   if(layout.warnings.length)summary.warnings.push(...layout.warnings);
  }
  const nodes=parts.flatMap((part,i)=>part.nodes.map(n=>{n.key=i+'.'+n.key;return n}));
  ensure(nodes.filter(n=>n.style).length<=48,'组合中的文字过多');
  const sheets=parts.flatMap(part=>part.sheets??[]);
  a={view:parts.at(-1).view,views:parts.map(part=>part.view),nodes,...(sheets.length?{sheets}:{}),
    install(paint){if(remove)imageDocumentOperation(paint,remove);for(const part of parts)part.install(paint)}};
  summary.layerCount=local.layers.length-baseline;
 }else if(body.mode==='detach'||body.mode==='reuse'){
  ensure(op==='place','请选择关联置入或独立副本');
  a=body.mode==='detach'?detach(doc.paint,body):linked(doc.paint,body);
 }else{
 p=plan(target,body,user);
 summary={revision,outline:p.outline,warnings:p.warnings,layerCount:p.nodes.length+(p.nodes.length>1?1:0)};
 if(body.mode==='linked'){
  const [w,h]=p.def.viewBox,k=4096/Math.max(w,h);
  const width=Math.round(w*k),height=Math.round(h*k);
  const name=(p.def.name[body.language]||p.def.name['zh-CN']).slice(0,32)+' · '+(body.language==='en'?'Source':body.language==='ja'?'原稿':'源稿');
  const source={name,width,height,colorSpace:target.colorSpace};
  const inner=adapter(source,body,plan(source,{...body,mode:'copy',widthPx:width,centerPx:[width/2,height/2],rotationDeg:0},user));
  a=linked(doc.paint,body,{doc:source,inner});summary.layerCount=a.views.length;
 }else a=adapter(target,body,p);
 }
 if(a.nodes.some(n=>n.style)){
  const glyphs=glyphWarnings(a.nodes);
  if(glyphs.missing.length||glyphs.fallback.length){
   summary.glyphs=glyphs;
   if(glyphs.missing.length)summary.warnings.push('missing-glyph');
   if(glyphs.fallback.length)summary.warnings.push('font-fallback');
  }
 }
 if(a.sheets)summary={...summary,sheets:a.sheets,warnings:[...summary.warnings,'embedded']};
 if(op==='preview'){
  const raster=new Map();
  for(const n of a.nodes)if(n.style)raster.set(n.key,await renderText(doc,n.style));
  return {...summary,svg:thumbnail(p.def,body.values,p.rotation,raster)};
 }
 const task=(async()=>{
  const document=await write(doc,revision,a);
  const result={...summary,revision:document.revision,view:a.view,views:a.views,sourceId:a.sourceId,layerIds:Object.fromEntries(a.nodes.map(n=>[n.key,n.layerId]))};
  receipts.set(key,{revision:document.revision,digest,result,batch:assistant&&!!body.items});
  if(receipts.size>256)receipts.delete(receipts.keys().next().value);
  return {...result,document};
 })();
 pending.set(key,{digest,task});
 try{return await task;}finally{pending.delete(key);}
}
