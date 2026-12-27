// SPDX-License-Identifier: GPL-3.0-only
// Distances in metres. UI values use mm. All modifications use the grab snapshot.
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0)
const plus=(a,b,k)=>a.map((x,i)=>x+k*b[i])
export function resize(snapshot,anchor,box,axes,distance){
 const size=snapshot.size.slice()
 let offset=snapshot.offset.slice()
 for(let j=0;j<axes.length;j++){
  const [i,sign]=axes[j]
  const next=Math.max(.001,size[i]+sign*distance[j]*1000)
  const shift=sign*(next-size[i])/2
  offset=plus(offset,anchor.basis.map(v=>dot(v,box.basis[i])),shift)
  size[i]=next
 }
 return {...snapshot,size,offset}
}
// Projected displacement in CSS pixels per metre at the handle. For a nearly
// end-on axis a vertical pull remains usable. Split edge-on axes in screen space.
export function motion(vectors,scale,dx,dy,depthTerms=[]){
 const solve=distances=>{
  // Exact perspective correction, shared by both axes of an edge.
  const divisor=1+distances.reduce((sum,d,i)=>sum+d*(depthTerms[i]||0),0)
  return distances.map(d=>d/Math.max(.1,divisor))
 }
 const v=vectors.map(([x,y],i)=>{
  const len=Math.hypot(x,y)
  if(len<.15*scale)return [0,-scale]
  const k=Math.max(1,.36*scale/len)
  return [x*k,y*k]
 })
 const [[a,b]]=v
 if(v.length===1)return solve([(dx*a+dy*b)/(a*a+b*b)])
 let [c,d]=v[1]
 const m=Math.hypot(a,b),n=Math.hypot(c,d)
 if(Math.abs(a*d-b*c)<.22*m*n){c=-b*scale/m;d=a*scale/m}
 const det=a*d-b*c
 return solve([(dx*d-dy*c)/det,(dy*a-dx*b)/det])
}
export function translate(snapshot,anchor,delta){
 return {...snapshot,offset:plus(snapshot.offset,anchor.basis.map(a=>dot(a,delta)),1000)}
}
export function turn(snapshot,i,dx,snap){
 const tilt=snapshot.tilt.slice(),angle=tilt[i]+dx*.5
 tilt[i]=snap?Math.round(angle/15)*15:angle
 return {...snapshot,tilt}
}
