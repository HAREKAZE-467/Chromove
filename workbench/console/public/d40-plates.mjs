// SPDX-License-Identifier: GPL-3.0-only
// Work on a transferred snapshot of registered triangles. No document, UV
// draft, vehicle name, saved selection or reference labels enter this module.
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>{const l=Math.hypot(...a);return l>1e-12?a.map(v=>v/l):null;};
const basis=n=>{
  const u=unit(cross(n,Math.abs(n[2])<.87?[0,0,1]:[0,1,0]));
  return [u,cross(n,u),n];
};
function transform(p){
  const m=p.matrix,a=p.positions,out=new Float64Array(a.length);
  for(let i=0;i<a.length;i+=3){
    const x=a[i],y=a[i+1],z=a[i+2];
    for(let j=0;j<3;j++)out[i+j]=m[j]*x+m[j+4]*y+m[j+8]*z+m[j+12];
  }
  const flip=dot(cross(m.slice(0,3),m.slice(4,7)),m.slice(8,11))<0;
  return {p,out,flip};
}
function tri(part,f){
  const {p,out,flip}=part;
  const points=[];
  for(let j=0;j<3;j++){
    const k=f*3+(flip&&j?3-j:j),i=3*(p.index?p.index[k]:k);
    points.push([out[i],out[i+1],out[i+2]]);
  }
  return points;
}
const normal=([a,b,c])=>unit(cross(sub(b,a),sub(c,a)));
function box(){return [Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];}
function extend(b,q){for(let j=0;j<3;j++){b[j]=Math.min(b[j],q[j]);b[j+3]=Math.max(b[j+3],q[j]);}}
const width=b=>b[3]-b[0],height=b=>b[4]-b[1];
const separation=(a,b,i)=>Math.max(0,a[i]-b[i+3],b[i]-a[i+3]);
const gap=(a,b)=>Math.hypot(separation(a,b,0),separation(a,b,1));
function target(p,f){
  if(!p.groups?.length)return p.material;
  return p.groups.find(g=>g.start<=3*f&&g.start+g.count>3*f)?.material;
}
export function collect(parts,seed){
  const p=parts.find(p=>p.id[0]===seed[0]&&p.id[1]===seed[1]);
  if(!p||seed[2]*3<p.start||seed[2]*3>=p.start+p.count)throw Error('当前视口已不包含落点');
  const source=target(p,seed[2]);
  if(!source)throw Error('该面缺少可核对的材质槽');
  const data=transform(p),initial=tri(data,seed[2]),n=normal(initial);
  if(!n)throw Error('点中了退化面，请换一个落点');
  const axes=basis(n),origin=initial[0],all=[],extent=box();
  let picked=null;
  for(const item of parts){
    if(item.material!==source&&!item.groups?.some(g=>g.material===source))continue;
    const piece=item===p?data:transform(item);
    for(let f=item.start/3;f<(item.start+item.count)/3;f++){
      if(target(item,f)!==source)continue;
      const pts=tri(piece,f),v=normal(pts);
      if(!v||dot(n,v)<.38)continue;
      const points=pts.map(t=>{const rel=sub(t,origin);return axes.map(axis=>dot(axis,rel));});
      for(const t of points)extend(extent,t);
      const [a,b,c]=points;
      const area=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))*.5;
      const row={id:[...item.id,f],points,v,area,adj:[]};
      if(item===p&&seed[2]===f)picked=row;
      all.push(row);
    }
  }
  if(!picked)throw Error('无法解析所选表面');
  const size=Math.max(width(extent),height(extent),extent[5]-extent[2]);
  if(!Number.isFinite(size)||size<=0)throw Error('模型的有效范围为空');
  const vertices=new Map(),edges=new Map(),scale=100000/size;
  // Re-weld coincident edges split by game UVs only within a primitive.
  let part;
  for(const t of all){
    const id=t.id[0]+':'+t.id[1];
    if(part!==id){part=id;vertices.clear();edges.clear();}
    const ids=t.points.map(a=>{
      const k=Math.round(a[0]*scale)+','+Math.round(a[1]*scale)+','+Math.round(a[2]*scale);
      if(!vertices.has(k))vertices.set(k,vertices.size);
      return vertices.get(k);
    });
    for(let i=0;i<3;i++){
      const a=ids[i],b=ids[(i+1)%3];
      if(a===b)continue;
      const key=Math.min(a,b)*1000000+Math.max(a,b);
      const q=edges.get(key);
      if(!q)edges.set(key,t);
      else if(q!==t){q.adj.push(t);t.adj.push(q);}
    }
  }
  const groups=[];
  for(const t of all){
    if(t.group)continue;
    const group={faces:[t],area:0,b:box(),v:t.v,cos:dot(t.v,n),visible:0,mid:0};
    groups.push(group);t.group=group;
    for(const f of group.faces){
      group.area+=f.area;group.mid+=f.area*(f.points[0][2]+f.points[1][2]+f.points[2][2])/3;
      for(const q of f.points)extend(group.b,q);
      for(const q of f.adj)if(!q.group&&dot(q.v,t.v)>.9989){
        group.faces.push(q);q.group=group;
      }
    }
    group.mid/=group.area;
    group.span=Math.max(width(group.b),height(group.b));
    group.links=new Set();
  }
  for(const t of all)for(const q of t.adj)if(q.group!==t.group)t.group.links.add(q.group);
  return {groups,pick:picked.group,size,source,axes,origin};
}

// Orthographic z buffer in the plate's own frame. Only other panels of this
// material take part: a gun over the bonnet is not a cutout in the artwork.
function visibility(groups,root,span){
  const res=384,scale=res/(span*2.1),b=root.b;
  const dx=res/2-(b[0]+b[3])*scale/2,dy=res/2-(b[1]+b[4])*scale/2;
  const depth=new Float64Array(res*res).fill(-Infinity);
  const owner=new Int32Array(res*res).fill(-1);
  for(let k=0;k<groups.length;k++){
    const g=groups[k];
    if(g.cos<.32||gap(b,g.b)>span||g.b[5]<root.mid-span*.15)continue;
    for(const {points:[a,d,c]} of g.faces){
      const ax=a[0]*scale+dx,ay=a[1]*scale+dy;
      const bx=d[0]*scale+dx,by=d[1]*scale+dy,cx=c[0]*scale+dx,cy=c[1]*scale+dy;
      const left=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),top=Math.max(0,Math.ceil(Math.min(ay,by,cy)));
      const right=Math.min(res-1,Math.max(ax,bx,cx)),bottom=Math.min(res-1,Math.max(ay,by,cy));
      const det=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
      if(det<=1e-9)continue;
      for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
        const u=((x-ax)*(cy-ay)-(y-ay)*(cx-ax))/det,v=((y-ay)*(bx-ax)-(x-ax)*(by-ay))/det;
        if(u<0||v<0||u+v>1)continue;
        const h=a[2]+(d[2]-a[2])*u+(c[2]-a[2])*v,i=y*res+x;
        if(depth[i]<h){depth[i]=h;owner[i]=k;}
      }
    }
  }
  for(const k of owner)if(k>=0)groups[k].visible++;
  for(const g of groups)g.ratio=Math.min(1,g.visible/(scale*scale*g.area));
}
function rootOf({pick,groups,size}){
  let best=pick,score=pick.area;
  for(const g of groups){
    if(g===pick||g.area<=score||g.cos<.79)continue;
    const d=Math.max(.005*size,g.span*.04),away=gap(g.b,pick.b);
    const joined=g.links.has(pick)&&g.area>pick.area*3.5&&g.cos<.96&&g.cos>.8&&g.span>pick.span;
    if(away>d||separation(g.b,pick.b,2)>d||!joined&&Math.abs(g.mid-pick.mid)>d*2)continue;
    if(g.cos<.993&&!joined)continue;
    const value=g.area*g.cos**3/(1+2*away/d+(joined?0:Math.abs(g.mid-pick.mid)/d));
    if(value>score){best=g;score=value;}
  }
  return best;
}
export function analyze(parts,seed){
  let state=collect(parts,seed),root=rootOf(state),pick=state.pick;
  // Start from a hatch or a bevel as well as a broad base plate.
  if(root!==pick){
    const aligned=collect(parts,root.faces[0].id);
    const group=aligned.groups.find(g=>g.faces.some(t=>t.id.every((v,i)=>v===seed[i])));
    if(group){state=aligned;root=state.pick;pick=group;}
  }
  const {groups,size}=state;
  const span=Math.min(root.span,size*.68),ref=Math.min(root.area,span*span*.65);
  // Wide rows of independent segments may stretch beyond the initial
  // plate. Only broaden sampling if there are repeated coplanar peers.
  const similar=groups.filter(g=>g!==root&&g.cos>.997&&g.area>ref*.24&&g.area<ref*2.4&&
    Math.abs(g.mid-root.mid)<span*.016); 
  const connected=new Set([root]);
  let fringe=[root];
  for(let i=0;i<6&&fringe.length;i++){
    fringe=similar.filter(g=>!connected.has(g)&&fringe.some(h=>gap(h.b,g.b)<span*.036));
    for(const g of fringe)connected.add(g);
  }
  const peers=similar.filter(g=>connected.has(g));
  const rowSpan=peers.length>=2?peers.reduce((s,g)=>Math.max(s,gap(g.b,root.b)+g.span),span):span;
  visibility(groups,root,rowSpan);
  
  const panels=[];
  const rows=groups.filter(g=>g===root||g===pick||g.area>=ref*.0009&&(gap(g.b,root.b)<span*.55||connected.has(g))&&g.b[5]>root.mid-span*.055&&g.b[2]<root.mid+span*.08)
    .sort((a,b)=>b.area-a.area);
  const central=new Set([root,pick]);
  // Bridge seams only between large coplanar panels. A fitting cannot
  // propagate a search to a remote plate.
  for(let hop=0;hop<6;hop++){
    const added=[];
    for(const g of rows){
      if(central.has(g)||g.cos<.999||g.area<ref*.012||g.mid<root.mid-span*.003||g.mid>root.mid+span*.03||
        g.span>span*1.6||g.ratio<.12&&g.area<ref*.10)continue;
      if([...central].some(h=>gap(h.b,g.b)<span*.036&&Math.abs(h.mid-g.mid)<span*.034))added.push(g);
    }
    if(!added.length)break;
    for(const g of added)central.add(g);
  }
  for(const g of rows){
    const d=gap(g.b,root.b)/span,z=(g.mid-root.mid)/span,lo=(g.b[2]-root.mid)/span,hi=(g.b[5]-root.mid)/span;
    const area=g.area/ref,cos=g.cos,visible=g.ratio;
    const same=g===pick,main=g===root,group=central.has(g);
    const linked=g.links.has(root),reach=linked||d<.032;
    const plate=area>.0032&&g.span>span*.055&&cos>.47;
    const slope=cos<.97&&cos>.74&&hi>-.001&&lo>-.112&&hi<.032&&z>-.043&&area>.022;
    const flat=cos>=.9985&&z>=-.002&&hi<.034;
    // Avoid including a whole vent grille as a row of little cover plates.
    const slender=g.area<g.span*g.span*.05;
    let repeats=0;
    if(slender&&!linked&&reach&&plate){
      for(const h of rows)if(h!==g&&dot(g.v,h.v)>.995&&h.area<h.span*h.span*.05&&
        gap(h.b,g.b)<span*.08&&Math.abs(h.mid-g.mid)<span*.02&&++repeats>=3)break;
    }
    const repeated=repeats>=3;
    const trim=(linked||cos<.96&&z>.002&&visible>.8)&&lo>-.01&&hi<.032&&area>.0017&&g.span>span*.055;
    const seam=trim&&cos>.65&&cos<.87&&visible>.85&&area>.0015&&
      g.span>span*.08&&z>.002&&lo>=0&&hi<.018;
    const full=group||reach&&(plate||seam)&&!repeated&&(!slender||linked||cos<.96||g.faces.length<=8)&&(slope||flat||trim)&&(visible>.14||area>.096&&lo>-.11);
    const extend=full||plate&&d<.24&&z>-.054&&hi>-.016&&hi<.065&&lo>-.14&&visible>.09;
    const accessory=!extend&&reach&&visible>.17&&lo>-.017&&hi<.058&&area<.032&&cos>.58;
    if(!extend&&!accessory)continue;
    const id=g.faces[0].id.join(':');
    panels.push({id,ids:g.faces.map(t=>t.id),level:same?0:group?1:full?2:extend?3:4,
      kind:same?'seed':main?'main':accessory?'fitting':cos<.97?'slope':z>.003?'cover':'plate',
      ratio:visible,area:g.area,depth:z,angle:Math.acos(Math.min(1,cos))*180/Math.PI,
      center:[((g.b[0]+g.b[3])-(root.b[0]+root.b[3]))*.5/span,((g.b[1]+g.b[4])-(root.b[1]+root.b[4]))*.5/span]});
  }
  return {panels,axis:state.axes[2],source:state.source};
}
