import {planSceneBindings} from './scene-bindings.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify,isDeepStrictEqual} from 'node:util';
import {strokeCount} from './public/stroke-blocks.mjs';
import {ROOT,DATA,atomic,forkProject,commit} from './store.mjs';
import {paintToolsExecutable} from './paint-tools.mjs';
import {freezeOriginalBinding,pinSurfaceInputs} from './paint-surface-bindings.mjs';
import {checkedProjectColorSpace} from './public/image-color-spaces.mjs';

const execute=promisify(execFile);

export async function seedGlbSlotMaps(input,folder,slots){
  const file=path.join(folder,'slot-maps.json');
  atomic(file,{input,out:folder,slots});
  const {stdout}=await execute(paintToolsExecutable(),['glb-slot-maps',file],{windowsHide:true,timeout:120000})
    .catch(error=>{throw Error(error.stderr?.trim()||'源材质贴图读取失败');});
  return JSON.parse(stdout);
}

async function runGlbRegistration(command,config){
  try{
    const {stdout}=await execute(paintToolsExecutable(),[command,config,'--owned'],
      {cwd:ROOT,windowsHide:true,timeout:180000,maxBuffer:Infinity});
    return JSON.parse(stdout);
  }catch(error){
    const reason=error.stderr?.trim();
    if(reason&&!/[\r\n]/.test(reason))throw Error(reason.slice(0,400));
    throw Error('GLB 登记失败，请检查文件格式和原 UV');
  }
}

export function hideWtReference(layers){
  for(const layer of layers)if(layer.maps?.color){
    layer.name='WT 底图参考（导出前隐藏）';
    layer.visible=false;
  }
}

async function readWtBinding(input,raw){
  const binding=JSON.parse(raw);
  if(!binding.embedded)return {id:binding.id,slots:binding.slots};
  const handle=await fs.open(input,'r');
  try{
    const header=Buffer.alloc(20);
    const size=(await handle.stat()).size;
    if((await handle.read(header)).bytesRead!==20||header.toString('ascii',0,4)!=='glTF'||
        header.readUInt32LE(8)!==size||header.toString('ascii',16,20)!=='JSON')throw Error('WT 模型头无效');
    const n=header.readUInt32LE(12);
    if(n>size-20)throw Error('WT 材质数据不完整');
    const data=Buffer.alloc(n);
    let offset=0;
    while(offset<n){
      const {bytesRead}=await handle.read(data,offset,n-offset,20+offset);
      if(!bytesRead)throw Error('WT 材质映射读取失败');
      offset+=bytesRead;
    }
    const meta=JSON.parse(data.toString('utf8'));
    const slots=meta.extras?.chromoveWtBindings;
    const names=new Set(meta.materials?.map(m=>m.name));
    if(!Array.isArray(slots)||slots.some(pair=>!names.has(pair?.[0])))throw Error('WT 源名未绑定模型');
    const keys=new Set(slots.flatMap(([slot,t2,color])=>[color??slot,t2]));
    const sources=[],seen=new Set();
    for(const entry of meta.extras.chromoveWtSources??[]){
      const {key,origin,file,width,height,sha256}=entry;
      if(typeof key!=='string'||!keys.has(key)||seen.has(key)||
        ![width,height].every(v=>Number.isSafeInteger(v)&&v>0)||
        typeof sha256!=='string'||!/^[0-9a-f]{64}$/.test(sha256)||
        !['game','player'].includes(origin)||origin==='player'&&
        (typeof file!=='string'||!file||/[\\/:\x00-\x1f]/.test(file)))throw Error('WT 贴图来源记录无效');
      seen.add(key);
      sources.push({key,origin,width,height,sha256,...(origin==='player'?{file}:{})});
    }
    return {id:binding.id,slots,sources};
  }finally{await handle.close();}
}

export async function importModelProject(input,scratch,format,{name,preserveTextures,workingColorSpace,initialize,canvas,gameTemplate,wt,...options}){
  const working=checkedProjectColorSpace(workingColorSpace);
  const wtData=wt?await readWtBinding(input,wt):null;
  const config=path.join(scratch,'import.json');
  atomic(config,{input,scratch,data:DATA,format,preserveTextures:!!preserveTextures,...options});
  const {stdout}=await execute(paintToolsExecutable(),['import-model-registration',config,'--owned'],{
    cwd:ROOT,windowsHide:true,timeout:format==='glb'?180000:360000
  }).catch(error=>{throw Error(error.stderr?.trim()||'模型导入失败，请检查文件格式');});
  const result=JSON.parse(stdout);
  if(result.error)throw Object.assign(Error(result.error),result.status?{status:result.status}:{});
  const {folder,value:doc}=result;
  if(canvas){
    // Only an unmodelled, flat workspace may take its first target this way.
    // All existing design assets and documents stay in the original project.
    return publishWithRegistration(folder,()=>commit(canvas.id,canvas.revision,next=>{
      const paint=next.paint;
      if(!/^builtin-plane-[a-f0-9]{64}$/.test(path.basename(path.dirname(next.source.baseImage)))||
         next.modeling||paint.layers.some(l=>l.projector||[...l.strokes??[],...l.maskStrokes??[]].some(s=>!s.uv))||
         Object.keys(paint.textureSets??{}).length||paint.surfaceBindings||paint.uvTransfers?.length||
         Object.keys(paint.sourceMaterials??{}).length)
        throw Error('仅平面起稿且没有模型绑定的工程可添加首个模型，已有模型请使用更新工程模型');
      next.source=doc.source;
      return next;
    },'为贴图添加模型'));
  }
  if(gameTemplate)doc.paint.gameTemplate=true;
  if(working)doc.paint.workingColorSpace=working;
  const paintAssetsSource=preserveTextures?path.join(scratch,'paint-maps'):undefined;
  return publishWithRegistration(folder,async()=>{
    if(wt){
      const {id,slots}=wtData;
      const valid=s=>typeof s==='string'&&/^[a-z0-9_][a-z0-9_-]{0,95}$/i.test(s);
      if(!gameTemplate||!valid(id)||!Array.isArray(slots)||!slots.length||
        !slots.every(pair=>Array.isArray(pair)&&(pair.length===2||pair.length===3&&valid(pair[2]))&&valid(pair[0])&&(pair[1]==null||valid(pair[1])))||
        new Set(slots.map(pair=>pair[0])).size!==slots.length||slots[0][0]!==doc.source.material)throw Error('WT 源名与模型材质不一致');
      doc.paint.wtBinding={id,slots};
      if(wtData.sources?.length)doc.paint.wtBinding.sources=wtData.sources;
      hideWtReference(doc.paint.layers);
    }
    if(initialize)await initialize(doc);
    return forkProject(doc.id,doc,name,{paintAssetsSource});
  });
}

export async function updateProjectGlb(doc,revision,input,scratch,editPaint,materialForks){
  return updateRegistration(doc,revision,input,scratch,{editPaint,materialForks});
}

export function bindUVLayout(doc,{material,from,to}){
  const stack=material===doc.source.material?doc.paint:doc.paint.textureSets?.[material];
  if(!stack?.layers?.length)return;
  const layers=stack.layers.map(l=>({id:l.id,mask:l.mask??null,paint:strokeCount(l.strokes),strokes:strokeCount(l.maskStrokes)}));
  const records=doc.paint.uvTransfers??=[];
  const last=records.findLast(item=>item.material===material);
  if(last?.to===from&&isDeepStrictEqual(last.layers,layers)){
    // Repacking the same layers should never resample the last preview.
    last.to=to;
  }else records.push({material,from,to,layers});
}

function retainObjectSettings(paint,before,after,copies=[]){
  const collections=paint.sceneCollections,locks=collections?.transformLocks;
  // Topology editing keeps node numbers stable and only appends nodes.
  // Locks use the model digest, which changes on every mesh commit.
  if(locks&&before!==after){
    for(const [key,mask] of Object.entries(locks))if(key.startsWith(before+':')){
      locks[after+key.slice(before.length)]=mask;delete locks[key];
    }
  }
  const names=new Set(Object.values(paint.objectNames??{}));
  for(const {from,node,name,sourceName} of copies){
    const map=paint.objectNames;
    if(map&&Object.hasOwn(map,sourceName)){
      const prefix=map[sourceName].replace(/\.\d{3,}$/,'').slice(0,193).replace(/[\ud800-\udbff]$/,'');
      let index=1,label;
      do{label=prefix+'.'+String(index++).padStart(3,'0');}while(names.has(label));
      names.add(label);map[name]=label;
    }
    for(const fields of [collections?.members,paint.renderVisibility])
      if(fields&&Object.hasOwn(fields,sourceName))fields[name]=fields[sourceName];
    for(const list of [collections?.holdout,collections?.unselectable])
      if(list?.includes(sourceName)&&!list.includes(name))list.push(name);
    if(paint.objectShading?.[from])paint.objectShading[node]=structuredClone(paint.objectShading[from]);
    if(locks?.[after+':'+from])locks[after+':'+node]=locks[after+':'+from];
  }
}

// Texture stacks are scoped by slot. Keep immutable media references, but
// snapshot editable layer, node and UV history state for each new user.
export function copyMaterialUsers(doc,copies=[]){
  const {paint}=doc;
  for(const {source,name} of copies){
    if(name===doc.source.material||Object.hasOwn(paint.textureSets??{},name)||Object.hasOwn(paint.sourceMaterials??{},name))
      throw Error('独立材质名称已占用，请先检查现有材质');
    const stack=source===doc.source.material?paint:paint.textureSets?.[source];
    if(stack?.layers){
      const {base,layers,materialGraph,baseChannels}=stack;
      paint.textureSets??={};
      paint.textureSets[name]=structuredClone({base,layers,...materialGraph&&{materialGraph},...baseChannels&&{baseChannels}});
      for(const layout of (paint.uvTransfers??[]).filter(item=>item.material===source))
        paint.uvTransfers.push({...structuredClone(layout),material:name});
    }
    if(Object.hasOwn(paint.sourceMaterials??{},source))paint.sourceMaterials[name]=structuredClone(paint.sourceMaterials[source]);
  }
}

export async function registerMeshEdit(doc,revision,input,scratch,weldStart,transfer,copies,materialCopies,firstColor){
  if(doc.paint.gameTemplate)throw Error('游戏模板已锁定原 UV');
  return updateRegistration(doc,revision,input,scratch,{authoredTopology:true,weldStart,
    editPaint:(next,registered)=>{
      if(firstColor)next.paint.base={...next.paint.base,color:firstColor,roughness:.55,metallic:0};
      if(transfer)for(const t of Array.isArray(transfer)?transfer:[transfer])bindUVLayout(next,t);
      if(materialCopies?.length)copyMaterialUsers(next,materialCopies);
      retainObjectSettings(next.paint,doc.source.files[doc.source.reviewSource],registered.files[registered.reviewSource],copies);
    }});
}
async function updateRegistration(doc,revision,input,scratch,{editPaint,materialForks,authoredTopology=false,weldStart}){
  if(doc.revision!==revision)throw Object.assign(Error('工程已改变，请重新选择模型'),{status:409});
  const config=path.join(scratch,'update.json');
  const snapshot=authoredTopology?structuredClone(doc):doc;
  if(authoredTopology)pinSurfaceInputs(snapshot);
  const {id,workflowType,source,modeling,paint}=snapshot;
  const {sourceMaterials,surfaceBindings}=paint??{};
  atomic(config,{workflowType,source,modeling:authoredTopology?undefined:modeling,sourceMaterials,surfaceBindings,input,scratch,materialForks,authoredTopology,data:DATA});
  const {folder,value:{oldSha,source:registered,modeling:rebound}}=await runGlbRegistration('update-model-registration',config);
  return publishWithRegistration(folder,async()=>{
    // Run before the atomic edit. Unsupported sources keep the stored drafts stale.
    let migrate;
    try{migrate=await planSceneBindings(snapshot,registered);}
    catch(error){console.warn('Scene binding preserved as stale:',error.message);}
    return commit(id,revision,next=>{
    if(authoredTopology){pinSurfaceInputs(next);delete next.modeling;}
    freezeOriginalBinding(next.paint,oldSha);
    editPaint?.(next,registered);
    migrate?.(next.paint);
    next.source=registered;
    if(rebound)next.modeling=rebound;
    return next;
  },authoredTopology?'编辑网格':'更新工程模型',weldStart);
  });
}
export async function publishWithRegistration(folder,create){
  try{return await create();}
  catch(error){await fs.rm(folder,{recursive:true,force:true});throw error;}
}

export async function installGlbRegistration(staging,create){
  const {stdout}=await execute(paintToolsExecutable(),['install-glb-registration',DATA,staging],
    {windowsHide:true,maxBuffer:Infinity}).catch(error=>{throw Error(error.stderr?.trim()||'GLB 登记失败');});
  const {folder,value:doc}=JSON.parse(stdout);
  return publishWithRegistration(folder,()=>create(doc));
}
