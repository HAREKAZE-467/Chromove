// SPDX-License-Identifier: GPL-3.0-only
import {catalog,plan,thumbnail} from './element-catalog.mjs';
async function personalRequest(body){
 const response=await fetch('/api/personal-elements',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
 if(!response.ok)throw Error('个人元素已变化，请刷新');
 return response.json();
}
const kinds={
 shape:['几何图形 · 底板与分区','Geometric · base / panel','図形 · 下地・区画'],
 line:['条带 · 边缘与分色','Stripe · border / accent','帯 · 境界・縁'],
 type:['字标 · 标题与编号','Type · title / serial','文字 · 見出し・番号'],
 component:['组合 · 铭牌与标题','Layout · plate / title','組版 · 銘板・見出し'],
 decor:['装饰 · 点缀与围边','Ornament · accent / frame','装飾 · アクセント・枠'],
 mark:['标识 · 机身与面板','Marking · body / panel','標識 · 機体・パネル'],
 pattern:['重复图案 · 背景与过渡','Pattern · fill / transition','模様 · 背景・境界'],
 personal:['个人组合 · 局部贴花','Personal · detail / decal','個人 · 部分・デカール'],
 badge:['徽记 · 机翼与侧面','Emblem · wing / side','紋章 · 翼・側面'],
 texture:['纹理 · 背景与填充','Texture · fill / background','模様 · 背景・塗り'],
 ref:['参考 · 构图','Reference · layout','参考 · 構図'],
 portrait:['人物 · 主视觉','Character · key art','人物 · メイン']
};
const aliases={
 shape:'底色 车体 甲板 hull deck panel 車体',line:'机身 机翼 裙板 舷侧 腰线 band fuselage wing side 胴体',
 type:'名称 编号 海报 垂尾 字母 title letter tail poster 垂直尾翼',component:'机身 舷侧 铭牌 排版 海报 serial title poster',
 mark:'警告 舱盖 机身 炮塔 警示 stencil hatch turret warning 砲塔',decor:'徽章 主图 装饰 框架 emblem frame motif 飾り',
 pattern:'纹理 半调 背景 过渡 texture background fill テクスチャ',badge:'标志 标识 机徽 机翼 垂尾 炮塔 舷侧 insignia logo tail turret wing ロゴ',
 texture:'底纹 肌理 车体 机身 甲板 船体 过渡 hull deck fuselage background テクスチャ',
 portrait:'立绘 机翼 车侧 舷侧 人物 poster wing portrait キャラクター',ref:'版式 排版 构图 layout'
};
function kind(d){
 if(d.category!=='personal')return d.category;
 if(d.builtin)return catalog.find(v=>v.id===d.builtin)?.category??'personal';
 return ({'徽记':'badge','纹理':'texture','角色':'portrait','参考':'ref'}[d.name.en.split(' · ')[0]]??'personal');
}
export function featureCode(d){return Object.keys(kinds).indexOf(kind(d))}
export function traits(d,language='zh-CN'){
 const k=kind(d);
 const i=language==='en'?1:language==='ja'?2:0;
 const ratio=d.viewBox[0]/d.viewBox[1];
 return (ratio>1.45?['横向 ','Wide ','横長 ']:ratio<.69?['竖向 ','Tall ','縦長 ']:['近方形 ','Square ','正方形 '])[i]+(kinds[k]||kinds.personal)[i];
}
export function lookup(items,query){
 const words=query.toLowerCase().trim().split(/\s+/);
 return items.filter(d=>{
  const text=[d.id,d.category,...(d.tags??[]),...Object.values(d.name),aliases[kind(d)]??'',traits(d),traits(d,'en'),traits(d,'ja')].join(' ').toLowerCase();
  return words.every(w=>text.includes(w));
 });
}
const artCache=new Map();
async function artwork(d){
 if(!d.nodes?.some(n=>n.kind==='picture'))return d;
 const key=d.id+'/'+d.version;
 if(artCache.has(key))return artCache.get(key);
 const work=(async()=>{
  const {assets}=await personalRequest({op:'export',element:{id:d.id,version:d.version}});
  const small={};
  for(const [id,png] of Object.entries(assets)){
   const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();
   const c=document.createElement('canvas'),k=Math.min(1,480/Math.max(img.width,img.height));
   c.width=Math.max(1,Math.round(img.width*k));c.height=Math.max(1,Math.round(img.height*k));
   c.getContext('2d').drawImage(img,0,0,c.width,c.height);
   small[id]=c.toDataURL('image/png').split(',')[1];
  }
  return {...d,assets:small};
 })();
 artCache.set(key,work);
 if(artCache.size>30)artCache.delete(artCache.keys().next().value);
 try{return await work}catch(e){artCache.delete(key);throw e}
}
export async function picturePreview(d,values,angle){
 const svg=thumbnail(await artwork(d),values,angle);
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
}
const personal=async()=> (await personalRequest()).items.filter(d=>d.availableToAI===true).sort((a,b)=>a.handle-b.handle);
export async function resolveHandle(index,pool){
 if(catalog[index])return catalog[index];
 const list=(pool??await personal()).filter(d=>d.handle===index);
 if(list.length!==1)throw Error('请重新检索个人元素或检查 AI 使用权限');
 return list[0];
}
const numberOf=d=>d.category==='personal'?d.handle:catalog.indexOf(d);
export async function findElements(source,q){
 const items=source==='personal'?await personal():catalog;
 return lookup(items,q==='*'?'':q);
}
export async function gallery({source,query,offset}){
 const items=await findElements(source,query),page=items.slice(offset,offset+12);
 const c=document.createElement('canvas');c.width=1152;c.height=690;
 const ctx=c.getContext('2d');
 ctx.fillStyle='#191b20';ctx.fillRect(0,0,c.width,c.height);
 ctx.font='bold 19px sans-serif';ctx.fillStyle='#eee';
 ctx.fillText((source==='personal'?'PERSONAL':'CHROMOVE')+'   '+(page.length?offset+1:0)+' – '+(offset+page.length)+' / '+items.length,20,28);
 for(const [i,d] of page.entries()){
  const x=12+i%4*284,y=44+Math.floor(i/4)*214;
  const img=new Image();img.src=await picturePreview(d);await img.decode();
  const [w,h]=d.viewBox,k=Math.min(242/w,126/h);
  ctx.fillStyle='#626671';ctx.fillRect(x,y,276,140);
  ctx.drawImage(img,x+138-w*k/2,y+70-h*k/2,w*k,h*k);
  ctx.fillStyle='#f6b177';ctx.font='bold 17px monospace';
  ctx.fillText('#'+numberOf(d),x+4,y+162);
  ctx.fillStyle='#f2f2f2';ctx.font='16px sans-serif';
  if(source!=='personal')ctx.fillText(d.name['zh-CN'],x+74,y+162,194);
  ctx.fillStyle='#d2d6dc';ctx.font='15px sans-serif';ctx.fillText(traits(d),x+4,y+185,268);
  ctx.font='13px sans-serif';ctx.fillText(traits(d,'en'),x+4,y+203,268);
 }
 return {image:c.toDataURL('image/png')};
}
export async function feedback(d,{canvas,x,y,zoom}){
 const documentId=Object.keys(d.paint.imageDocuments??{})[canvas];
 if(!documentId)throw Error('目标画布不存在');
 const response=await fetch('/api/projects/'+d.id+'/paint/image-export',{method:'POST',
  headers:{'Content-Type':'application/json','x-arachne-client':'chromove-assistant'},
  body:JSON.stringify({documentId,revision:d.revision,outputSpace:'srgb'})});
 if(!response.ok||response.status===204)throw Error('画布已变化，请刷新');
 const img=await createImageBitmap(await response.blob());
 try{
  const w=img.width/zoom,h=img.height/zoom,k=Math.min(1,1280/Math.max(w,h));
  const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
  const ctx=c.getContext('2d');
  for(let j=0;j<c.height;j+=16)for(let i=0;i<c.width;i+=16){
   ctx.fillStyle=((i+j)/16)%2?'#525761':'#606570';ctx.fillRect(i,j,16,16);
  }
  const pos=(size,cut,t)=>Math.max(0,Math.min(size-cut,size*t-cut/2));
  ctx.drawImage(img,pos(img.width,w,x),pos(img.height,h,y),w,h,0,0,c.width,c.height);
  return {image:c.toDataURL('image/png')};
 }finally{img.close()}
}
export async function batch(d,args){
 const documentId=Object.keys(d.paint.imageDocuments??{})[args.canvas],target=d.paint.imageDocuments?.[documentId];
 if(!target)throw Error('请先创建画布');
 const pool=args.items.some(a=>a.element>=1000)?await personal():[];
 const items=[];
 for(const a of args.items){
  const def=await resolveHandle(a.element,pool);
  const item={element:{id:def.id,version:def.version},values:JSON.parse(a.values),widthPx:a.width*target.width,centerPx:[a.x*target.width,a.y*target.height],rotationDeg:a.rotation};
  plan(target,item,def);
  items.push(item);
 }
 return {route:'elements',body:{items,op:'place',documentId,requestId:crypto.randomUUID()}};
}
