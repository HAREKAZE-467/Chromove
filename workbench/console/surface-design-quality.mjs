// SPDX-License-Identifier: GPL-3.0-only
import {computeSurfaceDesign} from './native-compute.mjs';
import {registeredViewportModel} from './viewport.mjs';
const bad=(status,text)=>Object.assign(Error(text),{status});
const SHA=/^[a-f0-9]{64}$/;
const ID=/^[A-Za-z0-9_-]{1,100}$/;
const page=512;
export async function chartQuality(doc,input,{signal,checkRevision}) {
  if(!input||Array.isArray(input)||Object.keys(input).some(k=>!['revision','draftId','offset','target'].includes(k))||
    !Number.isSafeInteger(input.revision)||input.revision<0||typeof input.draftId!=='string'||!ID.test(input.draftId)||
    input.offset!==undefined&&(!Number.isSafeInteger(input.offset)||input.offset<0)||
    input.target!==undefined&&(typeof input.target!=='string'||input.target.length>160||!input.target.trim()))
    throw bad(400,'质量分析需要保存设计稿、准确修订和可选分页');
  checkRevision();
  if(doc.revision!==input.revision)throw bad(409,'工程修订已变化');
  const chart=doc.paint?.surfaceDesigns?.find(d=>d.id===input.draftId);
  if(!chart?.faces.length)throw bad(404,'没有可分析的已保存设计稿');
  const model=await registeredViewportModel(doc,{signal});
  signal?.throwIfAborted();checkRevision();
  if(model.sha256!==chart.modelSha256||!SHA.test(model.uvSha256)||model.uvSha256!==chart.uvSha256)
    throw bad(409,'原模型或 UV 已变化；请先重绑设计稿');
  const faces=input.target===undefined?chart.faces:chart.faces.filter(f=>f.target===input.target);
  const offset=input.offset??0;
  if(offset>=faces.length)throw bad(404,'没有对应贴图组或该页已超出范围');
  const group=faces.slice(offset,offset+page);
  const result=await computeSurfaceDesign({modelPath:model.file,modelSha256:model.sha256,uvSha256:model.uvSha256,
    canvas:[chart.width,chart.height],faces:group.map(({id,designUv,target})=>{
      const size=doc.paint.textureLayout?.[target]?.size??4096;
      return {id,designUv,target,targetSize:[size,size]};
    })},'surface-design-quality',{signal});
  signal?.throwIfAborted();checkRevision();
  if(!Array.isArray(result)||result.length!==group.length||result.some((q,i)=>q?.id?.join(':')!==group[i].id.join(':')))
    throw bad(502,'原生质量图未保留所请求的完整原面');
  return {revision:doc.revision,draftId:chart.id,version:chart.version,total:faces.length,offset,
    next:offset+page<faces.length?offset+page:null,resolutionBasis:'configured-formal-output',
    unknown:['view-occlusion','visible-pixel-after-filtering','shared-write-conflicts'],
    samples:result};
}
