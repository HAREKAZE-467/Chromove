import {faces} from './public/element-fonts.mjs';
// SPDX-License-Identifier: GPL-3.0-only
// Portable format. Only the geometry, public text and local images selected by the designer travel.
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {readPath} from './public/chromove-vector.mjs';
import {catalog,parameters} from './public/element-catalog.mjs';
const valid=(ok,msg='元素文件无效')=>{if(!ok)throw Error(msg)};
const scalar=(n,lo=-16384,hi=16384)=>{valid(Number.isFinite(n)&&n>=lo&&n<=hi);return n};
const pair=p=>{valid(Array.isArray(p)&&p.length===2);return p.map(x=>scalar(x))};
const label=(s,n=40)=>{valid(typeof s==='string'&&s.trim()&&s.length<=n&&!/[\x00-\x1f]/.test(s));return s.trim()};
const ink=s=>{valid(typeof s==='string'&&/^#[0-9a-f]{6}$/i.test(s));return s};
const key=s=>{valid(typeof s==='string'&&/^[a-f0-9]{64}$/.test(s));return s};
const sha=b=>createHash('sha256').update(b).digest('hex');
const format='chromove-component/1';
const limit=32*1024*1024;
function sanitize(raw){
 valid(raw?.format===format);
 const name=label(raw.name),base={format,name};
 if(raw.builtin){
  const d=catalog.find(x=>x.id===raw.builtin&&x.version===raw.version);
  valid(d,'内置元素版本不可用');
  return {...base,builtin:d.id,version:d.version,values:parameters(d,raw.values)};
 }
 const viewBox=pair(raw.viewBox);valid(viewBox.every(n=>n>=1&&n<=4096));
 valid(Array.isArray(raw.nodes)&&raw.nodes.length>0&&raw.nodes.length<=256);
 const assets={};let textCount=0;
 const nodes=raw.nodes.map((n,i)=>{
  valid(n&&['text','rect','ellipse','polygon','picture'].includes(n.kind));
  const item={key:'part'+i,kind:n.kind,opacity:scalar(n.opacity??1,0,1)};
  if(n.kind!=='picture')item.fill=ink(n.fill);
  if(n.points){
   valid(n.kind==='polygon'&&Array.isArray(n.points)&&n.points.length>=3&&n.points.length<=1024);
   item.points=n.points.map(pair);
   if(n.handles){valid(Array.isArray(n.handles)&&n.handles.length===n.points.length);
    item.handles=n.handles.map(h=>({...(h.incoming&&{incoming:pair(h.incoming)}),...(h.outgoing&&{outgoing:pair(h.outgoing)})}));}
  }else{
   valid(n.kind!=='polygon'&&Array.isArray(n.box)&&n.box.length===4);
   item.box=n.box.map(v=>scalar(v));valid(item.box[2]>0&&item.box[3]>0);
   item.angle=scalar(n.angle??0,-360,360);
   if(n.kind==='text'){
    valid(++textCount<=32&&['sourceHan','plexMono',...Object.keys(faces)].includes(n.font)&&[400,700].includes(n.weight),'仅支持内置字体的常规和粗体');
    Object.assign(item,{content:label(n.content,128),font:n.font,weight:n.weight,tracking:scalar(n.tracking??0,-10,100)});
   }
   if(n.kind==='picture'){
    const id=key(n.asset),data=raw.assets?.[id];
    valid(typeof data==='string'&&data.startsWith('iVBORw0KGgo')&&/^[a-zA-Z0-9+/=]+$/.test(data));
    if(!assets[id]){const buf=Buffer.from(data,'base64');valid(sha(buf)===id&&buf.length>32&&buf.readUInt32BE(16)<=8192&&buf.readUInt32BE(20)<=8192);assets[id]=data;}
    item.asset=id;
   }
  }
  return item;
 });
 return {...base,viewBox,nodes,assets};
}
function definition(raw,id,version,withAssets=false){
 const name={'zh-CN':raw.name,en:raw.name,ja:raw.name},base={id,version,name,category:'personal',tags:[raw.name],format:'chromove-element/1'};
 if(raw.builtin){
  const preset=catalog.find(d=>d.id===raw.builtin);
  return {...base,builtin:raw.builtin,viewBox:preset.viewBox,params:Object.fromEntries(Object.entries(preset.params).map(([k,v])=>[k,{...v,default:raw.values[k]}]))};
 }
 const params={},colors=new Map();
 const nodes=raw.nodes.map(n=>{
  const a={...n};
  if(n.fill){
   if(!colors.has(n.fill)){
    const k='color'+(colors.size+1);colors.set(n.fill,k);params[k]={type:'color',default:n.fill};
   }
   a.colorKey=colors.get(n.fill);
  }
  if(n.content){a.textKey='label'+(1+Number(n.key.slice(4)));params[a.textKey]={type:'text',default:n.content,maxLength:128};}
  return a;
 });
 return {...base,viewBox:raw.viewBox,nodes,params,...(withAssets?{assets:raw.assets}:{})};
}
async function capture(doc,{documentId,layerId,name},projectDir){
 const p=doc.paint,docs=p.imageDocuments;
 valid(typeof documentId==='string'&&Object.hasOwn(docs,documentId),'请打开素材画布');
 const layers=docs[documentId].layers,root=layers.find(l=>l.id===layerId);
 valid(root,'请选择一个图层或组');
 const ids=new Set([root.id]);
 for(let i=layers.length-1;i>=0;i--)if(ids.has(layers[i].parentId))ids.add(layers[i].id);
 const nodes=[],assets={};let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity,total=0;
 function extend([x,y]){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y)}
 for(const l of layers.filter(l=>ids.has(l.id))){
  valid(!l.warp&&!l.clipped&&!l.maskEnabled&&!l.embedded&&!l.edgeDecontaminate&&l.visible!==false&&!Object.values(l.styles??{}).some(a=>a.enabled)&&['passThrough','normal'].includes(l.blend),'请先处理隐藏、蒙版、混合效果或内嵌图层再保存');
  if(l.kind==='group'){valid(l.opacity===1,'组不透明度需为 100%');continue}
  const sh=l.shape,a=sh||p.assets[l.asset];
  valid(a&&['shape','image'].includes(l.kind)&&!l.strokes?.length,'支持形状、文字、图片及其图层组');
  const angle=l.rotation||0,opacity=l.opacity;
  if(sh)valid(!sh.stroke&&!sh.fillEnd&&!sh.mirror&&!sh.cornerRadius&&sh.fill,'仅支持纯色填充的闭合形状');
  if(sh?.kind==='path'){
   const {anchors,closed}=readPath(l);valid(closed,'请闭合路径');
   const toPx=p=>p.map(x=>x*4096);
   const points=anchors.map(a=>toPx(a.point));points.forEach(extend);
   const handles=anchors.map(a=>Object.fromEntries(['incoming','outgoing'].filter(k=>a[k]).map(k=>{extend(a.point.map((x,i)=>(x+a[k][i])*4096));return [k,toPx(a[k])]})));
   nodes.push({kind:'polygon',points,handles,fill:sh.fill,opacity});continue;
  }
  const [sx,sy]=l.stretch??[1,1];valid(sx>0&&sy>0,'暂不支持镜像图层');
  const k=l.scale*4096/Math.max(a.width,a.height),w=a.width*k*sx,h=a.height*k*sy,x=l.x*4096,y=l.y*4096;
  const radians=angle*Math.PI/180,c=Math.abs(Math.cos(radians)),s=Math.abs(Math.sin(radians));
  for(const sign of [1,-1])extend([x+sign*(w*c+h*s)/2,y+sign*(w*s+h*c)/2]);
  const meta={box:[x-w/2,y-h/2,w,h],angle,opacity};
  if(sh)nodes.push({...meta,kind:sh.kind==='rectangle'?'rect':'ellipse',fill:sh.fill});
  else if(l.text){
   const t=l.text;valid(!t.box&&!Object.values(t.effects??{}).some(e=>e?.enabled),'请使用单行普通文字');
   nodes.push({...meta,kind:'text',content:t.content,weight:t.weight,font:Object.keys(faces).find(k=>faces[k].info.id===t.font)??t.font,tracking:100*(t.tracking??0)/t.fontSize,fill:t.color});
  }else{
   const id=key(l.asset);
   if(!assets[id]){
    const file=path.join(projectDir(doc.id),'assets','paint-'+id+'.png');
    total+=(await fs.stat(file)).size;valid(total<limit*.74,'图片过大，请减少组件内的图片');
    assets[id]=await fs.readFile(file,'base64');
   }
   nodes.push({...meta,kind:'picture',asset:id});
  }
 }
 valid(nodes.length,'所选组没有图层');
 const k=1000/Math.max(right-left,bottom-top);
 for(const n of nodes){
  if(n.points){n.points=n.points.map(([x,y])=>[(x-left)*k,(y-top)*k]);for(const h of n.handles)for(const f of Object.keys(h))h[f]=h[f].map(x=>x*k);}
  else{const [x,y,w,h]=n.box;n.box=[(x-left)*k,(y-top)*k,w*k,h*k];}
 }
 return {format,name,nodes,viewBox:[(right-left)*k,(bottom-top)*k],assets};
}
export function elementStore(folder,read,projectDir){
 const file=id=>{valid(typeof id==='string'&&/^personal\.[0-9a-f-]{36}$/.test(id));return path.join(folder,id+'.json')};
 const entries=new Map();
 const metadata=(id,raw,share)=>({...definition(raw,id,version(raw)),availableToAI:share===true,
   handle:1000+parseInt(sha(id+'/'+version(raw)).slice(0,8),16)});
 const version=raw=>parseInt(sha(JSON.stringify(raw)).slice(0,12),16);
 async function get(ref,details=false){
  const f=file(ref.id);valid((await fs.stat(f)).size<=limit);
  const disk=JSON.parse(await fs.readFile(f,'utf8')),raw=sanitize(disk);
  valid(ref.version===version(raw),'元素已更新，请刷新');return details?{raw,shared:disk.availableToAI===true}:raw;
 }
 async function save(input,id='personal.'+randomUUID(),availableToAI=false){
  const raw=sanitize(input),s=JSON.stringify({...raw,availableToAI});valid(Buffer.byteLength(s)<=limit,'元素文件超过 32 MiB');
  const target=file(id),temp=target+'.'+randomUUID()+'.tmp';
  await fs.mkdir(folder,{recursive:true});await fs.writeFile(temp,s,{flag:'wx'});
  try{await fs.rename(temp,target)}finally{await fs.rm(temp,{force:true})}
  entries.delete(id);return metadata(id,raw,availableToAI);
 }
 let writes=Promise.resolve();
 async function action(b){
  if(b.op==='capture'){
   const doc=read(b.projectId);valid(doc.revision===b.revision,'工程已变化');
   return save(await capture(doc,b,projectDir));
  }
  if(b.op==='import')return save(b.package);
  if(b.op==='preset')return save({format,name:b.name,builtin:b.element.id,version:b.element.version,values:b.values});
  const {raw,shared}=await get(b.element,true);
  if(b.op==='contribute'){valid(typeof b.enabled==='boolean');return save(raw,b.element.id,b.enabled);}
  if(b.op==='export')return raw;
  if(b.op==='rename')return save({...raw,name:b.name},b.element.id,shared);
  if(b.op==='remove'){await fs.unlink(file(b.element.id));entries.delete(b.element.id);return {removed:true};}
  throw Error('未知个人元素操作');
 }
 return {resolve:async(ref,assistant=false)=>{const {raw,shared}=await get(ref,true);valid(!assistant||shared,'该个人元素未开放给 AI');return definition(raw,ref.id,ref.version,true)},
 async list(){
  const items=[],skipped=[];
  const names=await fs.readdir(folder).catch(e=>{if(e.code==='ENOENT')return [];throw e});
  for(const f of names.filter(n=>n.endsWith('.json'))){
   const id=f.slice(0,-5);
   try{const location=file(id),st=await fs.lstat(location);valid(st.isFile()&&st.size<=limit);
    const tag=[st.size,st.mtimeMs,st.ctimeMs].join('/');
    if(entries.get(id)?.tag!==tag){
      const disk=JSON.parse(await fs.readFile(location,'utf8'));
      entries.set(id,{tag,item:metadata(id,sanitize(disk),disk.availableToAI)});
    }
    items.push(entries.get(id).item);}
   catch{skipped.push(id)}
  }
  return {items,skipped};
 },execute(b){const t=writes.then(()=>action(b));writes=t.catch(()=>{});return t;}};
}
