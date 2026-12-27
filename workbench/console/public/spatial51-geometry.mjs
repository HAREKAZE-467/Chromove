// SPDX-License-Identifier: GPL-3.0-only
// Spatial Edit, FallfeatherQL, Arachne PR #51, 04663c03e9b8856abb393b253fb398a16472107d.
// Adapted for Chromove. Original math and bounded transform retain their metre/mm convention.
'use strict';
// Geometry and AEP receipts are independent of the DOM. GLB uses column-major metres.
const limits={vertices:60000,triangles:80000,page:2048,moves:16384,bytes:2*1024**2};
const axes=[[1,0,0],[0,1,0],[0,0,1]];
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const mul=(a,s)=>a.map(x=>x*s);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
const length3=a=>Math.hypot(...a);
const index=i=>Number.isSafeInteger(i)&&i>=0;
const vector=(v,n=3)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
const equal=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
function check(ok,key='invalid'){
  if(!ok)throw Error(key);
}
function unit(v){
  const n=length3(v);
  check(n>0&&Number.isFinite(n));
  return mul(v,1/n);
}
function combine(columns,v){
  return add(add(mul(columns[0],v[0]),mul(columns[1],v[1])),mul(columns[2],v[2]));
}
function affine(world){
  check(vector(world,16)&&[3,7,11].every(i=>world[i]===0)&&world[15]===1);
  const cols=[0,4,8].map(i=>world.slice(i,i+3)),origin=world.slice(12,15);
  const cof=cols.map((_,i)=>cross(cols[(i+1)%3],cols[(i+2)%3]));
  const det=dot(cols[0],cof[0]);
  check(Math.abs(det)>1e-10*Math.max(...cols.map(length3))**3,'singular');
  const inverse=v=>cof.map(c=>dot(c,v)/det);
  return {point:p=>add(origin,combine(cols,p)),inverse};
}
// Extrinsic XYZ angles, in degrees, about the chosen frame's axes.
function rotate(v,degrees){
  let p=v;
  for(let i=0;i<3;i++){
    const a=degrees[i]*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    const j=(i+1)%3,k=(i+2)%3;
    p=p.slice();
    [p[j],p[k]]=[p[j]*c-p[k]*s,p[j]*s+p[k]*c];
  }
  return p;
}
function normalOf([a,b,c],points){
  return cross(sub(points[b],points[a]),sub(points[c],points[a]));
}
function prepare({positions,triangles,groups,world}){
  const matrix=affine(world),points=positions.map(matrix.point);
  const ids=[],members=new Map(),used=new Set();
  for(const [i,p] of positions.entries()){
    check(vector(p)&&p.every(x=>Math.abs(x)<=1e6)&&vector(points[i]));
    // Without authored groups vertexPatch addresses accessor rows. Keep
    // coincident seam copies together by explicitly moving each such row.
    const id=groups?groups[i]:p.join(',');
    check(!groups||index(id)&&id<positions.length&&equal(p,positions[id])&&groups[id]===id,'seam');
    if(!members.has(id))members.set(id,[]);
    const rows=members.get(id);
    rows.push(i);
    ids.push(id);
  }
  const lo=points[0].slice(),hi=lo.slice();
  for(const p of points)for(let i=0;i<3;i++){
    lo[i]=Math.min(lo[i],p[i]);hi[i]=Math.max(hi[i],p[i]);
  }
  const span=length3(sub(hi,lo));
  check(span>0&&Number.isFinite(span));
  for(const t of triangles){
    check(vector(t)&&t.every(i=>index(i)&&i<points.length));
    for(const i of t)used.add(i);
    check(length3(normalOf(t,points))>span*span*1e-14,'degenerate');
  }
  check(used.size===points.length,'unused');
  return {positions,points,triangles,ids,members,matrix,span,center:mul(add(lo,hi),.5)};
}
function surface(mesh,hit){
  const center=combine(hit.t.map(i=>mesh.points[i]),hit.weights);
  const z=unit(normalOf(hit.t,mesh.points));
  const ref=Math.abs(z[1])<.95?axes[1]:axes[2];
  const x=unit(cross(ref,z));
  return {center,basis:[x,cross(z,x),z]};
}
function makeBox(anchor,{size,offset,tilt}){
  check([size,offset,tilt].every(v=>vector(v))&&size.every(x=>x>0),'parameters');
  const center=add(anchor.center,combine(anchor.basis,mul(offset,.001)));
  const basis=axes.map(v=>combine(anchor.basis,rotate(v,tilt)));
  const half=mul(size,.0005);
  const inside=p=>basis.every((axis,i)=>Math.abs(dot(axis,sub(p,center)))<=half[i]);
  return {center,basis,half,inside};
}

// Pin a group if ANY incident triangle leaves the box. A convex box
// contains the entire swept triangle when it contains both sets of corners.
function select(mesh,box){
  const {ids,triangles,points,members}=mesh,inside=points.map(box.inside);
  const pinned=new Set(),selected=new Set();
  for(const t of triangles)if(!t.every(i=>inside[i]))for(const i of t)pinned.add(ids[i]);
  for(const [id,rows] of members)if(!pinned.has(id))for(const i of rows)selected.add(i);
  const faces=triangles.reduce((n,t)=>n+Number(t.some(i=>selected.has(i))),0);
  return {selected,faces,pinned:inside.filter(Boolean).length-selected.size};
}
function transform(mesh,anchor,box,selected,{space,shift,turn,scale,lift}){
  check([shift,turn,scale].every(v=>vector(v))&&scale.every(x=>x>0)&&
    Number.isFinite(lift)&&['local','world'].includes(space),'parameters');
  const {positions,points,matrix,triangles}=mesh,local=space==='local';
  const normal=matrix.inverse(mul(anchor.basis[2],lift*.001));
  const delta=mul(shift,.001),next=points.slice(),moves=[],changed=new Set();
  for(const i of selected){
    const relative=sub(points[i],box.center);
    const v=local?matrix.inverse(relative):relative;
    const rotated=rotate(v.map((x,k)=>x*scale[k]),turn);
    const d=add(sub(rotated,v),delta);
    const xyz=add(positions[i],add(local?d:matrix.inverse(d),normal)).map(Math.fround);
    check(xyz.every(x=>Math.abs(x)<=1e6),'coordinates');
    if(equal(xyz,positions[i]))continue;
    next[i]=matrix.point(xyz);
    check(box.inside(next[i]),'outside');
    check(moves.length<limits.moves,'writeLimit');
    moves.push([i,xyz]);
    changed.add(i);
  }
  let faces=0;
  for(const t of triangles){
    if(!t.some(i=>changed.has(i)))continue;
    check(t.every(i=>box.inside(points[i])&&box.inside(next[i])),'outside');
    check(length3(normalOf(t,next))>mesh.span**2*1e-14,'degenerate');
    faces++;
  }
  check(JSON.stringify(moves).length<=limits.bytes,'writeLimit');
  return {next,moves,faces};
}
export {surface,makeBox,prepare,select,transform,limits}
