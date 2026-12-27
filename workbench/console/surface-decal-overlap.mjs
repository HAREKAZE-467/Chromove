// SPDX-License-Identifier: GPL-3.0-only
// Only used if selected UV owners conflict with each other. Merge independent
// native transparent overlays, never the rendered vehicle or its base color.
import {Worker,parentPort,workerData} from 'node:worker_threads';
import {inflateSync,deflateSync,crc32} from 'node:zlib';
export function unpack(png,side,height=side){
  const b=Buffer.from(png,'base64'),parts=[];
  if(b.readUInt32BE(16)!==side||b.readUInt32BE(20)!==height||b[24]!==8||b[25]!==6||b[28])
    throw Error('贴花图层格式异常');
  for(let i=8;i+12<=b.length;){
    const n=b.readUInt32BE(i);
    if(i+n+12>b.length)throw Error('贴花图层数据不完整');
    if(b.toString('ascii',i+4,i+8)==='IDAT')parts.push(b.subarray(i+8,i+8+n));
    i+=n+12;
  }
  const stride=4*side+1,size=stride*height;
  const data=inflateSync(Buffer.concat(parts),{maxOutputLength:size});
  if(data.length!==size)throw Error('贴花图层尺寸异常');
  for(let i=0;i<size;i+=stride){
    const f=data[i];if(f>4)throw Error('贴花图层编码异常');
    if(!f)continue;
    data[i]=0;
    for(let x=i+1;x<i+stride;x++){
      const a=x>i+4?data[x-4]:0,b=i?data[x-stride]:0,c=i&&x>i+4?data[x-stride-4]:0;
      const pa=Math.abs(b-c),pb=Math.abs(a-c),pc=Math.abs(a+b-2*c);
      data[x]+=f===1?a:f===2?b:f===3?(a+b)>>1:pa<=pb&&pa<=pc?a:pb<=pc?b:c;
    }
  }
  return data;
}
function merge({bottom,top,side,protect}){
  const a=unpack(bottom,side),b=unpack(top,side),stride=4*side+1;
  // Each texel gets a single sample. Prefer the top face wherever it has ink,
  // without double-blending translucent paint at mirrored UV coordinates.
  for(let y=0;y<a.length;y+=stride)for(let x=y+1;x<y+stride;x+=4)
    if(protect){
      if(b[x+3]>=128&&b[x]>=128)a.writeUInt32LE(0,x)
    }else if(b[x+3])a.writeUInt32LE(b.readUInt32LE(x),x);
  const raw=deflateSync(a,{level:2}),idat=Buffer.allocUnsafe(raw.length+12);
  idat.writeUInt32BE(raw.length);idat.write('IDAT',4);raw.copy(idat,8);
  idat.writeUInt32BE(crc32(idat.subarray(4,-4)),raw.length+8);
  const png=Buffer.from(protect?bottom:top,'base64');
  return Buffer.concat([png.subarray(0,33),idat,png.subarray(-12)]).toString('base64');
}
if(workerData?.chromoveMerge===true)parentPort.postMessage(merge(workerData));
export function protectInk(ink,mask,side,signal){return join(ink,mask,side,signal,true)}
function join(bottom,top,side,signal,protect=false){
  signal?.throwIfAborted();
  if(!bottom||!top)return Promise.resolve(top||bottom);
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:{chromoveMerge:true,bottom,top,side,protect}});
    const stop=()=>{reject(signal.reason);void worker.terminate();};
    signal?.addEventListener('abort',stop,{once:true});
    worker.once('message',resolve);worker.once('error',reject);
    worker.once('exit',()=>{signal?.removeEventListener('abort',stop);reject(Error('贴花图层合成已中止'));});
  });
}
export async function resolveSharedInk(faces,first,bake,side,signal){
  // Partition by original face id. Each branch retains native sampling, edge
  // coverage, transparency, and protection. Never retry a non-UV failure.
  async function split(group,result){
    signal?.throwIfAborted();
    if(result.ok)return result;
    if(result.code!=='sharedUvConflict'||group.length<2)return result;
    const at=group.length>>1,lo=group.slice(0,at),hi=group.slice(at);
    const lower=await split(lo,await bake(lo));if(!lower.ok)return lower;
    const upper=await split(hi,await bake(hi));if(!upper.ok)return upper;
    return {ok:true,overlayPng:await join(lower.overlayPng,upper.overlayPng,side,signal)};
  }
  // Prefer main artwork over trim, then the face showing more of the design.
  function area(f){
    const [a,b,c]=f.layers[0].designUv;
    return Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]));
  }
  const sorted=[...faces].sort((a,b)=>b.layers[0].image-a.layers[0].image||area(a)-area(b)||a.id-b.id);
  // Only reorder faces with provably disjoint interiors. Each overlapping
  // owner must follow all of its lower-priority neighbours. A shared edge
  // is half-open in the native raster. Never flatten periodic coordinates.
  if(first.code!=='sharedUvConflict'||sorted.length<8||sorted.length>1024||
    sorted.some(f=>f.gameUv.some(pair=>pair.some(v=>!(v>=0&&v<=1)))))return split(sorted,first);
  function separates(a,b){
    for(let i=0;i<3;i++){
      const [x,y]=a[i],[u,v]=a[(i+1)%3],dx=u-x,dy=v-y;
      const distance=p=>dx*(p[1]-y)-dy*(p[0]-x);
      const sign=Math.sign(distance(a[(i+2)%3]));
      if(sign&&b.every(p=>sign*distance(p)<=0))return true;
    }
    return false;
  }
  const bins=[],placed=[];
  for(const f of sorted){
    const t=f.gameUv,lo=Math.min(t[0][0],t[1][0],t[2][0]),hi=Math.max(t[0][0],t[1][0],t[2][0]);
    const top=Math.min(t[0][1],t[1][1],t[2][1]),bottom=Math.max(t[0][1],t[1][1],t[2][1]);
    let level=0;
    for(const p of placed){
      if(p.level<level||p.hi<lo||hi<p.lo||bottom<p.top||top>p.bottom)continue;
      if(!separates(p.t,t)&&!separates(t,p.t))level=p.level+1;
    }
    placed.push({t,lo,hi,top,bottom,level});
    (bins[level]??=[]).push(f);
  }
  if(bins.length<2||bins.length>Math.min(48,sorted.length/2))return split(sorted,first);
  let overlayPng;
  for(const group of bins){
    signal?.throwIfAborted();
    const part=await split(group,await bake(group));
    if(!part.ok)return part;
    overlayPng=await join(overlayPng,part.overlayPng,side,signal);
  }
  return {ok:true,overlayPng};
}
