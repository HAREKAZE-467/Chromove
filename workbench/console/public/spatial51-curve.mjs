// SPDX-License-Identifier: GPL-3.0-only
// Surface-following box. Develop each reached face into the seed tangent plane.
// Only send barycentric coverage on the original triangles to the host.
const cache=new WeakMap()
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const mul=(v,s)=>[v[0]*s,v[1]*s,v[2]*s]
const unit=v=>{const n=Math.hypot(...v);return n>0?mul(v,1/n):null}
const at=(p,k)=>[p[k],p[k+1],p[k+2]]
const mix=(a,b,c,x,y)=>[a[0]+x*b[0]+y*c[0],a[1]+x*b[1]+y*c[1],a[2]+x*b[2]+y*c[2]]
function localPatch(parts,anchor,radius,single){
 const saved=cache.get(parts),o=anchor.center
 if(saved&&saved.single===single&&saved.radius>=radius&&saved.origin.every((v,i)=>v===o[i]))return saved
 // Cache a little extra space for subsequent handle drags. This graph is private
 // to the worker snapshot and dropped when the user places another box.
 const r=radius*1.25+1e-6
 const vertexIds=new Map(),edges=new Map(),sources=[],faces=[],coords=[],links=[]
 let seed=-1
 const stride=parts.reduce((n,p)=>n+p.positions.length/3,1)
 function weld(p,k){
  const key=Math.round(p[k]*1e6)+','+Math.round(p[k+1]*1e6)+','+Math.round(p[k+2]*1e6)
  let id=vertexIds.get(key)
  if(id===undefined){id=vertexIds.size;vertexIds.set(key,id)}
  return id
 }
 for(const part of parts){
  if(single&&!part.seed||!part.sign)continue
  const {positions:p,index,start,count,mask,matrix:m}=part
  const pos=new Float64Array(p.length),ids=new Int32Array(p.length/3).fill(-1)
  for(let i=0;i<p.length;i+=3){
   const x=p[i],y=p[i+1],z=p[i+2]
   for(let j=0;j<3;j++)pos[i+j]=m[j]*x+m[j+4]*y+m[j+8]*z+m[j+12]-o[j]
  }
  const source={part,pos,ids}
  function vertex(k){
   const i=k/3
   if(ids[i]===-1)ids[i]=weld(pos,k)
   return ids[i]
  }
  outer:for(let k=start;k<start+count;k+=3){
   if(mask?.[(k-start)/3])continue
   const a=3*(index?index[k]:k),b=3*(index?index[k+1]:k+1),c=3*(index?index[k+2]:k+2)
   for(let j=0;j<3;j++){
    const x=pos[a+j],y=pos[b+j],z=pos[c+j]
    if(Math.min(x,y,z)>r||Math.max(x,y,z)<-r)continue outer
   }
   const vs=[vertex(a),vertex(b),vertex(c)]
   if(vs[0]===vs[1]||vs[1]===vs[2]||vs[0]===vs[2])continue
   if(part.seed&&part.seedFace===k/3)seed=faces.length
   sources.push(source);faces.push(k/3);coords.push(a,b,c)
   for(let j=0;j<3;j++){
    const x=vs[j],y=vs[(j+1)%3],u=Math.min(x,y),v=Math.max(x,y)
    const key=stride<94906265?u*stride+v:u+':'+v
    const side=links.length,stored=edges.get(key)
    links.push(-1)
    if(stored===undefined){edges.set(key,x<y?side+1:-side-1);continue}
    // Three or more faces on one edge are ambiguous. Never jump to another skin.
    if(!stored)continue
    const prev=Math.abs(stored)-1
    if(links[prev]!==-1){links[links[prev]]=links[prev]=-1;edges.set(key,0);continue}
    const same=(x<y)===(stored>0)
    if(same===(part.sign===sources[Math.floor(prev/3)].part.sign)){edges.set(key,0);continue}
    links[side]=prev;links[prev]=side
   }
  }
 }
 if(seed<0)throw Error('noSeed')
 const patch={origin:o.slice(),single,radius:r,seed,sources,faces:Int32Array.from(faces),coords:Int32Array.from(coords),links:Int32Array.from(links)}
 cache.set(parts,patch)
 return patch
}
function cutsEdge(a,b,h){
 let lo=0,hi=1
 for(let i=0;i<3;i++){
  const d=b[i]-a[i]
  if(!d){if(Math.abs(a[i])>h[i])return false;continue}
  const x=(-h[i]-a[i])/d,y=(h[i]-a[i])/d
  lo=Math.max(lo,Math.min(x,y));hi=Math.min(hi,Math.max(x,y))
  if(hi-lo<1e-10)return false
 }
 return true
}
// Map a neighbour by keeping the shared edge and placing its third corner
// on the opposite side, preserving both the signed orientation and lengths.
function develop(flat,j,next,k,same){
 const a=flat[j],b=flat[(j+1)%3],c=flat[(j+2)%3],e=unit(sub(b,a))
 if(!e)return
 const u=sub(c,a),side=unit(sub(mul(e,dot(u,e)),u))
 if(!side)return
 const ia=same?k:(k+1)%3,ib=same?(k+1)%3:k,ic=(k+2)%3
 const ab=unit(sub(next[ib],next[ia])),ac=sub(next[ic],next[ia])
 if(!ab)return
 const q=[]
 q[ia]=a;q[ib]=b;q[ic]=mix(a,e,side,dot(ac,ab),Math.hypot(...cross(ac,ab)))
 return q
}
function boundary(){
 const lines=new Map()
 const key=p=>p.map(x=>Math.round(x*1e6)).join(',')
 return {
  add(tris,points){
   for(const tri of tris){
    const q=tri.map(t=>mix(mul(points[0],t[0]),points[1],points[2],t[1],t[2]))
    const keys=q.map(key)
    for(let j=0;j<3;j++){
     const k=(j+1)%3,a=keys[j],b=keys[k]
     if(a===b)continue
     const id=a<b?a+'|'+b:b+'|'+a
     if(!lines.delete(id))lines.set(id,[q[j],q[k]])
    }
   }
  },
  pack(origin){
   const result=new Float32Array(lines.size*6)
   let k=0
   for(const pair of lines.values())for(const p of pair)for(let i=0;i<3;i++)result[k++]=p[i]+origin[i]
   return result
  }
 }
}
export function follow(parts,anchor,box,options,clip){
 const delta=sub(box.center,anchor.center),h=box.half
 const patch=localPatch(parts,anchor,Math.hypot(...delta)+Math.hypot(...h),!!options.single)
 const {seed,sources,faces,coords,links}=patch
 function points(i){
  const p=sources[i].pos
  return [at(p,coords[i*3]),at(p,coords[i*3+1]),at(p,coords[i*3+2])]
 }
 function normal(p,i){
  const n=unit(cross(sub(p[1],p[0]),sub(p[2],p[0])))
  return n&&mul(n,sources[i].part.sign)
 }
 const start=points(seed),first=normal(start,seed)
 if(!first)throw Error('noSeed')
 const limit=Math.cos((options.bend??38)*Math.PI/180)
 const project=p=>box.basis.map(v=>dot(sub(p,delta),v))
 const seen=new Uint8Array(faces.length),queue=[],rows=[],groups=new Set(),outline=boundary()
 // On compound curvature two different paths can reach the same UV seam
 // with slightly different lengths. Give each welded corner one position.
 const chart=new Map(),packed=[]
 // Re-use the developed triangles. Express the chart in an orthonormal
 // frame on the seed tangent plane. Tilting a crop must not squash the art.
 const upNormal=anchor.basis[2],x=box.basis[0]
 const tangent=sub(x,mul(upNormal,dot(upNormal,x)))
 const right=Math.hypot(...tangent)>1e-6?unit(tangent):unit(cross(box.basis[1],upNormal))
 const down=cross(right,upNormal)
 const mapAxis=v=>box.basis.map(b=>dot(b,v))
 const u=mapAxis(right),v=mapAxis(down)
 let extended=0
 function visit(i,p,flat,n){
  const ids=sources[i].ids,keys=flat.map((_,j)=>ids[coords[i*3+j]/3])
  for(let j=0;j<3;j++)if(chart.has(keys[j]))flat[j]=chart.get(keys[j])
  const tris=clip(flat,h)
  if(!tris.length)return
  for(let j=0;j<3;j++)chart.set(keys[j],flat[j])
  seen[i]=1
  const part=sources[i].part
  groups.add(part)
  rows.push({id:[...part.id,faces[i]],triangles:tris})
  for(const q of flat)packed.push(dot(q,u),dot(q,v))
  outline.add(tris,p)
  if(i!==seed){
   const z=p.map(pt=>dot(sub(pt,delta),box.basis[2]))
   if(Math.min(...z)>h[2]||Math.max(...z)<-h[2])extended++
  }
  queue.push({i,flat,n})
 }
 visit(seed,start,start.map(project),first)
 if(!queue.length)throw Error('noSeed')
 for(let q=0;q<queue.length;q++){
  const {i,flat,n}=queue[q];queue[q]=null
  for(let j=0;j<3;j++){
   const edge=links[3*i+j],f=Math.floor(edge/3)
   if(edge<0||seen[f]||!cutsEdge(flat[j],flat[(j+1)%3],h))continue
   const p=points(f),next=normal(p,f)
   if(!next||dot(n,next)+1e-10<limit||dot(first,next)<=.1)continue
   const mapped=develop(flat,j,p,edge%3,sources[i].part.sign!==sources[f].part.sign)
   if(mapped)visit(f,p,mapped,next)
  }
 }
 return {rows,groups:groups.size,outline:outline.pack(anchor.center),extended,layout:{frame:{origin:box.center,right,down},xy:Float64Array.from(packed)}}
}
