// SPDX-License-Identifier: GPL-3.0-only
// Saved selections in, server-resolved Rust chart out. No client geometry.
import {createHash} from 'node:crypto';
import {createChart} from './d6-chart.mjs';
import {computeSurfaceDesign} from './native-compute.mjs';
import {registeredViewportModel} from './viewport.mjs';
import {constants as limits} from 'node:buffer';
import {chartCapacity} from './public/surface-design-capacity.mjs';
import {routeModes,routeSettings} from './surface-design-route.mjs';


const views=new Set(['front','back','left','right','top','bottom']);
const modes=new Set(['orthographic','boards','bridge','hull','fold','curved',...routeModes]);
const sides=new Set([256,512,1024,2048,4096]);
const MAX_EDGES=32;
const bad=(message,status=400)=>Object.assign(Error(message),{status});
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const id=(v,min=1)=>typeof v==='string'&&v.length>=min&&v.length<=100&&/^[-a-zA-Z0-9_]+$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const faceId=v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff);
const faceKey=v=>v.join(':');
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// JSON/native f64 round trips may move a component by one ULP. Preserve
// the pristine stored values once the authoritative result has validated them.
const sameCoverage=(stored,mapped)=>Array.isArray(mapped)&&stored.length===mapped.length&&stored.every((tri,i)=>
  Array.isArray(mapped[i])&&mapped[i].length===3&&tri.every((row,j)=>
    Array.isArray(mapped[i][j])&&mapped[i][j].length===3&&row.every((v,k)=>Math.abs(v-mapped[i][j][k])<1e-12)));
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const chartKeys=['revision','selectionId','view','mode','resolution','seed','cutEdges','keepEdges','route'];

function edgeRefs(value){
  if(value===undefined)return [];
  if(!Array.isArray(value)||value.length>MAX_EDGES||value.some(e=>!object(e)||
    Object.keys(e).length!==2||!faceId(e.face)||!Number.isInteger(e.edge)||e.edge<0||e.edge>2))
    throw bad('切边和保留边须使用已登记面的编号及角点边序号 0–2');
  const key=e=>faceKey(e.face)+':'+e.edge;
  const result=value.map(e=>({face:e.face,edge:e.edge})).sort((a,b)=>key(a)<key(b)?-1:key(a)>key(b)?1:0);
  if(new Set(result.map(key)).size!==result.length)throw bad('展开约束边重复');
  return result;
}
export function surfaceCreateRequest(input,create=false){
  const keys=create?[...chartKeys,'name','candidateFingerprint','requestId']:chartKeys;
  if(!object(input)||Object.keys(input).some(k=>!keys.includes(k))||!Number.isSafeInteger(input.revision)||input.revision<0||
     !id(input.selectionId)||!views.has(input.view)||!modes.has(input.mode)||!sides.has(input.resolution)||
     input.seed!==undefined&&(!faceId(input.seed)||['orthographic','boards','bridge','hull'].includes(input.mode)))
    throw bad('须指定当前工程修订、已保存选区、标准视角、展开方式及支持的画布尺寸');
  const {revision,selectionId,view,mode,resolution,seed}=input;
  const route=routeSettings(input.route,mode);
  const cutEdges=edgeRefs(input.cutEdges),keepEdges=edgeRefs(input.keepEdges);
  if(cutEdges.length+keepEdges.length>MAX_EDGES||(!['fold','path','lowDistortion'].includes(mode)&&(cutEdges.length||keepEdges.length))||
     cutEdges.some(edge=>keepEdges.some(other=>same(edge,other))))
    throw bad('只可为沿共边、路径和低变形展开指定互不冲突的切边与连接边（合计最多 32 条）');
  const geometry={revision,selectionId,view,mode,resolution,...(seed?{seed}:{}),cutEdges,keepEdges,...(route?{route}:{})};
  if(!create)return geometry;
  const name=typeof input.name==='string'?input.name.trim():'';
  if(!name||[...name].length>80||/[\p{Cc}\p{Cs}]/u.test(name)||!digest(input.candidateFingerprint)||!id(input.requestId,8))
    throw bad('新稿须有名称、实际展开候选指纹及请求编号');
  return {geometry,name,candidateFingerprint:input.candidateFingerprint,requestId:input.requestId};
}

export function createdSurfaceIdentity(project,requestId){
  const suffix=hash(['surface-create-id/v1',project,requestId]);
  return {designId:'draft-'+suffix,imageDocumentId:'canvas-'+suffix,layerId:'pixels-'+suffix};
}

function reports(rows,mode,edgeChoices,diagnostics,grid){
  const targets=Object.create(null),bounds=[[1,1],[0,0]];
  let pieces=0,selectedFaces=0,partiallyCovered=0;
  for(const row of rows){
    selectedFaces++;
    const count=row.coverage.length;
    const area=row.coverage.reduce((sum,[[,au,av],[,bu,bv],[,cu,cv]])=>sum+Math.abs((bu-au)*(cv-av)-(bv-av)*(cu-au)),0);
    const partial=area<1-1e-6;
    if(partial)partiallyCovered++;
    const summary=targets[row.target]??={target:row.target,faces:0,pieces:0,partialFaces:0};
    summary.faces++;summary.pieces+=count;if(partial)summary.partialFaces++;
    pieces+=count;
    for(const tri of row.coverage)for(const weights of tri)for(let axis=0;axis<2;axis++){
      const projected=weights.reduce((sum,w,i)=>sum+w*row.designUv[i][axis],0);
      bounds[0][axis]=Math.max(0,Math.min(bounds[0][axis],projected));
      bounds[1][axis]=Math.min(1,Math.max(bounds[1][axis],projected));
    }
  }
  return {targets:Object.values(targets),drawable:{faces:selectedFaces,pieces,bounds,range:'saved-selection-only',coverageGrid:grid,seedChoices:rows.slice(0,12).map(row=>row.id)},
    protection:{outsideSelection:'preserve',sharedOriginalUv:'check-before-apply',partialFaces:partiallyCovered},
    diagnostics,edgeChoices,layerPlan:[{kind:'pixel',name:'涂装内容'}],mode};
}

const shortList=rows=>({count:Array.isArray(rows)?rows.length:0,samples:Array.isArray(rows)?rows.slice(0,12):[]});
function diagnosticSummary(raw={}){
  return Object.fromEntries(['overlap','degenerate','flipped','highDistortion'].map(key=>[key,shortList(raw[key])]));
}

export async function stageSurfaceCreation(doc,geometry,{signal,checkRevision}={}){
  const {revision,selectionId,view,mode,resolution,seed,cutEdges,keepEdges,route}=geometry;
  if(doc.revision!==revision)throw bad('工程修订已变化',409);
  if(doc.workflowType!=='pbr_paint'||doc.source?.format!=='glb'||doc.modeling?.steps?.length)
    throw bad('仅能从未做临时建模的已登记 GLB 涂装工程创建展开稿',409);
  const selection=doc.paint.surfaceSelections?.find(s=>s.id===selectionId);
  if(!selection?.faces?.length)throw bad('找不到已有的命名选区',409);
  const count=selection.faces.reduce((n,row)=>n+row.coverage.length,0);
  const work=chartCapacity(mode,selection.faces.length,count);
  const selected=new Map(selection.faces.map(row=>[faceKey(row.id),row.coverage]));
  if(seed&&!selected.has(faceKey(seed))||[...cutEdges,...keepEdges].some(edge=>!selected.has(faceKey(edge.face))))
    throw bad('主面或约束边不在指定的已保存选区中');
  checkRevision();signal?.throwIfAborted();
  const registered=await registeredViewportModel(doc,{signal});
  if(selection.uvSha256==null&&selection.modelSha256===registered.sha256){
    // D5 UI selections can be missing the UV fingerprint. Recheck every face against the identical file.
    const b=await computeSurfaceDesign({modelPath:registered.file,modelSha256:registered.sha256,
      ids:selection.faces.map(f=>f.id),includeOwners:false},'surface-design-binding',{signal});
    const ids=new Set(b.faces.filter(f=>f.selected&&f.gameUv).map(f=>faceKey(f.id)));
    if(b.modelSha256!==selection.modelSha256||b.uvSha256!==registered.uvSha256||
      ids.size!==selection.faces.length||selection.faces.some(f=>!ids.has(faceKey(f.id))))
      throw bad('旧选区无法与已登记模型原 UV 对应',409);
  }
  if(selection.modelSha256!==registered.sha256||(selection.uvSha256!=null&&selection.uvSha256!==registered.uvSha256)||!digest(registered.uvSha256))
    throw bad('保存选区的原模型或原 UV 已失效，请重新选择',409);
  const payload={modelPath:registered.file,modelSha256:registered.sha256,uvSha256:registered.uvSha256,
    coverage:selection.faces.map(({id,coverage})=>({id,triangles:coverage})),view,mode,resolution,
    ...(seed?{seed}:{}),...(cutEdges.length?{cutEdges}:{}),...(keepEdges.length?{keepEdges}:{}),...(route?{route}:{})};
  if(Buffer.byteLength(JSON.stringify(payload))>limits.MAX_STRING_LENGTH)throw bad('保存选区的裁切参数过大，请分稿',413);
  const out=await createChart(payload,{signal});
  checkRevision();signal?.throwIfAborted();
  const diagnostics=diagnosticSummary(out.diagnostics),edgeChoices=shortList(out.edgeChoices);
  const conflict=out.conflict??(out.error?{message:out.error}:null);
  if(conflict||diagnostics.overlap.count||diagnostics.degenerate.count||diagnostics.flipped.count){
    const {message}=typeof conflict==='string'?{message:conflict}:conflict??{};
    return {summary:{status:'conflict',revision,selectionId,view,mode,error:message??'展开有翻面、重叠或不可绘制的面，请修改视角、折边或选区',
      diagnostics,edgeChoices}};
  }
  const withoutArea=out.withoutArea??[];
  for(const id of withoutArea)if(!selected.delete(faceKey(id)))throw bad('原 UV 范围不一致',409);
  if(out.mode!==mode||!Number.isInteger(out.width)||!Number.isInteger(out.height)||
     Math.min(out.width,out.height)<4||Math.max(out.width,out.height)>resolution||!object(out.frame)||
     !Array.isArray(out.faces)||out.faces.length!==selected.size)
    throw bad('未返回完整的已登记展开稿，工程未修改',502);
  const faces=out.faces.map(row=>{
    const key=faceId(row?.id)?faceKey(row.id):'',coverage=selected.get(key);
    if(!coverage||!sameCoverage(coverage,row.coverage))
      throw bad('展开候选丢失或改变已保存面范围，工程未修改',502);
    selected.delete(key);
    return {...row,coverage};
  });
  // Only an application needs a compatible lower stack. A local chart has no paint side effects.
  const grid=out.coverageGrid;
  if(grid?.width!==32||grid?.height!==32||!Array.isArray(grid.rows)||grid.rows.length!==32||
     grid.rows.some(bits=>!Number.isInteger(bits)||bits<0||bits>0xffffffff))
    throw bad('未收到可信的 32×32 可画区概览，工程未修改',502);
  const mapping={modelSha256:registered.sha256,uvSha256:registered.uvSha256,
    width:out.width,height:out.height,mode:(mode==="bridge"||mode==="boards"||mode==="hull")?"lowDistortion":mode,frame:out.frame,faces,...(out.edges?.length?{edges:out.edges}:{})};
  const candidateFingerprint=hash(['surface-chart/v1',doc.id,geometry,selection,mapping]);
  const chartEdges=mapping.edges??[];
  const lines=chartEdges.filter(e=>['cut','fold','virtual'].includes(e.kind));
  const edges={cuts:lines.filter(e=>e.kind==='cut').length,folds:lines.filter(e=>e.kind==='fold').length,
    virtual:lines.filter(e=>e.kind==='virtual').length,lines:lines.slice(0,128)};
  return {mapping,summary:{status:'preview',revision,selectionId,view,mode,candidateFingerprint,width:out.width,height:out.height,work,
    ...reports(mapping.faces,mode,edgeChoices,diagnostics,grid),previewEdges:edges,...(withoutArea.length?{zeroAreaUv:shortList(withoutArea),warning:'原选区已保留，'+withoutArea.length+' 面原 UV 为零面积，无法接收图案'}:{}),...(out.localProjection?{notice:'按局部选区投影，重叠处共用画面，回贴时再核对原贴图'}:{}),...(out.routeReport?{routeReport:out.routeReport}:{})}};
}

export async function verifySurfaceCreation(doc,request,staged,identity,{signal,checkRevision}={}){
  if(staged.summary.status!=='preview'||staged.summary.candidateFingerprint!==request.candidateFingerprint)
    throw bad('展开候选已变化或存在冲突；请刷新预览，未保存',409);
  const {designId,imageDocumentId}=identity;
  const draft={...staged.mapping,id:designId,name:request.name,version:1,
    selectionId:request.geometry.selectionId,imageDocumentId};
  const {modelSha256,uvSha256}=staged.mapping;
  const verified=await computeSurfaceDesign({modelSha256,uvSha256,surfaceSelections:doc.paint.surfaceSelections.map(s=>s.id===draft.selectionId&&s.uvSha256==null?{...s,uvSha256}:s),
    surfaceDesigns:doc.paint.surfaceDesigns??[],command:{op:'saveSurfaceDesign',baseVersion:0,draft}},'surface-design-project',{signal});
  const saved=verified.surfaceDesigns?.find(record=>record.id===designId);
  if(!saved||saved.version!==1||saved.imageDocumentId!==imageDocumentId||saved.outputs?.length||
     saved.faces.length!==draft.faces.length||saved.selectionId!==draft.selectionId)
    throw bad('Rust 未确认新稿和独立画布，工程未修改',502);
  checkRevision();signal?.throwIfAborted();
  return saved;
}
