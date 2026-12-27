// SPDX-License-Identifier: GPL-3.0-only
// Additive, local observations. No automatic camera, layout, or project changes.
import {Worker} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {forDraft,linkedId,companion,key as faceKey} from './public/d4-base.mjs';
import {direction,validFrame,arrow,basis,validate} from './public/d4-axes.mjs';
import {documentFrame,editingSide} from './public/image-document-size.mjs';
import {layerLockOwner} from './public/paint-layer-tree.mjs';
import {materialGroove,normalSettings} from './d2-surface-material-input.mjs';
import {linkedLayers} from './public/d5-material-layers.mjs';

export const d42Actions=['draft-info','selection-diff','draft-mask','draft-views','material-recipe','stage-transform'];
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const id=x=>typeof x==='string'&&/^[\w-]{1,100}$/.test(x)&&!['constructor','prototype','__proto__'].includes(x);
const page=x=>Number.isSafeInteger(x)&&x>=0&&x<=1000000;
const only=(o,fields)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>fields.includes(k));
const pair=(v,n)=>Array.isArray(v)&&v.length===2&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=n);
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
const batch=(rows,offset)=>({total:rows.length,offset,items:rows.slice(offset,offset+64),nextOffset:offset+64<rows.length?offset+64:null});
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const validTransform=l=>['shape','image','text','pixel'].includes(l.kind)&&!l.embedded;
const maskTypes=['valid','alpha','transparent'];
const cameras=['current','main','aux','left','right','front','rear','top','under','sl','sr','gun','gunLeft','gunRight'];
export function agentTransform(doc,draft,input){
  const {pivot,offset,scale,angle,layerId,preserveLayers}=input,image=doc.paint.imageDocuments?.[draft.imageDocumentId];
  if(!only(input,['op','revision','draftId','layerId','pivot','offset','angle','scale','preserveLayers'])||
    !id(layerId)||!pair(pivot,1)||!pivot.every(unit)||!pair(offset,2)||!Number.isFinite(angle)||Math.abs(angle)>360||
    !Number.isFinite(scale)||scale<=0||scale>16||!Array.isArray(preserveLayers)||preserveLayers.length>32||
    !preserveLayers.every(id)||new Set(preserveLayers).size!==preserveLayers.length)
    fail('变换需要有效的稿内中心、偏移、角度、缩放和明确保留的图层');
  const layer=image?.layers.find(l=>l.id===layerId);
  if(!layer||!validTransform(layer))fail('请选择单个可变换图层',422);
  if(image.locked||layerLockOwner(image.layers,layer)||layer.alphaLocked)fail('该稿、图层或其父组已锁定',423);
  if(!layer.visible||preserveLayers.includes(layer.id)||preserveLayers.some(k=>!image.layers.some(l=>l.id===k)))
    fail('图层不可见、受保护或保留清单已变化',409);
  if(!offset[0]&&!offset[1]&&!angle&&scale===1)fail('图层变换没有变化');
  const [x,y,w,h]=documentFrame(image);
  const transform={layerIds:[layerId],pivot:[(x+w*pivot[0])/editingSide,(y+h*pivot[1])/editingSide],
    offset:[offset[0]*w/editingSide,offset[1]*h/editingSide],angle,scale};
  return {op:'image',action:'layoutLayers',documentId:draft.imageDocumentId,transforms:[transform]};
}
function diff(doc,input,resolve){
  const {from,to,offset=0}=input;
  if(!only(input,['op','revision','from','to','offset'])||!id(from)||!id(to)||!page(offset))fail('请选择两个选区、区域候选或设计稿编号');
  const get=k=>{
    const objects=[...doc.paint.surfaceSelections??[],...doc.paint.surfaceDesigns??[]].filter(x=>x.id===k);
    const candidate=resolve?.(k);
    if(candidate&&candidate.revision===doc.revision)objects.push(candidate);
    if(objects.length!==1)fail('选区、候选或稿件编号失效或不唯一',409);
    const obj=objects[0];
    
    return obj;
  };
  const a=get(from),b=get(to);
  if(a.modelSha256!==b.modelSha256||a.uvSha256!==b.uvSha256)fail('不能跨模型或 UV 比较',409);
  const full=[[[1,0,0],[0,1,0],[0,0,1]]];
  const index=s=>new Map(s.faces.map(f=>[faceKey(f.id??f),f]));
  const before=index(a),after=index(b);
  const changes=[],counts={added:0,removed:0,coverageChanged:0,unchanged:0};
  for(const k of new Set([...before.keys(),...after.keys()])){
    const x=before.get(k),y=after.get(k);
    const kind=!x?'added':!y?'removed':JSON.stringify(x.coverage??full)!==JSON.stringify(y.coverage??full)?'coverageChanged':'unchanged';
    counts[kind]++;
    if(kind!=='unchanged')changes.push({face:(x??y).id??(x??y),kind});
  }
  return {from,to,counts,changes:batch(changes,offset),modelSha256:a.modelSha256,uvSha256:a.uvSha256};
}
function layoutFor(doc,target){
  if(!doc.paint.wtBinding)return 'chromoveLegacy';
  return doc.paint.wtBinding.slots?.some(pair=>pair[0]===target&&pair[1])?'wtImported':null;
}
function recipe(doc,draft,input){
  const {target,zones}=input;
  if(!only(input,['op','revision','draftId','target','zones'])||!draft.faces.some(f=>f.target===target)||
     !Array.isArray(zones)||zones.length<1||zones.length>6)fail('选择本稿材质和 1–6 个分区');
  const checked=zones.map((zone,index)=>{
    const v=zone?.values;
    if(!only(zone,['name','enabled','values'])||(zone.name!==undefined&&(typeof zone.name!=='string'||zone.name.length>32))||
       typeof zone.enabled!=='boolean'||!only(v,['roughness','metalness','opacity','pathOnly','groove','alphaKey','normal','normalProfile'])||
       !unit(v.opacity)||typeof v.pathOnly!=='boolean'||(v.pathOnly&&!v.groove)||
       (v.metalness===undefined&&v.roughness===undefined&&!v.normal)||[v.metalness,v.roughness].some(x=>x!==undefined&&!unit(x)))
      fail('分区需要启用状态、至少一项材质通道、透明度与有效路径');
    normalSettings(v);
    if(v.alphaKey!==undefined){
      const im=doc.paint.imageDocuments?.[draft.imageDocumentId];
      if(typeof v.alphaKey!=='string'||!im||v.alphaKey.length>192||
        (v.alphaKey!=='composite'&&!linkedLayers(im.layers,v.alphaKey)))
        fail('关联图层不可用');
    }
    return {...zone,name:zone.name?.trim()||('分区 '+(index+1)),values:{...v,...(v.groove!==undefined?{groove:materialGroove(v.groove)}:{})}};
  });
  const layout=layoutFor(doc,target);
  if(!layout)fail('没有对应的原材质通道登记',409);
  return {format:'chromove.surface-material.v2',binding:[draft.id,draft.version,draft.modelSha256,draft.uvSha256,draft.width,draft.height],
    editable:{target,layout,...checked[0].values},zones:checked};
}
let active=false;
async function raster(draft,parameters,context){
  if(active)fail('已有一项设计稿观察正在计算',429);
  if(!context?.raster)fail('此构建缺少观察服务',503);
  if(
     ![draft.width,draft.height].every(x=>Number.isSafeInteger(x)&&x>0&&x<=4096))fail('观察支持 4K 以内',413);
  active=true;
  try{
    const data=await context.raster(draft,parameters,context.source);
    const {signal}=context;
    signal?.throwIfAborted();
    return await new Promise((resolve,reject)=>{
      const worker=new Worker(new URL('./d42-agent-raster.mjs',import.meta.url),{workerData:{
        ...data,...parameters,width:draft.width,height:draft.height,faces:draft.faces,modelSha256:draft.modelSha256}});
      const stop=()=>{void worker.terminate();reject(signal.reason);};
      signal?.addEventListener('abort',stop,{once:true});
      worker.once('message',result=>result.error?reject(Object.assign(Error(result.error),{status:422})):resolve(result));
      worker.once('error',()=>reject(Object.assign(Error('观察进程启动失败'),{status:503})));
      worker.once('exit',()=>{signal?.removeEventListener('abort',stop);reject(Error('观察任务已停止'));});
    });
  }finally{active=false;}
}
function attachment(paint,type,item){
  if(!item)return null;
  const trim=type==='d'?forDraft(paint,item):companion(paint,type,item);
  return trim?{selectionId:linkedId(type,item.id),faceCount:trim.faces.length,color:trim.color}:null;
}
export async function observe(doc,input,context){
  const {op,draftId,offset=0}=input;
  const response={status:op,projectId:doc.id,revision:doc.revision,saved:false,applied:false};
  if(op==='selection-diff')return {...response,...diff(doc,input,context?.candidate)};
  if(!id(draftId))fail('请提供当前设计稿编号');
  const d=doc.paint.surfaceDesigns?.find(x=>x.id===draftId),image=doc.paint.imageDocuments?.[d?.imageDocumentId];
  if(!d||!image)fail('找不到当前设计稿或源图像',404);
  Object.assign(response,{draftId,draftVersion:d.version,imageDocumentId:d.imageDocumentId,selectionId:d.selectionId});
  const fields=['op','revision','draftId'];
  if(op==='material-recipe')return {...response,recipe:recipe(doc,d,input)};
  if(op==='draft-mask'){
    if(!only(input,[...fields,'kind'])||!maskTypes.includes(input.kind))fail('请选择 valid、alpha 或 transparent 遮罩');
    return {...response,kind:input.kind,...await raster(d,{kind:input.kind},context)};
  }
  if(!only(input,[...fields,op==='draft-info'?'offset':'views'])||!page(offset))fail('稿件观察参数无效');
  const saved=await context?.profile?.(d.modelSha256);
  const p=saved?validate(saved):{front:'+z',up:'+y',yaw:0};
  const ids=cameras.filter(k=>k==='current'?validFrame(d.frame):!['main','aux'].includes(k)||!!saved);
  const {f,u,t}=basis(p);
  const presets=ids.map(id=>{
    const frame=direction(id,p,d.frame);
    return {id,frame,front:arrow(f,frame),up:arrow(u,frame),gun:arrow(t,frame)};
  });
  const reading={source:saved?'remembered':'default',front:p.front,up:p.up,yaw:p.yaw,profileId:hash([d.modelSha256,p])};
  if(op==='draft-views'){
    const {views}=input;
    if(!Array.isArray(views)||views.length<1||views.length>3||new Set(views).size!==views.length||
       views.some(k=>!ids.includes(k)))fail('请选择本稿 1–3 个不同的相机预设');
    return {...response,reading,...await raster(d,{views:views.map(k=>presets.find(row=>row.id===k))},context)};
  }
  const selection=doc.paint.surfaceSelections?.find(s=>s.id===d.selectionId);
  const [x,y,w,h]=documentFrame(image);
  const layers=batch(image.layers,offset);
  layers.items=layers.items.map(l=>({id:l.id,name:l.name,kind:l.kind,parentId:l.parentId??null,visible:l.visible,
    locked:!!(image.locked||layerLockOwner(image.layers,l)||l.alphaLocked),opacity:l.opacity,
    center:Number.isFinite(l.x)&&Number.isFinite(l.y)?[(l.x*editingSide-x)/w,(l.y*editingSide-y)/h]:null,
    scale:l.scale,stretch:l.stretch,rotation:l.rotation}));
  const targets=[...new Set(d.faces.map(f=>f.target))].map(target=>({target,
    side:doc.paint.textureLayout?.[target]?.size??4096,layout:layoutFor(doc,target)}));
  return {...response,modelSha256:d.modelSha256,uvSha256:d.uvSha256,width:d.width,height:d.height,
    faceCount:d.faces.length,reading,presets,layers,attachments:{draft:attachment(doc.paint,'d',d),selection:attachment(doc.paint,'s',selection)},
    targets,maskTypes};
}
