import {bridgePanels} from './scene-edges.mjs';
// SPDX-License-Identifier: GPL-3.0-only
// D6 geometry worker. No document state, texture data or file handles.
const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
const unit=v=>{const l=Math.hypot(...v);if(!(l>1e-12))throw Error('展开方向与表面平行，请调整轴向或选区');return v.map(x=>x/l)};
const median=a=>{a.sort((x,y)=>x-y);return (a[a.length>>1]+a[(a.length-1)>>1])/2};
function solve(vertices,edges,adj){
 const n=vertices.length,vec=()=>new Float64Array(n),x=vec(),r=vec(),diag=vec(),v=vec(),p=vec(),q=vec();
 for(const [a,b,d,w] of edges){diag[a]+=w;diag[b]+=w;r[a]-=w*d;r[b]+=w*d}
 // Fix one vertex per connected component to eliminate the translation nullspace.
 const seen=new Uint8Array(n),groups=[];
 for(let i=0;i<n;i++)if(!seen[i]){
  const g=[i];seen[i]=1;
  for(const j of g)for(const k of adj[j])if(!seen[k]){seen[k]=1;g.push(k)}
  groups.push(g);diag[i]*=2;
 }
 groups.sort((a,b)=>b.length-a.length);
 let prev=0,init=0;
 const steps=Math.min(6*n+50,12000);
 for(let k=0;k<steps;k++){
  let rho=0;
  for(let i=0;i<n;i++){v[i]=r[i]/diag[i];rho+=v[i]*r[i]}
  if(!k)init=rho;
  if(rho<=init*1e-18)break;
  if(k===steps-1&&rho>init*1e-8)throw Error('长度拟合未收敛，请调整切口或分区');
  for(let i=0;i<n;i++){p[i]=v[i]+(k?rho/prev:0)*p[i];q[i]=diag[i]*p[i]}
  for(let e=0;e<edges.length;e++){const a=edges[e][0],b=edges[e][1],w=edges[e][3];q[a]-=w*p[b];q[b]-=w*p[a]}
  let den=0;for(let i=0;i<n;i++)den+=p[i]*q[i];
  const alpha=rho/den;
  for(let i=0;i<n;i++){x[i]+=alpha*p[i];r[i]-=alpha*q[i]}
  prev=rho;
 }
 if(groups.length>1){
  function tree(indices,d=0){
   if(!indices.length)return null;
   const a=d%3,mid=indices.length>>1;
   indices.sort((i,j)=>vertices[i][a]-vertices[j][a]);
   return {a,i:indices[mid],l:tree(indices.slice(0,mid),d+1),r:tree(indices.slice(mid+1),d+1)};
  }
  const root=tree(groups[0]);
  function nearest(i){
   let best=Infinity,id;
   function visit(t){
    if(!t)return;
    const delta=sub(vertices[i],vertices[t.i]),dist=dot(delta,delta),d=delta[t.a];
    if(dist<best){best=dist;id=t.i}
    visit(d<0?t.l:t.r);if(d*d<=best)visit(d<0?t.r:t.l);
   }
   visit(root);return id;
  }
  for(const group of groups.slice(1)){
   const shift=median(group.map(i=>x[nearest(i)]-x[i]));
   for(const i of group)x[i]+=shift;
  }
 }
 return x;
}
const area=([[a,b],[c,d],[e,f]])=>(c-a)*(f-b)-(d-b)*(e-a);
function intersects(a,b) {
 for(const t of [a,b])for(let i=0;i<3;i++){
  const [dx,dy]=sub(t[(i+1)%3],t[i]),project=([x,y])=>dx*y-dy*x;
  const u=a.map(project),v=b.map(project);
  if(Math.min(Math.max(...u),Math.max(...v))-Math.max(Math.min(...u),Math.min(...v))<=1e-9*Math.hypot(dx,dy))return false;
 }
 return true;
}
function check(points) {
 let pairs=0,sign=0;
 const boxes=points.map(t=>{
  const a=area(t);if(!Number.isFinite(a)||Math.abs(a)<1e-14)throw Error('展开后出现零面积面，请检查选区');
  sign ||= Math.sign(a);if(Math.sign(a)!==sign)throw Error('展开后出现反向面，请调整切口');
  const xx=t.map(p=>p[0]),yy=t.map(p=>p[1]);
  return {t,x:Math.min(...xx),r:Math.max(...xx),y:Math.min(...yy),b:Math.max(...yy)};
 }).sort((a,b)=>a.x-b.x);
 let active=[];
 for(const a of boxes){
  active=active.filter(b=>b.r>a.x+1e-9);
  for(const b of active)if(a.y<b.b&&a.b>b.y&&intersects(a.t,b.t))pairs++;
  active.push(a);
 }
 return pairs;
}
function guideRing(faces,axis,seam,reverse){
 let lo=[Infinity,Infinity,Infinity],hi=lo.map(v=>-v);
 for(const f of faces)for(const p of f.positions)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],p[i]);hi[i]=Math.max(hi[i],p[i])}
 const center=lo.map((x,i)=>(x+hi[i])/2);
 axis??=[center,[center[0],center[1]+1,center[2]]];
 const up=unit(sub(axis[1],axis[0]));
 const radial=p=>{const v=sub(p,axis[0]);return sub(v,up.map(x=>x*dot(up,v)))};
 let start;
 if(seam){
  const face=faces.find(f=>f.id.join(':')===seam.face.join(':'));
  if(face)start=face.positions[seam.barycentric.indexOf(Math.max(...seam.barycentric))];
 }
 if(!start){
  const k=hi[0]-lo[0]>=hi[2]-lo[2]?0:2;
  for(const f of faces)for(const p of f.positions)if(!start||p[k]>start[k])start=p;
 }
 const x=unit(radial(start)),z=cross(x,up),tau=2*Math.PI;
 const ring=faces.map(({id,positions})=>{
  const design=positions.map(p=>{
   const v=radial(p);
   let a=Math.atan2(dot(z,v),dot(x,v))*(reverse?-1:1);
   if(Math.abs(a)<1e-8)a=0;
   return [a<0?a+tau:a,dot(p,up)];
  });
  if(Math.max(...design.map(p=>p[0]))-Math.min(...design.map(p=>p[0]))>Math.PI){
   for(const p of design)if(p[0]<Math.PI)p[0]+=tau;
   // Split only at mesh edges, assign every crossing triangle to one side.
  }
  return {id,design,turn:design.map(p=>p[0]>=tau)};
 });
 return {axis,ring};
}
export function lengthFit({faces,axis,ring,seam,reverse}){
 if(!ring)({axis,ring}=guideRing(faces,axis,seam,reverse));
 const up=unit(sub(axis[1],axis[0])),uv=new Map(ring.map(f=>[f.id.join(':'),f]));
 let low=Infinity,high=-Infinity;
 for(const f of ring)for(const [x] of f.design){low=Math.min(low,x);high=Math.max(high,x)}
 const vertices=[],keys=new Map(),edges=[],adj=[],tri=[];
 let orientation=0;
 for(const f of faces){
  const {design:guide,turn}=uv.get(f.id.join(':')),pos=f.positions;
  const ids=pos.map((p,i)=>{
   const key=p.join(',')+'|'+(turn?.[i]??(guide[i][0]>low+(high-low)*.9999999));
   if(!keys.has(key)){keys.set(key,vertices.length);vertices.push(p);adj.push([])}
   return keys.get(key);
  });
  tri.push(ids);
  const horizontal=unit(cross(cross(sub(pos[1],pos[0]),sub(pos[2],pos[0])),up));
  for(let i=0;i<3;i++){
   const j=(i+1)%3,a=ids[i],b=ids[j],delta=sub(pos[j],pos[i]),len=dot(delta,horizontal);
   orientation+=len*(guide[j][0]-guide[i][0]);
   adj[a].push(b);adj[b].push(a);edges.push([a,b,len,1/dot(delta,delta)]);
  }
 }
 const xx=solve(vertices,edges,adj);
 const points=tri.map(t=>t.map(i=>[xx[i]*Math.sign(orientation),-dot(vertices[i],up)]));
 const pairs=check(points);
 return {points,pairs};
}

// Keep large visible panels in the same reading frame. Move only occluded
// patches and grazing surfaces into shelves below the primary composition.
export function panels({faces,frame}){
 const axis=unit(cross(frame.right,frame.down)),rows=faces.map(({positions},i)=>{
  const t=positions.map(p=>[dot(p,frame.right),dot(p,frame.down)]);
  const normal=cross(sub(positions[1],positions[0]),sub(positions[2],positions[0]));
  return {i,t,score:Math.abs(area(t)),depth:dot(positions[0],axis),graze:Math.abs(area(t))<.24*Math.hypot(...normal),normal};
 });
 const bounds=t=>{const xx=t.map(p=>p[0]),yy=t.map(p=>p[1]);return [Math.min(...xx),Math.min(...yy),Math.max(...xx),Math.max(...yy)]};
 let l=Infinity,r=-Infinity,b=-Infinity,y=Infinity;
 for(const a of rows){const box=bounds(a.t);l=Math.min(l,box[0]);r=Math.max(r,box[2]);b=Math.max(b,box[3]);y=Math.min(y,box[1])}
 const span=r-l,cell=Math.max(span,b-y)/Math.max(8,Math.sqrt(rows.length));
 if(!(span>0&&Number.isFinite(cell)))throw Error('请调整主视角');
 const grid=new Map(),main=[],extra=[];
 for(const a of rows.sort((a,b)=>b.score-a.score||b.depth-a.depth)){
  const [x0,y0,x1,y1]=bounds(a.t),cells=[];
  let conflict=a.graze||!a.score;
  for(let j=Math.floor(x0/cell);j<=x1/cell&&!conflict;j++)
   for(let k=Math.floor(y0/cell);k<=y1/cell&&!conflict;k++){
    const key=j+','+k;cells.push(key);
    for(const other of grid.get(key)||[])if(intersects(a.t,other.t)){conflict=true;break}
   }
  if(conflict){extra.push(a);continue}
  main.push(a);
  for(const key of cells){if(!grid.has(key))grid.set(key,[]);grid.get(key).push(a)}
 }
 if(!main.length)throw Error('没有正对视角的装甲面，请调整视角');
 const points=Array(rows.length),gap=span*.0015;
 for(const a of main)points[a.i]=a.t;
 let x=l,top=b+gap,h=0;
 // Regroup shelf triangles sharing actual edges. Reproject edge-on pieces locally.
 const groups=[],byEdge=new Map(),parent=extra.map((_,i)=>i);
 const root=i=>{while(i!==parent[i]){parent[i]=parent[parent[i]];i=parent[i]}return i};
 extra.forEach((a,i)=>{
  const f=faces[a.i];
  for(let k=0;k<3;k++){
   const id=f.id.slice(0,2).join('/')+':'+[f.positions[k].join(','),f.positions[(k+1)%3].join(',')].sort().join('|');
   const j=byEdge.get(id);
   if(j!==undefined&&dot(unit(a.normal),unit(extra[j].normal))>.98)parent[root(i)]=root(j);
   byEdge.set(id,i);
  }
 });
 const islands=new Map();
 extra.forEach((a,i)=>{const k=root(i);if(!islands.has(k))islands.set(k,[]);islands.get(k).push(a)});
 for(const list of islands.values()){
  const normal=unit(list[0].normal),u=unit(cross(Math.abs(dot(frame.down,normal))<.95?frame.down:frame.right,normal)),v=cross(normal,u);
  const patch=list.map(a=>({i:a.i,t:faces[a.i].positions.map(p=>[dot(p,u),dot(p,v)])}));
  let split=false;
  try{split=!!check(patch.map(a=>a.t))}catch{split=true}
  if(split)for(const a of list){
   const p=faces[a.i].positions,e=unit(sub(p[1],p[0])),f=cross(unit(a.normal),e);
   groups.push([{i:a.i,t:p.map(q=>[dot(q,e),dot(q,f)])}]);
  }else groups.push(patch);
 }
 for(const group of groups){
  let ax=Infinity,ay=Infinity,bx=-Infinity,by=-Infinity;
  for(const a of group){const [u,v,w,z]=bounds(a.t);ax=Math.min(ax,u);ay=Math.min(ay,v);bx=Math.max(bx,w);by=Math.max(by,z)}
  group.box={ax,ay,bx,by};
 }
 // Stable height sort reduces blank rows while keeping the main view unscaled.
 groups.sort((a,b)=>(b.box.by-b.box.ay)-(a.box.by-a.box.ay));
 for(const group of groups){
  const {ax,ay,bx,by}=group.box;
  if(x>l&&x+bx-ax>r){x=l;top+=h+gap;h=0}
  for(const a of group)points[a.i]=a.t.map(([u,v])=>[u-ax+x,v-ay+top]);
  h=Math.max(h,by-ay);x+=bx-ax+gap;
 }
 return {points,main:main.length,separate:extra.length,islands:groups.length};
}
// Estimate the singular-value ratio of each local 3D -> chart mapping.
function distortion(faces,points){
 const warned=[];
 for(let i=0;i<faces.length;i++){
  const [a,b,c]=faces[i].positions,[p,q,r]=points[i],u=sub(b,a),v=sub(c,a);
  const l=Math.hypot(...u),base=dot(u,v)/l,h=Math.hypot(...cross(u,v))/l;
  const dx=sub(q,p).map(t=>t/l),dy=sub(r,p).map((t,j)=>(t-base*dx[j])/h);
  const trace=dot(dx,dx)+dot(dy,dy),det=Math.abs(dx[0]*dy[1]-dx[1]*dy[0]);
  if(!(trace<=2.5*det&&det>0))warned.push(i);
 }
 return warned;
}
export function dispatch(data){
 const result=data.kind==='bridge'?bridgePanels(data):data.kind==='panels'?panels(data):lengthFit(data);
 if(data.kind==='bridge'){
  result.pairs=check(result.points);
  if(result.pairs)throw Error('接边后存在重叠，请缩小选区或改用多板连续展开');
 }
 result.warned=distortion(data.faces,result.points);
 return result;
}
if(typeof self!=='undefined'&&typeof document==='undefined')self.onmessage=e=>{
 try{self.postMessage(dispatch(e.data))}catch(err){self.postMessage({error:err.message})}
};


