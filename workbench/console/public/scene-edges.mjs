// SPDX-License-Identifier: GPL-3.0-only
// Build a temporary corner graph. Never weld render vertices, UVs or mesh buffers.
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u];
const unit=v=>{const n=Math.hypot(...v);return n>1e-12?v.map(x=>x/n):null};
function graph(faces,bridge){
 const groups=new Map(),normals=[],adj=faces.map(()=>[]);
 faces.forEach(({id,positions:p},i)=>{
  const [a,b,c]=p;
  normals.push(unit(cross(sub(b,a),sub(c,a))));
  const ids=p.map(x=>x.join(','));
  for(let j=0;j<3;j++){
   const from=ids[j],to=ids[(j+1)%3];
   if(from===to)continue;
   const key=(bridge?'':id[0]+'|')+(from<to?from+'|'+to:to+'|'+from);
   const pair=groups.get(key)??[];
   pair.push({i,j,from,to});groups.set(key,pair);
  }
 });
 for(const pair of groups.values()){
  if(pair.length!==2)continue;
  const [a,b]=pair;
  if(a.i===b.i||a.from!==b.to||!normals[a.i]||!normals[b.i]||dot(normals[a.i],normals[b.i])<-.999999)continue;
  adj[a.i].push([a.j,b.i,b.j]);adj[b.i].push([b.j,a.i,a.j]);
 }
 return {adj,normals};
}
export function cornerGraph(faces){
 const {adj}=graph(faces,false);
 const ids=Array.from({length:3*faces.length},(_,i)=>i);
 function root(i){while(ids[i]!==i){ids[i]=ids[ids[i]];i=ids[i]}return i}
 function link(i,j){ids[root(i)]=root(j)}
 for(let i=0;i<adj.length;i++)for(const [a,k,b] of adj[i])if(k>i){
   link(3*i+a,3*k+(b+1)%3);link(3*i+(a+1)%3,3*k+b);
 }
 return faces.map((f,i)=>({...f,vertices:[0,1,2].map(j=>root(i*3+j))}));
}

// Optional across-object unfolding. Build a rigid triangle net around the
// largest front-facing triangle. Unpaired borders stay open (never snap by proximity).
export function bridgePanels({faces,frame}){
 const {adj,normals}=graph(faces,true),points=new Array(faces.length),islands=[];
 const normal=cross(frame.right,frame.down);
 const order=faces.map(({positions:[p,q,r]},i)=>({i,score:Math.abs(dot(cross(sub(q,p),sub(r,p)),normal))})).sort((a,b)=>b.score-a.score);
 let sign=1,bridged=0;
 for(const {i:seed} of order){
  if(points[seed])continue;
  const n=normals[seed];
  if(!n)throw Error('零面积面不能参与虚拟接边');
  const tangent=v=>unit(sub(v,n.map(x=>x*dot(n,v))));
  const u=tangent(frame.right)??unit(cross(frame.down,n)),v=cross(n,u);
  if(!islands.length)sign=dot(v,frame.down)<0?-1:1;
  const p=faces[seed].positions;
  points[seed]=p.map(a=>[dot(a,u),sign*dot(a,v)]);
  const ids=[seed];islands.push(ids);
  for(const i of ids)for(const [k,j,l] of adj[i]){
    if(points[j])continue;
    const a=points[i][(k+1)%3],b=points[i][k];
    const xyz=faces[j].positions,ab=sub(xyz[(l+1)%3],xyz[l]),ac=sub(xyz[(l+2)%3],xyz[l]);
    const dx=unit(sub(b,a)),h=Math.hypot(...cross(ab,ac))/Math.hypot(...ab),t=dot(ac,unit(ab));
    const c=[a[0]+dx[0]*t-sign*dx[1]*h,a[1]+dx[1]*t+sign*dx[0]*h];
    const tri=[];tri[l]=a;tri[(l+1)%3]=b;tri[(l+2)%3]=c;
    points[j]=tri;ids.push(j);if(faces[i].id[0]!==faces[j].id[0]||faces[i].id[1]!==faces[j].id[1])bridged++;
  }
 }
 function bounds(ids){
   let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
   for(const i of ids)for(const [a,c] of points[i]){x=Math.min(x,a);r=Math.max(r,a);y=Math.min(y,c);b=Math.max(b,c)}
   return {x,y,r,b};
 }
 islands.sort((a,b)=>b.length-a.length);
 const main=islands[0].length,box=bounds(islands[0]),gap=.025*Math.max(box.r-box.x,box.b-box.y);
 let left=box.x,y=box.b+gap,bottom=y;
 for(const ids of islands.slice(1)){
   const q=bounds(ids);
   if(left>box.x&&left+q.r-q.x>box.r){left=box.x;y=bottom+gap}
   for(const i of ids)points[i]=points[i].map(([a,b])=>[a-q.x+left,b-q.y+y]);
   left+=q.r-q.x+gap;bottom=Math.max(bottom,y+q.b-q.y);
 }
 return {points,main,separate:faces.length-main,islands:islands.length,bridged};
}

// Clip original coverage in world space. Barycentric coordinates survive UV seams.
export function clipBand(faces,frame,{angle=0,center=50,width=20}={}){
 if(![angle,center,width].every(Number.isFinite)||Math.abs(angle)>180||center<0||center>100||width<1||width>100)
   throw Error('请检查色带角度、中心和宽度');
 const r=angle*Math.PI/180,axis=frame.down.map((v,i)=>v*Math.cos(r)-frame.right[i]*Math.sin(r));
 const scores=faces.map(f=>f.positions.map(p=>dot(sub(p,frame.origin),axis)));
 let min=Infinity,max=-Infinity;
 faces.forEach((f,i)=>{for(const t of f.coverage)for(const a of t){
   const h=dot(scores[i],a);min=Math.min(min,h);max=Math.max(max,h);
 }});
 if(!(max-min>1e-10))throw Error('请旋转色带或调整主视角');
 const low=min+(max-min)*(center-width/2)/100,high=min+(max-min)*(center+width/2)/100;
 const out=[];
 function trim(poly,s,bound,sign){
   const next=[];
   for(let j=0;j<poly.length;j++){
     const a=poly[j],b=poly[(j+1)%poly.length],h=sign*(dot(s,a)-bound),k=sign*(dot(s,b)-bound);
     if(h>=0)next.push(a);
     if(h*k<0){
       const t=h/(h-k);next.push(a.map((v,i)=>v*(1-t)+b[i]*t));
     }
   }
   return next;
 }
 faces.forEach((f,i)=>{
   const coverage=[];
   for(const t of f.coverage){
     const p=trim(trim(t,scores[i],low,1),scores[i],high,-1);
     for(let j=2;j<p.length;j++){
       const a=p[0],b=p[j-1],c=p[j];
       if(Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))>1e-12)coverage.push([a,b,c]);
     }
   }
   if(coverage.length)out.push({...f,coverage});
 });
 if(!out.length)throw Error('色带未穿过选区，请调整中心或带宽');
 return out;
}
