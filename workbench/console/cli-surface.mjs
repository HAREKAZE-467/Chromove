// SPDX-License-Identifier: GPL-3.0-only
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {unpack} from './mesh-glb.mjs';
import {registeredViewportModel} from './viewport.mjs';

const hash=value=>createHash('sha256').update(value).digest('hex');
const index=n=>Number.isSafeInteger(n)&&n>=0;
function check(valid,message,status=422){
  if(!valid)throw Object.assign(Error(message),{status});
}

// Read just the requested triangles, including interleaved/normalized GLB
// attributes. Never expand a full model's vertex buffers to arrays of JS arrays.
function reader({doc,bin},id,dims){
  const a=doc.accessors?.[id],view=doc.bufferViews?.[a?.bufferView];
  const format={5121:[1,'readUInt8'],5123:[2,'readUInt16LE'],5125:[4,'readUInt32LE'],5126:[4,'readFloatLE']}[a?.componentType];
  check(format&&index(id)&&!a.sparse&&index(a.count)&&a.count>0&&view?.buffer===0&&
    (dims===1?a.type==='SCALAR'&&!a.normalized&&a.componentType!==5126:a.type==='VEC2'&&
      (a.componentType===5126?!a.normalized:a.normalized&&a.componentType!==5125)),
    '此 UV 查询需要普通 GLB 顶点属性和三角面索引');
  const [bytes,method]=format,stride=view.byteStride??bytes*dims;
  const base=view.byteOffset??0,offset=a.byteOffset??0;
  check([base,offset,stride,view.byteLength].every(index)&&stride>=bytes*dims&&
    offset+stride*(a.count-1)+bytes*dims<=view.byteLength&&base+view.byteLength<=bin.length,'UV 缓冲区范围无效');
  const divisor=a.normalized?2**(8*bytes)-1:1;
  return {count:a.count,at(i,k=0){
    check(index(i)&&i<a.count,'UV 顶点索引越界');
    const v=bin[method](base+offset+i*stride+bytes*k)/divisor;
    check(Number.isFinite(v),'UV 坐标不是有限数值');
    return v;
  }};
}
async function uv(channel,{node,primitive,offset=0,limit=64},{doc,revision,signal}){
  check((node===undefined||index(node))&&(primitive===undefined||index(primitive))&&index(offset)&&
    index(limit)&&limit>0&&limit<=512,'请使用非负节点、图元和起始面编号，分页长度为 1–512');
  const bound=await registeredViewportModel(doc,{signal});
  const data=await readFile(bound.file,{signal});
  check(hash(data)===bound.sha256,'登记模型已变化，请重新绑定',409);
  const glb=unpack(data),{nodes,meshes,materials}=glb.doc;
  const triangles=[];
  let total=0,found=false;
  for(const [n,item] of nodes.entries()){
    if(node!==undefined&&n!==node)continue;
    for(const [p,part] of (meshes?.[item.mesh]?.primitives??[]).entries()){
      if(primitive!==undefined&&p!==primitive)continue;
      found=true;
      if(part.attributes?.[channel]===undefined)continue;
      check((part.mode??4)===4,'该图元不是三角网格，请指定三角网格图元');
      const tex=reader(glb,part.attributes[channel],2);
      const indices=part.indices===undefined?null:reader(glb,part.indices,1);
      const count=(indices?.count??tex.count)/3;
      check(index(count),'三角面索引数量无效');
      const material=materials?.[part.material]?.name;
      for(let face=Math.max(0,offset-total);face<count&&triangles.length<limit;face++){
        const coords=[0,1,2].map(k=>{
          const i=indices?indices.at(3*face+k):3*face+k;
          return [tex.at(i),tex.at(i,1)];
        });
        triangles.push({id:[n,p,face],material,uv:coords});
      }
      total+=count;
    }
  }
  check(found,'指定的模型节点或图元不存在',404);
  check(total,'指定范围没有 '+channel+'，请检查模型 UV 通道',404);
  return {revision,modelSha256:bound.sha256,channel,offset,total,
    next:offset+triangles.length<total?offset+triangles.length:null,triangles};
}

const draftInfo=({id:designId,name,selectionId,mode,version,imageDocumentId,width,height,outputs})=>
  ({designId,name,selectionId,mode,version,imageDocumentId,width,height,outputs});
const subset=(args,keys)=>Object.fromEntries(keys.filter(k=>args[k]!==undefined).map(k=>[k,args[k]]));
async function pick(save,args,ctx,key){
  const {revision,call}=ctx;
  check((args.polygon===undefined)!==(args.operation===undefined),'请给出 polygon 或 operation 其中一项');
  const view=typeof args.view==='string'?{direction:args.view,aspect:1}:args.view??{direction:'front',aspect:1};
  const operation=args.operation??{op:'polygon',polygon:args.polygon};
  const picked=await call('/surface-design/project-selection',{revision,view,operation,
    ...subset(args,['hiddenNodes','excludeNodes','combine','selectionId'])});
  const {coverage,modelSha256,uvSha256}=picked;
  if(!save)return {revision,modelSha256,uvSha256,view:picked.view,count:coverage.length,
    coverage:coverage.slice(0,64),truncated:coverage.length>64};
  check(coverage.length,'所选屏幕区域没有命中可见表面');
  const selectionId='sel-'+hash(JSON.stringify([ctx.doc.id,key]));
  check(!ctx.doc.paint.surfaceSelections?.some(s=>s.id===selectionId),'同一请求已保存选区，请使用已返回的 selectionId',409);
  const selection={id:selectionId,name:args.name??'Selection',modelSha256,uvSha256,
    faces:coverage.map(({id,triangles})=>({id,coverage:triangles}))};
  const doc=await call('/paint/commands?receipt=surface-selection',{revision,operations:[{op:'saveSurfaceSelection',selection}]});
  return {revision:doc.revision,selectionId,faceCount:coverage.length,receipt:doc.selectionReceipt};
}

export function surfaceDecal(id,args,doc){
  const {image,name='Decal',textureSet=args.slot,x=.5,y=.5,scale=1}=args;
  check(args.slot===undefined||args.textureSet===undefined||args.textureSet===args.slot,'目标贴图组不一致');
  let projector=args.projector;
  check(args.coordinates==null||['workbench','gltf'].includes(args.coordinates),'projection_coordinates');
  if(id==='surface.project'&&args.coordinates==='gltf'){
    projector={...projector};
    for(const k of ['center','normal','up']){
      check(Array.isArray(projector[k])&&projector[k].length===3&&projector[k].every(Number.isFinite),'projection_vector');
      const [x,y,z]=projector[k];
      projector[k]=[x,-z,y];
    }
  }
  check(id!=='surface.project'||projector&&typeof projector==='object','请指定投影参数');
  const patch={name,image,...subset(args,['opacity']),...(id==='surface.project'?
    {projector}:{space:'uv',x,y,scale,...subset(args,['rotation','uvScale'])})};
  const edit={op:'add',kind:'decal',patch};
  return textureSet===undefined||textureSet===doc.source.material?edit:{op:'textureSet',name:textureSet,edit};
}

export async function surfaceAction(id,args,ctx){
  const {revision,requestId,doc,call}=ctx;
  const key=requestId&&('cli-'+hash(requestId));
  switch(id){
    case 'uv.original':return uv('TEXCOORD_0',args,ctx);
    case 'uv.second':return uv('TEXCOORD_1',args,ctx);
    case 'surface.pick':
    case 'surface.select':return pick(id==='surface.select',args,ctx,key);
    case 'surface.list':return {revision,
      selections:(doc.paint.surfaceSelections??[]).map(({id:selectionId,name,faces})=>({selectionId,name,faceCount:faces.length})),
      drafts:(doc.paint.surfaceDesigns??[]).map(draftInfo)};
    case 'surface.preview':
    case 'surface.unwrap':{
      const config={revision,selectionId:args.selectionId,mode:args.mode??'orthographic',
        view:args.view??'front',resolution:args.resolution??4096,...subset(args,['seed','cutEdges','keepEdges','route'])};
      const preview=await call('/surface-design/create-preview',config);
      if(id==='surface.preview')return preview;
      check(preview.candidateFingerprint,preview.warning??'无法建立展开候选，请检查选区和展开方式');
      const out=await call('/surface-design/create-draft',{...config,name:args.name??'Design',
        requestId:key,candidateFingerprint:preview.candidateFingerprint});
      return subset(out,['status','revision','selectionId','designId','imageDocumentId','layerId','width','height','version',
        'view','mode','targets','drawable','protection','diagnostics','warning','replay']);
    }
    case 'surface.draft':
    case 'surface.preflight':
    case 'surface.apply':{
      const draft=doc.paint.surfaceDesigns?.find(d=>d.id===args.designId);
      check(draft,'当前工程找不到指定设计稿',404);
      if(id==='surface.draft')return {revision,...draftInfo(draft)};
      const config={revision,designId:draft.id,baseVersion:args.baseVersion??draft.version};
      if(id==='surface.preflight')return call('/surface-design/preflight',config);
      const result=await call('/surface-design/apply-layer',{...config,requestId:key});
      return {revision:result.document.revision,designId:draft.id,outputs:result.outputs,
        warnings:result.warnings,replay:result.replay};
    }
    case 'surface.place':
    case 'surface.project':{
      return ctx.work({revision,requestId,operations:[surfaceDecal(id,args,doc)]});
    }
    default:throw Object.assign(Error('未知表面命令'),{status:404});
  }
}
