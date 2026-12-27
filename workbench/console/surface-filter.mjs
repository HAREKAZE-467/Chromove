// SPDX-License-Identifier: GPL-3.0-only
import {Worker,workerData,parentPort} from 'node:worker_threads'
import {crc32,deflateSync} from 'node:zlib'
import {unpack} from './surface-decal-overlap.mjs'

// Smallest singular value of d(design pixels)/d(game texels).
// Avoid blurring fine marks when the other axis is magnified.
function gradient(g,d,w,h,side){
 const a=(g[1][0]-g[0][0])*side,b=(g[2][0]-g[0][0])*side
 const c=(g[1][1]-g[0][1])*side,e=(g[2][1]-g[0][1])*side
 const det=a*e-b*c
 if(Math.abs(det)<1e-10)return 0
 const x=(d[1][0]-d[0][0])*w,y=(d[2][0]-d[0][0])*w
 const u=(d[1][1]-d[0][1])*h,v=(d[2][1]-d[0][1])*h
 const m=(x*e-y*c)/det,n=(y*a-x*b)/det,p=(u*e-v*c)/det,q=(v*a-u*b)/det
 const max=.5*(Math.hypot(m+q,n-p)+Math.hypot(m-q,n+p))
 const ratio=Math.abs(m*q-n*p)/max
 return {m,n,p,q,max,ratio}
}
export function levelFor(g,d,w,h,side){
 const {ratio}=gradient(g,d,w,h,side)||{}
 if(!Number.isFinite(ratio))return 0
 return Math.max(0,Math.min(5,Math.floor(Math.log2(Math.min(w/4,h/4,ratio+1e-6)))))
}
function chunk(type,bytes){
 const block=Buffer.allocUnsafe(bytes.length+12)
 block.writeUInt32BE(bytes.length);block.write(type,4);bytes.copy(block,8)
 block.writeUInt32BE(crc32(block.subarray(4,-4)),bytes.length+8)
 return block
}
function shrink(src,w,h,level){
 const width=Math.ceil(w/2**level),height=Math.ceil(h/2**level)
 const stride=w*4+1,rows=Buffer.alloc((width*4+1)*height)
 const dx=w/width,dy=h/height
 for(let y=0;y<height;y++){
  const y0=y*dy,y1=Math.min(h,(y+1)*dy)
  let out=(width*4+1)*y+1
  for(let x=0;x<width;x++,out+=4){
   const x0=x*dx,x1=Math.min(w,(x+1)*dx)
   let r=0,g=0,b=0,a=0
   for(let j=Math.floor(y0);j<y1;j++){
    let k=stride*j+1+4*Math.floor(x0)
    const wy=Math.min(y1,j+1)-Math.max(y0,j)
    for(let i=Math.floor(x0);i<x1;i++,k+=4){
     const weight=src[k+3]*wy*(Math.min(x1,i+1)-Math.max(x0,i))
     a+=weight;r+=src[k]*weight;g+=src[k+1]*weight;b+=src[k+2]*weight
    }
   }
   if(a>0){
    rows[out]=Math.round(r/a);rows[out+1]=Math.round(g/a);rows[out+2]=Math.round(b/a)
    rows[out+3]=Math.round(a/(dx*dy))
   }
  }
 }
 return encode(rows,width,height)
}
// Area samples in destination pixel space. Each tile carries its own affine
// basis so neighbouring faces may have different compression and direction.
function allocate(face,row,src,side,remaining){
 const g=face.gameUv,d=row.designUv
 if(!g.every(([x,y])=>x>=0&&x<=1&&y>=0&&y<=1)||
    !d.every(([x,y])=>x>=0&&x<=1&&y>=0&&y<=1))return
 const {m,n,p,q,max,ratio}=gradient(g,d,src.w,src.h,side)||{}
 if(!(max>=2&&ratio>1e-5&&max>=1.65*ratio))return
 const gx=g.map(v=>v[0]*side),gy=g.map(v=>v[1]*side)
 const x=Math.floor(Math.min(...gx)),y=Math.floor(Math.min(...gy))
 const w=Math.ceil(Math.max(...gx))-x,h=Math.ceil(Math.max(...gy))-y
 if(!w||!h||w>4096||h>4096)return
 const aligned=(Math.abs(n)+Math.abs(p)<1e-6||Math.abs(m)+Math.abs(q)<1e-6)
 const samples=length=>aligned?Math.min(24,Math.max(1,Math.ceil(length-1e-7))):Math.min(24,Math.max(4,Math.ceil(length*2)))
 const nx=samples(Math.hypot(m,p)),ny=samples(Math.hypot(n,q))
 const area=w*h,work=area*nx*ny
 if(area>remaining.pixels||work>remaining.samples||remaining.faces<=0)return
 // Keep one bounded sheet per source. Fall back to the existing mip if full.
 const sheet=src.sheet??={width:0,height:0,left:0,top:0,tiles:[]}
 const wrap=sheet.left+w>4096
 const left=wrap?0:sheet.left,top=wrap?sheet.height:sheet.top
 const width=Math.max(sheet.width,left+w),height=Math.max(sheet.height,top+h)
 if(height>4096||width*height>remaining.storage+sheet.width*sheet.height)return
 remaining.pixels-=area;remaining.samples-=work;remaining.faces--
 remaining.storage-=width*height-sheet.width*sheet.height
 Object.assign(sheet,{width,height,top,left:left+w})
 const u=d[0][0]*src.w+m*(x-gx[0])+n*(y-gy[0])
 const v=d[0][1]*src.h+p*(x-gx[0])+q*(y-gy[0])
 sheet.tiles.push({left,top,w,h,m,n,p,q,u,v,nx,ny})
 src.assign.push({row,coords:gx.map((s,i)=>[s-x+left,gy[i]-y+top])})
 return true
}
function renderSheet(data,W,H,{width,height,tiles}){
 const stride=4*width+1,sourceStride=4*W+1,rows=Buffer.alloc(stride*height)
 for(const {left,top,w,h,m,n,p,q,u,v,nx,ny} of tiles){
  const taps=[]
  for(let sy=0;sy<ny;sy++)for(let sx=0;sx<nx;sx++){
   const a=(sx+.5)/nx,b=(sy+.5)/ny
   taps.push([a*m+b*n,a*p+b*q])
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const s=u+x*m+y*n,t=v+x*p+y*q
   let r=0,g=0,b=0,a=0
   for(let j=0;j<taps.length;j++){
    const tap=taps[j],i=Math.floor(s+tap[0]),k=Math.floor(t+tap[1])
    if(i<0||k<0||i>=W||k>=H)continue
    const offset=k*sourceStride+1+4*i,weight=data[offset+3]
    r+=weight*data[offset];g+=weight*data[offset+1];b+=weight*data[offset+2];a+=weight
   }
   if(!a)continue
   const at=(top+y)*stride+1+4*(left+x)
   rows[at]=Math.round(r/a);rows[at+1]=Math.round(g/a);rows[at+2]=Math.round(b/a);rows[at+3]=Math.round(a/taps.length)
  }
 }
 return encode(rows,width,height)
}
function encode(rows,width,height){
 const hdr=Buffer.alloc(13)
 hdr.writeUInt32BE(width);hdr.writeUInt32BE(height,4);hdr[8]=8;hdr[9]=6
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',hdr),chunk('IDAT',deflateSync(rows,{level:2})),chunk('IEND',Buffer.alloc(0))]).toString('base64')
}
if(workerData?.cmFilter){
 const {png,w,h,levels,sheet}=workerData.cmFilter
 const src=unpack(png,w,h)
 const images=levels.map(level=>shrink(src,w,h,level))
 if(sheet)images.push(renderSheet(src,w,h,sheet))
 parentPort.postMessage(images)
}
function generate(cmFilter,signal){
 signal?.throwIfAborted()
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL(import.meta.url),{workerData:{cmFilter}})
  const stop=()=>{reject(signal.reason);void worker.terminate()}
  signal?.addEventListener('abort',stop,{once:true})
  worker.once('message',resolve)
  worker.once('error',reject)
  worker.once('exit',()=>{signal?.removeEventListener('abort',stop);reject(Error('贴花抗锯齿处理中断'))})
 })
}
export async function filterInks(layers,faces,side,signal){
 const remaining={pixels:4194304,storage:8388608,samples:48000000,faces:24000}
 const info=layers.map(({png})=>{
  const hdr=Buffer.from(png.slice(0,44),'base64')
  const w=hdr.readUInt32BE(16),h=hdr.readUInt32BE(20)
  if(!w||!h||w*h>16777216||hdr[24]!==8||hdr[25]!==6||hdr[28])return null
  return {w,h,uses:new Map(),assign:[]}
 })
 for(const face of faces)for(const layer of face.layers){
  const src=info[layer.image]
  if(!src)continue
  if(allocate(face,layer,src,side,remaining))continue
  const level=levelFor(face.gameUv,layer.designUv,src.w,src.h,side)
  if(!src.uses.has(level))src.uses.set(level,[])
  src.uses.get(level).push(layer)
 }
 for(const [i,src] of info.entries()){
  if(!src)continue
  const {w,h,uses,sheet}=src,levels=[...uses.keys()].filter(Boolean)
  if(!levels.length&&!sheet)continue
  const pngs=await generate({png:layers[i].png,w,h,levels,sheet},signal)
  if(sheet){
   const index=uses.size?layers.length:i
   layers[index]={png:pngs.pop()}
   for(const {row,coords} of src.assign){
    row.image=index;row.designUv=coords.map(([x,y])=>[x/sheet.width,y/sheet.height])
   }
  }
  for(const [j,level] of levels.entries()){
   const index=!uses.has(0)&&j===0?i:layers.length
   layers[index]={png:pngs[j]}
   for(const row of uses.get(level))row.image=index
  }
 }
 return {layers,faces}
}
