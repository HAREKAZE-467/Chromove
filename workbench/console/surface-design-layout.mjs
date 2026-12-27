// SPDX-License-Identifier: GPL-3.0-only
import {createHash} from 'node:crypto';
import {computeSurfaceDesign} from './native-compute.mjs';
import {surfaceDesignBinding,surfaceApplyId,surfaceApplySignature} from './surface-design-service.mjs';
import {layoutKey,layoutPoint,patchPoints,layoutBounds,rectCenter} from './public/surface-design-layout-math.mjs';

const MAX_PANELS=256, MAX_LINKS=2_000_000,MAX_TESTS=4_000_000;
const bad=(message,status=400,details)=>Object.assign(Error(message),{status,...(details?{layoutConflict:details}:{})});
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const id=x=>typeof x==='string'&&/^[-a-zA-Z0-9_]{1,100}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const triangle=x=>Array.isArray(x)&&x.length===3&&x.every(v=>Number.isInteger(v)&&v>=0&&v<=0xffffffff);
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const isNumber=x=>typeof x==='number'&&Number.isFinite(x);
const cmp=(a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2];
const validPanel=x=>object(x)&&Object.keys(x).every(k=>['anchor','membership','offset','degrees','scale','parked','locked'].includes(k))&&
  [x.parked,x.locked].every(v=>v===undefined||v===true)&&triangle(x.anchor)&&digest(x.membership)&&
  Array.isArray(x.offset)&&x.offset.length===2&&x.offset.every(n=>isNumber(n)&&Math.abs(n)<=8192)&&
  isNumber(x.degrees)&&Math.abs(x.degrees)<=360&&isNumber(x.scale)&&x.scale>=.125&&x.scale<=8;
export function surfaceLayoutRequest(input,kind){
  const allowed=['revision','designId','baseVersion',...(kind==='inspect'?[]:['behavior','panels']),
    ...(kind==='commit'?['fingerprint','requestId','saveAsName']:[])];
  if(!object(input)||Object.keys(input).some(k=>!allowed.includes(k))||!Number.isSafeInteger(input.revision)||input.revision<0||
     !id(input.designId)||!Number.isInteger(input.baseVersion)||input.baseVersion<1||input.baseVersion>=0xffffffff)
    throw bad('须指定当前工程修订与已保存稿件版本');
  const {revision,designId,baseVersion}=input;
  if(kind==='inspect')return {revision,designId,baseVersion};
  if(!['preserve','recompose'].includes(input.behavior)||!Array.isArray(input.panels)||input.panels.length>MAX_PANELS||
     input.panels.some(x=>!validPanel(x))||new Set(input.panels.map(x=>layoutKey(x.anchor))).size!==input.panels.length)
    throw bad('排版参数无效。平移 ±8192 像素、旋转 ±360°、等比缩放 0.125–8。');
  if(input.panels.filter(x=>x.locked).length>1)throw bad('每份排版只能明确锁定一张主面');
  const panels=input.panels.map(({anchor,membership,offset,degrees,scale,parked,locked})=>({anchor,membership,offset,degrees,scale,
    ...(parked?{parked:true}:{}),...(locked?{locked:true}:{})}))
    .sort((a,b)=>cmp(a.anchor,b.anchor));
  const result={revision,designId,baseVersion,behavior:input.behavior,panels};
  if(kind==='commit'){
    if(!digest(input.fingerprint)||!surfaceApplyId(input.requestId))throw bad('缺少有效的预览和请求编号');
    const name=typeof input.saveAsName==='string'?input.saveAsName.trim():'';
    if(input.saveAsName!==undefined&&(!name||[...name].length>80||/[\p{Cc}\p{Cs}]/u.test(name)))
      throw bad('请输入有效的备选稿名，最多 80 字');
    Object.assign(result,{fingerprint:input.fingerprint,requestId:input.requestId,...(name?{saveAsName:name}:{})});
  }
  return result;
}
const connected=(p,q)=>p.every((v,i)=>Math.abs(v-q[i])<=1e-8);
// A common mesh edge is not a connection if the precise partial polygons
// on the two sides do not actually touch along any positive-length interval.
function occupiedEdge(face,[start,end]){
  const third=3-start-end;
  return face.coverage.flatMap(tri=>{
    const on=tri.filter(w=>Math.abs(w[third])<1e-8).map(w=>w[end]);
    const lo=Math.min(...on),hi=Math.max(...on);
    return hi-lo>1e-8?[[lo,hi]]:[];
  });
}
export function collectLayoutPanels(draft,binding){
  
  const byId=new Map(binding.faces.map(r=>[layoutKey(r.id),r])), parent=draft.faces.map((_,i)=>i);
  const root=i=>{while(i!==parent[i]){parent[i]=parent[parent[i]];i=parent[i];}return i;};
  const join=(a,b)=>{a=root(a);b=root(b);if(a!==b)parent[Math.max(a,b)]=Math.min(a,b);};
  const edges=new Map();
  let pieces=0;
  draft.faces.forEach((face,i)=>{
    const row=byId.get(layoutKey(face.id));
    if(!row?.selected||!triangle(row.vertices)||row.material!==face.target)throw bad('排版元件的真实面未全部登记',409);
    pieces+=face.coverage.length;
    
    for(let e=0;e<3;e++){
      const j=(e+1)%3, a=row.vertices[e],b=row.vertices[j];
      if(a===b)continue;
      const ends=a<b?[e,j]:[j,e];
      const key=face.id[0]+':'+face.id[1]+':'+Math.min(a,b)+':'+Math.max(a,b);
      const refs=edges.get(key)??[];
      // Nonmanifold edges are deliberately never used to group panels.
      if(refs.length<3)refs.push({i,points:ends.map(k=>face.designUv[k]),occupied:occupiedEdge(face,ends)});
      edges.set(key,refs);
    }
  });
  for(const refs of edges.values())
    if(refs.length===2&&refs[0].points.every((p,i)=>connected(p,refs[1].points[i]))&&
      refs[0].occupied.some(([lo,hi])=>refs[1].occupied.some(([a,b])=>Math.min(hi,b)-Math.max(lo,a)>1e-8)))
      join(refs[0].i,refs[1].i);
  const components=new Map();
  draft.faces.forEach((face,i)=>{
    const r=root(i), entries=components.get(r)??[];entries.push(face);components.set(r,entries);
  });
  if(components.size>MAX_PANELS)throw bad('存在 '+components.size+' 个断开的排版板块（上限 '+MAX_PANELS+'），请保留主区域或分稿',413);
  const saved=new Map((draft.layoutPanels??[]).map(x=>[layoutKey(x.anchor),x]));
  const result=[];
  for(const rows of components.values()){
    const ids=rows.map(f=>f.id).sort(cmp),anchor=ids[0],membership=sha(ids);
    const bounds=layoutBounds((function*(){
      for(const face of rows)for(const patch of face.coverage)yield* patchPoints(face,patch,draft.width,draft.height);
    })());
    if(!bounds.every(isNumber))throw bad('排版元件没有有效覆盖',409);
    const previous=saved.get(layoutKey(anchor));
    const stored=previous?.membership===membership?previous:null;
    result.push({anchor,membership,bounds,center:rectCenter(bounds),rows,stored,
      targets:[...new Set(rows.map(f=>f.target))].sort()});
  }
  return result.sort((a,b)=>cmp(a.anchor,b.anchor));
}

const cross=([x,y],[u,v],[a,b])=>(u-x)*(b-y)-(v-y)*(a-x);
function intersectArea(A,B){
  const dir=Math.sign(cross(...B));let polygon=A;
  for(let j=0;j<3&&polygon.length;j++){
    const a=B[j],b=B[(j+1)%3], out=[];
    for(let i=0;i<polygon.length;i++){
      const p=polygon[i],q=polygon[(i+1)%polygon.length],d=dir*cross(a,b,p), e=dir*cross(a,b,q);
      if(d>=0)out.push(p);
      if((d<0)!==(e<0)){const t=d/(d-e);out.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])]);}
    }
    polygon=out;
  }
  let area=0;
  for(let i=1;i+1<polygon.length;i++)area+=cross(polygon[0],polygon[i],polygon[i+1]);
  return Math.abs(area)*.5;
}
function validateDisplay(draft,parts,configs,behavior){
  // Preview is in the fixed authoring frame. Empty margins can be enlarged
  // separately using the workbench's nondestructive canvas-growth transaction.
  const grid=Array.from({length:32*32},()=>[]), boundsList=[];
  let tests=0,links=0;
  const movable=new Set(configs.keys());
  for(const panel of parts){
    const {bounds,center}=panel,id=layoutKey(panel.anchor);
    const change=configs.get(id);
    for(const face of panel.rows)for(const patch of face.coverage){
      const before=patchPoints(face,patch,draft.width,draft.height),points=change?before.map(p=>layoutPoint(p,panel,change)):before;
      const [l,t,r,b]=layoutBounds(points);
      if(change&&!change.parked&&(l< -1e-7||t< -1e-7||r>draft.width+1e-7||b>draft.height+1e-7))
        throw bad('板块超出当前画布，请扩展画布或调整位置',409,{code:'outside-canvas',panel:panel.anchor,face:face.id});
      if(behavior==='preserve'||!movable.size)continue;
      const asCell=(v,size)=>Math.max(0,Math.min(31,Math.floor(32*v/size)));
      const x0=asCell(l,draft.width),x1=asCell(r,draft.width),y0=asCell(t,draft.height),y1=asCell(b,draft.height);
      const cell={panel,face:face.id,points,l,t,r,b,change:!!change};
      // A pair may share multiple cells; its lower-left shared cell is the unique owner.
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
        if(++links>MAX_LINKS)throw bad('新版排版超出精确重叠预检预算，请拆分稿件',413);
        const bucket=grid[y*32+x];
        for(const prior of bucket){
          if(++tests>MAX_TESTS)throw bad('新版排版超出精确重叠预检预算，请拆分稿件',413);
          if(prior.panel===panel||!cell.change&&!prior.change||
             asCell(Math.max(l,prior.l),draft.width)!==x||asCell(Math.max(t,prior.t),draft.height)!==y||
             Math.min(r,prior.r)-Math.max(l,prior.l)<=1e-7||Math.min(b,prior.b)-Math.max(t,prior.t)<=1e-7)continue;
          if(intersectArea(points,prior.points)>1e-8)
            throw bad('重新构图后两个板块发生重叠，请先错开',409,{code:'overlap',panel:panel.anchor,other:prior.panel.anchor,face:face.id,otherFace:prior.face});
        }
        bucket.push(cell);
      }
    }
    boundsList.push({anchor:panel.anchor,source:bounds,center});
  }
  return boundsList;
}
export function planSurfaceLayout(draft,parts,request){
  const old=new Map(parts.map(p=>[layoutKey(p.anchor),p]));
  const changed=new Map();
  for(const requested of request.panels){
    const key=layoutKey(requested.anchor), part=old.get(key);
    if(!part||part.membership!==requested.membership)throw bad('板块范围已经变化，请刷新排版',409);
    const moved=requested.offset.some(v=>v!==0)||requested.degrees!==0||requested.scale!==1;
    if(request.behavior==='preserve'?(moved||requested.parked||requested.locked):moved&&!requested.parked)
      changed.set(key,requested);
  }
  if(request.behavior==='recompose'&&(draft.edges?.length||draft.mode!=='orthographic'))
    throw bad('此稿有折边或对位约束；可保留外观排版。重新构图前请另存并调整约束。',409);
  if(request.behavior==='recompose'&&!changed.size)throw bad('没有需要重新构图的板块');
  validateDisplay(draft,parts,changed,request.behavior);
  const {layoutPanels:oldLayout,...baseline}=draft;
  let replacement={...baseline,version:draft.version+1};
  if(request.behavior==='preserve'){
    if(changed.size)replacement.layoutPanels=[...changed.values()];
  }else{
    const byFace=new Map();
    for(const [key,config] of changed){
      const panel=old.get(key);
      for(const f of panel.rows)byFace.set(layoutKey(f.id),{panel,config});
    }
    const {frame,...noFrame}=replacement;
    replacement={...noFrame,faces:draft.faces.map(face=>{
      const move=byFace.get(layoutKey(face.id));
      if(!move)return face;
      return {...face,designUv:face.designUv.map(([u,v])=>{
        const [x,y]=layoutPoint([u*draft.width,v*draft.height],move.panel,move.config);
        return [x/draft.width,y/draft.height];
      })};
    })};
  }
  return {replacement,changed:changed.size};
}
export async function stageSurfaceLayout(doc,request,{signal,checkRevision,inspect=false}={}){
  if(doc.revision!==request.revision)throw bad('工程修订已变化',409);
  const draft=doc.paint?.surfaceDesigns?.find(d=>d.id===request.designId);
  if(!draft?.imageDocumentId||draft.version!==request.baseVersion)throw bad('请重开正确版本且已关联画布的稿件',409);
  
  const binding=await surfaceDesignBinding(doc,draft.faces.map(f=>f.id),{includeTopology:true,signal});
  if(draft.modelSha256!==binding.modelSha256||draft.uvSha256!==binding.uvSha256)
    throw bad('模型或游戏 UV 已变化，排版稿件未改动',409);
  signal?.throwIfAborted();checkRevision();
  const panels=collectLayoutPanels(draft,binding);
  if(inspect)return {saved:false,revision:doc.revision,designId:draft.id,version:draft.version,
    panels:panels.map(({anchor,membership,bounds,center,rows,stored,targets})=>({anchor,membership,bounds,center,
      faces:rows.map(x=>x.id),...(stored?{stored}:{}),targets})),
    recomposable:!draft.edges?.length&&draft.mode==='orthographic',
    frameLocked:Boolean(draft.frame)&&draft.mode==='orthographic'};
  const plan=planSurfaceLayout(draft,panels,request);
  const {fingerprint,requestId,saveAsName,...identity}=request;
  const candidate=surfaceApplySignature(['surface-layout/v1',doc.id,identity,plan.replacement]);
  if(fingerprint!==undefined&&fingerprint!==candidate)throw bad('排版候选已变化，请重新预览',409);
  const checked=await computeSurfaceDesign({modelSha256:binding.modelSha256,uvSha256:binding.uvSha256,
    surfaceSelections:doc.paint.surfaceSelections??[],surfaceDesigns:doc.paint.surfaceDesigns??[],
    command:{op:'rebindSurfaceDesign',baseVersion:draft.version,draft:plan.replacement}},'surface-design-project',{signal});
  signal?.throwIfAborted();checkRevision();
  const replacement=checked.surfaceDesigns?.find(row=>row.id===draft.id&&row.version===draft.version+1);
  if(!replacement||replacement.faces.length!==plan.replacement.faces.length||
      replacement.imageDocumentId!==plan.replacement.imageDocumentId)
    throw bad('原生校验未确认同一稿件的排版',502);
  // Native validation's f64 print/parse is not a reason to alter any source
  // coordinate. Retain the exact staged values after the Rust admission gate.
  return {replacement:plan.replacement,fingerprint:candidate,changed:plan.changed,willApply:!saveAsName&&request.behavior==='recompose'&&!!draft.outputs?.length};
}


export function surfaceLayoutForkIdentity(project,requestId){
  const suffix=sha(['surface-layout-fork/v1',project,requestId]);
  return {id:'layout-'+suffix,imageDocumentId:'layout-canvas-'+suffix};
}
export async function verifySurfaceLayoutFork(doc,input,candidate,{signal,checkRevision}){
  const key=surfaceLayoutForkIdentity(doc.id,input.requestId);
  const {outputs,...kept}=candidate;
  const copy={...kept,...key,version:1,name:input.saveAsName};
  const clean=await computeSurfaceDesign({modelSha256:copy.modelSha256,uvSha256:copy.uvSha256,
    surfaceSelections:doc.paint.surfaceSelections??[],surfaceDesigns:doc.paint.surfaceDesigns??[],
    command:{op:'saveSurfaceDesign',baseVersion:0,draft:copy}},'surface-design-project',{signal});
  signal?.throwIfAborted();checkRevision();
  if(!clean.surfaceDesigns?.some(d=>d.id===copy.id&&d.imageDocumentId===copy.imageDocumentId&&d.version===1&&!d.outputs?.length))
    throw bad('原生校验未确认独立备选稿',502);
  return copy;
}
