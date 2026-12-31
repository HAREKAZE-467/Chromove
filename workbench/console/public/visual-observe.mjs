// SPDX-License-Identifier: GPL-3.0-only
import {measure,examine} from './visual-analysis.mjs';

const base=id=>'/api/projects/'+id+'/visual';
async function json(url,init){
  const r=await fetch(url,{cache:'no-store',...init}),data=await r.json();
  if(!r.ok)throw Error(data.error||data.code||String(r.status));
  return data;
}
export const historyFor=id=>json(base(id));
export const round=(id,q,signal)=>json(base(id)+'/round',{method:'POST',signal,
  headers:{'Content-Type':'application/json','X-Chromove-Workspace':'visual'},body:JSON.stringify(q)});
async function save(id,meta,png,signal){
  const head=new TextEncoder().encode(JSON.stringify(meta)),size=new DataView(new ArrayBuffer(4));
  size.setUint32(0,head.length);
  return json(base(id),{method:'POST',signal,headers:{'Content-Type':'application/octet-stream'},body:new Blob([size,head,png])});
}
const valid=k=>typeof k==='string'&&/^[a-f0-9-]{36}$/.test(k);
async function prior(id,key,signal){
  if(!valid(key))throw Error('Invalid reference');
  return json(base(id)+'/'+key,{signal});
}
async function bitmap(url,signal){
  const r=await fetch(url,{cache:'no-store',signal});
  if(!r.ok)throw Error('Missing frame');
  return createImageBitmap(await r.blob());
}
function sample(bmp){
  const k=Math.min(1,384/Math.max(bmp.width,bmp.height));
  const c=new OffscreenCanvas(Math.max(1,Math.round(bmp.width*k)),Math.max(1,Math.round(bmp.height*k)));
  const g=c.getContext('2d',{willReadFrequently:true});
  g.drawImage(bmp,0,0,c.width,c.height);
  return g.getImageData(0,0,c.width,c.height);
}
export async function sheet(items,signal,size=1600,blobs){
  const n=items.length,cols=Math.ceil(Math.sqrt(n)),rows=Math.ceil(n/cols);
  const side=Math.floor(size/cols),h=Math.floor(size/Math.max(rows,cols));
  const c=new OffscreenCanvas(cols*side,h*rows),g=c.getContext('2d');
  g.fillStyle='#16191e';g.fillRect(0,0,c.width,c.height);
  g.font='bold '+Math.max(13,Math.floor(side/25))+'px sans-serif';
  for(const [i,item] of items.entries()){
    signal.throwIfAborted();
    const bmp=blobs?.has(item.id)?await createImageBitmap(blobs.get(item.id)):await bitmap(item.url,signal);
    try{
      const x=i%cols*side,y=Math.floor(i/cols)*h,label=Math.ceil(side/13);
      const k=Math.min((side-8)/bmp.width,(h-label-8)/bmp.height);
      g.drawImage(bmp,x+(side-bmp.width*k)/2,y+label+(h-label-bmp.height*k)/2,bmp.width*k,bmp.height*k);
      g.fillStyle='#e8edf5';g.fillText((i+1)+'   '+item.meta.view+'   ·   r'+item.revision,x+12,y+label*.78,side-24);
    }finally{bmp.close()}
  }
  return c.convertToBlob();
}
const matchKeys=['transparent','uvGuide','textureSize','kind','modelSha256','view','camera','lighting','poses','crop','subject','textureSet','layerId','channel','documentId','width','height'];
function match(a,b){
  return matchKeys.every(k=>JSON.stringify(a[k])===JSON.stringify(b[k]));
}
function probes(q){
  const points=[...(q.points||[])];
  for(const {rect:[x,y,w,h]} of q.regions||[]){
    for(let j=0;j<5;j++)points.push([x+w*(j+.5)/5,y+h/2]);
  }
  return points;
}
async function run(hooks,options,signal){
  const started=performance.now(),id=hooks.read()?.id;
  if(!id)throw Error('No project');
  await hooks.refresh();
  const doc=hooks.read();
  if(doc?.id!==id||hooks.busy()||options.revision!=null&&options.revision!==doc.revision)throw Error('Project busy or changed');
  const revision=doc.revision;
  const verify=()=>{
    signal.throwIfAborted();
    const current=hooks.read();
    if(current?.id!==id||current.revision!==revision||hooks.busy())throw Error('Revision changed');
  };
  const refs=options.before||[];
  if(!Array.isArray(refs)||refs.length>12||(options.views?.length??0)>12||(options.regions?.length??0)>8)throw Error('Batch limit');
  const old=await Promise.all(refs.map(k=>prior(id,k,signal)));
  const frames=[],pairs=[],warnings=[],blobs=new Map();
  let sheetBudget=16*1024*1024;
  const timing=options.timing?{render:0,encode:0,scene:0,texture:0,save:0}:null;
  const {captureVisual}=await import('./visual-capture.mjs');
  const opts={...options};
  delete opts.before;delete opts.regions;delete opts.revision;
  if(options.regions?.length)opts.points=probes(options);
  if(old.length){
    const m=old[0].meta;
    if(old.some(x=>x.meta.kind!==m.kind||['sheet','compare'].includes(x.meta.kind)))throw Error('Select source frames');
    Object.assign(opts,m.request);
    if(options.exactTexture===true){opts.exactTexture=true;opts.textureSize=options.textureSize??options.size??1024}
    if(m.kind==='model'&&old.every(x=>x.meta.camera)){
      opts.views=old.map(({meta:m})=>({name:m.view,camera:m.camera,poses:m.poses,lighting:m.lighting,crop:m.crop,subject:m.subject,transparent:m.transparent,points:m.points?.map(p=>p.xy)}));
      opts.lighting=m.lighting;opts.poses=m.poses;
    }
  }
  const request={};
  for(const key of ['textureSize','exactTexture','uvGuide','kind','size','vehicle','forward','up','crop','subject','transparent','textureSet','documentId','layerId','channel','lighting','poses','views','points'])
    if(opts[key]!==undefined)request[key]=opts[key];
  const onFrame=async({png,meta})=>{
    verify();
    if(meta.revision!==revision||meta.project!==id)throw Error('Mismatched frame');
    const ref=old[meta.viewIndex??frames.length];
    const data=typeof png==='string'?await (await fetch('data:image/png;base64,'+png)).blob():png;
    const image=await createImageBitmap(data);
    let pixels,prev;
    try{
      meta.width=image.width;meta.height=image.height;
      if(ref&&!match(ref.meta,meta))throw Error('Camera, model or lighting changed');
      pixels=sample(image);
    }finally{image.close()}
    if(ref){
      const original=await bitmap(ref.url,signal);
      try{prev=sample(original).data}finally{original.close()}
    }
    const metrics=measure(pixels,prev);
    if(meta.kind==='model'&&metrics.contrast===0&&metrics.coverage===1)throw Error('Uniform model frame');
    metrics.regions=examine(meta,options.regions,pixels);
    verify();
    const t=performance.now();
    const entry=await save(id,{...meta,request:{...request,views:undefined},metrics,before:ref?.id},data,signal);
    if(timing){
      timing.save+=performance.now()-t;
      timing.first??=Math.round(performance.now()-started);
    }
    // Keep a bounded in-flight copy for this contact sheet only.
    if(data.size<=sheetBudget){blobs.set(entry.id,data);sheetBudget-=data.size}
    frames.push(entry);
    if(ref)pairs.push(ref,entry);
  };
  await captureVisual(doc,opts,{read:hooks.read,viewport:hooks.viewport(),signal,onFrame,binary:true,reuse:hooks.scene,timing,warnings});
  verify();
  if(!frames.length&&warnings.length)throw Error(warnings[0].reason+': try '+warnings[0].alternatives.join(', '));
  if(!frames.length||old.length&&old.length!==frames.length+warnings.length)throw Error('Incomplete batch');
  const items=pairs.length?pairs:frames;
  let contact;
  if(items.length>1){
    const kind=pairs.length?'compare':'sheet';
    const blob=await sheet(items,signal,items.length>6?2048:1600,blobs);
    verify();
    contact=await save(id,{kind,view:kind,revision,modelSha256:frames[0].meta.modelSha256,
      frames:items.map(x=>x.id)},blob,signal);
  }
  verify();
  if(timing)for(const key of ['save','render','encode'])timing[key]=Math.round(timing[key]);
  return {project:id,revision,frames,contact,warnings,...timing&&{timing},ms:Math.round(performance.now()-started)};
}

export function observer(hooks){
  let pending;
  return (q={},signal=new AbortController().signal)=>{
    const doc=hooks.read();
    const key=JSON.stringify([doc?.id,doc?.revision,q]);
    if(pending)return pending.key===key?pending.result:Promise.reject(Error('Capture busy'));
    const result=run(hooks,q,signal).finally(()=>{pending=null});
    pending={key,result};
    return result;
  };
}
