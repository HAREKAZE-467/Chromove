// SPDX-License-Identifier: GPL-3.0-only
import {computeSurfaceDesign} from './native-compute.mjs';
import {regionRequest} from './surface-design-regions.mjs';
import {registeredViewportModel} from './viewport.mjs';
const bad=(status,message)=>Object.assign(Error(message),{status});
const ids=/^[a-zA-Z0-9_-]{1,100}$/;
const sha=/^[a-f0-9]{64}$/;
const views=new Set(['front','rear','right','left','top','bottom','oblique','current']);
export function visibilityRequest(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||
    Object.keys(raw).some(k=>!['revision','draftId','view','options','protectedRects'].includes(k))||
    !Number.isSafeInteger(raw.revision)||raw.revision<0||typeof raw.draftId!=='string'||!ids.test(raw.draftId)||
    !views.has(raw.view))
    throw bad(400,'可见性分析需要当前修订、已保存的表面设计稿和观察视角');
  const {revision,draftId,view,options={},protectedRects=[]}=raw;
  // Reuse C's original-model viewport/pose validation. No client mesh,
  // original UVs or authority to relax a surface protection is accepted.
  regionRequest({revision,options});
  if(view==='current'&&(!options.camera||!options.parts?.length))
    throw bad(400,'当前画面需要登记视口的冻结姿态和相机');
  if(!Array.isArray(protectedRects)||protectedRects.length>32||protectedRects.some(r=>
      !Array.isArray(r)||r.length!==4||r.some(n=>!Number.isFinite(n)||n<0||n>1)||r[2]<=r[0]||r[3]<=r[1]))
    throw bad(400,'可见区人工保留矩形必须位于设计稿内，最多 32 个');
  return {revision,draftId,view,options,protectedRects};
}
function lockedFaces(doc,draft){
  const locked=new Set();
  for(const d of doc.paint.surfaceDesigns??[]){
    const targets=new Set((d.outputs??[]).flatMap(output=>{
      const stack=output.target===doc.source.material?doc.paint.layers:doc.paint.textureSets?.[output.target]?.layers;
      return stack?.some(l=>l.id===output.layerId&&l.locked===true)?[output.target]:[];
    }));
    for(const f of d.faces)if(targets.has(f.target))locked.add(f.target+'\0'+f.id.join(':'));
  }
  // An explicit locked current art document is a writing restriction even
  // before there is an applied output. Read-only visibility still runs.
  const docLocked=doc.paint.imageDocuments?.[draft.imageDocumentId]?.locked===true;
  return face=>docLocked||locked.has(face.target+'\0'+face.id.join(':'));
}
let checking=false;
export async function chartVisibility(doc,input,{signal,checkRevision}){
  checkRevision();
  if(doc.revision!==input.revision)throw bad(409,'工程修订已变化');
  const draft=doc.paint?.surfaceDesigns?.find(d=>d.id===input.draftId);
  if(doc.source?.format!=='glb'||!draft?.faces.length||doc.modeling?.steps?.length)
    throw bad(404,'没有与原 GLB 对应的已保存设计稿可供分析');
  const pieces=draft.faces.reduce((sum,row)=>sum+row.coverage.length,0);
  const seams=(draft.edges??[]).filter(e=>e.kind==='cut'||e.kind==='fold').map(e=>[e.from,e.to]);
  if(seams.length>8192)
    throw bad(413,'本稿超过可见性分析预算，请分稿。不会截断已有覆盖');
  if(checking)throw bad(409,'当前已有可见性分析，请稍后或先取消');
  checking=true;
  try{
    const model=await registeredViewportModel(doc,{signal});
    signal?.throwIfAborted();checkRevision();
    if(model.sha256!==draft.modelSha256||model.uvSha256!==draft.uvSha256||!sha.test(model.uvSha256))
      throw bad(409,'原模型或游戏 UV 已变化，旧稿不能用于画面分析');
    const locked=lockedFaces(doc,draft);
    const faces=draft.faces.map(row=>({id:row.id,designUv:row.designUv,coverage:row.coverage,protectedByProject:locked(row)}));
    const payload={modelPath:model.file,modelSha256:model.sha256,uvSha256:model.uvSha256,revision:doc.revision,
      canvas:[draft.width,draft.height],view:input.view,options:input.options,seams,protectedRects:input.protectedRects,faces};
    if(Buffer.byteLength(JSON.stringify(payload))>20*1024*1024)
      throw bad(413,'选区或姿态数据超出可见性预算，请分稿或隐藏无关部件');
    const result=await computeSurfaceDesign(payload,'surface-design-visibility',{signal});
    signal?.throwIfAborted();checkRevision();
    if(result.revision!==doc.revision||result.modelSha256!==model.sha256||result.uvSha256!==model.uvSha256||
      result.view!==input.view||result.visualOnly!==true||result.writePermission!=='unknown'||result.grid?.width!==48||
      result.grid?.height!==48||!Array.isArray(result.grid.states)||result.grid.states.length!==48*48||
      result.grid.states.some(x=>!Number.isInteger(x)||x<0||x>7)||!Array.isArray(result.viewScores))
      throw bad(502,'可见性回执未通过登记或网格核对');
    return {...result,draftId:draft.id,draftVersion:draft.version};
  }finally{checking=false;}
}
