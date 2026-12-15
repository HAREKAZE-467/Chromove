// SPDX-License-Identifier: GPL-3.0-only
import {raster,extract} from './chromove-design-pixels.mjs';
export function canvas(w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
export function draw(a,c=canvas(a.width,a.height)){
  c.width=a.width;c.height=a.height;
  c.getContext('2d').putImageData(new ImageData(a.data,a.width,a.height),0,0);
  return c;
}
export function read(c){return raster(c.width,c.height,c.getContext('2d').getImageData(0,0,c.width,c.height).data);}
export const png=a=>draw(a).toDataURL().split(',')[1];
export async function picture(url){
  const img=new Image();img.src=url;
  try{await img.decode();}catch{throw Error('无法读取图片或工程俯视范围');}
  const {naturalWidth:w,naturalHeight:h}=img;
  if(w>4096||h>4096)throw Error('请先将设计稿缩小到 4096 像素以内');
  const c=canvas(w,h);c.getContext('2d').drawImage(img,0,0);return read(c);
}
export function fit(a,{width:w,height:h},mode){
  if(w===a.width&&h===a.height)return a;
  const c=canvas(w,h),g=c.getContext('2d'),s=(mode==='cover'?Math.max:Math.min)(w/a.width,h/a.height);
  const dw=mode==='stretch'?w:Math.round(a.width*s),dh=mode==='stretch'?h:Math.round(a.height*s);
  g.imageSmoothingQuality='high';g.drawImage(draw(a),Math.floor((w-dw)/2),Math.floor((h-dh)/2),dw,dh);
  return read(c);
}
export function pack(m){
  const b=new Uint8Array(Math.ceil(m.length/8));
  for(let i=0;i<m.length;i++)if(m[i])b[i>>3]|=1<<(i&7);
  let s='';for(let i=0;i<b.length;i+=16384)s+=String.fromCharCode(...b.subarray(i,i+16384));
  return btoa(s);
}
export function maskImage(a,m,color=[255,255,255,255]){
  const out=raster(a.width,a.height),p=new Uint32Array(out.data.buffer),value=new Uint32Array(new Uint8Array(color).buffer)[0];
  for(let i=0;i<m.length;i++)if(m[i])p[i]=value;
  return out;
}
export function thumbnail(a){
  const c=canvas(86,48),s=Math.min(86/a.width,48/a.height);
  c.getContext('2d').drawImage(draw(a),(86-a.width*s)/2,(48-a.height*s)/2,a.width*s,a.height*s);
  return c.toDataURL();
}
export function download(blob,name){
  const link=document.createElement('a');link.download=name;link.href=URL.createObjectURL(blob);link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
export async function archive(a,parts,full,visible,diff){
  const {zipSync}=await import('three/addons/libs/fflate.module.js');
  const files=Object.create(null);
  async function add(name,image){
    const blob=await new Promise(resolve=>draw(image).toBlob(resolve));
    if(!blob)throw Error('无法编码 PNG');
    files[name+'.png']=new Uint8Array(await blob.arrayBuffer());
  }
  await add('original',a);
  for(const [i,r] of parts.rows.entries()){
    const key=String(i+1).padStart(2,'0')+'-'+r.name.replace(/[^\p{L}\d_-]/gu,'_');
    await add(key,r.image);await add('masks/'+key,maskImage(a,r.mask));
  }
  for(const [k,v] of Object.entries({full,visible,diff,inferred:maskImage(a,parts.holes),edges:maskImage(a,parts.edges)}))
    await add('check/'+k,v);
  if(parts.redrawn){
    const {changed,outline,alpha}=parts.qc;
    const digest=await crypto.subtle.digest('SHA-256',files['original.png']);
    const sourceSHA256=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
    files['manifest.json']=new TextEncoder().encode(JSON.stringify({
      type:'semantic-redraw',source:'original.png',sourceSHA256,canvas:[a.width,a.height],
      origin:[0,0],provider:parts.provider,model:parts.model,changed,outline,alpha,
      layers:parts.rows.map(({name,sent,received,resized},i)=>({order:i+1,name,sent,received,resized})),
      inferred:'check/inferred.png',allowed:parts.allowed?'check/allowed.png':null
    },null,2));
    if(parts.allowed)await add('check/allowed',maskImage(a,parts.allowed));
    await add('check/background',parts.rows[0].image);
    const {composite}=await import('./chromove-semantic.mjs');
    for(let i=1;i<parts.rows.length;i++)
      await add('check/without-'+String(i+1).padStart(2,'0'),composite(parts.rows.filter((_,j)=>i!==j),true));
  }
  download(new Blob([zipSync(files,{level:0})],{type:'application/zip'}),'Chromove-设计分层.zip');
}
export function prepareInput(a,m,extras){
  let x=a.width,y=a.height,r=-1,b=-1;
  for(let i=0;i<m.length;i++)if(m[i]){
    const u=i%a.width,v=Math.floor(i/a.width);
    x=Math.min(u,x);y=Math.min(v,y);r=Math.max(u,r);b=Math.max(v,b);
  }
  const w=r-x+1,h=b-y+1,side=extras.length?1024:2048,s=Math.min(1,side/Math.max(w,h));
  const dw=Math.max(1,Math.round(w*s)),dh=Math.max(1,Math.round(h*s));
  const c=canvas(extras.length?dw*2:dw,dh),g=c.getContext('2d');
  g.drawImage(draw(extract(a,m)),x,y,w,h,0,0,dw,dh);
  for(const [i,extra] of extras.entries()){
    const height=Math.max(1,Math.floor(dh/extras.length));
    g.drawImage(draw(fit(extra,{width:dw,height},'contain')),dw,i*height);
  }
  return {data:c.toDataURL().split(',')[1],x,y,w,h,extras:extras.length};
}
export function restoreEdit(a,m,box,response){
  const {x,y,w,h}=box;
  const result=fit(response,{width:w,height:h},'stretch');
  const out=raster(a.width,a.height,a.data.slice());
  const p=new Uint32Array(out.data.buffer),q=new Uint32Array(result.data.buffer);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const k=(j+y)*a.width+i+x;
    if(m[k])p[k]=q[j*w+i];
  }
  return out;
}
