// SPDX-License-Identifier: GPL-3.0-only
import {makeBox,prepare,select,transform,limits} from './spatial51-geometry.mjs'
import {follow} from './spatial51-curve.mjs'
const unit=[[1,0,0],[0,1,0],[0,0,1]]
const full=[unit]
// Each worker owns one immutable viewport snapshot. Keep derived arrays
// private so two instances of a shared GLB cannot alias each other's scratch.
const spaceCache=new WeakMap(),editCache=new WeakMap()
// Clip in box coordinates while carrying the original face barycentrics.
function clip(p,h){
 let poly=unit.map((b,i)=>[...p[i],...b])
 for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
  const output=[]
  let a=poly.at(-1),da=h[axis]-sign*a[axis]
  for(const b of poly){
   const db=h[axis]-sign*b[axis]
   if((da<0)!==(db<0))output.push(a.map((v,k)=>v+(b[k]-v)*da/(da-db)))
   if(db>=0)output.push(b)
   a=b;da=db
  }
  if(output.length<3)return []
  poly=output
 }
 const tris=[]
 for(let i=2;i<poly.length;i++){
  const [a,b,c]=[poly[0],poly[i-1],poly[i]].map(v=>v.slice(3))
  if((b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1])>1e-11)tris.push([a,b,c])
 }
 return tris
}
function faces(part,box,options,rows){
 const {matrix:m,positions:p,index,start,count,id,mask}=part
 const {center,basis,half:h}=box
 // Compose world-to-box once, including the GLB instance matrix.
 const axes=basis.map(v=>[0,4,8,12].map(k=>v.reduce((s,t,i)=>s+t*(m[k+i]-(k===12?center[i]:0)),0)))
 let xyz=spaceCache.get(part)
 if(!xyz){xyz=new Float64Array(p.length);spaceCache.set(part,xyz)}
 for(let i=0;i<p.length;i+=3)for(let j=0;j<3;j++){
  const a=axes[j]
  xyz[i+j]=p[i]*a[0]+p[i+1]*a[1]+p[i+2]*a[2]+a[3]
 }
 const tri=[[],[],[]]
 for(let k=start;k<start+count;k+=3){
  if(mask?.[(k-start)/3])continue
  const a=index?index[k]*3:k*3,b=index?index[k+1]*3:a+3,c=index?index[k+2]*3:a+6
  let skip=false,inside=true
  for(let j=0;j<3;j++){
   const x=xyz[a+j],y=xyz[b+j],z=xyz[c+j],lo=Math.min(x,y,z),hi=Math.max(x,y,z)
   if(lo>h[j]||hi< -h[j]){skip=true;break}
   if(lo< -h[j]||hi>h[j])inside=false
   tri[0][j]=x;tri[1][j]=y;tri[2][j]=z
  }
  if(skip||(!inside&&options.policy==='whole'))continue
  const u=xyz[b]-xyz[a],v=xyz[b+1]-xyz[a+1],w=xyz[b+2]-xyz[a+2]
  const x=xyz[c]-xyz[a],y=xyz[c+1]-xyz[a+1],z=xyz[c+2]-xyz[a+2]
  const nz=(u*y-v*x)*part.sign,len=Math.hypot(v*z-w*y,w*x-u*z,nz)
  if(!(len>0)||(!options.through&&nz<=.12*len))continue
  if(!inside&&options.policy==='center'&&h.some((d,j)=>Math.abs(xyz[a+j]+xyz[b+j]+xyz[c+j])>3*d))continue
  const triangles=inside||options.policy!=='clip'?full:clip(tri,h)
  if(triangles.length)rows.push({id:[...id,k/3],triangles})
 }
}
// Weld edge endpoints in the same box space. A shared corner alone cannot
// join two plates. Exclude edges whose entire length lies outside the box.
function connected(rows,parts,box,options){
 const table=new Map(parts.map(part=>[part.id.join(':'),part]))
 const edges=new Map(),parents=Int32Array.from({length:rows.length},(_,i)=>i)
 function root(i){while(i!==parents[i]){parents[i]=parents[parents[i]];i=parents[i]}return i}
 const pointKey=p=>p.map(x=>Math.round(x*1e6)).join(',')
 function intersects(a,b){
  let lo=0,hi=1
  for(let j=0;j<3;j++){
   const d=b[j]-a[j],h=box.half[j]
   if(d===0){if(Math.abs(a[j])>h)return false;continue}
   const s=(-h-a[j])/d,t=(h-a[j])/d
   lo=Math.max(lo,Math.min(s,t));hi=Math.min(hi,Math.max(s,t))
   if(hi-lo<1e-10)return false
  }
  return true
 }
 let start=-1
 for(let i=0;i<rows.length;i++){
  const [n,p,f]=rows[i].id,part=table.get(n+':'+p)
  if(part.seed&&f===part.seedFace)start=i
  const xyz=spaceCache.get(part)
  const vs=[0,1,2].map(j=>{
   const k=3*(part.index?part.index[3*f+j]:3*f+j)
   return [xyz[k],xyz[k+1],xyz[k+2]]
  })
  const keys=vs.map(pointKey)
  for(let j=0;j<3;j++){
   const b=(j+1)%3
   if(keys[j]===keys[b]||options.policy==='clip'&&!intersects(vs[j],vs[b]))continue
   const key=keys[j]<keys[b]?keys[j]+'|'+keys[b]:keys[b]+'|'+keys[j]
   if(edges.has(key))parents[root(i)]=root(edges.get(key))
   else edges.set(key,i)
  }
 }
 if(start===-1)throw Error('noSeed')
 const group=root(start)
 const kept=rows.filter((r,i)=>root(i)===group)
 return {rows:kept,groups:new Set(kept.map(r=>r.id.slice(0,2).join(':'))).size}
}
function bounded(part,anchor,box,op){
 const {positions:p,index,matrix:world,id,count,start}=part
 if(p.length/3>limits.vertices||count/3>limits.triangles)throw Error('editLimit')
 if(start||count!==(index?.length??p.length/3)||part.mask?.some(Boolean))throw Error('partial')
 if(!editCache.has(part)){
 const positions=Array.from({length:p.length/3},(_,i)=>Array.from(p.subarray(i*3,i*3+3)))
 const triangles=Array.from({length:count/3},(_,i)=>unit.map((_,j)=>index?index[3*i+j]:3*i+j))
 editCache.set(part,prepare({positions,triangles,world}))
 }
 const mesh=editCache.get(part)
 const {selected,pinned}=select(mesh,box)
 if(!selected.size)throw Error('pinned')
 const {moves,next,faces}=transform(mesh,anchor,box,selected,op)
 const wire=[],changed=new Set(moves.map(([i])=>i))
 for(const t of mesh.triangles)if(t.some(i=>changed.has(i))){
  for(let i=0;i<3;i++)wire.push(...next[t[i]],...next[t[(i+1)%3]])
 }
 return {moves,faces,pinned,wire:new Float32Array(wire),id}
}
export function compute(parts,anchor,options){
 const box=makeBox(anchor,options)
 const target=parts.find(p=>p.seed)
 if(options.policy==='curve'&&!options.edit)return follow(parts,anchor,box,options,clip)
 if(options.edit)return {edit:bounded(target,anchor,box,options.edit)}
 const rows=[]
 let groups=0
 for(const part of parts){
  if(options.single&&!part.seed)continue
  const n=rows.length
  faces(part,box,options,rows)
  if(rows.length>n)groups++
 }
 return options.connected?connected(rows,parts,box,options):{rows,groups}
}
if(typeof self!=='undefined'&&typeof document==='undefined'){
 let parts
 self.onmessage=({data})=>{
  const {seq,anchor,options}=data
  try{
   if(data.parts)parts=data.parts
   const result=compute(parts,anchor,options)
   self.postMessage({seq,...result},result.edit?[result.edit.wire.buffer]:result.outline?[result.outline.buffer,result.layout.xy.buffer]:[])
  }catch(e){self.postMessage({seq,error:e.message})}
 }
}
