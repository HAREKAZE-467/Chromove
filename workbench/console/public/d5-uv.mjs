// SPDX-License-Identifier: GPL-3.0-only
// Composition-space unfolding. Geometry and game UVs are read only.
// A model-space edge can have two *different* game UVs. Union the endpoints
// for drawing only. Point contacts and edges with >2 uses do not join patches.
const key=id=>id.join(':');
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const area=([a,b,c])=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const mix=(a,b,t)=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
const centroid=p=>[0,1].map(i=>(p[0][i]+p[1][i]+p[2][i])/3);
function target([a,b,c]){
  const u=sub(b,a),v=sub(c,a),n=Math.hypot(...u);
  const x=dot(u,v)/n,y=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])/n;
  if(!(y*n>1e-14))throw Error('选区包含无面积的模型面，请调整选区。');
  return [[0,0],[n,0],[x,y]];
}
// 2-D rigid least squares, after fixing the triangle winding.
function fit(local,observed){
  const a=centroid(local),b=centroid(observed);
  let c=0,s=0;
  for(let i=0;i<3;i++){
    const [u,v]=sub(local[i],a),[x,y]=sub(observed[i],b);
    c+=u*x+v*y;s+=u*y-v*x;
  }
  const n=Math.hypot(c,s);
  if(!n)return local;
  c/=n;s/=n;
  return local.map(([u,v])=>[b[0]+c*(u-a[0])-s*(v-a[1]),b[1]+s*(u-a[0])+c*(v-a[1])]);
}
function root(v){
  while(v.parent){if(v.parent.parent)v.parent=v.parent.parent;v=v.parent;}
  return v;
}
function join(u,v){
  const a=root(u),b=root(v);
  if(a!==b){a.parent=b;b.lock||=a.lock;}
}
function oppositePoint(points,i,len){
  const j=(i+1)%3,k=(i+2)%3,a=points[i].net,b=points[j].net;
  if(points[k].net)return;
  const [x,y]=sub(b,a),d=Math.hypot(x,y);
  if(d<1e-12){points[k].net=points[k].ref;return;}
  // Apply the actual ratio of the edge to its ideal length. In a closed
  // fan, previously assigned endpoints may already have accumulated strain.
  const [u,v]=len[2],scale=1/len[1][0];
  points[k].net=[a[0]+(x*u-y*v)*scale,a[1]+(y*u+x*v)*scale];
}
function solvePatch(patch,strength,stats){
  // Start on the largest readable panel, even if model face order changes.
  let first=patch[0],weight=0,total=0,desired=0;
  const nodes=new Set();
  for(const f of patch){
    const w=f.size*(.01+f.cos);
    if(w>weight||(w===weight&&f.key<first.key)){first=f;weight=w;}
    total+=f.size;desired+=Math.abs(f.a);
    for(const v of f.v)nodes.add(v);
  }
  const loss=1-Math.min(1,desired/total);
  let amount=strength??Math.min(.96,Math.max(0,(loss-.008)*3.8));
  const q=[first];
  first.sign=Math.sign(first.a)||-1;
  for(let i=0;i<q.length;i++){
    const f=q[i],t=f.local;
    t[2][1]=Math.abs(t[2][1])*f.sign;
    if(i===0){
      fit(t,f.v.map(v=>v.ref)).forEach((p,k)=>{f.v[k].net=p;});
    }else{
      const j=f.edge,p=f.pos,l=target([p[j],p[(j+1)%3],p[(j+2)%3]]);
      l[2][1]*=f.sign;
      oppositePoint(f.v,j,l);
    }
    for(const {other,edge,dir} of f.links)if(!other.sign){
      other.sign=f.sign*dir;other.edge=edge;q.push(other);
    }
  }
  // Alternate shape fitting and shared vertex averaging. A developable
  // strip starts isometric; least squares distributes strain around loops.
  for(let pass=0;amount>0&&pass<12;pass++){
    for(const v of nodes){v.x=0;v.y=0;v.w=0;}
    let change=0;
    for(const f of patch){
      const local=fit(f.local,f.v.map(v=>v.net)),w=Math.sqrt(f.size);
      f.v.forEach((v,i)=>{v.x+=w*local[i][0];v.y+=w*local[i][1];v.w+=w;});
    }
    for(const v of nodes){
      const p=v.lock?v.ref:[v.x/v.w,v.y/v.w];
      change=Math.max(change,Math.hypot(p[0]-v.net[0],p[1]-v.net[1]));
      v.net=p;
    }
    if(change<1e-7*Math.sqrt(total))break;
  }
  // Remove the solver's arbitrary rigid drift using the covered portion of
  // each patch, not its hidden vertices. Rigid alignment keeps seams welded.
  if(amount>0&&![...nodes].some(v=>v.lock)){
    let sx=0,sy=0,tx=0,ty=0,weight=0;
    for(const f of patch){
      const scale=Math.abs(f.a);
      for(const tri of f.coverage){
        const w=scale*Math.abs(area(tri));
        if(!w)continue;
        for(let j=0;j<3;j++){
          const k=w*(tri[0][j]+tri[1][j]+tri[2][j])/3;
          const {net,ref}=f.v[j];
          sx+=k*net[0];sy+=k*net[1];tx+=k*ref[0];ty+=k*ref[1];
        }
        weight+=w;
      }
    }
    if(weight>1e-14){
      const dx=(tx-sx)/weight,dy=(ty-sy)/weight;
      for(const v of nodes)v.net=[v.net[0]+dx,v.net[1]+dy];
    }
  }
  // Reduce the whole patch together if a narrow triangle would turn over.
  // Preserve the selected view's winding for projected/backfacing panels.
  function valid(t){
    for(const v of nodes)v.xy=v.lock?v.ref:mix(v.ref,v.net,t);
    return patch.every(f=>{
      const a=area(f.v.map(v=>v.xy)),sign=Math.abs(f.a)>1e-14?Math.sign(f.a):f.sign;
      return a*sign>Math.max(1e-14,Math.abs(f.a)*.02);
    });
  }
  if(!valid(amount)){
    stats.limited++;
    let n=8;const requested=amount;
    do{amount=requested*(--n)/8;}while(n&&!valid(amount));
    if(!n&&!valid(0))throw Error('有侧立面无法安全展开，请转动视角或拆分该选区。');
    // Refine the interval so one narrow face cannot discard a whole 12.5% step.
    let upper=requested*(n+1)/8;
    for(let i=0;i<7;i++){
      const mid=(amount+upper)/2;
      if(valid(mid))amount=mid;else upper=mid;
    }
    valid(amount);
  }
  if(amount>0)stats.unfolded+=patch.length;
}
export function unfold({faces,frame,strength=null,protectedIds=[]}){
  if(!faces.length)
    throw Error('请先选取设计面。');
  if(strength!==null&&!(Number.isFinite(strength)&&strength>=0&&strength<=1))throw Error('展开强度无效');
  const stats={seams:0,limited:0,unfolded:0,patches:0};
  const locked=new Set(protectedIds),uses=new Map(),ids=new Set();
  const triangles=faces.map(f=>{
    const id=key(f.id);
    if(ids.has(id))throw Error('重复的模型面。');
    ids.add(id);
    const pos=f.positions,local=target(pos),size=area(local);
    const v=pos.map(p=>{
      const r=sub(p,frame.origin);
      return {ref:[dot(r,frame.right),dot(r,frame.down)],lock:locked.has(id)};
    });
    const a=area(v.map(x=>x.ref));
    const row={key:id,coverage:f.coverage,a,v,pos,local,size,cos:Math.min(1,Math.abs(a)/size),links:[]};
    const tags=pos.map(p=>p.map(x=>Math.round(x*1e7)).join(','));
    for(let i=0;i<3;i++){
      const j=(i+1)%3;
      if(tags[i]===tags[j])continue;
      const forward=tags[i]<tags[j],l=forward?i:j,r=forward?j:i,k=tags[l]+'|'+tags[r];
      if(!uses.has(k))uses.set(k,[]);
      uses.get(k).push({row,i,l,r,forward,f});
    }
    return row;
  });
  for(const pair of uses.values()){
    if(pair.length!==2)continue;
    const [a,b]=pair,dir=a.forward===b.forward?-1:1;
    if(a.row===b.row)continue;
    for(const side of ['l','r'])join(a.row.v[a[side]],b.row.v[b[side]]);
    if(a.f.target!==b.f.target||['l','r'].some(s=>Math.hypot(...sub(a.f.gameUv[a[s]],b.f.gameUv[b[s]]))>1e-6))stats.seams++;
    a.row.links.push({other:b.row,edge:b.i,dir});
    b.row.links.push({other:a.row,edge:a.i,dir});
  }
  for(const f of triangles)f.v=f.v.map(root);
  for(const f of triangles)if(!f.seen){
    const patch=[f];f.seen=true;
    for(let i=0;i<patch.length;i++)for(const {other} of patch[i].links)
      if(!other.seen){patch.push(other);other.seen=true;}
    solvePatch(patch,strength,stats);stats.patches++;
  }
  const warnings=[];
  const points=triangles.map((f,i)=>{
    const p=f.v.map(v=>v.xy);
    if(Math.abs(area(p))<.35*f.size)warnings.push(key(faces[i].id));
    return p;
  });
  return {points,warnings,stats};
}
