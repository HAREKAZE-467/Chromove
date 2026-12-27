// SPDX-License-Identifier: GPL-3.0-only
// Registered-mesh fallback when D2 requires global sampler validation for a local chart.
import {cornerGraph} from './public/scene-edges.mjs';
import {Worker} from 'node:worker_threads';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Vector3} from 'three';
import {unpack,rows,worldMatrix} from './mesh-glb.mjs';
import {computeSurfaceDesign} from './native-compute.mjs';
import {setImmediate as yieldLoop} from 'node:timers/promises';
const directions={
 front:[[1,0,0],[0,-1,0]],back:[[-1,0,0],[0,-1,0]],top:[[1,0,0],[0,0,1]],
 bottom:[[1,0,0],[0,0,-1]],left:[[0,0,1],[0,-1,0]],right:[[0,0,-1],[0,-1,0]]
};
const key=id=>id.join(':');
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function bounds(points,w){
 return [0,1].map(j=>w[0]*points[0][j]+w[1]*points[1][j]+w[2]*points[2][j]);
}
// Conservative triangle/cell intersection on the existing 32 x 32 preview grid.
function grid(faces){
 const rows=Array(32).fill(0);
 for(const f of faces)for(const piece of f.coverage){
  const p=piece.map(w=>bounds(f.designUv,w).map(v=>v*32));
  const xx=p.map(v=>v[0]),yy=p.map(v=>v[1]);
  const planes=p.map(([x,y],i)=>{
   const [u,v]=p[(i+1)%3],a=y-v,b=u-x,t=p.map(q=>a*q[0]+b*q[1]);
   return [a,b,Math.min(...t)-Math.max(a,0)-Math.max(b,0),Math.max(...t)-Math.min(a,0)-Math.min(b,0)];
  });
  for(let y=Math.max(0,Math.floor(Math.min(...yy)));y<Math.min(32,Math.max(...yy));y++)
   for(let x=Math.max(0,Math.floor(Math.min(...xx)));x<Math.min(32,Math.max(...xx));x++)
    if(planes.every(([a,b,l,h])=>a*x+b*y>=l&&a*x+b*y<=h))rows[y]=(rows[y]|(1<<x))>>>0;
 }
 return {width:32,height:32,rows};
}
function solve(data,signal){
 signal?.throwIfAborted();
 return new Promise((resolve,reject)=>{
  const w=new Worker(new URL('./d6-chart-worker.mjs',import.meta.url),{workerData:data});
  const finish=(fn,arg)=>{signal?.removeEventListener('abort',cancel);w.terminate();fn(arg)};
  const cancel=()=>finish(reject,signal.reason);
  signal?.addEventListener('abort',cancel,{once:true});
  w.once('message',r=>r.error?finish(reject,Error(r.error)):finish(resolve,r));
  w.once('error',e=>finish(reject,e));
  w.once('exit',()=>finish(reject,Error('展开进程已退出')));
 });
}
export async function createChart(payload,{signal}={}){
 const {modelPath,modelSha256,uvSha256,mode,view,coverage,resolution,seed,route}=payload;
 const layout=mode==='bridge'||mode==='boards'||mode==='hull';
 const connected=mode==='fold'||mode==='curved';
 if(!layout)try{
   const result=await computeSurfaceDesign(payload,'surface-design-create-chart',{signal});
   if(!connected||!/(未连接到主面|真实接边连通)/.test(result.conflict?.message??result.error??''))return result;
 }
 catch(e){
  signal?.throwIfAborted();
  if(!/原贴图「|首稿需要可靠原模型|三角面上限|原始颜色贴图/.test(e.message))throw e;
 }
 const input={modelPath,modelSha256,ids:coverage.map(f=>f.id),includeTopology:true,includeOwners:false};
 const registered=await computeSurfaceDesign(input,'surface-design-binding',{signal});
 if(registered.modelSha256!==modelSha256||registered.uvSha256!==uvSha256||registered.faces.length!==coverage.length)throw Error('选区与模型不一致');
 const raw=await readFile(modelPath,{signal});
 if(createHash('sha256').update(raw).digest('hex')!==modelSha256)throw Error('模型已更改');
 const file=unpack(raw),{doc}=file,cache=new Map(),matrices=new Map();
 function attr(i,type){if(!cache.has(i))cache.set(i,rows(file,i,type));return cache.get(i)}
 const byId=new Map(registered.faces.map(f=>[key(f.id),f]));
 const withoutArea=[],faces=[],weld=new Map();
 for(const {id,triangles} of coverage){
  if(!(faces.length%1024))await yieldLoop(undefined,{signal});
  const r=byId.get(key(id));
  if(!r?.selected||!r.gameUv||!r.material)throw Error('所选面没有可核实的原 UV');
  const [[x,y],[u,v],[s,t]]=r.gameUv;
  if(Math.abs((u-x)*(t-y)-(v-y)*(s-x))<=1e-14){withoutArea.push(id);continue}
  const [node,part,index]=id,item=doc.nodes[node],p=doc.meshes[item.mesh].primitives[part];
  if(item.skin!=null||item.extensions?.EXT_mesh_gpu_instancing||p.targets?.length||(p.mode??4)!==4)throw Error('仅支持已登记的静态三角网格');
  if(!matrices.has(node))matrices.set(node,worldMatrix(doc,node));
  const pos=attr(p.attributes.POSITION,'VEC3'),ix=p.indices==null?null:attr(p.indices,'SCALAR');
  const positions=[0,1,2].map(j=>{
   const k=ix?ix[3*index+j][0]:3*index+j;
   return new Vector3(...pos[k]).applyMatrix4(matrices.get(node)).toArray();
  });
  const vertices=positions.map(p=>{
   const k=node+':'+p.join(':');if(!weld.has(k))weld.set(k,weld.size);return weld.get(k);
  });
  r.vertices=vertices;
  faces.push({id,vertices,positions,target:r.material,gameUv:r.gameUv,coverage:triangles});
 }
 if(!faces.length)throw Error("选中面的原 UV 均为零面积，无法接收贴图。已保留原选区");
 if(connected){
  const normalized=cornerGraph(faces);
  for(let i=0;i<faces.length;i++)faces[i].vertices=byId.get(key(faces[i].id)).vertices=normalized[i].vertices;
 }
 const [right,down]=directions[view],origin=faces[0].positions[0],frame={origin,right,down};
 let xy,report;
 if(layout){
  const result=await solve({kind:mode==='bridge'?'bridge':mode==='boards'?'panels':'hull',faces:faces.map(({id,positions})=>({id,positions})),frame},signal);
  xy=result.points;
  report={routeReport:{subtype:mode,...(mode==='bridge'?{bridged:result.bridged,islands:result.islands}:{}),main:result.main,separate:result.separate,pairs:result.pairs},diagnostics:{highDistortion:result.warned.map(i=>faces[i].id)}};
 }else if(mode==='orthographic'){
  xy=faces.map(f=>f.positions.map(p=>[dot(p,right)-dot(origin,right),dot(p,down)-dot(origin,down)]));
 }else{
  const edges=values=>values.map(({face,edge})=>{
   const v=byId.get(key(face)).vertices;
   return [v[edge],v[(edge+1)%3]].sort((a,b)=>a-b);
  });
  const opts={op:route?'route':mode,faces,frame,seed:seed??faces[0].id,...(route?{route,coverage:faces.map(({id,coverage})=>({id,triangles:coverage}))}:{}),
   ...(['fold','lowDistortion','path'].includes(mode)?{cutEdges:edges(payload.cutEdges??[]),keepEdges:edges(payload.keepEdges??[])}:{})};
  report=await computeSurfaceDesign(opts,'surface-design-geometry',{signal});
  if(!Array.isArray(report.faces)||report.error||report.conflict)
   return {...report,diagnostics:report.diagnostics??{},conflict:report.conflict??{message:report.error||'无法展开该选区'}};
  const designs=new Map(report.faces.map(f=>[key(f.id),f.design]));
  xy=faces.map(f=>designs.get(key(f.id)));
 }
 let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
 const degenerate=[];
 for(let i=0;i<faces.length;i++){
  const [a,b,c]=xy[i];
  if(Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))<1e-14)degenerate.push(faces[i].id);
  for(const tri of faces[i].coverage)for(const w of tri){
   const [x,y]=bounds(xy[i],w);
   minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
  }
 }
 if(degenerate.length)return {diagnostics:{degenerate},conflict:{message:'部分面正对投影侧边，请调整视角或使用多板连续展开'}};
 const dx=maxX-minX,dy=maxY-minY,scale=(resolution-4)/Math.max(dx,dy);
 if(!(scale>0&&Number.isFinite(scale)))throw Error('选区无有效投影');
 const width=Math.min(resolution,Math.ceil(scale*dx)+4),height=Math.min(resolution,Math.ceil(scale*dy)+4);
 const uv=([x,y])=>[((x-minX)*scale+2)/width,((y-minY)*scale+2)/height];
 const mapped=faces.map(({id,target,gameUv,coverage},i)=>({id,target,gameUv,coverage,designUv:xy[i].map(uv)}));
 const edges=[];
 for(const [kind,lines] of [['cut',report?.seams],['virtual',report?.guides]])
  for(const [a,b] of lines??[])edges.push({kind,from:uv(a),to:uv(b)});
 return {mode,width,height,frame,faces:mapped,edges,coverageGrid:grid(mapped),diagnostics:report?.diagnostics??{},routeReport:report?.routeReport,
   withoutArea,localProjection:mode==='orthographic'};
}

