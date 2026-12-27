import {DATA} from './store.mjs';
import {recoverSceneDraft} from './scene-bindings.mjs';
import {forDraft} from './public/d4-base.mjs';
import {prepareTrim,swatch} from './d4-base-ink.mjs';
import {guardedTargets} from './d5-tile-guard.mjs';
import {genuineSeamFace} from './paint.mjs';
// SPDX-License-Identifier: GPL-3.0-only
// Orchestration only: workbench layer compositor and Rust own pixel operations.
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {computeSurfaceDesign} from './native-compute.mjs';
import {registeredViewportModel} from './viewport.mjs';
import {preparePaintGeometry} from './project-model.mjs';
import {livePaint} from './paint-live.mjs';
import {imageExportInput,livePaintInput,paintInput,textureSetDocument,tileBasePreview,previousSurfaceOverlay,commitSurfaceDesignBatch,surfaceSelectionMaskTarget,commitSurfaceSelectionLayerMask,surfaceSelectionScopeTarget,commitSurfaceSelectionScopes,prepareSurfaceCanvasGrowth,commitSurfaceCanvasGrowth,checkSurfaceEditPreflightTargets} from './paint.mjs';
import {paintToolsExecutable} from './paint-tools.mjs';
import {scratch} from './work-storage.mjs';
import {locateProtectedPeriodicOwners,registeredTargetCandidate,registeredTargetUv,unsupportedRegisteredTile} from './surface-design-uv-target.mjs';
import {verifyPeriodicLower} from './surface-design-periodic-lower.mjs';

const faceKey=id=>id.join(':');
export const surfaceApplyId=id=>typeof id==='string'&&/^[-a-zA-Z0-9_]{8,100}$/.test(id)&&!['__proto__','constructor','prototype'].includes(id);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export const surfaceApplySignature=request=>sha(JSON.stringify(request));
const stale=message=>Object.assign(Error(message),{status:409});
const supportedRes=new Set([256,512,4096]);
const supportedChartRes=new Set([...supportedRes,2048]);
export async function surfaceDesignBinding(doc,ids,{includeOwners=false,includeTopology=false,validateSampler=false,signal}={}){
  if(doc.source.format!=='glb')throw Error('表面设计稿需要登记后的 GLB 网格');
  const model=await registeredViewportModel(doc,{signal});
  signal?.throwIfAborted();
  return computeSurfaceDesign({modelPath:model.file,modelSha256:model.sha256,ids,includeOwners,...(includeTopology?{includeTopology}: {}),...(validateSampler?{validateSampler}: {})},'surface-design-binding',{signal});
}

function coords({x0,y0,x1,y1}){return [x0,y0,x1,y1];}
function basePng(frame,resolution,signal,bounds){
  return new Promise((resolve,reject)=>{
    const args=bounds?['surface-design-base-crop',String(resolution),...coords(bounds).map(String)]:['surface-design-base-png',String(resolution)];
    const child=spawn(paintToolsExecutable(),args,
      {signal,windowsHide:true,stdio:['pipe','pipe','pipe']});
    const chunks=[];
    let length=0,error='';
    child.on('error',reject);
    child.stdin.on('error',reject);
    child.stderr.on('data',c=>{if(error.length<2048)error+=c.toString();});
    child.stdout.on('data',c=>{
      length+=c.length;
      if(length>96*1024*1024){child.kill();reject(Error('表面设计底图输出过大'));return;}
      chunks.push(c);
    });
    child.on('close',code=>code===0?resolve(Buffer.concat(chunks)):reject(Error(error.trim()||'无法提取原贴图颜色底图')));
    if(Buffer.isBuffer(frame))child.stdin.end(frame);
    else pipeline(frame,child.stdin,{signal}).catch(reject);
  });
}


// In a mixed atlas the sampler can reject a face solely because another,
// unselected receiver crosses the tile. Only exact primary-tile receivers
// can use the ordinary registered protection. Keep native checks elsewhere.
export async function designDecalBinding(doc,ids,{includeOwners=false,signal}={}){
  const options={includeOwners,validateSampler:true,signal};
  let pending=ids,raw;
  const local=new Set();
  while(pending.length){
    signal?.throwIfAborted();
    try{
      const validated=await surfaceDesignBinding(doc,pending,options);
      if(!raw)return validated;
      if(validated.modelSha256!==raw.modelSha256||validated.uvSha256!==raw.uvSha256)
        throw stale('原模型或 UV 已改变，请重新选择');
      // Use the sampler-validated owners for every unaffected material.
      raw.faces=[...raw.faces.filter(f=>local.has(f.material)),...validated.faces.filter(f=>!local.has(f.material))];
      break;
    }catch(error){
      // Native versions report two different failures for a mixed atlas.
      // The combined failure includes a hard owner limit. Check it against
      // the full registered mesh, even for a draft-only request.
      const combined=/^原贴图「(.+)」需有真实跨界原面，且重复目标不得超过 300000 个接收面。原模型、图层及 UV 保持不变。$/.exec(error.message)?.[1];
      const foreign=/^原贴图「(.+)」面 [0-9]+:[0-9]+:[0-9]+：(?:没有可核实的原始颜色贴图)/.exec(error.message)?.[1];
      const target=foreign??combined??/^原贴图「(.+)」包含跨瓦片所有者；当前稿需选中真实跨界面才能安全回贴，未保存设计稿。$/.exec(error.message)?.[1];
      if(!target||local.has(target)||local.size>=16)throw error;
      if(combined||foreign){
        const full=includeOwners&&raw?raw:await surfaceDesignBinding(doc,ids,{includeOwners:true,signal});
        const owners=full.faces.filter(f=>f.material===target);
        if(foreign){
          const badId=error.message.match(/面 (\d+:\d+:\d+)：/)?.[1];
          if(!owners.some(f=>!f.selected&&f.id.join(':')===badId))throw error;
        }else if(!owners.some(f=>!f.selected&&f.gameUv&&registeredTargetCandidate(f,target).crosses))throw error;
        if(raw&&(full.modelSha256!==raw.modelSha256||full.uvSha256!==raw.uvSha256))throw stale('原模型或 UV 已改变，请重新选择');
        raw??=includeOwners?full:{...full,faces:full.faces.filter(f=>f.selected)};
      }
      raw??=await surfaceDesignBinding(doc,ids,{includeOwners,signal});
      const selected=raw.faces.filter(f=>f.selected&&f.material===target);
      if(!selected.length||selected.some(f=>!f.gameUv||registeredTargetCandidate(f,target).crosses||
         f.repeatUvTile.some(Boolean)))throw error;
      const omit=new Set(selected.map(f=>faceKey(f.id)));
      pending=pending.filter(id=>!omit.has(faceKey(id)));
      local.add(target);
    }
  }
  if(!raw)throw Error('没有可用的表面选区');
  return {...raw,localTiles:local};
}
function registeredProtection(cache,target,resolution,signal){
  if(typeof cache!=='string'||!path.isAbsolute(cache))throw Error('缺少可信的原 UV 登记缓存，无法安全回贴');
  const expected=Math.ceil(resolution*resolution/8);
  return new Promise((resolve,reject)=>{
    // cache is an absolute path created by preparePaintGeometry on the server.
    // No caller-supplied path or default mask may be substituted.
    const child=spawn(paintToolsExecutable(),['surface-design-protection',cache,target,String(resolution)],
      {signal,windowsHide:true,stdio:['ignore','pipe','pipe']});
    const chunks=[];
    let got=0,error='';
    child.on('error',reject);
    child.stderr.on('data',c=>{if(error.length<2048)error+=c.toString();});
    child.stdout.on('data',c=>{
      got+=c.length;
      if(got>expected){child.kill();reject(Error('原 UV 保护位图长度异常'));return;}
      chunks.push(c);
    });
    child.on('close',code=>code===0&&got===expected?resolve(Buffer.concat(chunks))
      :reject(Error(error.trim()||'无法读取同分辨率原 UV 保护位图')));
  });
}

// Native color bake used as a binary coverage renderer: a synthetic black
// reference and opaque white ink ensure shared-owner conflicts are independent of
// existing color. RGB/alpha are both zero outside this opaque-mask coverage.
const SOLID_WHITE_PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGP4DwQACfsD/fteaysAAAAASUVORK5CYII=';
const SOLID_FRAME=[[.25,.25],[.75,.25],[.25,.75]];

function solidBlackFrame(side){
  return Readable.from((function*(){
    const block=Buffer.alloc(256*1024);
    for(let remaining=side*side*15;remaining>0;remaining-=block.length)
      yield remaining>=block.length?block:block.subarray(0,remaining);
  })(),{objectMode:false});
}

export async function applySurfaceSelectionLayerMask(doc,input,{signal,checkRevision,kind}={}){
  const {revision,target,layerId,selectionId}=input??{};
  if(!input||typeof input!=='object'||Array.isArray(input)||
     Object.keys(input).some(key=>!['revision','target','layerId','selectionId'].includes(key))||
     !Number.isSafeInteger(revision)||![target,layerId,selectionId].every(v=>typeof v==='string'&&v.trim()&&v.length<=240))
    throw Error('须指定工程修订、已保存选区、贴图组及现有图层');
  if(doc.revision!==revision)throw stale('工程修订已变化');
  const selection=doc.paint.surfaceSelections?.find(row=>row.id===selectionId);
  if(!selection?.faces?.length)throw stale('请选择工程中已保存的非空表面选区');
  const scoped=surfaceSelectionMaskTarget(doc,target,layerId,kind);
  const binding=await surfaceDesignBinding(doc,selection.faces.map(face=>face.id),{includeOwners:true,validateSampler:true,signal});
  if(binding.modelSha256!==selection.modelSha256||
     (selection.uvSha256&&binding.uvSha256!==selection.uvSha256))throw stale('选区的原模型或 UV 已改变');
  const selected=new Map(selection.faces.map(face=>[faceKey(face.id),face.coverage]));
  const received=binding.faces.filter(face=>face.selected);
  if(received.length!==selected.size||received.some(face=>!selected.has(faceKey(face.id))||!face.gameUv))
    throw stale('选区有失效面或没有原 UV 的面');
  if(received.some(face=>face.material!==target))
    throw stale('选区必须完全属于当前图层的同一贴图组；请缩小或分组选区');
  const side=doc.paint.textureLayout?.[target]?.size??4096;
  if(!supportedRes.has(side))throw Error('该贴图尺寸尚未接入表面选区蒙版');
  if(kind==='decal'&&side!==512&&side!==4096)throw Error('当前支持 512 或 4096 普通 UV 贴花组，不会自动改动贴图尺寸');
  const faces=binding.faces.filter(face=>face.gameUv&&face.material===target).map(face=>{
    const coverage=selected.get(faceKey(face.id));
    return {id:face.owner,gameUv:registeredTargetUv(face,target),
      layers:coverage?[{image:0,designUv:SOLID_FRAME,coverage:{pieces:coverage}}]:[]};
  });
  checkRevision?.();
  const geometry=await preparePaintGeometry(scoped,{signal});
  const [source,protection]=await Promise.all([basePng(solidBlackFrame(side),side,signal),
    registeredProtection(geometry.source.cacheRun,target,side,signal)]);
  signal?.throwIfAborted();
  checkRevision?.();
  const result=await computeSurfaceDesign({basePng:source.toString('base64'),protectedPixels:protection.toString('base64'),
    layers:[{png:SOLID_WHITE_PNG}],faces,workingColorSpace:'srgb',tileMode:'clip',outputMode:'full'},
    'surface-design-bake',{resolution:side,signal});
  if(!result.ok)throw Object.assign(Error(result.message||'共享 UV 冲突'),{status:409,
    surfaceConflict:{...result,selectionId,target}});
  if(!result.overlayPng)throw stale('选区没有可安全写入蒙版的像素');
  checkRevision?.();
  signal?.throwIfAborted();
  return commitSurfaceSelectionLayerMask(doc,{revision,target,layerId,kind,side,data:result.overlayPng},{signal});
}

// Explicit target list; independent authored layers receive independent original
// atlas masks in one transaction. Never subset away an unrequested material.
export async function intersectSurfaceSelectionScopes(doc,input,{signal,checkRevision}={}){
  const {revision,selectionId,targets,eraseSelection}=input??{};
  const erase=eraseSelection!==undefined;
  const validId=v=>typeof v==='string'&&v.trim()&&v.length<=240;
  if(!input||typeof input!=='object'||Array.isArray(input)||
     Object.keys(input).some(key=>!['revision','selectionId','targets','eraseSelection'].includes(key))||
     !Number.isSafeInteger(revision)||(erase?selectionId!==undefined:!validId(selectionId))||!Array.isArray(targets)||(erase&&targets.length!==1)||
     !targets.length||targets.length>4||
     targets.some(t=>!t||typeof t!=='object'||Array.isArray(t)||Object.keys(t).length!==2||
       !validId(t.target)||!validId(t.layerId))||new Set(targets.map(t=>t.target)).size!==targets.length)
    throw Error('须为每个贴图组分别指定一个现有图层（最多四组）');
  if(doc.revision!==revision)throw stale('工程修订已变化');
  const selection=erase?eraseSelection:doc.paint.surfaceSelections?.find(row=>row.id===selectionId);
  if(!Array.isArray(selection?.faces)||!selection.faces.length)throw stale('请选择工程中已保存的非空表面选区');
  if(erase){
    const triple=v=>Array.isArray(v)&&v.length===3;
    if(typeof selection.modelSha256!=='string'||selection.faces.some(f=>
      !triple(f?.id)||!f.id.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=0xffffffff)||
      !Array.isArray(f.coverage)||!f.coverage.length||!f.coverage.every(t=>triple(t)&&t.every(w=>triple(w)&&
        w.every(v=>Number.isFinite(v)&&v>=-1e-5&&v<=1.00001)&&Math.abs(w[0]+w[1]+w[2]-1)<1e-5))))
      throw stale('表面选区无效，请重新选择');
  }
  const plans=targets.map(({target,layerId})=>{
    const {scoped}=surfaceSelectionScopeTarget(doc,target,layerId);
    const side=doc.paint.textureLayout?.[target]?.size??4096;
    if(!supportedRes.has(side))throw stale('当前限制支持原贴图 256、512 或 4096；不自动调整尺寸');
    return {target,layerId,scoped,side};
  });
  const binding=await surfaceDesignBinding(doc,selection.faces.map(face=>face.id),{includeOwners:true,signal});
  if(binding.modelSha256!==selection.modelSha256||
     (selection.uvSha256&&binding.uvSha256!==selection.uvSha256))throw stale('选区的原模型或 UV 已改变');
  const selected=new Map(selection.faces.map(face=>[faceKey(face.id),face.coverage]));
  const received=binding.faces.filter(face=>face.selected);
  const slots=new Set(received.map(face=>face.material));
  if(received.length!==selected.size||received.some(face=>!selected.has(faceKey(face.id))||!face.gameUv)||
     (!erase&&plans.length!==slots.size)||plans.some(({target})=>!slots.has(target)))
    throw stale('选区含失效面，或其贴图组与目标图层组不完全一致');
  const rasters=[];
  for(const {target,layerId,scoped,side} of plans){
    checkRevision?.();
    // Refuse unknown owner/alias maps instead of approximating a mapped face.
    const faces=binding.faces.filter(face=>face.gameUv&&face.material===target).map(face=>{
      const coverage=selected.get(faceKey(face.id));
      return {id:face.owner,gameUv:registeredTargetUv(face,target),
        layers:coverage?[{image:0,designUv:SOLID_FRAME,coverage:{pieces:coverage}}]:[]};
    });
    const geometry=await preparePaintGeometry(scoped,{signal});
    const [source,protection]=await Promise.all([basePng(solidBlackFrame(side),side,signal),
      registeredProtection(geometry.source.cacheRun,target,side,signal)]);
    const result=await computeSurfaceDesign({basePng:source.toString('base64'),protectedPixels:protection.toString('base64'),
      layers:[{png:SOLID_WHITE_PNG}],faces:erase?faces.filter(f=>f.layers.length):faces,workingColorSpace:'srgb',tileMode:'clip',outputMode:'full'},
      'surface-design-bake',{resolution:side,signal});
    if(!result.ok)throw Object.assign(Error(result.message||'共享 UV 冲突'),{status:409,
      surfaceConflict:{...result,selectionId,target}});
    if(!result.overlayPng||result.targetWidth!==side||result.targetHeight!==side)
      throw stale('选区没有可安全写入的同尺寸限制：'+target);
    rasters.push({target,layerId,side,data:result.overlayPng});
    signal?.throwIfAborted();
  }
  checkRevision?.();
  return commitSurfaceSelectionScopes(doc,{revision,rasters,erase},{signal});
}

function nativeLowerRegion(config,bounds,signal){
  return new Promise((resolve,reject)=>{
    const child=spawn(paintToolsExecutable(),['surface-design-base-region'],
      {signal,timeout:120000,windowsHide:true,stdio:['pipe','pipe','pipe']});
    const chunks=[];
    let length=0,error='';
    child.on('error',reject);
    child.stdin.on('error',reject);
    child.stderr.on('data',c=>{if(error.length<2048)error+=c.toString();});
    child.stdout.on('data',c=>{
      length+=c.length;
      if(length>96*1024*1024){child.kill();reject(Error('局部原 UV 底图输出过大'));return;}
      chunks.push(c);
    });
    child.on('close',(code,killSignal)=>{
      if(code!==0){reject(Error(error.trim()||(killSignal?'局部原 UV 底图未在期限内完成':'局部原 UV 底图计算失败')));return;}
      const result=Buffer.concat(chunks);
      if(result[0]===1&&result.length===1){resolve(null);return;}
      if(result[0]!==0||result.length<9){reject(Error('局部原 UV 底图响应无效'));return;}
      resolve(result.subarray(1));
    });
    child.stdin.end(JSON.stringify({config,bounds:coords(bounds),...(bounds.exactFull?{exactFull:true}:{})}));
  });
}

async function lowerTexture(doc,drafts,target,resolution,signal,bounds,periodic){
  await using base=await tileBasePreview(doc,{textureSet:target,revision:doc.revision});
  const scoped=base?.view??textureSetDocument(doc,target);
  const omitted=new Set(drafts.flatMap(draft=>(draft.outputs??[]).filter(o=>o.target===target).map(o=>o.layerId)));
  const view=omitted.size?{...scoped,paint:{...scoped.paint,layers:scoped.paint.layers.filter(layer=>!omitted.has(layer.id))}}:scoped;
  const formal2k=resolution===2048;
  if(formal2k&&periodic)throw unsupportedRegisteredTile(periodic.example,target,
    '2K 的跨瓦片正式预览尚未建立等价回读路径；此组合未写入。');
  // This is an internal, revision-scoped formal composition, not a 2K
  // interactive/preview API. All source layers are read at their master data.
  const input=formal2k?{...paintInput(view,undefined,true),liveResolution:2048,liveFormat:'pbr8',formalSurfaceD2:true}:
    livePaintInput(view,{revision:doc.revision,resolution,format:'pbr8'});
  if(periodic){
    // No contextual geometry-aware graphics may be composited by the old
    // renderer within a newly periodic D3 target. Fail, never silently clip.
    if(base?.assets||!verifyPeriodicLower(doc,view,input))
      throw unsupportedRegisteredTile(periodic.example,target,
        '跨瓦片回贴暂只支持平面底色及普通 UV 静态贴图；该材质下层有不兼容的图层、贴图块或原 UV 变换。');
  }
  if(base)Object.assign(input.assets,base.assets);
  const model=await preparePaintGeometry(view,{signal});
  const config={...input,source:model.source,surfaceSources:model.surfaceSources};
  const frame=()=>livePaint(config,{signal});
  let fallback=bounds?'contextual-stack':'unavailable-or-broad';
  if(bounds){
    const png=await nativeLowerRegion(config,bounds,signal);
    if(png){
      let verifiedAgainstFullLower=false;
      if(process.env.ARACHNE_VERIFY_SURFACE_LOWER_ROI==='1'){
        const oracle=formal2k?await nativeLowerRegion(config,{...bounds,exactFull:true},signal):
          await basePng(await frame(),resolution,signal,bounds);
        if(!oracle.equals(png))throw Error('原 UV 局部底图与全量裁剪结果不等价');
        verifiedAgainstFullLower=true;
      }
      const protection=await registeredProtection(model.source.cacheRun,target,resolution,signal);
      return {png,protection,baseRegion:{targetSide:resolution,bounds},verifiedAgainstFullLower,
        lowerRows:bounds.y1-bounds.y0,lowerCrop:[bounds.x1-bounds.x0,bounds.y1-bounds.y0]};
    }
  }
  let protection;
  if(periodic){
    const registered=await registeredViewportModel(doc,{signal});
    if(registered.sha256!==periodic.modelSha256||registered.uvSha256!==periodic.uvSha256)
      throw stale('原模型或原 UV 已变化，跨瓦片保护未建立');
    const cacheRun=model.source.cacheRun;
    if(typeof cacheRun!=='string'||!path.isAbsolute(cacheRun))
      throw unsupportedRegisteredTile(periodic.example,target,'没有可核实的原 UV 保护缓存。');
    const domain=await computeSurfaceDesign({
      modelPath:registered.file,modelSha256:registered.sha256,uvSha256:registered.uvSha256,
      cacheRun,target,resolution,compositor:periodic.faces,requireCompositorOnBake:true,
    },'surface-design-periodic-domain',{resolution,signal});
    if(!domain.ok)throw unsupportedRegisteredTile(periodic.example,target,domain.message);
    const size=Math.ceil(resolution*resolution/8);
    if(domain.modelSha256!==periodic.modelSha256||domain.uvSha256!==periodic.uvSha256||
       domain.target!==target||domain.resolution!==resolution||
       domain.tileMode!=='repeat'||domain.ownerCount!==periodic.count||
       !Number.isSafeInteger(domain.crossingOwners)||domain.crossingOwners!==periodic.crossingOwners||
       typeof domain.protectedPixels!=='string'||domain.protectedPixels.length!==Math.ceil(size/3)*4)
      throw Error('原模型跨瓦片保护的贴图组、分辨率或原面未通过校验');
    protection=Buffer.from(domain.protectedPixels,'base64');
    if(protection.length!==size)throw Error('跨瓦片保护缓存位图尺寸无效');
  }
  const lower=formal2k?nativeLowerRegion(config,{x0:0,y0:0,x1:resolution,y1:resolution,exactFull:true},signal):
    frame().then(data=>basePng(data,resolution,signal));
  const [png,mask]=await Promise.all([lower,
    protection??registeredProtection(model.source.cacheRun,target,resolution,signal)]);
  if(!png)throw Error('正式同分辨率底图未生成，未回贴');
  return {png,protection:mask,lowerRows:resolution,fallback:periodic?'registered-repeat-full-target':fallback};
}

// Request order is bottom → top. Keep the single draft wire shape and
// receipt for older desktop builds, and reject ambiguity before deduplication.
export function surfaceApplyRequest(input){
  if(!input||!Number.isSafeInteger(input.revision)||input.revision<0)throw Error('工程修订编号无效');
  const batch=Object.hasOwn(input,'drafts');
  if(batch&&['designId','baseVersion','candidateFingerprint'].some(key=>Object.hasOwn(input,key)))
    throw Error('请指定单稿或多稿其中一种模式');
  const drafts=batch?input.drafts:[{designId:input.designId,baseVersion:input.baseVersion,candidateFingerprint:input.candidateFingerprint}];
  if(!Array.isArray(drafts)||drafts.length<(batch?2:1)||drafts.length>8||
     drafts.some(d=>!d||typeof d.designId!=='string'||!/^[-a-zA-Z0-9_]{1,100}$/.test(d.designId)||
       !Number.isSafeInteger(d.baseVersion)||d.baseVersion<1||d.baseVersion>0xffffffff||
       d.candidateFingerprint!=null&&(typeof d.candidateFingerprint!=='string'||!/^[a-f0-9]{64}$/.test(d.candidateFingerprint)))||
     new Set(drafts.map(d=>d.designId)).size!==drafts.length)throw Error('表面设计稿编号、版本或层序无效');
  return {revision:input.revision,batch,drafts:drafts.map(({designId,baseVersion,candidateFingerprint})=>
    ({designId,baseVersion,...(candidateFingerprint!=null?{candidateFingerprint}:{})}))};
}
export function surfaceCanvasGrowthRequest(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||
     Object.keys(input).some(key=>!['revision','designId','baseVersion','width','height','anchor','copyShared','requestId'].includes(key))||
     ![input.width,input.height].every(n=>Number.isSafeInteger(n)&&n>=1&&n<=4096)||
     !Number.isSafeInteger(input.anchor)||input.anchor<0||input.anchor>8||
     input.copyShared!==undefined&&typeof input.copyShared!=='boolean')
    throw Error('请提供稿件、新的画布宽高和 0–8 保留位置，不能提供映射或受影响贴图');
  return {...surfaceApplyRequest(input),kind:'surface-canvas-growth',width:input.width,height:input.height,
    anchor:input.anchor,copyShared:input.copyShared===true};
}
export async function growSurfaceDesignCanvas(doc,input,{signal,checkRevision,receipt}={}){
  const request=surfaceCanvasGrowthRequest(input);
  const {revision,drafts:[{designId,baseVersion}],width,height}=request;
  if(doc.revision!==revision)throw stale('工程修订已变化');
  const previous=doc.paint.surfaceDesigns?.find(d=>d.id===designId);
  if(!previous?.imageDocumentId||previous.version!==baseVersion||baseVersion===0xffffffff)
    throw stale('请重开正确版本且已关联画布的稿件');
  const registered=await registeredViewportModel(doc,{signal});
  if(registered.sha256!==previous.modelSha256||registered.uvSha256!==previous.uvSha256)
    throw stale('原模型或游戏 UV 已变化，未扩大画布');
  checkRevision?.();signal?.throwIfAborted();
  // Old output images clamp filtered samples at their outer pixel centers.
  // Losing that clamp after padding would change applied color without any
  // artwork edit. Only accept existing receiver polygons strictly inside
  // the old sampler domain until per-receiver sampler windows are persisted.
  for(const face of previous.faces)for(const triangle of face.coverage)for(const weights of triangle){
    for(const [axis,size] of [[0,previous.width],[1,previous.height]]){
      const pixel=size*weights.reduce((sum,w,i)=>sum+w*face.designUv[i][axis],0);
      if(pixel<.5-1e-7||pixel>size-.5+1e-7)
        throw stale('旧接收范围触到画布采样边缘，扩大可能改变现有像素，未修改稿件');
    }
  }
  const growth=prepareSurfaceCanvasGrowth(doc,previous,request);
  const [left,top]=growth.offset;
  // Use the exact source-pixel offsets returned by the Rust frame operation,
  // not the preview transform. The original orthographic/fold/curved basis,
  // receiver order/coverage and each original game-UV corner stay untouched.
  const remap=([u,v])=>[(u*previous.width+left)/width,(v*previous.height+top)/height];
  const draft={...previous,width,height,version:baseVersion+1,imageDocumentId:growth.imageDocumentId,
    faces:previous.faces.map(face=>({...face,designUv:face.designUv.map(remap)})),
    ...(previous.edges?{edges:previous.edges.map(edge=>({...edge,from:remap(edge.from),to:remap(edge.to)}))}:{})};
  const collections=await computeSurfaceDesign({modelSha256:registered.sha256,uvSha256:registered.uvSha256,
    surfaceSelections:doc.paint.surfaceSelections??[],surfaceDesigns:doc.paint.surfaceDesigns,
    command:{op:'rebindSurfaceDesign',baseVersion,draft}},'surface-design-project',{signal});
  const replacement=collections.surfaceDesigns?.find(item=>item.id===designId);
  if(!replacement||replacement.version!==baseVersion+1||replacement.imageDocumentId!==growth.imageDocumentId)
    throw Error('Rust 未验证扩大后的稿件');
  checkRevision?.();signal?.throwIfAborted();
  const document=commitSurfaceCanvasGrowth(doc,revision,replacement,growth,receipt);
  return {document,outputs:replacement.outputs??[],canvasGrowth:{width,height,offset:growth.offset,
    imageDocumentId:growth.imageDocumentId,copied:growth.copied}};
}
export function surfaceTeardownRequest(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||
     Object.keys(input).some(key=>!['revision','designId','baseVersion','requestId'].includes(key)))
    throw Error('彻底删除只允许提供已应用稿件编号和版本，不接受贴图目标或路径');
  return {...surfaceApplyRequest(input),kind:'applied-teardown'};
}
export async function teardownAppliedSurfaceDesign(doc,input,{signal,checkRevision,receipt}={}){
  const {revision,drafts:[{designId,baseVersion}]}=surfaceTeardownRequest(input);
  if(doc.revision!==revision)throw stale('工程修订已变化');
  const previous=doc.paint.surfaceDesigns?.find(item=>item.id===designId);
  if(previous?.version!==baseVersion||!previous.outputs?.length)throw stale('请重开已应用稿件的正确版本');
  const registered=await registeredViewportModel(doc,{signal});
  if(registered.sha256!==previous.modelSha256||registered.uvSha256!==previous.uvSha256)
    throw stale('原模型或游戏 UV 已变化，请先重新登记稿件');
  checkRevision?.();signal?.throwIfAborted();
  // Existing Rust deletion requires a draft with no applied outputs. Validate
  // just the candidate where the exact prior owned layers are staged to clear;
  // do not publish an intermediate draft or remove any canvas/source data.
  const staged=doc.paint.surfaceDesigns.map(d=>d.id===designId?{...d,outputs:[]}:d);
  const collections=await computeSurfaceDesign({modelSha256:registered.sha256,uvSha256:registered.uvSha256,
    surfaceSelections:doc.paint.surfaceSelections??[],surfaceDesigns:staged,
    command:{op:'deleteSurfaceDesign',id:designId,baseVersion}},'surface-design-project',{signal});
  if(!Array.isArray(collections.surfaceDesigns)||collections.surfaceDesigns.length!==staged.length-1||
     collections.surfaceDesigns.some(row=>row.id===designId))
    throw Error('Rust 未验证彻底删除稿件');
  checkRevision?.();signal?.throwIfAborted();
  const result=await commitSurfaceDesignBatch(doc,{revision,signal,receipt,teardown:designId,drafts:[
    {designId,baseVersion,overlays:previous.outputs.map(({target})=>({target,png:null}))},
  ]});
  return {document:result.document,outputs:result.drafts[0].outputs};
}
export function surfaceShrinkRequest(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||
     Object.keys(input).some(key=>!['revision','designId','baseVersion','selectionId','requestId'].includes(key))||
     typeof input.selectionId!=='string'||!/^[-a-zA-Z0-9_]{1,100}$/.test(input.selectionId))
    throw Error('只允许提供已保存选区编号，不能提交自定义原面或 UV');
  const apply=surfaceApplyRequest(input);
  return {...apply,kind:'applied-shrink',selectionId:input.selectionId};
}
const shape=draft=>draft.faces.map(({id,coverage})=>({id,triangles:coverage}));
async function stageAppliedShrink(doc,{revision,drafts,selectionId},{signal,checkRevision}){
  if(doc.revision!==revision)throw stale('工程修订已变化');
  const [{designId,baseVersion}]=drafts;
  const previous=doc.paint.surfaceDesigns?.find(item=>item.id===designId);
  const selection=doc.paint.surfaceSelections?.find(item=>item.id===selectionId);
  if(!previous?.imageDocumentId||!previous.outputs?.length||previous.version!==baseVersion||baseVersion===0xffffffff)
    throw stale('只有正确版本的已回贴稿件能缩小绑定范围');
  if(!selection?.faces?.length)throw stale('请提供现有命名选区');
  const registered=await registeredViewportModel(doc,{signal});
  checkRevision?.();signal?.throwIfAborted();
  for(const record of [previous,selection])
    if(registered.sha256!==record.modelSha256||registered.uvSha256!==record.uvSha256)
      throw stale('原模型或游戏 UV 已变化，请先重新登记稿件和选区');
  const oldById=new Map(previous.faces.map(face=>[faceKey(face.id),face]));
  const selectionSubset=selection.faces.filter(face=>oldById.has(faceKey(face.id)));
  const previousShape=shape(previous),nextShape=shape({faces:selectionSubset});
  if(Buffer.byteLength(JSON.stringify([previousShape,nextShape]))>20*1024*1024)
    throw Error('当前缩小范围过大，请拆分设计稿');
  if(!nextShape.length)throw stale('新选区与已有覆盖没有交集，未修改稿件');
  const coverage=async mode=>{
    const result=await computeSurfaceDesign({op:'combine',mode,previous:previousShape,next:nextShape},
      'surface-design-geometry',{signal});
    if(!Array.isArray(result.coverage))throw Error(result.error||'无法比较覆盖范围');
    return result.coverage;
  };
  // Subtraction identifies exact affected faces. On unaffected ones preserve
  // the original triangulation as well as original UV and artwork coordinates.
  const removed=new Set((await coverage('subtract')).map(row=>faceKey(row.id)));
  if(!removed.size)throw stale('新选区未缩小原稿范围');
  const kept=new Map((await coverage('intersect')).map(row=>[faceKey(row.id),row.triangles]));
  if(!kept.size)throw stale('不能缩至空稿；原稿和贴图没有改变');
  if([...kept.keys()].some(key=>!oldById.has(key)))throw Error('缩小结果包含无效原面');
  const faces=previous.faces.flatMap(face=>{
    const key=faceKey(face.id);
    return kept.has(key)?[removed.has(key)?{...face,coverage:kept.get(key)}:face]:[];
  });
  const command={op:'rebindSurfaceDesign',baseVersion,draft:{...previous,version:baseVersion+1,faces}};
  checkRevision?.();signal?.throwIfAborted();
  const collections=await computeSurfaceDesign({modelSha256:registered.sha256,uvSha256:registered.uvSha256,
    surfaceSelections:doc.paint.surfaceSelections,surfaceDesigns:doc.paint.surfaceDesigns,command},
    'surface-design-project',{signal});
  const replacement=collections.surfaceDesigns?.find(item=>item.id===designId);
  if(!replacement||replacement.version!==baseVersion+1)throw Error('Rust 未验证缩小后的稿件');
  return replacement;
}
export function surfaceEquivalentRebindRequest(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||
     Object.keys(input).some(key=>!['revision','designId','baseVersion','requestId'].includes(key)))
    throw Error('重新核对只接受稿件编号、版本和项目修订，不能提交自定义面或 UV');
  return {...surfaceApplyRequest(input),kind:'same-game-uv-rebind'};
}

export async function inspectStaleSurfaceDraft(doc,input,{signal,checkRevision}={}){
  const {revision,drafts:[{designId,baseVersion}]}=surfaceEquivalentRebindRequest(input);
  if(doc.revision!==revision)throw stale('工程修订已变化');
  const previous=doc.paint.surfaceDesigns?.find(d=>d.id===designId);
  if(!previous||previous.version!==baseVersion||baseVersion===0xffffffff)throw stale('请重开正确版本的旧稿');
  
  const registered=await registeredViewportModel(doc,{signal});
  checkRevision?.();signal?.throwIfAborted();
  const sameUv=registered.uvSha256===previous.uvSha256;
  const report={designId,baseVersion,revision,
    oldModelSha256:previous.modelSha256,modelSha256:registered.sha256,
    sameUv,canRebind:false,faceCount:previous.faces.length,compatibleCount:0,
    faces:previous.faces.slice(0,50).map(({id,target})=>({id,target,status:'unconfirmed'})),
    moreFaces:Math.max(0,previous.faces.length-50)};
  if(!sameUv){
    const recovered=await recoverSceneDraft(DATA,previous,registered,signal).catch(e=>{signal?.throwIfAborted();return null;});
    checkRevision?.();signal?.throwIfAborted();
    if(!recovered)return {report:{...report,reason:'uv-changed'},registered,previous};
    return {report:{...report,compatibleCount:previous.faces.length,canRebind:true,reason:'same-scene-receivers',
      recoveredIds:recovered.faces.map(f=>f.id),faces:recovered.faces.slice(0,50).map(({id,target})=>({id,target,status:'same'}))},registered,previous,recovered};
  }
  if(registered.sha256===previous.modelSha256)return {report:{...report,reason:'already-current'},registered,previous};
  // Worker resolves original real identities from the server-owned registered
  // GLB. Fail closed; do not try to infer correspondence from names/nearest faces.
  let bound;
  try{bound=await surfaceDesignBinding(doc,previous.faces.map(face=>face.id),{signal});}
  catch(error){
    if(signal?.aborted)throw error;
    return {report:{...report,reason:'identity-unavailable'},registered,previous};
  }
  signal?.throwIfAborted();checkRevision?.();
  if(bound.modelSha256!==registered.sha256||bound.uvSha256!==registered.uvSha256)
    throw stale('登记模型已变化，请重新核对');
  const owners=new Map(bound.faces.filter(f=>f.selected).map(f=>[faceKey(f.id),f]));
  const matched=previous.faces.map(f=>{
    const owner=owners.get(faceKey(f.id));
    const safe=owner?.material===f.target&&owner.gameUv?.every((corner,i)=>
      corner.every((v,j)=>Math.fround(v)===Math.fround(f.gameUv[i][j])));
    return {target:f.target,id:f.id,status:safe?'same':'unconfirmed'};
  });
  const compatibleCount=matched.filter(f=>f.status==='same').length;
  const canRebind=compatibleCount===previous.faces.length&&owners.size===previous.faces.length;
  return {report:{...report,compatibleCount,canRebind,
    reason:canRebind?'same-original-receivers':'receiver-corners-differ',
    faces:matched.filter(f=>f.status!=='same').concat(matched.filter(f=>f.status==='same')).slice(0,50)},
    registered,previous};
}

export async function stageEquivalentSurfaceRebind(doc,input,options={}){
  const {report,registered,previous,recovered}=await inspectStaleSurfaceDraft(doc,input,options);
  if(!report.canRebind)throw stale('当前原 UV 或接收面不能安全对应，已保留旧稿；请重新选区另开稿');
  if(recovered){
    const draft={...recovered,version:1};
    const {outputs,imageDocumentId,...geometry}=draft;
    const check=await computeSurfaceDesign({modelSha256:registered.sha256,uvSha256:registered.uvSha256,
      surfaceSelections:[],surfaceDesigns:[],command:{op:'saveSurfaceDesign',baseVersion:0,draft:geometry}},
      'surface-design-project',{signal:options.signal});
    options.checkRevision?.();options.signal?.throwIfAborted();
    if(check.surfaceDesigns?.[0]?.faces.length!==draft.faces.length)throw stale('接收面复核失败');
    return {...recovered,version:previous.version+1};
  }
  const {selectionId,...rest}=previous;
  const draft={...rest,version:previous.version+1,modelSha256:registered.sha256};
  const collections=await computeSurfaceDesign({modelSha256:registered.sha256,uvSha256:registered.uvSha256,
    surfaceSelections:doc.paint.surfaceSelections??[],surfaceDesigns:doc.paint.surfaceDesigns??[],
    command:{op:'rebindSurfaceDesign',baseVersion:previous.version,draft}},'surface-design-project',{signal:options.signal});
  options.signal?.throwIfAborted();options.checkRevision?.();
  const replacement=collections.surfaceDesigns?.find(d=>d.id===draft.id);
  if(!replacement||replacement.version!==draft.version)throw Error('Rust 未验证原 UV 重新绑定');
  return replacement;
}
export function surfaceExpansionRequest(input){
  return {...surfaceShrinkRequest(input),kind:'orthographic-expand'};
}

export async function stageSurfaceExpansion(doc,input,{signal,checkRevision}={}){
  const {revision,drafts,selectionId}=surfaceExpansionRequest(input);
  if(doc.revision!==revision)throw stale('工程修订已变化');
  const [{designId,baseVersion}]=drafts;
  const previous=doc.paint.surfaceDesigns?.find(item=>item.id===designId);
  const selection=doc.paint.surfaceSelections?.find(item=>item.id===selectionId);
  if(!previous||previous.version!==baseVersion||baseVersion===0xffffffff)
    throw stale('请重开正确版本的表面设计稿');
  if(previous.mode==='orthographic'?!previous.frame:!['fold','curved'].includes(previous.mode))
    throw Error('仅可扩充已保存基准的正交、折面或局部曲面。当前重排稿需要重新设定基准');
  if(!selection?.faces?.length||selection.modelSha256!==previous.modelSha256||
     selection.uvSha256!==previous.uvSha256)throw stale('新增选区缺少匹配原模型/UV 的已保存绑定');
  if(doc.modeling?.steps?.length)
    throw stale('项目含临时建模姿态，不能把活动视口姿态当作已登记正交稿扩大');
  checkRevision?.();signal?.throwIfAborted();
  const registered=await registeredViewportModel(doc,{signal});
  if(registered.sha256!==previous.modelSha256||registered.uvSha256!==previous.uvSha256)
    throw stale('原模型或游戏 UV 已改变，未扩充');
  const payload={modelPath:registered.file,modelSha256:registered.sha256,uvSha256:registered.uvSha256,
    mode:previous.mode,frame:previous.frame,width:previous.width,height:previous.height,previous:previous.faces,
    addition:selection.faces.map(({id,coverage})=>({id,triangles:coverage})),allowGrowth:Boolean(previous.imageDocumentId)};
  if(Buffer.byteLength(JSON.stringify(payload))>20*1024*1024)
    throw Object.assign(Error('新增选区超出旧画布安全验证上限，请分稿'),{status:413});
  const out=await computeSurfaceDesign(payload,'surface-design-expand',{signal});
  if(!Array.isArray(out.faces)||out.faces.length<previous.faces.length)
    throw Error('未获得 Rust 验证的扩大绑定，原稿没有改动');
  checkRevision?.();signal?.throwIfAborted();
  if(out.newEdges!==undefined&&(!Array.isArray(out.newEdges)||out.newEdges.some(e=>e?.kind!=='fold')))
    throw Error('扩充时未收到可信的真实折边');
  let growth, oldEdges=previous.edges??[];
  if(out.growth){
    const {width,height,offset,anchor}=out.growth;
    if(![width,height,anchor].every(Number.isSafeInteger)||!Array.isArray(offset)||offset.length!==2||
      !offset.every(Number.isSafeInteger)||width<previous.width||height<previous.height||anchor<0||anchor>8||
      Math.max(width,height)>4096)
      throw Error('未收到可信的扩展画幅与像素偏移');
    growth=prepareSurfaceCanvasGrowth(doc,previous,{width,height,anchor,copyShared:false});
    if(growth.offset.some((n,i)=>n!==offset[i]))throw Error('画布扩展偏移核对失败；原稿保留');
    const remap=([u,v])=>[(u*previous.width+offset[0])/width,(v*previous.height+offset[1])/height];
    oldEdges=oldEdges.map(edge=>({...edge,from:remap(edge.from),to:remap(edge.to)}));
  }
  const edges=[...oldEdges,...(out.newEdges??[])];
  const result={...previous,version:baseVersion+1,faces:out.faces,
    ...(growth?{width:out.growth.width,height:out.growth.height,imageDocumentId:growth.imageDocumentId}:{}),
    ...(edges.length?{edges}:{})};
  const verified=await computeSurfaceDesign({modelSha256:registered.sha256,uvSha256:registered.uvSha256,
    surfaceSelections:doc.paint.surfaceSelections??[],surfaceDesigns:doc.paint.surfaceDesigns??[],
    command:{op:'rebindSurfaceDesign',baseVersion,draft:result}},'surface-design-project',{signal});
  const replacement=verified.surfaceDesigns?.find(item=>item.id===designId);
  if(!replacement||replacement.version!==baseVersion+1)throw Error('Rust 未验证扩充的稿件');
  return {replacement,addedFaces:out.addedFaces,addedPieces:out.addedPieces,residualPixels:out.residualPixels,
    ...(growth?{growth,canvasGrowth:out.growth}:{})};
}
export async function growExpandedSurfaceDesign(doc,input,options={}){
  const {replacement,growth,canvasGrowth}=await stageSurfaceExpansion(doc,input,options);
  if(!growth)throw stale('预览不需要新增画幅，请使用一般扩充绑定');
  options.signal?.throwIfAborted();options.checkRevision();
  const document=commitSurfaceCanvasGrowth(doc,input.revision,replacement,growth,options.receipt);
  return {document,outputs:replacement.outputs??[],canvasGrowth};
}

export async function expandAppliedSurfaceDesign(doc,input,options={}){
  const [{designId}]=surfaceExpansionRequest(input).drafts;
  const previous=doc.paint.surfaceDesigns?.find(item=>item.id===designId);
  if(!previous?.outputs?.length)throw Error('未回贴的稿件请选择只保存绑定，不会自动回贴');
  const {replacement,growth}=await stageSurfaceExpansion(doc,input,options);
  if(growth)throw stale('此范围还扩展画幅，请先保存画布与绑定，后明确回贴');
  return applySurfaceDesign(doc,input,{...options,replacement});
}

export async function shrinkAppliedSurfaceDesign(doc,input,options={}){
  const requested=surfaceShrinkRequest(input);
  const replacement=await stageAppliedShrink(doc,requested,options);
  return applySurfaceDesign(doc,input,{...options,replacement});
}
export async function preflightSurfaceEdit(doc,input,options={}){
  if(!input||typeof input!=='object'||Array.isArray(input)||
     Object.keys(input).some(key=>!['revision','designId','baseVersion','candidateFingerprint','includeImage'].includes(key))||
     input.includeImage!==undefined&&typeof input.includeImage!=='boolean'||
     input.candidateFingerprint!==undefined&&(typeof input.candidateFingerprint!=='string'||!/^[a-f0-9]{64}$/.test(input.candidateFingerprint)))
    throw Error('只读预检须使用当前修订、单份已保存稿件及其版本；不能提交原 UV、修改或请求编号');
  return applySurfaceDesign(doc,input,{...options,preflight:{includeImage:input.includeImage===true}});
}

function checkedPixelMetrics(metrics,side){
  const check=field=>{
    if(!field||!Number.isSafeInteger(field.pixels)||field.pixels<0||field.pixels>side*side)
      throw Error('Rust 未返回准确的受影响像素数');
    if(field.pixels===0){
      if(field.bounds!==null)throw Error('无变化的像素范围无效');
    }else{
      const b=field.bounds;
      if(!b||coords(b).some(n=>!Number.isSafeInteger(n)||n<0||n>side)||
         b.x0>=b.x1||b.y0>=b.y1||field.pixels>(b.x1-b.x0)*(b.y1-b.y0))
        throw Error('Rust 返回的实际像素边界无效');
    }
    return field;
  };
  return {touched:check(metrics?.touched),changed:check(metrics?.changed),compositedOverLowerRgb:check(metrics?.compositedOverLowerRgb)};
}

export async function previewBaseParts(doc,input,signal){
  const draft=doc.paint.surfaceDesigns?.find(d=>d.id===input?.designId);
  if(!draft||draft.version!==input.baseVersion||doc.revision!==input.revision)throw stale('请重开当前稿件');
  const trim=forDraft(doc.paint,draft);
  if(!trim)return {faces:[]};
  const binding=await surfaceDesignBinding(doc,trim.faces.map(f=>f.id),{includeOwners:true,validateSampler:true,signal});
  if(binding.modelSha256!==draft.modelSha256||binding.uvSha256!==draft.uvSha256)throw stale('原模型或 UV 已变化');
  const real=new Map(binding.faces.filter(f=>f.selected).map(f=>[faceKey(f.id),f]));
  const plan={trim,targets:new Set(draft.faces.map(f=>f.target)),selected:new Map(draft.faces.map(f=>[faceKey(f.id),f]))};
  const info=await prepareTrim(doc,plan,binding,real,false,signal);
  return {info,mask:plan.trimImages[1],faces:[...plan.trimLookup.values()].map(({id,designUv,image})=>({id,designUv,image}))};
}
import {filterInks} from './surface-filter.mjs';
import {wideParts,tileLayers} from './public/wide-design.mjs';
export async function applySurfaceDesign(doc,input,{signal,checkRevision,receipt,replacement,preflight,guard=false,independent=false}={}){
  const {revision,batch,drafts:ordered}=surfaceApplyRequest(input);
  if(doc.revision!==revision)throw stale('工程修订已变化');
  if(guard&&(batch||replacement||(!preflight&&!ordered[0].candidateFingerprint)))throw Error('请先为单张原稿运行避让预检');
  if(preflight&&(batch||receipt||replacement))throw Error('暂只预检同一份已保存稿件，不能预检批量、换绑或发布');
  const warnings=[];
  if(independent&&(preflight||guard||batch||replacement))throw Error('只能单独创建贴花图层');
  const rasterMetrics=[],started=performance.now(),phases={},ms=value=>Math.round(value*10)/10;
  const plans=ordered.map(({designId,baseVersion,candidateFingerprint})=>{
    const savedDraft=doc.paint.surfaceDesigns?.find(d=>d.id===designId);
    if(!savedDraft||savedDraft.version!==baseVersion||!savedDraft.imageDocumentId)throw stale('请重开正确版本的设计稿与素材画布：'+designId);
    const draft=replacement??savedDraft;
    return {draft,trim:forDraft(doc.paint,draft),baseVersion,candidateFingerprint,selected:new Map(draft.faces.map(face=>[faceKey(face.id),face])),
      targets:new Set(draft.faces.map(face=>face.target)),overlays:[]};
  });
  const union=new Map(plans.flatMap(p=>[...p.draft.faces,...(p.trim?.faces??[])].map(f=>[faceKey(f.id),f.id])));
  const binding=await (independent?designDecalBinding:surfaceDesignBinding)(doc,[...union.values()],{includeOwners:true,validateSampler:true,signal});
  const real=new Map(binding.faces.filter(face=>face.selected).map(face=>[faceKey(face.id),face]));
  if(real.size!==union.size)throw stale('当前模型中有设计面已失效');
  for(const {draft,selected} of plans){
    if(binding.modelSha256!==draft.modelSha256||
       ![binding.uvSha256,binding.modelSha256].includes(draft.uvSha256))throw stale('原模型或 UV 已改变，请重新绑定：'+draft.id);
    for(const [key,face] of selected){
      const registered=real.get(key);
      if(!registered?.gameUv||registered.material!==face.target||
         registered.gameUv.some((pair,i)=>pair.some((v,j)=>Math.abs(v-face.gameUv[i][j])>1e-6)))
        throw stale('设计稿的原 UV 或原材质与模型不匹配：'+key);
    }
  }
  phases.originalBindingMs=ms(performance.now()-started);
  const room=await scratch('chromove-surface-bake-');
  const previewTargets=preflight?Array.from(new Set([...plans[0].targets,...(plans[0].draft.outputs??[]).map(o=>o.target)]),
    target=>({target,resolution:doc.paint.textureLayout?.[target]?.size??4096,status:'not-run'})):null;
  const report=preflight?{project:doc.id,revision,designId:plans[0].draft.id,draftVersion:plans[0].draft.version,
    status:'preflight',saved:false,applied:false,applyReady:false,targets:previewTargets,
    pixelScope:'owned-color-overlay-rgba',pixelConvention:'top-left-half-open-including-gutter',
    compositeScope:'canonical-lower-with-draft-omitted-not-final-stack'}:null;
  try{
    const artStart=performance.now();
    for(const [i,plan] of plans.entries()){
      checkRevision?.();signal?.throwIfAborted();
      const png=path.join(room,'canvas-'+i+'.png');
      const design=await imageExportInput(doc,{revision,documentId:plan.draft.imageDocumentId,outputSpace:'srgb'},{scratch:room,signal});
      await livePaint(design,{signal,outputFile:png});
      let bytes=await fs.readFile(png);
      if(guard){
        plan.original=bytes.toString('base64');
        const {rows,summary}=await guardedTargets(doc,plan,binding,plan.original,signal);
        plan.guards=rows;
        bytes=Buffer.from(rows.values().next().value.inks[0],'base64');
        if(report)report.guard=summary;
        if(summary.omitted===plan.selected.size)throw Object.assign(Error('全部面共用原 UV，没有可独立写入的区域。'),
          {status:409,surfaceConflict:{code:'fullyShared',target:summary.targets[0].target,stage:'guard'}});
        checkRevision?.();signal?.throwIfAborted();
      }
      if(plan.trim){
        const details=await prepareTrim(doc,plan,binding,real,guard,signal);
        if(report)report.autoBase=details;
      }
      if(plan.candidateFingerprint||report){
        // Same canonical tuple as 2D CLI Preview and Apply-verified.
        const pngSha256=sha(bytes);
        const guardKeys=guard?[...plan.guards].map(([target,row])=>[target,row.summary.side,
          [...row.omit].sort((a,b)=>a-b),[...row.risky].sort((a,b)=>a-b),row.inks.map(sha),[...row.groups]]):[];
        const actual=sha(JSON.stringify([guard?'chromove.d5.guarded.v1':'chromove.surface-design.2d.v1',doc.id,plan.draft.id,revision,plan.draft.version,pngSha256,...(plan.trim?[plan.trim.color,plan.trim.faces.map(f=>f.id),plan.trimImages.map(sha)]:[]),...(guard?[sha(plan.original),guardKeys]:[])]));
        if(plan.candidateFingerprint&&actual!==plan.candidateFingerprint)
          throw stale('候选预览与当前画布不匹配：'+plan.draft.id);
        if(report){
          report.candidateFingerprint=actual;
          report.preview={kind:'2d-canvas',contentType:'image/png',sha256:pngSha256,bytes:bytes.length,
            width:plan.draft.width,height:plan.draft.height,
            read:{path:'/api/projects/'+doc.id+'/paint/image-export',method:'POST',
              body:{revision,documentId:plan.draft.imageDocumentId,outputSpace:'srgb'}},
            ...(preflight.includeImage&&bytes.length<=4*1024*1024?{pngBase64:bytes.toString('base64')}:{})};
        }
      }
      if(guard&&report){
        delete report.preview.read;
        report.preview.kind='d3-guarded';
        // A single 2D preview cannot represent different material masks.
        // Identify the exact source of the first returned preview image.
        const [target]=plan.guards.keys();
        Object.assign(report.preview,{target,group:0});
      }
      plan.art=bytes.toString('base64');
      plan.tiles=wideParts(plan.draft.imageDocumentId);
      if(plan.tiles){
        if(!independent||plan.trim)throw Error('请在长幅设计中单独贴为新图层，暂不支持批量或附带补色。');
        plan.inks=[plan.art];
        for(const t of plan.tiles){
          checkRevision?.();signal?.throwIfAborted();
          const part=doc.paint.imageDocuments?.[t.id];
          if(part?.width!==t.width||part?.height!==t.height)throw Error('长幅分区缺失或尺寸已变化，请先恢复对应画板');
          const file=path.join(room,'tile-'+plan.inks.length+'.png');
          const src=await imageExportInput(doc,{revision,documentId:t.id,outputSpace:'srgb'},{scratch:room,signal});
          await livePaint(src,{signal,outputFile:file});
          plan.inks.push((await fs.readFile(file)).toString('base64'));
        }
      }
      if(!independent)for(const old of plan.draft.outputs??[])if(!plan.targets.has(old.target))plan.overlays.push({target:old.target,png:null});
    }
    phases.sourceComposeMs=ms(performance.now()-artStart);
    const targets=[...new Set(plans.flatMap(plan=>[...plan.targets]))];
    if(report){
      if(previewTargets.some(row=>!plans[0].targets.has(row.target))){
        for(const row of previewTargets)if(!plans[0].targets.has(row.target))row.status='retired';
        return {...report,status:'blocked',block:{code:'retiredTargets',message:'旧稿仍有退出范围的贴图层，请先处理绑定变更后再做像素预检'}};
      }
      try{await checkSurfaceEditPreflightTargets(doc,plans[0].draft,targets,{signal});}
      catch(error){
        if(signal?.aborted)throw error;
        checkRevision?.();
        return {...report,status:'blocked',block:{code:error.status===423?'locked':'outputGuard',message:error.message}};
      }
    }
    // Resolve all applicable original atlas owners once before any compose,
    // including unselected/protected faces. Apply and read-only preflight share this gate.
    const owners=new Map(targets.map(target=>[target,[]]));
    for(const face of binding.faces){
      const list=owners.get(face.material);
      if(list&&face.gameUv)list.push({...face,...registeredTargetCandidate(face,face.material)});
    }
    for(const target of targets){
      signal?.throwIfAborted();
      checkRevision?.();
      const side=doc.paint.textureLayout?.[target]?.size??4096;
      if(!supportedChartRes.has(side))throw Error('该贴图尺寸尚未接入表面稿回贴：'+side);
      const owned=owners.get(target);
      const crossing=owned.filter(face=>face.crosses);
      const localTile=independent&&binding.localTiles?.has(target);
      if(localTile){
        if(!crossing.length||crossing.some(f=>f.selected))throw stale('跨瓦片接收面已变化，请重新选择');
        warnings.push({target,code:'sharedTile'});
      }
      const periodic=crossing.length?{example:crossing[0],modelSha256:binding.modelSha256,uvSha256:binding.uvSha256,
        count:owned.length,crossingOwners:crossing.length}:null;
      const local=plans.filter(p=>p.targets.has(target));
      if(periodic&&!localTile&&(local.length!==1||![...local[0].selected.values()].some(face=>face.target===target&&genuineSeamFace(face))||
          (doc.paint.surfaceDesigns??[]).some(old=>old.id!==local[0].draft.id&&old.outputs?.some(o=>o.target===target)))){
        throw unsupportedRegisteredTile(periodic.example,target,
          '跨瓦片目标暂须选到真实跨界原面，并使用该材质唯一的表面稿独立回贴。');
      }
      const guarded=guard?local[0].guards.get(target):null;
      if(report)Object.assign(previewTargets.find(t=>t.target===target),{ownerCount:owned.length,
        crossingOwners:crossing.length,shiftedOwners:owned.filter(f=>f.repeatUvTile.some(Boolean)).length});
      const mainInks=order=>guard?[...guarded.inks,order[0].original]:order.flatMap(p=>p.inks??[p.art]);
      const images=order=>[...mainInks(order),...order.flatMap(p=>p.trimImages??[])].map(png=>({png}));
      const facesFor=(order,receivers=owned)=>receivers.map(face=>({id:face.owner,gameUv:face.gameUv,layers:order.flatMap((plan,image)=>{
        const trim=plan.trimLookup?.get(faceKey(face.id));
        if(trim){
          const offset=(guard?guarded.inks.length+1:order.length)+order.slice(0,image).reduce((n,p)=>n+(p.trimImages?.length??0),0);
          return [{image:offset+trim.image,designUv:trim.designUv,coverage:{pieces:trim.coverage}}];
        }
        const designFace=guarded?.omit.has(face.owner)?null:plan.selected.get(faceKey(face.id));
        if(designFace&&plan.tiles)return [{image:0,designUv:designFace.designUv,coverage:{pieces:designFace.coverage}},...tileLayers(designFace,plan.tiles,1)];
        return designFace?[{image:guard?(guarded.risky.has(face.owner)?guarded.groups.get(face.owner):guarded.inks.length):image,designUv:designFace.designUv,coverage:{pieces:designFace.coverage}}]:[];
      })}));
      // Initially only use the native lower ROI for a single layer/target.
      // Multi-layer ordered preflight keeps the previous exact full lower.
      const prior=independent?{incremental:false}:local.length===1?await previousSurfaceOverlay(doc,local[0].draft,target,side):null;
      let bounds,roiPlannerFaces=0;
      const planStarted=performance.now();
      if(!guard&&!periodic&&prior?.incremental && process.env.ARACHNE_DISABLE_SURFACE_LOWER_ROI!=='1'){
        // ROI planning only bounds the selected ink and prior overlay alpha.
        // Non-contributing owners cannot affect those bounds. Keep ALL owners
        // and the independent registered protection in the final Rust raster.
        const receivers=process.env.ARACHNE_SURFACE_FULL_ROI_PLAN==='1'?owned:
          owned.filter(face=>face.selected&&(local[0].selected.has(faceKey(face.id))||local[0].trimLookup?.has(faceKey(face.id))));
        roiPlannerFaces=receivers.length;
        const planned=await computeSurfaceDesign({targetSide:side,layers:images(local),faces:facesFor(local,receivers),
          previousOverlayPng:prior.previousOverlayPng},'surface-design-region-plan',{resolution:side,signal});
        if(!planned.ok)throw Object.assign(Error(planned.message||'局部底图区域计算失败'),{status:409,
          surfaceConflict:{...planned,target,stage:'target'}});
        const b=planned.bounds;
        if(planned.side!==side||!b||coords(b).some(v=>!Number.isSafeInteger(v)||v<0||v>side)||b.x1<b.x0||b.y1<b.y0)
          throw Error('原 UV 局部底图区域响应无效');
        if(b.x1>b.x0&&b.y1>b.y0&&b.y1-b.y0<=side/2)bounds=b;
      }
      if(periodic)periodic.faces=[...local[0].selected.values()].filter(face=>face.target===target)
        .map(({id,gameUv,coverage})=>({id,gameUv,coverage}));
      const regionPlanMs=ms(performance.now()-planStarted),lowerStart=performance.now();
      // A free decal has no background pixels. Use a neutral comparison surface
      // and the original registered protection, without rendering other layers.
      const neutral=independent&&(!periodic||localTile);
      // An untouched material has no local stack yet. Seed it temporarily;
      // the texture and its first decal will commit together on success.
      await using seed=neutral?await tileBasePreview(doc,{textureSet:target,revision}):null;
      const base=neutral
        ?{png:Buffer.from(swatch('#808080',side),'base64'),lowerRows:0,protection:await registeredProtection(
            (await preparePaintGeometry(seed?.view??textureSetDocument(doc,target),{signal})).source.cacheRun,target,side,signal)}
        :await lowerTexture(doc,independent?[]:plans.map(p=>p.draft),target,side,signal,bounds,periodic);
      const lowerMs=ms(performance.now()-lowerStart);
      const raster=async(order,options={})=>{
        const inks=images(order),receivers=facesFor(order)
        if(independent&&!guard&&!order.some(plan=>plan.trim)){
          await filterInks(inks,receivers,side,signal)
          checkRevision?.();signal?.throwIfAborted()
        }
        // Keep bounded, independent ordinary targets ready between preview and Apply.
        // Periodic protection still runs independently against raw original owners.
        const cacheBinding=process.env.ARACHNE_DISABLE_SURFACE_PREPARED_CACHE!=='1'&&
          !periodic&&!batch&&!replacement&&order.length===1&&options.incremental&&!options.validateOnly
          ?{projectId:doc.id,designId:order[0].draft.id,bindingVersion:order[0].draft.version,
            modelSha256:binding.modelSha256,uvSha256:binding.uvSha256,target}:undefined;
        const result=await computeSurfaceDesign({...(cacheBinding?{cacheBinding}:{}),
          basePng:base.png.toString('base64'),baseRegion:base.baseRegion,
          protectedPixels:base.protection.toString('base64'),layers:inks,faces:receivers,
          workingColorSpace:'srgb',tileMode:periodic?'repeat':'clip',outputMode:'full',...options},'surface-design-bake',{resolution:side,signal});
        if(!result.ok&&independent&&result.code==='sharedUvConflict'){
          // A shared pixel can only display one value on a UV decal. Give the
          // selected faces priority while retaining the registered protected mask.
          warnings.push({target,code:result.code,x:result.x,y:result.y});
          const picked=receivers.filter(f=>f.layers.length);
          const bakePicked=faces=>computeSurfaceDesign({basePng:base.png.toString('base64'),
            protectedPixels:base.protection.toString('base64'),layers:inks,faces,
            workingColorSpace:'srgb',tileMode:periodic?'repeat':'clip',outputMode:'full'},
            'surface-design-bake',{resolution:side,signal});
          let retry=await bakePicked(picked);
          if(!retry.ok&&retry.code==='sharedUvConflict'){
            const {resolveSharedInk}=await import('./surface-decal-overlap.mjs');
            retry=await resolveSharedInk(picked,retry,bakePicked,side,signal);
          }
          if(retry.ok)return retry;
          Object.assign(result,retry);
        }
        if(!result.ok){
          const independent=options.strictContribution===true&&result.code==='sharedUvConflict';
          const overlap=periodic&&result.code==='protectedPixel'
            ?locateProtectedPeriodicOwners(owned,side,result.x,result.y):[];
          const shared=overlap.length>1&&overlap.some(row=>row.owner===result.face);
          const message=independent?'共享 UV 的所有者对独立可编辑图层要求不同，不能安全拆成两张稿：'+target:
            shared?'原 UV 像素 ('+result.x+', '+result.y+') 由 '+overlap.map(row=>row.id.join(':')).join('、')+
              ' 共用，受保护，未回贴。':result.message||('共享 UV 冲突：'+target);
          const owners=shared?overlap:[result.firstFace,result.secondFace,result.face].filter(Number.isInteger).map(owner=>{
            const bound=owned.find(row=>row.owner===owner);
            return {owner,...(bound?{id:bound.id,selected:bound.selected}:{} )};
          });
          throw Object.assign(Error(message),{status:409,surfaceConflict:{...result,message,target,
            ...((report||shared)?{owners}:{}),
            stage:independent?'independentLayer':options.validateOnly?'orderedComposite':'target',
            ...(order.length===1?{designId:order[0].draft.id}:{})}});
        }
        return result;
      };
      // One owner may have multiple selected drafts on the same face. Preflight
      // its ordered composite on the original UV before attempting any storage.
      if(local.length>1){
        const result=await raster(local,{validateOnly:true,outputMode:'dirtyCrop',incremental:{}});
        rasterMetrics.push({target,stage:'orderedComposite',visitedTiles:result.visitedTiles,affectedPixels:result.affectedPixels});
      }
      for(const plan of local){
        checkRevision?.();signal?.throwIfAborted();
        const previous=prior??await previousSurfaceOverlay(doc,plan.draft,target,side);
        const options=batch&&local.length>1?{strictContribution:true}:{};
        if(previous.incremental)Object.assign(options,{outputMode:'dirtyCrop',
          incremental:{previousOverlayPng:previous.previousOverlayPng}});
        if(report){
          if(!previous.incremental){
            previewTargets.find(row=>row.target===target).status='blocked';
            return {...report,status:'blocked',block:{target,code:'incompatibleOldOverlay',message:'无法精确核对已应用的旧回贴图层'}};
          }
          Object.assign(options,{preflightMetrics:true,metricsOnly:true});
        }
        const rasterStart=performance.now(),result=await raster([plan],options);
        const sampleAndEncodeMs=ms(performance.now()-rasterStart);
        if(report){
          const metrics=checkedPixelMetrics(result.pixelMetrics,side),row=previewTargets.find(item=>item.target===target);
          Object.assign(row,{status:'checked',tileMode:periodic?'registered-repeat':'clip',...metrics,
            measurement:{regionPlanMs,lowerMs,sampleAndEncodeMs,registeredOwners:owned.length,roiPlannerFaces},
            ...(result.preparedTargetCache?{preparedTargetCache:result.preparedTargetCache}:{})});
          continue;
        }
        if(plan.tiles&&result.overlayPng){
          const documentId=plan.draft.imageDocumentId+'_guard'
          const mask=doc.paint.imageDocuments?.[documentId]
          if(mask){
            if(plan.targets.size!==1||mask.width!==side||mask.height!==side)throw Error('长幅保护图需要单个贴图组，尺寸须与游戏原 UV 完全一致')
            const file=path.join(room,'guard.png')
            const src=await imageExportInput(doc,{revision,documentId,outputSpace:'srgb'},{scratch:room,signal})
            await livePaint(src,{signal,outputFile:file})
            const {protectInk}=await import('./surface-decal-overlap.mjs')
            result.overlayPng=await protectInk(result.overlayPng,(await fs.readFile(file)).toString('base64'),side,signal)
          }
        }
        plan.overlays.push({target,png:result.overlayPng?Buffer.from(result.overlayPng,'base64'):null,
          ...(result.unchanged?{reuse:true}:{})});
        rasterMetrics.push({target,designId:plan.draft.id,side,tileMode:periodic?'registered-repeat':'clip',
          tileSize:64,dirty:result.dirty,visitedTiles:result.visitedTiles,
          measurement:{regionPlanMs,lowerMs,sampleAndEncodeMs,registeredOwners:owned.length,roiPlannerFaces},
          affectedPixels:result.affectedPixels,unchanged:result.unchanged===true,incremental:result.incremental===true,
          ...(result.preparedTargetCache?{preparedTargetCache:result.preparedTargetCache}:{}),
          fullLowerRaster:!base.baseRegion,lowerRows:base.lowerRows,lowerCrop:base.lowerCrop,
          ...(base.fallback?{lowerFallback:base.fallback}:{}),
          ...(base.verifiedAgainstFullLower?{verifiedAgainstFullLower:true}:{}),
          fullOverlayEncoded:result.fullOverlayEncoded===true||!result.incremental&&!!result.overlayPng});
      }
    }
    checkRevision?.();signal?.throwIfAborted();
    if(report)return {...report,applyReady:true,measurement:{...phases,totalMs:ms(performance.now()-started)}};
    const commitStarted=performance.now();
    if(independent&&!plans[0].overlays.some(o=>o.png))throw Error('没有可见图案，请先在画布中绘制。');
    const saved=await commitSurfaceDesignBatch(doc,{revision,signal,receipt,replacement,independent,drafts:plans.map(({draft,baseVersion,overlays})=>
      ({designId:draft.id,baseVersion,overlays}))});
    const measurement={...phases,commitMs:ms(performance.now()-commitStarted),totalMs:ms(performance.now()-started)};
    return batch?{...saved,rasterMetrics,measurement}:{document:saved.document,outputs:saved.drafts[0].outputs,rasterMetrics,measurement,...(independent?{warnings}:{})};
  }catch(error){
    if(!report||!error.surfaceConflict||signal?.aborted)throw error;
    checkRevision?.();
    const {target,stage,code,x,y,owners,firstFace,secondFace,firstRgb,secondRgb,face}=error.surfaceConflict;
    const row=previewTargets.find(item=>item.target===target);
    if(row)row.status='conflict';
    return {...report,status:'conflict',conflict:{target,stage,code,x,y,owners,firstFace,secondFace,firstRgb,secondRgb,face,message:error.message}};
  }finally{
    await fs.rm(room,{recursive:true,force:true,maxRetries:3});
  }
}
