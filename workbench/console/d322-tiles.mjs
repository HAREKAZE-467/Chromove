// SPDX-License-Identifier: GPL-3.0-only
import {savedPreviews} from './d324-saved-previews.mjs';
import {availableParallelism,freemem} from 'node:os';
import {documentFrame,previewDimensions} from './public/image-document-size.mjs';
import {placedImageBounds} from './public/image-layout.mjs';
import {fileVersion} from './file-fingerprint.mjs';
import {open} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
const side=1024,band=128;
// These blend modes act at a single pixel. They need all earlier layers in
// the same area, but never require samples across the window boundary.
const localModes=new Set(['normal','multiply','screen','overlay','darken','lighten','softLight','hardLight','difference','exclusion']);
const fields=new Set(['visible','locked','opacity','blend','maskEnabled','maskBase','id','kind','name',
  'x','y','scale','rotation','stretch','shape','asset','text']);
function independent(l){
  if(!Object.keys(l).every(key=>fields.has(key))||l.maskEnabled||!localModes.has(l.blend))return false;
  if(l.kind==='image')return typeof l.asset==='string'&&/^[a-f0-9]{64}$/.test(l.asset);
  if(l.kind==='pixel')return !l.shape;
  return l.kind==='shape'&&['rectangle','ellipse','path'].includes(l.shape?.kind);
}
function plan(config){
  const image=config.paint?.imageDocuments?.[config.imageDocumentId];
  if(!image||config.liveFormat!=='rgba'||config.imageInspectMask||config.imageWindow||
    config.embeddedDocuments||image.colorSpace!=='srgb'||
    image.layers.length>128||!image.layers.every(independent))return;
  const [ox,oy,w,h]=documentFrame(image),[width,height]=config.imageViewSize??[4096,4096];
  if(w!==width||h!==height||Math.min(w,h)<side||w*h<8*1024*1024||
    ox<0||oy<0||ox+w>4096||oy+h>4096||![ox,oy,w,h].every(Number.isInteger))return;
  if(freemem()<1024**3)return;
  const cores=availableParallelism(),requested=Number(process.env.CHROMOVE_PREVIEW_THREADS??6);
  const count=Math.min(6,Math.floor(cores/2),Number.isInteger(requested)?requested:0);
  if(count<2)return;
  const jobs=[];
  for(let y=0;y<h;y+=side)for(let x=0;x<w;x+=side)
    jobs.push({x,y,right:Math.min(x+side,w),bottom:Math.min(y+side,h)});
  const base={...config,liveResolution:256,imageWindowOnly:true};
  if(config.imageViewSize)base.imageViewSize=previewDimensions(image,256);
  return {count,jobs,base,w,h,image,ox,oy};
}

// Read the actual PNG dimensions. Metadata supplied by an editor may be
// stale after relinking. The native input worker verifies asset digests.
async function sources(config,options){
  const names=Object.entries(config.assets??{});
  if(names.length>12||names.length&&!options.verifyInputs)return;
  await options.verifyInputs?.(options.signal);
  const assets=Object.create(null),versions={};
  let bytes=0;
  for(const [id,file] of names){
    options.signal.throwIfAborted();
    if(!file.toLowerCase().endsWith('.png')||!file.endsWith(id+'.png'))return;
    versions[id]=fileVersion(file);
    const handle=await open(file,'r');
    try{
      const header=Buffer.alloc(33);
      if((await handle.read(header,0,33,0)).bytesRead!==33||
        header.readUInt32BE()!==0x89504e47||header.toString('ascii',12,16)!=='IHDR'||
        header[24]!==8||![2,6].includes(header[25]))return;
      const width=header.readUInt32BE(16),height=header.readUInt32BE(20);
      if(!width||!height||width>4096||height>4096)return;
      bytes+=width*height*4;
      assets[id]={width,height};
    }finally{await handle.close();}
  }
  if(bytes>96*1024*1024)return;
  return {assets,versions,bytes};
}

function extent(layer,assets){
  // A missing bound is a whole-canvas dependency, never an empty one.
  const dim=layer.kind==='image'?assets[layer.asset]:layer.shape;
  if(!dim||!dim.width||!dim.height)return;
  if(layer.shape?.stroke)return;
  if(layer.shape?.kind==='path'){
    const path=layer.shape.geometry;
    if(!path?.closed||!path.anchors?.length||!path.anchors.every(a=>
      Object.keys(a).length===1&&a.point?.length===2&&a.point.every(v=>v>=0&&v<=1)))return;
  }
  const b=placedImageBounds(layer,assets);
  if(!b||b.length!==4||!b.every(Number.isFinite))return;
  const zoom=4096*Math.abs(layer.scale)*Math.max(...(layer.stretch??[1,1]).map(Math.abs))/Math.max(dim.width,dim.height);
  if(!Number.isFinite(zoom))return;
  const pad=8+Math.ceil(4*zoom);
  return b.map((v,i)=>v*4096+(i<2?-pad:pad));
}
function digest(v){return createHash('sha256').update(JSON.stringify(v)).digest('hex');}
function overlaps(b,box){
  return b[0]<box.right&&b[1]<box.bottom&&b[2]>box.x&&b[3]>box.y;
}

// The order of unchanged layers must match. A changed, removed or reordered
// layer can only affect pixels within its former or current footprint.
function damage(previous,current){
  if(!previous)return null;
  const a=previous.tileStamp.layout,b=current.layout;
  if(!a)return null;
  const old=new Set(a.map(x=>x.hash)),next=new Set(b.map(x=>x.hash));
  const commonA=a.filter(x=>next.has(x.hash)),commonB=b.filter(x=>old.has(x.hash));
  if(commonA.length!==commonB.length||commonA.some((v,i)=>v.hash!==commonB[i].hash))return null;
  return [...a.filter(x=>!next.has(x.hash)),...b.filter(x=>!old.has(x.hash))].map(x=>x.bounds);
}
function narrow(job,areas){
  if(!areas)return;
  let left=job.right,top=job.bottom,right=job.x,bottom=job.y;
  for(const b of areas)if(overlaps(b,job)){
    left=Math.min(left,b[0]);top=Math.min(top,b[1]);
    right=Math.max(right,b[2]);bottom=Math.max(bottom,b[3]);
  }
  if(right<=left||bottom<=top)return;
  job.x=Math.max(job.x,left);job.y=Math.max(job.y,top);
  job.right=Math.min(job.right,right);job.bottom=Math.min(job.bottom,bottom);
}
function prepare(task,info,options,warm){
  const {base,image,jobs,w,h,ox,oy}=task;
  const scope=digest([options.toolVersion,options.savedProject,base.imageDocumentId,documentFrame(image),w,h,image.colorSpace,
    base.imageViewSize]);
  const old=options.priorFrame;
  const previous=old?.tileStamp?.scope===scope&&old.chunks?.length&&old.length===w*h*4?old:null;
  const layers=[];
  for(const l of image.layers){
    if(!l.visible||l.opacity===0||l.kind==='pixel')continue;
    if(l.kind==='image'&&!info.assets[l.asset])return;
    const box=extent(l,info.assets);
    const bounds=box?[Math.floor(box[0])-ox,Math.floor(box[1])-oy,Math.ceil(box[2])-ox,Math.ceil(box[3])-oy]:[0,0,w,h];
    layers.push({l,bounds,hash:digest([l,l.asset?info.versions[l.asset]:null])});
  }
  const stamp={scope,keys:[],layout:layers.map(({hash,bounds})=>({hash,bounds})),id:randomUUID(),width:w,height:h};
  const areas=damage(previous,stamp),dirty=[];
  for(const job of jobs){
    const needed=layers.filter(item=>overlaps(item.bounds,job));
    const key=digest(needed.map(item=>item.hash));
    const i=stamp.keys.push(key)-1;
    if(previous?.tileStamp.keys[i]===key)continue;
    narrow(job,areas);
    const {x,y,right,bottom}=job;
    const size=Math.max(right-x,bottom-y);
    job.win=[Math.min(x,w-size)+ox,Math.min(y,h-size)+oy,size];
    job.layers=needed.filter(item=>overlaps(item.bounds,job)).map(item=>item.l);
    dirty.push(job);
  }
  stamp.from=previous?.tileStamp.id;
  stamp.regions=dirty.map(({x,y,right,bottom})=>[x,y,right-x,bottom-y]);
  const many=dirty.reduce((n,j)=>n+j.win[2]**2,0)>w*h*2/3;
  if(many&&(info.bytes>=48*1024*1024||(!warm&&layers.length<=2&&info.bytes>0)))
    return {stamp,previous,whole:true};
  return {previous,stamp,dirty};
}

// Copy only the row bands receiving changes. Completed responses can still
// be in flight and must remain immutable. The exact same chunks also serve
// clients asking for a full frame, without another contiguous allocation.
function writableBands(previous,dirty,w,h){
  const chunks=[];
  const shared=previous?.banded;
  let source=0,offset=0;
  for(let y=0;y<h;y+=band){
    const length=Math.min(band,h-y)*w*4,index=chunks.length;
    if(shared){
      const original=previous.chunks[index];
      chunks.push(dirty.some(j=>j.y<y+band&&j.bottom>y)?Buffer.from(original):original);
      continue;
    }
    const out=Buffer.alloc(length);
    if(previous)for(let pos=0;pos<length;){
      const chunk=previous.chunks[source];
      const n=chunk.copy(out,pos,offset,offset+length-pos);
      pos+=n;offset+=n;
      if(offset===chunk.length){source++;offset=0;}
    }
    chunks.push(out);
  }
  return chunks;
}
function writeArea(chunks,w,job,ox,oy,tile){
  const {x,y,right,bottom,win:[u,v,size]}=job;
  const length=4*(right-x);
  for(let r=y;r<bottom;r++){
    const target=chunks[Math.floor(r/band)],dst=4*(r%band*w+x);
    if(tile){
      const start=1+((r+oy-v)*size+x+ox-u)*4;
      if(tile.copy(target,dst,start,start+length)!==length)throw Error('预览区域不完整');
    }else target.fill(0,dst,dst+length);
  }
}
function tileInput(base,image,job){
  const assets={};
  for(const l of job.layers)if(l.asset)assets[l.asset]=base.assets[l.asset];
  return {...base,assets,imageWindow:job.win,paint:{imageDocuments:{
    [base.imageDocumentId]:{...image,layers:job.layers}
  }}};
}
export function tileComposer(createLane,unpack,normal,disk){
  const shelf=savedPreviews(disk);
  let active=null,lanes=[],idle,undo=null;
  function clearHistory(){undo=null;shelf.cancel();}
  function stop(){
    clearTimeout(idle);undo=null;
    active?.abort();
    const old=lanes;lanes=[];
    for(const lane of old)lane.stop();
  }
  async function render(config,options){
    shelf.cancel();
    const task=active?null:plan(config);
    if(!task)return normal(config,options);
    clearTimeout(idle);
    const owner=active=new AbortController(),signal=AbortSignal.any([options.signal,owner.signal]);
    const {base,w,h,image}=task;
    let failed,native=false;
    try{
      signal.throwIfAborted();
      const info=await sources(config,{...options,signal});
      if(!info)throw Error('仅对可核验的普通素材做局部合成');
      const prepared=prepare(task,info,options,lanes.length>0);
      if(!prepared)throw Error('图层缺少可用素材');
      const stampKey=prepared.stamp;
      const versionsCurrent=()=>Object.entries(config.assets??{}).every(([id,file])=>fileVersion(file)===info.versions[id]);
      if(!prepared.previous){
        undo=null;
        const restored=await shelf.read(stampKey,signal);
        if(restored&&versionsCurrent()){
          options.onTiles?.(0,'disk');
          return restored;
        }
      }
      if(prepared.whole){
        undo=null;
        // Preserve native input verification, length checks and abort handling.
        native=true;
        const frame=await normal(config,{...options,signal});
        if(frame.chunks&&frame.length===w*h*4&&versionsCurrent()){
          frame.tileStamp=prepared.stamp;
          shelf.schedule(frame);
        }
        return frame;
      }
      const {previous,stamp,dirty}=prepared;
      if(previous&&!dirty.length){
        options.onTiles?.(0,0);
        return {...previous,tileStamp:stamp};
      }
      // One prior layout only. Reversal may return immediately without
      // decoding the large source art or repainting covered background.
      const hit=previous&&undo?.tileStamp.scope===stamp.scope&&
        undo.tileStamp.keys.length===stamp.keys.length&&undo.tileStamp.keys.every((key,i)=>key===stamp.keys[i]);
      const jobs=hit?[]:dirty.filter(j=>j.layers.length).sort((a,b)=>b.win[2]-a.win[2]);
      const chunks=hit?undo.chunks:writableBands(previous,dirty,w,h);
      if(!hit&&previous)for(const j of dirty)if(!j.layers.length)writeArea(chunks,w,j,task.ox,task.oy);
      const budget=Math.floor(Math.max(0,freemem()-640*1024*1024)/(2*info.bytes+64*1024*1024));
      const count=Math.min(task.count,Math.max(budget,1),jobs.length);
      if(jobs.length&&budget<2)throw Error('可用内存不足');
      // Don't churn processes when a drag alternates between two and four
      // tiles. Excess lanes still obey the memory budget and idle expiry.
      while(lanes.length>Math.min(budget,task.count))lanes.pop().stop();
      while(lanes.length<count)lanes.push(createLane());
      const run=async lane=>{
        while(jobs.length){
          signal.throwIfAborted();
          const job=jobs.shift(),size=job.win[2];
          const tile=await unpack(await lane.submit({command:'image-preview',input:tileInput(base,image,job)},{signal}));
          signal.throwIfAborted();
          if(tile.length!==size*size*4+1||tile[0]!==87)throw Error('局部画布回执无效');
          writeArea(chunks,w,job,task.ox,task.oy,tile);
        }
      };
      await Promise.all(lanes.slice(0,count).map(run));
      signal.throwIfAborted();
      for(const [id,file] of Object.entries(config.assets??{}))
        if(fileVersion(file)!==info.versions[id])throw Error('合成时素材已改变');
      const retained=previous?.banded?previous.chunks.reduce((n,c,i)=>n+(c===chunks[i]?0:c.length),0):Infinity;
      undo=retained<=32*1024*1024&&freemem()>1536*1024*1024?previous:null;
      options.onTiles?.(count,dirty.length);
      const frame={chunks,banded:true,length:w*h*4,tileStamp:stamp};
      shelf.schedule(frame);
      return frame;
    }catch(error){
      failed=error;
      const cancelled=signal.aborted;stop();
      if(cancelled||native)throw error;
    }finally{
      if(active===owner)active=null;
      if(!failed)idle=setTimeout(stop,12000).unref();
    }
    options.signal.throwIfAborted();
    return normal(config,options);
  }
  return {render,stop,clearHistory};
}

// A caller must hold the exact previous renderer receipt. Older clients and
// stale or cross-document bases always receive the complete native response.
export function imageTransfer(frame,base){
  const stamp=frame.tileStamp;
  if(!stamp)return {frame,headers:{}};
  const headers={'X-Chromove-Frame':stamp.id};
  if(!base)return {frame,headers};
  if(base===stamp.id||base===stamp.from&&stamp.regions?.length===0){
    headers['X-Chromove-Delta']=JSON.stringify([base,stamp.width,stamp.height,[]]);
    return {frame:{chunks:[],length:0},headers};
  }
  if(base!==stamp.from||!stamp.regions||!frame.banded)return {frame,headers};
  const length=stamp.regions.reduce((n,[,,w,h])=>n+4*w*h,0);
  if(length>=frame.length*.65)return {frame,headers};
  const bytes=Buffer.allocUnsafe(length);
  let p=0;
  for(const [x,y,w,h] of stamp.regions){
    for(let r=0;r<h;r++){
      const raw=frame.chunks[Math.floor((y+r)/band)];
      const start=(((y+r)%band)*stamp.width+x)*4;
      p+=raw.copy(bytes,p,start,start+w*4);
    }
  }
  if(p!==length)return {frame,headers};
  headers['X-Chromove-Delta']=JSON.stringify([base,stamp.width,stamp.height,stamp.regions]);
  return {frame:{chunks:[bytes],length},headers};
}