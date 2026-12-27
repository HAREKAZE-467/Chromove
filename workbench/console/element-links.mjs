// SPDX-License-Identifier: GPL-3.0-only
import {randomUUID} from 'node:crypto';
import {documentFrame,editingSide as grid} from './public/image-document-size.mjs';
import {imageLayerDefaults,imageDocumentOperation,imageDocumentLimit} from './public/image-documents.mjs';
import {layerLockOwner} from './public/paint-layer-tree.mjs';
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
function documentById(p,id){
 check(typeof id==='string'&&Object.hasOwn(p.imageDocuments,id),'源画布不存在');
 return p.imageDocuments[id];
}
function checkGraph(p,root,avoid){
 const ids=new Map();
 function visit(id){
  check(id!==avoid,'不能将源稿嵌入自身或其子画布');
  if(ids.has(id))return;
  ids.set(id,randomUUID());
  for(const l of documentById(p,id).layers)if(l.embedded)visit(l.embedded.documentId);
 }
 visit(root);return ids;
}
export function detach(p,{documentId,layerId}){
 const {layers}=documentById(p,documentId);
 const owner=layers.find(l=>l.id===layerId);
 check(owner?.embedded&&!layerLockOwner(layers,owner),'请选择未锁定的关联图层');
 const old=owner.embedded.documentId;
 const ids=checkGraph(p,old,documentId),sourceId=ids.get(old);
 check(ids.size+Object.keys(p.imageDocuments).length<=imageDocumentLimit,'超出画布容量');
 return {view:{documentId,layerId},sourceId,nodes:[],install(paint){
  for(const [id,copy] of ids){
   const next=structuredClone(documentById(paint,id));
   next.name=Array.from(next.name).slice(0,33).join('')+' · Copy';
   for(const l of next.layers)if(l.embedded)l.embedded.documentId=ids.get(l.embedded.documentId);
   paint.imageDocuments[copy]=next;
  }
  documentById(paint,documentId).layers.find(l=>l.id===layerId).embedded.documentId=sourceId;
 }};
}
export function linked(p,body,create){
 const {documentId,centerPx,rotationDeg=0}=body,doc=documentById(p,documentId);
 const ids=body.also??[],width=body.widthPx??doc.width*.48;
 check(Array.isArray(ids)&&ids.length<=Object.keys(p.imageDocuments).length&&new Set([documentId,...ids]).size===ids.length+1,'目标画布重复');
 const sourceId=create?randomUUID():body.sourceId;
 const source=create?.doc??documentById(p,sourceId);
 const [cx,cy]=Array.isArray(centerPx)?centerPx:[doc.width/2,doc.height/2];
 check([cx,cy,width,rotationDeg].every(Number.isFinite)&&cx>=0&&cy>=0&&cx<=doc.width&&cy<=doc.height&&width>=16&&Math.abs(rotationDeg)<=360,'位置或角度无效');
 const targets=[documentId,...ids].map(id=>{
  const target=documentById(p,id);
  if(!create)checkGraph(p,sourceId,id);
  const [x,y,w,h]=documentFrame(target);
  const scale=width/doc.width*w/source.width*Math.max(source.width,source.height)/grid;
  check(scale>0&&scale<=4,'关联元素尺寸超出范围');
  return {documentId:id,layerId:randomUUID(),patch:{x:(x+w*cx/doc.width)/grid,y:(y+h*cy/doc.height)/grid,scale,rotation:rotationDeg}};
 });
 const views=targets.map(({documentId,layerId})=>({documentId,layerId}));
 return {sourceId,views,view:views[0],nodes:create?.inner.nodes??[],install(paint){
  if(create){
   imageDocumentOperation(paint,{op:'image',action:'create',documentId:sourceId,patch:source});
   create.inner.install(paint,sourceId);
  }
  for(const t of targets){
   documentById(paint,t.documentId).layers.push({...imageLayerDefaults,id:t.layerId,name:source.name,kind:'image',
    ...t.patch,stretch:[1,1],embedded:{documentId:sourceId,width:source.width,height:source.height}});
  }
 }};
}
