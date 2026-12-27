// SPDX-License-Identifier: GPL-3.0-only
// Bounded, local, read-only handoff receipts. Project mutation remains on the
// existing revision- and fingerprint-checked surface design transactions.
import {createHash} from 'node:crypto';
import {d42Actions,observe,agentTransform} from './d42-agent.mjs';
import {Matrix4} from 'three';
import {imageDocumentOperation} from './public/image-documents.mjs';
import {documentFrame,editingSide} from './public/image-document-size.mjs';
import {layerLockOwner} from './public/paint-layer-tree.mjs';

const LIMITS=Object.freeze({viewPrimitives:4096,viewsPerProject:8,viewProjects:16,
  viewSeconds:3600,pointExclusions:256,planElements:8,planKeepouts:16,planGrid:48,maxViewsPerPreview:3,regionBatch:32,regionFaces:Number.MAX_SAFE_INTEGER,viewImageBytes:256000});
const channels=Object.freeze([...d42Actions,'discover','freeze-view','inspect-view','compare-views','point','plan','intent','regions','region-preview','save-regions','stage-layer','candidate','confirm-layer','cancel']);
const key=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(value)&&!['__proto__','constructor','prototype'].includes(value);
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const bad=(message,status=400)=>Object.assign(Error(message),{status});
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const only=(value,required,optional=[])=>object(value)&&required.every(k=>Object.hasOwn(value,k))&&Object.keys(value).every(k=>required.includes(k)||optional.includes(k));
const integer=(v,max=0xffffffff)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const finite=(v,max=1e12)=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=max;
const vector=(v,n,valid=finite)=>Array.isArray(v)&&v.length===n&&v.every(x=>valid(x));
const faceIdPart=v=>integer(v);
const isRegionId=v=>vector(v,3,faceIdPart);
const isPoint=v=>vector(v,2,x=>finite(x,1)&&x>=0);
const affine=m=>vector(m,16)&&Math.max(Math.abs(m[3]),Math.abs(m[7]),Math.abs(m[11]),Math.abs(m[15]-1))<1e-8;
const jpegPrefix='data:image/jpeg;base64,';
const strictString=(v,n)=>typeof v==='string'&&v.trim().length>0&&[...v].length<=n&&!/[\p{Cc}\p{Cs}]/u.test(v);
const color=v=>typeof v==='string'&&/^#[0-9A-Fa-f]{6}$/.test(v);
const touches=(a,b)=>a[0]<b[0]+b[2]&&a[0]+a[2]>b[0]&&a[1]<b[1]+b[3]&&a[1]+a[3]>b[1];
const unitBox=v=>vector(v,4,u=>finite(u,1)&&u>=0)&&v[2]>0&&v[3]>0&&v[0]+v[2]<=1+1e-10&&v[1]+v[3]<=1+1e-10;
const summaryDraft=draft=>({id:draft.id,version:draft.version,width:draft.width,height:draft.height,
  mode:draft.mode,selectionId:draft.selectionId,imageDocumentId:draft.imageDocumentId,
  faceCount:draft.faces.length,textureGroupCount:new Set(draft.faces.map(f=>f.target)).size});
const allowedDirections=new Set(['front','back','left','right','top','bottom']);
const allowedModes=new Set(['orthographic','fold','curved','path','cylinder','wrap','lowDistortion']);

export function validateAgentView(input){
  if(!only(input,['revision','modelSha256','projection','width','height','cameraWorld','projectionMatrix','near','far','primitives'],['selection'])||
    !integer(input.revision,Number.MAX_SAFE_INTEGER)||!digest(input.modelSha256)||
    !['orthographic','perspective'].includes(input.projection)||
    !integer(input.width,16384)||input.width<16||!integer(input.height,16384)||input.height<16||
    !affine(input.cameraWorld)||!vector(input.projectionMatrix,16)||!finite(input.near)||!finite(input.far)||
    !(input.near>=0&&input.far>input.near)||!Array.isArray(input.primitives)||
    !input.primitives.length||input.primitives.length>LIMITS.viewPrimitives)
    throw bad('请从当前实时视口冻结一个有效画面；不接受三角面、贴图或外部路径');
  const ids=new Set();
  const primitives=input.primitives.map(row=>{
    if(!Array.isArray(row)||row.length!==3||!integer(row[0])||!integer(row[1])||!affine(row[2]))
      throw bad('视角包含未登记的节点或无效姿态');
    const id=row.slice(0,2).join(':');
    if(ids.has(id))throw bad('视角中有重复的原图元，不能保证目标定位');
    ids.add(id);return [row[0],row[1],row[2].map(n=>Object.is(n,-0)?0:n)];
  }).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const {revision,modelSha256,projection,width,height,cameraWorld,projectionMatrix,near,far}=input;
  const selection=input.selection??{id:null,faceCount:0};
  if(!only(selection,['id','faceCount'])||selection.id!==null&&!key(selection.id)||!integer(selection.faceCount,Number.MAX_SAFE_INTEGER))
    throw bad('当前选区摘要无效，不能冻结');
  return {revision,modelSha256,projection,width,height,cameraWorld,projectionMatrix,near,far,primitives,selection};
}
const limitedRows=(rows,offset,n)=>({count:rows.length,offset,
  nextOffset:rows.length>offset+n?offset+n:null,items:rows.slice(offset,offset+n)});

function markTriangle(grid,size,a,b,c){
  const edge=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  const det=edge(a,b,c);
  if(!Number.isFinite(det)||Math.abs(det)<1e-12)return 0;
  const sign=Math.sign(det), lo=i=>Math.max(0,Math.floor(Math.min(a[i],b[i],c[i])*size));
  const hi=i=>Math.min(size,Math.ceil(Math.max(a[i],b[i],c[i])*size));
  let count=0;
  for(let y=lo(1);y<hi(1);y++)for(let x=lo(0);x<hi(0);x++){
    count++;
    const p=[(x+.5)/size,(y+.5)/size];
    if(edge(a,b,p)*sign>=-1e-12&&edge(b,c,p)*sign>=-1e-12&&edge(c,a,p)*sign>=-1e-12)
      grid[y*size+x]=1;
  }
  return count;
}
function canvasCoverage(draft,keepouts){
  const n=LIMITS.planGrid,grid=new Uint8Array(n*n);
  let samples=0;
  for(const f of draft.faces)for(const piece of f.coverage){
    const points=piece.map(w=>[0,1].map(k=>w[0]*f.designUv[0][k]+w[1]*f.designUv[1][k]+w[2]*f.designUv[2][k]));
    samples+=markTriangle(grid,n,...points);
    if(samples>24e6)throw bad('构图辅助采样范围过大，请使用局部稿或缩窄选区',413);
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)
    if(keepouts.some(r=>touches([x/n,y/n,1/n,1/n],r)))grid[y*n+x]=0;
  return {n,grid};
}

function placePlan(draft,input){
  if(!only(input,['op','revision','draftId','elements','keepouts','palette','reading'],['viewId','preserveLayers'])||
    !Array.isArray(input.elements)||!input.elements.length||input.elements.length>LIMITS.planElements||
    !Array.isArray(input.keepouts)||input.keepouts.length>LIMITS.planKeepouts||!input.keepouts.every(unitBox)||
    !Array.isArray(input.palette)||input.palette.length<1||input.palette.length>12||!input.palette.every(color)||
    !['left-to-right','right-to-left','top-to-bottom'].includes(input.reading)||
    !Array.isArray(input.preserveLayers??[])||(input.preserveLayers??[]).length>32||(input.preserveLayers??[]).some(id=>!key(id)))
    throw bad('构图需要有效的元素、阅读方向、色板与 0–1 保留范围');
  const ids=new Set();
  if(input.elements.some(e=>{
    if(!only(e,['id','role','aspect'],['anchor'])||!key(e.id)||ids.has(e.id)||
      !['portrait','wordmark','stripe','accent'].includes(e.role)||!finite(e.aspect,24)||e.aspect<1/24||
      (e.anchor!==undefined&&!isPoint(e.anchor)))return true;
    ids.add(e.id);return false;
  }))throw bad('构图元素必须给出角色和真实宽高比；对位点使用 0–1 坐标');
  const {n,grid}=canvasCoverage(draft,input.keepouts),stride=n+1;
  // Integral image gives an exact count of occupied grid cells in O(1).
  const integral=new Uint16Array(stride*stride);
  for(let y=1;y<=n;y++)for(let x=1;x<=n;x++){
    const i=y*stride+x;
    integral[i]=grid[(y-1)*n+x-1]+integral[i-1]+integral[i-stride]-integral[i-stride-1];
  }
  const occupancy=integral.at(-1),chosen=[],elements=[];
  const rectangle=(x,y,w,h)=>integral[(y+h)*stride+x+w]-integral[(y+h)*stride+x]-integral[y*stride+x+w]+integral[y*stride+x];
  for(const e of input.elements){
    const aspect=e.aspect*draft.height/draft.width, results=[];
    let maximum=0;
    // Test only fixed-grid candidates against selected face coverage, using a
    // one-cell padding guard. Output is a suggestion, never a write mask.
    for(let h=2;h<=n-2;h++){
      const w=Math.round(h*aspect);
      if(w<2||w>n-2||Math.abs(w/h-aspect)/aspect>.22)continue;
      for(let y=1;y+h<n;y++)for(let x=1;x+w<n;x++){
        const r=[x/n,y/n,w/n,h/n],mx=(x+.5*w)/n,my=(y+.5*h)/n;
        if(chosen.some(other=>touches(r,other)))continue;
        const coverage=rectangle(x,y,w,h);
        const share=coverage/(w*h),minimum=e.role==='stripe'?.70:.98;
        if(share<minimum)continue;
        const anchor=e.anchor??[input.reading==='left-to-right'?.37:input.reading==='right-to-left'?.63:.5,
          input.reading==='top-to-bottom'?.32:.49];
        const d=Math.hypot(mx-anchor[0],my-anchor[1]);
        const score=w*h/(n*n)-.37*d-.45*(1-share);
        maximum=Math.max(maximum,w*h);
        results.push({rect:r,share:+share.toFixed(3),score});
      }
    }
    results.sort((a,b)=>b.score-a.score||b.share-a.share);
    const best=results[0]??null;
    if(best)chosen.push(best.rect);
    const alternatives=results.filter(r=>best&&Math.hypot(r.rect[0]-best.rect[0],r.rect[1]-best.rect[1])>.09).slice(0,2);
    const brief=v=>({rect:v.rect,sampledCoverage:v.share});
    elements.push({id:e.id,role:e.role,placement:best?brief(best):null,alternatives:alternatives.map(brief),
      maximumGridArea:maximum,suggestion:e.role==='portrait'?'不要让脸部跨折边，检查斜视遮挡':
        e.role==='wordmark'?'检查游戏有效像素及字向':'用回贴预检核对断口和共享区域'});
  }
  const templates='/api/projects/'+encodeURIComponent(draft.project)+'/surface-design/thumbnail?'+
    new URLSearchParams({revision:String(input.revision),kind:'draft',recordId:draft.id});
  return {grid:n,sampledCoverage:+(occupancy/(n*n)).toFixed(3),reading:input.reading,palette:input.palette,
    elements,protectedLayers:input.preserveLayers??[],
    template:{href:templates,kind:'coverage-thumbnail',resolution:[128,96]},
    pending:['检查实际纹理像素、遮挡及共用 UV；本方案是几何占位而非审美判断','预检后再显式确认写入']};
}

export function nativeFrozenCamera(view){
  const camera=new Matrix4().fromArray(view.cameraWorld),projection=new Matrix4().fromArray(view.projectionMatrix);
  if(Math.abs(camera.determinant())<1e-10||Math.abs(projection.determinant())<1e-16)
    throw bad('冻结相机或裁切矩阵不可逆');
  return {primitives:view.primitives,viewProjection:projection.multiply(camera.invert()).toArray()};
}
const coverPoint=(bary,piece)=>{
  const det=(a,b,p)=>(b[1]-a[1])*(p[2]-a[2])-(b[2]-a[2])*(p[1]-a[1]);
  const [a,b,c]=piece, sign=Math.sign(det(a,b,c));
  return sign&&[det(a,b,bary),det(b,c,bary),det(c,a,bary)].every(x=>x*sign>=-1e-8);
};
const layerMutation=(doc,draft,input)=>{
  if(input.op==='stage-transform')return agentTransform(doc,draft,input);
  const document=doc.paint.imageDocuments?.[draft.imageDocumentId];
  const layer=document?.layers.find(l=>l.id===input.layerId);
  if(!layer||layer.kind!=='image'||layer.embedded)throw bad('仅接受已保存且未嵌套的素材图层',422);
  if(layerLockOwner(document.layers,layer)||layer.alphaLocked)throw bad('目标图层、透明度或其父组已锁定',423);
  if(!layer.visible||input.preserveLayers.includes(layer.id)||input.preserveLayers.some(id=>!document.layers.some(l=>l.id===id)))
    throw bad('目标不可见、属于受保护的图层，或保留图层已失效',409);
  const a=doc.paint.assets?.[input.assetId],b=doc.paint.assets?.[layer.asset];
  if(!a||!b||a.purpose==='selection'||a.width!==b.width||a.height!==b.height)
    throw bad('替换素材必须已在本工程，且与原图层素材同尺寸，避免改变构图与蒙版',422);
  if(input.selectionId!==null&&input.selectionId!==draft.selectionId)
    throw bad('此局部候选只使用该稿已确认的绑定选区；更小选区须先另存局部稿',422);
  if(layer.asset===input.assetId)throw bad('目标图层已经使用该素材',409);
  return {op:'image',action:'updateLayer',documentId:draft.imageDocumentId,layerId:layer.id,patch:{asset:input.assetId}};
};

export function createSurfaceAgentSessions({appVersion,capacity,clock=Date.now}){
  const projects=new Map();
  const prune=()=>{
    for(const [id,store] of projects){
      for(const [viewId,row] of store.views)if(row.until<=clock())store.views.delete(viewId);
      for(const [token,row] of store.candidates)if(row.until<=clock())store.candidates.delete(token);
      for(const [token,row] of store.regions)if(row.until<=clock())store.regions.delete(token);
      if(!store.views.size&&!store.candidates.size&&!store.regions.size)projects.delete(id);
    }
    while(projects.size>LIMITS.viewProjects)projects.delete(projects.keys().next().value);
  };
  const local=id=>{
    const value=projects.get(id)??{views:new Map(),candidates:new Map(),regions:new Map()};
    projects.delete(id);projects.set(id,value);return value;
  };
  const verify=(doc,rev,existing)=>{
    if(!doc?.paint)throw bad('当前工程没有涂装数据',404);
    if(!integer(rev,Number.MAX_SAFE_INTEGER)||rev!==doc.revision||rev!==existing())
      throw bad('工程修订已变化；请刷新工程或重新确认候选',409);
  };
  function findView(doc,viewId){
    if(!key(viewId))throw bad('须指定由人冻结的真实视角编号，不自动退回标准侧视');
    const row=projects.get(doc.id)?.views.get(viewId);
    if(!row)throw bad('该视角未冻结、已过期或属于其他工程；请在工作台重新冻结',404);
    if(row.view.revision!==doc.revision)throw bad('冻结后工程修订已变化；请重新冻结视角',409);
    return row;
  }
  function regionOptions(doc,input){
    if(input.options!==undefined&&(!object(input.options)||Object.keys(input.options).some(k=>!['front','up'].includes(k))))
      throw bad('只可指定前方和上方向；当前相机和可见部件须来自真实冻结视角');
    const options={...input.options};
    if(!input.viewId)return options;
    const row=findView(doc,input.viewId),frozen=nativeFrozenCamera(row.view);
    const rows=m=>[0,1,2,3].map(i=>[m[i],m[i+4],m[i+8],m[i+12]]);
    return {...options,camera:rows(frozen.viewProjection),
      parts:frozen.primitives.map(([node,primitive,m])=>({id:[node,primitive],matrix:rows(m)}))};
  }
  function viewImageHeader(row){
    if(!row.image)return null;
    return {kind:'frozen-viewport-jpeg',href:'/api/projects/'+encodeURIComponent(row.project)+'/surface-design/agent-view-image/'+row.viewId,
      bytes:row.image.length,viewportAspect:row.view.width/row.view.height,candidateId:row.candidateId??null};
  }
  function viewSummary(row){
    const {view,viewId,poseFingerprint}=row, nodes=[...new Set(view.primitives.map(r=>r[0]))];
    return {viewId,revision:view.revision,modelSha256:view.modelSha256,poseFingerprint,
      projection:view.projection,viewport:{width:view.width,height:view.height,aspect:view.width/view.height,
        origin:'top-left',coordinateRange:[0,1]},clip:{near:view.near,far:view.far},visibleNodes:{count:nodes.length,sample:nodes.slice(0,12)},
      primitiveCount:view.primitives.length,selection:view.selection,image:viewImageHeader(row)};
  }
  const findDraft=(doc,id)=>{
    if(!key(id))throw bad('请先从已保存稿件或区域选择实际目标');
    const row=doc.paint.surfaceDesigns?.find(d=>d.id===id);
    if(!row)throw bad('找不到当前工程的稿件',404);
    return row;
  };
  async function run(doc,input,{current,registered,projectFrozen,createPreview,preflight,commit,regions,signal,observation}){
    prune();signal?.throwIfAborted();
    if(!object(input)||!channels.includes(input.op))throw bad('未知本地设计工具');
    // A confirmed lost-response retry may read its original receipt but never
    // re-run the operation, even after subsequent manual revisions.
    if(['confirm-layer','save-regions'].includes(input.op)&&key(input.candidateId)){
      const store=projects.get(doc.id);
      const prior=(input.op==='confirm-layer'?store?.candidates:store?.regions)?.get(input.candidateId);
      if(prior?.receipt){
        if(!only(input,['op','revision','candidateId','requestId'],input.op==='save-regions'?['name']:[])||
          prior.requestId!==input.requestId||(prior.data?.revision??prior.revision)!==input.revision||
          input.op==='save-regions'&&(typeof input.name!=='string'||prior.requestName!==input.name.trim()))
          throw bad('候选已提交，不能以其他参数重复执行',409);
        return {...prior.receipt,replay:true};
      }
    }
    verify(doc,input.revision,current);
    if(d42Actions.includes(input.op)&&input.op!=='stage-transform'){
      let source=doc,request=input;
      if(['draft-mask','draft-views'].includes(input.op)&&Object.hasOwn(input,'candidateId')){
        const row=key(input.candidateId)&&projects.get(doc.id)?.candidates.get(input.candidateId);
        if(!row||row.data.revision!==doc.revision||row.data.draftId!==input.draftId||
           row.data.status!=='ready'||row.receipt||row.committing)
          throw bad('试贴候选不存在、已过期或与稿件不匹配',409);
        const op=layerMutation(doc,findDraft(doc,input.draftId),row.input);
        source=structuredClone(doc);imageDocumentOperation(source.paint,op);
        request={...input};delete request.candidateId;
      }
      const result=await observe(source,request,{...observation,source,signal,candidate:id=>projects.get(doc.id)?.regions.get(id)});
      if(source!==doc)result.candidateId=input.candidateId;
      signal?.throwIfAborted();verify(doc,input.revision,current);return result;
    }
    switch(input.op){
      case 'discover':{
        if(!only(input,['op','revision'],['offset','viewId'])||!integer(input.offset??0,20000))throw bad('清单分页无效');
        const view=input.viewId?viewSummary(findView(doc,input.viewId)):null;
        const base='/api/projects/'+encodeURIComponent(doc.id)+'/surface-design/';
        const rows=(doc.paint.surfaceDesigns??[]).map(summaryDraft);
        const selections=(doc.paint.surfaceSelections??[]).map(s=>({id:s.id,faceCount:s.faces.length}));
        return {status:'ok',revision:doc.revision,appVersion,protocol:1,actions:channels,limits:LIMITS,...capacity&&{capacity},view,
          knownViewIds:[...(projects.get(doc.id)?.views.values()??[])].filter(row=>row.view.revision===doc.revision).map(row=>row.viewId),
          drafts:limitedRows(rows,input.offset??0,12),selections:limitedRows(selections,input.offset??0,12),
          routes:{regions:base+'regions',createPreview:base+'create-preview',
            preflight:base+'preflight',apply:base+'apply',catalog:base+'catalog',material:base+'material-candidate',height:base+'material-height',
            reading:base+'reading-view',visibility:base+'visibility'}};
      }
      case 'freeze-view':{
        if(!only(input,['op','revision','view'],['imageJpeg','candidateId'])||input.candidateId!==undefined&&!key(input.candidateId))
          throw bad('只可冻结当前工程的真实视口');
        let image=null;
        if(input.imageJpeg!==undefined){
          if(typeof input.imageJpeg!=='string'||!input.imageJpeg.startsWith(jpegPrefix)||
            input.imageJpeg.length>Math.ceil(LIMITS.viewImageBytes/3)*4+jpegPrefix.length||
            !/^[a-zA-Z0-9+/]+=*$/.test(input.imageJpeg.slice(jpegPrefix.length)))
            throw bad('冻结预览需使用工作台生成的小幅 JPEG');
          image=Buffer.from(input.imageJpeg.slice(jpegPrefix.length),'base64');
          if(image.length<64||image.length>LIMITS.viewImageBytes||image[0]!==255||image[1]!==216||
            image[image.length-2]!==255||image[image.length-1]!==217)throw bad('冻结视图图像数据无效');
        }
        const recordedCandidate=input.candidateId?projects.get(doc.id)?.candidates.get(input.candidateId):null;
        if(input.candidateId&&(!recordedCandidate||recordedCandidate.data.revision!==doc.revision))
          throw bad('试贴候选已失效，请退出试贴再冻结',409);
        const view=validateAgentView(input.view);
        if(view.revision!==input.revision)throw bad('冻结数据与工程修订不一致',409);
        const model=await registered(doc);
        verify(doc,input.revision,current);
        if(view.modelSha256!==model.sha256)throw bad('原模型已变化，不能沿用旧相机位置',409);
        if(view.selection.id&&!doc.paint.surfaceSelections?.some(s=>s.id===view.selection.id))view.selection.id=null;
        nativeFrozenCamera(view);
        const poseFingerprint=hash([view.modelSha256,view.primitives]);
        const imageKey=image?createHash('sha256').update(image).digest('hex'):null;
        const viewId='view-'+hash([doc.id,view,poseFingerprint,imageKey,input.candidateId??null]).slice(0,40);
        const row={viewId,poseFingerprint,view,project:doc.id,image,candidateId:input.candidateId,until:clock()+LIMITS.viewSeconds*1000};
        const storage=local(doc.id);
        const previousImages=[...storage.views.values()].filter(row=>row.image);
        while(image&&previousImages.length>=LIMITS.maxViewsPerPreview)previousImages.shift().image=null;
        storage.views.set(viewId,row);
        if(storage.views.size>LIMITS.viewsPerProject)storage.views.delete(storage.views.keys().next().value);
        prune();
        return {status:'frozen',...viewSummary(row),savedToProject:false};
      }
      case 'inspect-view':{
        if(!only(input,['op','revision','viewId']))throw bad('视角编号无效');
        const row=findView(doc,input.viewId);
        return {status:'ok',...viewSummary(row),cameraWorld:row.view.cameraWorld,projectionMatrix:row.view.projectionMatrix};
      }
      case 'compare-views':{
        if(!only(input,['op','revision','viewIds'])||!Array.isArray(input.viewIds)||
          !input.viewIds.length||input.viewIds.length>LIMITS.maxViewsPerPreview||
          new Set(input.viewIds).size!==input.viewIds.length)throw bad('比较一至三个实际冻结视角');
        const views=input.viewIds.map(id=>findView(doc,id));
        return {status:'view-comparison',revision:doc.revision,
          poseMatches:views.every(row=>row.poseFingerprint===views[0].poseFingerprint),
          sameCandidate:views.every(row=>(row.candidateId??null)===(views[0].candidateId??null)),
          views:views.map(viewSummary),saved:false};
      }
      case 'point':{
        if(!only(input,['op','revision','viewId','point'],['excludeNodes'])||!isPoint(input.point)||
          !Array.isArray(input.excludeNodes??[])||(input.excludeNodes??[]).length>LIMITS.pointExclusions||
          (input.excludeNodes??[]).some(x=>!integer(x)))throw bad('用冻结视角和左上原点 0–1 坐标定位');
        const row=findView(doc,input.viewId);
        const model=await registered(doc);
        if(model.sha256!==row.view.modelSha256)throw bad('冻结视角的绑定已失效，请重新冻结',409);
        const result=await projectFrozen({model,view:row.view,point:input.point,
          excludeNodes:[...new Set(input.excludeNodes??[])],signal});
        signal?.throwIfAborted();verify(doc,input.revision,current);
        const face=result.coverage?.[0]?.id??null, matches=[];
        if(face)for(const d of doc.paint.surfaceDesigns??[]){
          const hit=d.faces.find(row=>row.id.every((v,i)=>v===face[i]));
          const bary=result.hitBary;
          if(hit&&vector(bary,3)&&hit.coverage.some(piece=>coverPoint(bary,piece))&&matches.length<12){
            const canvas=doc.paint.imageDocuments?.[d.imageDocumentId];
            matches.push({draftId:d.id,target:hit.target,canvasId:d.imageDocumentId,
              designUv:[0,1].map(axis=>hit.designUv.reduce((sum,uv,i)=>sum+uv[axis]*bary[i],0)),
              layers:(canvas?.layers??[]).filter(l=>l.visible!==false).slice(-12).map(l=>({id:l.id,kind:l.kind,locked:Boolean(layerLockOwner(canvas.layers,l))})),
              layerEvidence:'visible layer candidates; not alpha hit attribution'});
          }
        }
        return {status:face?'hit':'none',revision:doc.revision,viewId:row.viewId,face,targets:result.targets??[],
          warnings:result.warnings??[],matches,saved:false};
      }
      case 'plan':{
        if(input.viewId)findView(doc,input.viewId);
        const d=findDraft(doc,input.draftId),canvas=doc.paint.imageDocuments?.[d.imageDocumentId];
        if(!canvas)throw bad('稿件没有可编辑的源画布',409);
        const plan=placePlan({...d,project:doc.id},input);
        if((input.preserveLayers??[]).some(id=>!canvas.layers.some(l=>l.id===id)))throw bad('保留图层不在当前稿件');
        // A saved draft UV box is relative to its own image extent. Source
        // image/test commands still use the common, sometimes offset 4096
        // editing grid. Return both rather than moving an image off-canvas.
        const frame=documentFrame(canvas),[x,y,w,h]=frame;
        const anchored=row=>{
          if(!row)return row;
          const [u,v,width,height]=row.rect;
          return {...row,editingCenter:[(x+w*(u+width*.5))/editingSide,(y+h*(v+height*.5))/editingSide],
            editingSize:[w*width/editingSide,h*height/editingSide]};
        };
        return {status:'plan',revision:doc.revision,draft:summaryDraft(d),...plan,
          coordinateSystem:{rect:'design-uv-top-left',editingCenter:'source-grid-normalized-center',
            editingSize:'source-grid-normalized-extent',editingSide,framePx:frame},
          elements:plan.elements.map(e=>({...e,placement:anchored(e.placement),alternatives:e.alternatives.map(anchored)}))};
      }
      case 'intent':{
        if(!only(input,['op','revision','selectionId','view','modes','resolution'],['seed','cutEdges','keepEdges','routes'])||
          !key(input.selectionId)||!allowedDirections.has(input.view)||!Array.isArray(input.modes)||
          !input.modes.length||input.modes.length>3||new Set(input.modes).size!==input.modes.length||
          input.modes.some(m=>!allowedModes.has(m))||['cutEdges','keepEdges'].some(k=>input[k]!==undefined&&!Array.isArray(input[k]))||
          input.routes!==undefined&&(!object(input.routes)||
          Object.keys(input.routes).some(m=>!input.modes.includes(m)||!object(input.routes[m]))))throw bad('选择一个已保存范围、标准视角与至多三种不同展开方式');
        const output=[];
        for(const mode of input.modes){
          const supportsEdges=['fold','path','lowDistortion'].includes(mode);
          const request={revision:doc.revision,selectionId:input.selectionId,view:input.view,mode,resolution:input.resolution,
            ...(input.seed===undefined||mode==='orthographic'?{}:{seed:input.seed}),
            ...(supportsEdges&&input.cutEdges!==undefined?{cutEdges:input.cutEdges}:{}),
            ...(supportsEdges&&input.keepEdges!==undefined?{keepEdges:input.keepEdges}:{}),
            ...(input.routes?.[mode]?{route:input.routes[mode]}:{})};
          try{
            if(!supportsEdges&&((input.keepEdges?.length??0)+(input.cutEdges?.length??0))>0){
              output.push({mode,status:'conflict',error:'该展开方法不支持指定的硬折边约束'});
              continue;
            }
            const preview=await createPreview(request,signal);
            output.push(Object.fromEntries(['revision','status','mode','view','candidateFingerprint','width','height','error','diagnostics','drawable','routeReport','previewEdges']
              .filter(k=>Object.hasOwn(preview,k)).map(k=>[k,k==='drawable'?{faces:preview.drawable.faces,pieces:preview.drawable.pieces,bounds:preview.drawable.bounds,
                coverageGrid:preview.drawable.coverageGrid}:preview[k]])));
          }catch(error){
            if(error.status===409||signal?.aborted)throw error;
            output.push({mode,status:'conflict',error:error.message});
          }
          verify(doc,input.revision,current);
        }
        const hardEdges=(input.cutEdges?.length??0)+(input.keepEdges?.length??0);
        return {status:output.some(o=>o.status==='preview')?'compared':'conflict',revision:doc.revision,
          ...(hardEdges&&input.modes.some(m=>!['fold','path','lowDistortion'].includes(m))?{warning:'不支持硬折边约束的方法已明确拒绝'}:{}),
          selectionId:input.selectionId,view:input.view,candidates:output,saved:false};
      }
      case 'regions':{
        if(!only(input,['op','revision'],['offset','options','viewId'])||!integer(input.offset??0,192))
          throw bad('区域列表只接受合法分页、分析参数与冻结视角编号');
        const options=regionOptions(doc,input);
        const data=await regions({revision:doc.revision,options,offset:input.offset},signal);
        verify(doc,input.revision,current);
        return {status:'regions',revision:doc.revision,viewId:input.viewId??null,
          viewAlignment:input.viewId?'frozen-pose-and-current-visibility':'standard-analysis-not-frozen-camera',
          ...(input.viewId?{viewportImage:viewImageHeader(findView(doc,input.viewId))}:{}),
          offset:data.offset,nextOffset:data.nextOffset,
          candidateCount:data.candidateCount,complete:data.complete,
          candidates:data.candidates.map(r=>({id:r.id,kind:r.kind,partCount:r.partCount,targetCount:r.targetCount,
            triangleCount:r.triangleCount,area:r.area,bestView:r.bestView,boundsPx:r.boundsPx,outline:r.outline,
            // Analysis can be oblique, frozen, or have a user-defined forward
            // axis. Give a chart selector only for ordinary canonical views.
            chartViewHint:!input.viewId&&Object.keys(options).length===0?
              r.bestView==='rear'?'back':allowedDirections.has(r.bestView)?r.bestView:null:null,
            uvDensity:r.uvDensity,exactSharedFaces:r.exactSharedFaces,suggestedModes:r.suggestedModes,
            similar:r.similar,sameLine:r.sameLine}))};
      }
      case 'region-preview':{
        const validList=(ids,min)=>Array.isArray(ids)&&ids.length>=min&&ids.length<=LIMITS.regionBatch&&
          ids.every(isRegionId)&&new Set(ids.map(id=>id.join(':'))).size===ids.length;
        if(!only(input,['op','revision','include','exclude'],['options','viewId'])||
          !validList(input.include,1)||!validList(input.exclude,0))
          throw bad('区域草案须使用稳定编号，支持最多 32 个纳入或排除项');
        const options=regionOptions(doc,input);
        const resolveIds=selectIds=>regions({revision:doc.revision,options,selectIds},signal);
        const included=await resolveIds(input.include);
        const excluded=input.exclude.length?await resolveIds(input.exclude):{modelSha256:included.modelSha256,uvSha256:included.uvSha256,faceIds:[]};
        signal?.throwIfAborted();verify(doc,input.revision,current);
        if(!digest(included.modelSha256)||!digest(included.uvSha256)||included.modelSha256!==excluded.modelSha256||
          included.uvSha256!==excluded.uvSha256||!Array.isArray(included.faceIds)||!Array.isArray(excluded.faceIds)||
          !included.faceIds.every(isRegionId)||!excluded.faceIds.every(isRegionId))
          throw bad('包含／排除区域绑定不一致，请重新分析',409);
        const exclude=new Set(excluded.faceIds.map(id=>id.join(':')));
        const faces=[...new Map(included.faceIds.filter(id=>!exclude.has(id.join(':'))).map(id=>[id.join(':'),id])).values()];
        if(!faces.length||faces.length>LIMITS.regionFaces)
          throw bad('纳入与排除后选区为空或超界；请缩小区域数量',422);
        const candidateId='reg-'+hash([doc.id,input,included.modelSha256,included.uvSha256,faces]).slice(0,40);
        const store=local(doc.id).regions;
        if(store.get(candidateId)?.committing)throw bad('该选区候选正在提交',409);
        store.set(candidateId,{revision:doc.revision,faces,modelSha256:included.modelSha256,uvSha256:included.uvSha256,
          until:clock()+15*60*1000});
        while(store.size>4)store.delete(store.keys().next().value);
        return {status:'region-preview',revision:doc.revision,candidateId,faceCount:faces.length,
          removedFaceCount:included.faceIds.length-faces.length,selectedRegionCount:input.include.length,saved:false};
      }
      case 'save-regions':{
        if(!only(input,['op','revision','candidateId','name','requestId'])||
          !key(input.candidateId)||!key(input.requestId)||input.requestId.length<8||!strictString(input.name,80))
          throw bad('保存区域须指定已预览候选、名称与唯一请求编号');
        const records=projects.get(doc.id)?.regions, row=records?.get(input.candidateId);
        if(!row||row.revision!==doc.revision||row.committing||
          [...records.values()].some(o=>o.requestId===input.requestId))
          throw bad('该区域候选已失效或请求编号不可重复使用',409);
        const model=await registered(doc);verify(doc,input.revision,current);signal?.throwIfAborted();
        if(row.committing||[...records.values()].some(o=>o.requestId===input.requestId))
          throw bad('该选区候选正在提交，或请求编号已使用',409);
        if(row.modelSha256!==model.sha256||row.uvSha256!==model.uvSha256)
          throw bad('原模型或 UV 已变化，请重新预览',409);
        const id='region-selection-'+hash([doc.id,input.candidateId,input.requestId]).slice(0,36);
        const op={op:'saveSurfaceSelection',selection:{id,name:input.name.trim(),modelSha256:row.modelSha256,uvSha256:row.uvSha256,
          faces:row.faces.map(id=>({id,coverage:[[[1,0,0],[0,1,0],[0,0,1]]]}))}};
        row.committing=true;row.requestId=input.requestId;row.requestName=input.name.trim();
        try{
          const result=await commit(doc,op,signal);
          if(result.revision!==input.revision+1)throw bad('未能确认写入，先核对已保存选区，不要重复提交',409);
          row.receipt={status:'selection-saved',revision:result.revision,undoRevision:result.revision,selectionId:id,
            candidateId:input.candidateId,faceCount:row.faces.length,replay:false};
          return row.receipt;
        }catch(error){
          if(current()===input.revision)delete row.requestId;
          throw error;
        }finally{row.committing=false;}
      }
      case 'stage-transform':
      case 'stage-layer':{
        if(input.op==='stage-layer'&&(!only(input,['op','revision','draftId','layerId','assetId','selectionId','preserveLayers'])||
          !key(input.layerId)||!digest(input.assetId)||input.selectionId!==null&&!key(input.selectionId)||
          !Array.isArray(input.preserveLayers)||input.preserveLayers.length>32||
          new Set(input.preserveLayers).size!==input.preserveLayers.length||input.preserveLayers.some(id=>!key(id))))
          throw bad('局部预检须使用稿件、目标图层、已导入素材与明确的保留图层');
        const draft=findDraft(doc,input.draftId),op=layerMutation(doc,draft,input);
        const staged=structuredClone(doc);imageDocumentOperation(staged.paint,op);
        const report=await preflight(staged,{revision:doc.revision,designId:draft.id,baseVersion:draft.version,includeImage:true},signal);
        signal?.throwIfAborted();verify(doc,input.revision,current);
        const token='layer-'+hash([doc.id,input,report.candidateFingerprint,report.status]).slice(0,40);
        const bytes=report.preview?.pngBase64?Buffer.from(report.preview.pngBase64,'base64'):null;
        const image=bytes?.length?{href:'/api/projects/'+encodeURIComponent(doc.id)+'/surface-design/agent-image/'+token,
          kind:'staged-draft-2d',bytes:bytes.length,width:report.preview.width,height:report.preview.height}:null;
        const data={status:report.status==='preflight'&&report.applyReady?'ready':report.status,
          revision:doc.revision,candidateId:token,draftId:draft.id,layerId:input.layerId,
          protectedLayers:input.preserveLayers,image,targets:report.targets,
          ...(input.op==='stage-transform'?{transform:op.transforms[0]}:{}),
          ...(report.block?{block:report.block}:{}),...(report.conflict?{conflict:report.conflict}:{}),
          saved:false,applied:false};
        const store=local(doc.id).candidates;
        // Keep only the newest two actual PNGs; earlier receipts are retained
        // for reliable status and deduplication without holding large images.
        const withBytes=[...store.values()].filter(row=>row.bytes);
        while(withBytes.length>=2)withBytes.shift().bytes=null;
        const old=store.get(token);
        if(old?.committing)throw bad('候选正在提交，请等待明确结果',409);
        store.set(token,{data,bytes,input,until:clock()+15*60*1000});
        while(store.size>12)store.delete(store.keys().next().value);
        return data;
      }
      case 'confirm-layer':{
        if(!only(input,['op','revision','candidateId','requestId'])||!key(input.candidateId)||!key(input.requestId)||input.requestId.length<8)
          throw bad('明确确认同一候选及唯一请求编号后才能保存');
        const records=projects.get(doc.id)?.candidates,row=records?.get(input.candidateId);
        if(!row||row.data.revision!==doc.revision)throw bad('候选不存在或已失效，请重新预检',409);
        if(row.data.status!=='ready'||row.committing||[...records.values()].some(o=>o.requestId===input.requestId))
          throw bad('候选无法提交，或请求编号已用于其他操作',409);
        const draft=findDraft(doc,row.input.draftId),op=layerMutation(doc,draft,row.input);
        verify(doc,input.revision,current);signal?.throwIfAborted();
        row.requestId=input.requestId;row.committing=true;
        try{
          const result=await commit(doc,op,signal);
          if(result.revision!==input.revision+1)throw bad('无法确认写入；请核对稿件，不要盲目重试',409);
          row.receipt={status:'saved',revision:result.revision,undoRevision:result.revision,candidateId:input.candidateId,
            designId:draft.id,baseVersion:draft.version,layerId:row.input.layerId,applied:false,replay:false};
          return row.receipt;
        }catch(error){
          if(current()===input.revision)delete row.requestId;
          throw error;
        }finally{row.committing=false;}
      }
      case 'candidate':
      case 'cancel':{
        if(!only(input,['op','revision','candidateId'])||!key(input.candidateId))throw bad('候选编号无效');
        const store=projects.get(doc.id),records=input.op==='cancel'&&input.candidateId.startsWith('reg-')?store?.regions:store?.candidates;
        const row=records?.get(input.candidateId);
        if(!row)throw bad('候选不存在、已取消或已过期',404);
        if((row.data?.revision??row.revision)!==doc.revision)throw bad('旧候选禁止覆盖新编辑，请重新预检',409);
        if(input.op==='cancel'){if(row.committing||row.receipt)throw bad('候选已开始提交，不能取消；保存后可撤销',409);records.delete(input.candidateId);return {status:'cancelled',revision:doc.revision,saved:false};}
        return row.data;
      }
    }
  }
  function image(doc,candidateId,current){
    prune();
    const row=key(candidateId)?projects.get(doc.id)?.candidates.get(candidateId):null;
    if(!row?.bytes)throw bad('该预览图不存在或已被更新，请重新预检',404);
    verify(doc,row.data.revision,current);
    return row.bytes;
  }
  function getViewImage(doc,viewId,current){
    prune();const row=findView(doc,viewId);
    verify(doc,row.view.revision,current);
    if(!row.image)throw bad('冻结视角没有保存的图片，仍可使用数值定位',404);
    return row.image;
  }
  return {run,image,getViewImage};
}
