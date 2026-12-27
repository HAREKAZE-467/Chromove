// SPDX-License-Identifier: GPL-3.0-only
// Read-only material candidate computed against authoritative D1 surface bindings.
// No project edits, imports, API calls to providers, or writes to the original DDS.
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {paintToolsExecutable} from './paint-tools.mjs';
import {sha256File} from './file-fingerprint.mjs';
import {preparePaintGeometry} from './project-model.mjs';
import {gateMaterial,linkedDoc,narrow} from './d42-material-alpha.mjs';
import {addRelief} from './d5-material-relief.mjs';
import {encodeRows} from './public/d5-material-rows.mjs';
import {setImmediate as pause} from 'node:timers/promises';
import {livePaint} from './paint-live.mjs';
import {imageDocumentInput,textureSetDocument} from './paint.mjs';
import {computeSurfaceDesign} from './native-compute.mjs';
import {registeredViewportModel} from './viewport.mjs';
import {surfaceDesignBinding} from './surface-design-service.mjs';
import {registeredTargetUv} from './surface-design-uv-target.mjs';

export {materialGroove,surfaceMaterialIdentity,surfaceMaterialRequest} from './d2-surface-material-input.mjs';
const error=(status,message)=>Object.assign(Error(message),{status});
const rawHash=bytes=>createHash('sha256').update(bytes).digest('hex');

async function native(args,limit,signal){
  const child=spawn(paintToolsExecutable(),args,{signal,timeout:120000,windowsHide:true,stdio:['ignore','pipe','pipe']});
  let total=0,stderr='',overflow=false;
  child.stderr.on('data',b=>{if(stderr.length<4096)stderr+=b.toString('utf8').slice(0,4096-stderr.length);});
  const closed=once(child,'close');
  void closed.catch(()=>{}); // Spawn errors also close the stdout iterator.
  const chunks=[];
  for await(const b of child.stdout){
    total+=b.length;
    if(total>limit){overflow=true;child.kill();break;}
    chunks.push(b);
  }
  const [code,termination]=await closed;
  signal?.throwIfAborted();
  if(overflow||code!==0)throw error(overflow?413:409,overflow?'材质响应超过预算':stderr.trim()||('材质原生计算未完成：'+termination));
  return Buffer.concat(chunks,total);
}
const bindingKey=face=>face.id.join(':');
function sameUvs(a,b){return a.every((p,i)=>p.every((v,j)=>Math.abs(v-b[i][j])<1e-7));}

export async function buildSurfaceMaterialCandidate(doc,checked,{signal,checkRevision,folder,base}){
  const {draft,side,picked,target,recipe,sourceHash}=checked;
  const expected=side*side*4, revision=()=>{signal?.throwIfAborted();checkRevision();};
  revision();
  const stat=await fs.stat(base);
  if(stat.size!==expected)throw error(400,'原材质数据长度与所选贴图尺寸不符');
  if(await sha256File(base,{signal})!==sourceHash)throw error(409,'原材质内容在导出前改变，请重新选择');
  const binding=await surfaceDesignBinding(doc,picked.map(r=>r.id),{includeOwners:true,signal});
  if(binding.modelSha256!==draft.modelSha256||binding.uvSha256!==draft.uvSha256)
    throw error(409,'当前模型或 UV 与设计稿不匹配');
  revision();
  const indices=[...new Set(binding.faces.filter(row=>row.material===target).map(row=>row.materialIndex))];
  if(indices.some(n=>!Number.isSafeInteger(n)||n<0))throw error(409,'贴图组没有确证的原材质索引');
  const registered=await registeredViewportModel(doc,{signal});
  if(registered.sha256!==binding.modelSha256||registered.uvSha256!==binding.uvSha256)
    throw error(409,'材质预检期间原模型或 UV 已改变');
  const sampler=await computeSurfaceDesign({modelPath:registered.file,modelSha256:binding.modelSha256,
    uvSha256:binding.uvSha256,indices},'surface-design-material-sampler',{signal}).catch(e=>{
      signal?.throwIfAborted();throw error(409,e.message);
    });
  if(sampler.verified!==true)throw error(409,'原材质采样器未通过核对');
  revision();
  const selectors=new Map(picked.map(face=>[bindingKey(face),face]));
  let validated=0;
  const receivers=binding.faces.filter(r=>r.material===target&&r.gameUv).map(row=>{
    const face=selectors.get(bindingKey(row));
    if(face){
      if(!row.selected||!sameUvs(row.gameUv,face.gameUv))
        throw error(409,'稿件原 UV 角点与登记不符：'+bindingKey(row));
      validated++;
    }
    return {id:row.id,gameUv:registeredTargetUv(row,target),...(face?{art:{designUv:face.designUv,coverage:face.coverage}}:{})};
  });
  if(validated!==selectors.size)throw error(409,'原材质缺少已选接收面');
  const scoped=textureSetDocument(doc,target);
  if(scoped.paint.uvTransfers?.length)throw error(409,'贴图组使用已有 UV 重映射，无法安全试编材质');
  const geometry=await preparePaintGeometry(scoped,{signal});
  const registration=geometry.source?.cacheRun;
  if(typeof registration!=='string'||!path.isAbsolute(registration))throw error(409,'没有可信的原 UV 保护登记');
  revision();
  const protection=await native(['surface-design-protection',registration,target,String(side)],Math.ceil(side*side/8),signal);
  if(protection.length!==Math.ceil(side*side/8))throw error(409,'原 UV 保护数据不完整');
  let alpha;
  if(checked.alphaKey){
    const isolated=linkedDoc(doc,draft,checked.alphaKey);
    const payload=imageDocumentInput(isolated,{revision:doc.revision,documentId:draft.imageDocumentId,resolution:4096,documentView:true});
    let rgba=await livePaint(payload,{signal});
    const [width,height]=payload.imageViewSize??[4096,4096];
    revision();
    const clip=checked.alphaKey!=='composite'&&linkedDoc(doc,draft,checked.alphaKey,true);
    if(clip){
      const data=imageDocumentInput(clip,{revision:doc.revision,documentId:draft.imageDocumentId,resolution:4096,documentView:true});
      const baseAlpha=await livePaint(data,{signal});
      if(baseAlpha.length!==rgba.length)throw error(409,'剪贴底层尺寸有误');
      rgba=Buffer.from(rgba);
      for(let i=3;i<rgba.length;i+=4){
        if((i&1048575)===3){await pause();revision();}
        rgba[i]=Math.round(rgba[i]*baseAlpha[i]/255);
      }
    }
    alpha={rgba,width,height};
    await narrow(receivers,alpha,revision);
  }
  const cfg=path.join(folder,'config.json'),protectedFile=path.join(folder,'protected.bin');
  await fs.writeFile(protectedFile,protection,{flag:'wx'});
  async function bake(file,source,settings){
    await fs.writeFile(file,JSON.stringify({size:[side,side],canvas:[draft.width,draft.height],recipe:settings,receivers}),{flag:'wx'});
    revision();
    const result=await native(['surface-design-material-bake',file,source,protectedFile],expected+8192,signal);
    revision();
    const nl=result.indexOf(10);
    if(nl<0||nl>8192)throw error(502,'材质工作进程回执无效');
    const report=JSON.parse(result.subarray(0,nl));
    if(report.conflict){
      const {kind,pixel,owners}=report.conflict;
      const message=kind==='protected'?'受保护像素':'原 UV 共同拥有者要求不同结果';
      throw Object.assign(error(409,message+' ('+pixel.join(', ')+')，面 '+owners.map(row=>row.join(':')).join(' / ')),{materialConflict:report.conflict});
    }
    const bytes=result.subarray(nl+1),stats=report.stats;
    if(bytes.length!==expected||!Array.isArray(stats?.dimensions)||stats.dimensions.length!==2||stats.dimensions.some(n=>n!==side)||!Array.isArray(stats?.rgbaChanges)||
      stats.rgbaChanges.length!==4||stats.rgbaChanges[1]!==0||stats.rgbaChanges[3]!==0||
      settings.roughness===undefined&&stats.rgbaChanges[0]!==0||settings.metalness===undefined&&stats.rgbaChanges[2]!==0)
      throw error(502,'未请求通道变化，拒绝输出');
    return {bytes,stats};
  }
  const scalar=recipe.roughness!==undefined||recipe.metalness!==undefined;
  const previous=checked.normal||alpha||checked.transport?await fs.readFile(base):null;
  const {bytes,stats}=scalar?await bake(cfg,base,recipe):{
    bytes:Buffer.from(previous),stats:{dimensions:[side,side],rgbaChanges:[0,0,0,0]}};
  if(alpha&&scalar){
    stats.rgbaChanges=await gateMaterial({...alpha,previous,bytes,
      receivers:receivers.filter(r=>r.art),side,revision});
  }
  if(alpha)stats.alphaKey=checked.alphaKey;
  if(checked.normal){
    // Independent all-black source with a full-scale R probe. This goes
    // through the same native UV and protected-owner checks as scalar edits.
    const zero=path.join(folder,'probe.rgba');
    await fs.writeFile(zero,Buffer.alloc(expected),{flag:'wx'});
    const probe=await bake(path.join(folder,'probe.json'),zero,{
      layout:recipe.layout,roughness:0,opacity:1,pathOnly:!!recipe.groove,groove:recipe.groove});
    const changes=await addRelief({checked,alpha,receivers,mask:probe.bytes,previous,bytes,revision});
    stats.rgbaChanges[1]=changes[1];stats.rgbaChanges[3]=changes[3];stats.normal=true;
  }
  const resultHash=rawHash(bytes);
  const patch=checked.transport==='rows-v1'?await encodeRows(previous,bytes,side,async()=>{await pause();revision();}):null;
  revision();
  if(patch)stats.transport='rows-v1';
  return {bytes:patch??bytes,stats:{...stats,target,sourceHash,resultHash,layout:recipe.layout,revision:doc.revision,draftVersion:draft.version}};
}
