import {computeSurfaceDesign} from './native-compute.mjs';
import {verifyPeriodicLower} from './surface-design-periodic-lower.mjs';
import {extractTheme,prepareTheme} from './design-theme.mjs';
import {changeVersion} from './design-versions.mjs';
import {resolveStyles} from './public/chromove-global-styles.mjs';
import {componentPlan} from './public/uv-selection-geometry.mjs';
import {admitEdits,planGroup} from './design-objects.mjs';
import {imageOpacityPlan} from './public/image-opacity-plan.mjs';
import {isDecalProjectionUpdate} from './public/chromove-placement.mjs';
import {coveragePng} from './design-mask.mjs';
import {documentFrame} from './public/image-document-size.mjs';
import {libraryFill} from './public/smart-material-placement.mjs';
import {textSource} from './public/decal-text-source.mjs';
import {textDefaults,textFonts,checkedText,textLayerName,paragraphOrigin} from './public/image-text-style.mjs';
import {materialImageSources,embeddedDependencies,validateImageDocuments,imageDocumentOperation,imageLayerAssets,imageCoverageSources} from './public/image-documents.mjs';
import {checkedProjectColorSpace,imageCompositionSpace,imageCompositionDocuments,imageCompositionLayers,unifyProjectImageColors} from './public/image-color-spaces.mjs';
import {imagePlacement,warpPoint} from './public/image-warp.mjs';
import {prepareImageMoveTiles,prepareImagePreview,prepareImageSample,prepareImageSelection} from './public/image-layer-tree.mjs';
import {applyImageCombine,imageCombineLabels,planImageCombine} from './public/image-layer-combine.mjs';
import {imageStrokeQueueLimit,strokeHeader} from './public/image-stroke-queue.mjs';
import {validateObjectNames} from './public/scene-object-names.mjs';
import {validateObjectShading,changeObjectShading} from './public/object-shading.mjs';
import {validateSceneCollections,applySceneCollectionsCommand,excludedObjectNames,holdoutObjectNames} from './public/scene-collections.mjs';
import {paintChannels,channelSpecs,activePaintChannels} from './public/paint-channels.mjs';
import {validateLibraries,libraryOperation} from './public/paint-library.mjs';
import {compileMaterialGraph,compilePaintMaterials} from './public/material-graph.mjs';
import {pinSurfaceInputs,validateSurfaceBindings} from './paint-surface-bindings.mjs';
import {modelFingerprint,validateModelState,prepareModelGeometry,preparePaintGeometry,surfaceWorkerFingerprint} from './project-model.mjs';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import {sha256File,verifyFileBatch,paintBakeFiles,preparePathTraceInput,publishPathTraceOutput} from './file-fingerprint.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import {boardPlan} from './chromove-artboards.mjs';
import {viewKey,planView} from './chromove-model-layers.mjs';
import {viewSettings,reconcileViews,validateViews} from './public/chromove-model-layers.mjs';
import {constants as buffers} from 'node:buffer';
import {isDeepStrictEqual,promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {ROOT,DATA,read,commit,commitCurrent,forkProject,projectDir,atomic} from './store.mjs';
import {workspacePathLayout} from './workspace-paths.mjs';
import {bindingFingerprint,demoProjectId,nativeDemoProjectId} from './demo-source.mjs';
import {legacyBlendNotice,usesLegacyBlend} from './public/model-compatibility.mjs';
import {hideWtReference,seedGlbSlotMaps,publishWithRegistration} from './model-registration.mjs';
import {planMeshMapOperation,installProjectSlotAssets,checkProjectPngSnapshot,publishProjectPreparedAssets,
  validProjectFont,publishProjectFont,callProjectStorage} from './project-transaction.mjs';
import {primitiveRegistration} from './primitive-model.mjs';
import {modelTemplates} from './public/model-templates.mjs';
import {renderSceneObjects} from './render-scene-objects.mjs';
import {renderPathTrace} from './path-trace-render.mjs';
import {projectTemplates} from './public/project-templates.mjs';
import {renderLightingDefaults,presetRenderLights,studioGroundDefaults} from './public/render-lighting.mjs';
import {captureRenderPreset,applyProjectRender,isProjectRenderCommand,normalizeProjectRender,restoreArchivedPaint} from './public/paint-delivery-options.mjs';
import {patchTiles,textureLayout,tileFiles} from './public/texture-layout.mjs';
import {checkSourceMaterials,editSourceMaterial,checkProjector,processPreviewRequest,processStrokeQueue,validSelectionGeometry,
  validateSelectionTransform,validateSelectionSample,validatePaintStroke,planFileUpload,planDocumentExport,
  validateMaterialStackProperties,materialStackSchema,applyMaterialLayers,validateStrokeStorage,processTextureSets,processMaterialDelivery,
  processPaintFingerprint} from './public/uv-selection-geometry.mjs';
import {projectionIsCurrent} from './public/paint-surface-state.mjs';
import {layerIsVisible,layerLockOwner,materialMaskFields} from './public/paint-layer-tree.mjs';
import {markingLayer} from './public/marking-layer.mjs';
import {applyMaterialLayerArrangement,editMaterialProperties,planMaterialLayers} from './public/material-layer-plan.mjs';
import {imageSelectionFields,uvShapePayload} from './public/uv-selection-region.mjs';
import {isStrokeBlock,strokeStorageEntry} from './public/stroke-blocks.mjs';
import {compactPaintStrokes,unpackStrokeBlock} from './stroke-compaction.mjs';
import {livePaint,tryCoveragePreview} from './paint-live.mjs';
import {paintToolsExecutable} from './paint-tools.mjs';
import {maskEffectLimit} from './public/paint-mask-effects.mjs';
import {surfaceSelectionScopeBlock} from './public/surface-selection-scope.mjs';

export const PAINT='pbr_paint';
const channels=paintChannels;
const extendedPaint=doc=>activePaintChannels(doc.paint).length>3;
const sha256=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const unit=n=>Number.isFinite(n)&&n>=0&&n<=1;
const asset=(doc,id)=>typeof id==='string'&&Object.hasOwn(doc.paint.assets,id)?doc.paint.assets[id]:null;
const assetPath=(doc,id)=>path.join(projectDir(doc.id),'assets',asset(doc,id).file);
const fields=(patch,keys)=>{
  if(!patch||typeof patch!=='object'||Array.isArray(patch)||Object.keys(patch).some(k=>!keys.includes(k)))throw Error('不支持的属性');
  return patch;
};
const {defaultValues}=materialStackSchema();
const patchKeys=patch=>patch&&typeof patch==='object'&&!Array.isArray(patch)?Object.keys(patch):null;
const revisionError=doc=>Object.assign(Error('工程修订已变化'),{status:409,currentRevision:doc.revision});
const ranged=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
const textFontRegistry=doc=>doc.paint.textFonts??{};
function checkedFontEntry(id,entry){
  if(!validProjectFont(id,entry))throw Error('工程字体登记无效');
  return entry;
}
export async function paintFontFile(doc,id){
  const entry=Object.hasOwn(textFontRegistry(doc),id)&&checkedFontEntry(id,textFontRegistry(doc)[id]);
  if(!entry)throw Object.assign(Error('工程中没有该字体'),{status:404});
  const file=path.join(projectDir(doc.id),'assets',entry.file);
  let digest;
  try{digest=await sha256File(file);}
  catch(error){if(error.code!=='ENOENT')throw error;}
  if(digest!==id)throw Object.assign(Error('缺少字体或文件已变化：'+entry.family+' · '+entry.style+'。请重新添加原字体文件'),{status:422});
  return file;
}
const registeredChecks=doc=>Object.entries(doc.source.files).map(([file,sha256])=>
  ({file,sha256,changed:'模型、UV缓存或登记输入已改变：'+path.basename(file)}));
async function checkRegisteredSource(doc,options){
  if(doc.source.bindingVersion!==2||(doc.source.format!=='glb'&&doc.source.material!=='f_16xl'))throw Error('请选择已登记的模型');
  await verifyFileBatch(registeredChecks(doc),options);
}
function paintTemplate(doc,paint){
  doc.workflowType=PAINT;doc.layers=[];doc.assets={};doc.fonts={};doc.guides={};
  delete doc.design;delete doc.imageWorkflow;delete doc.modeling;
  doc.paint=paint;
  return doc;
}
// Seed the initial snapshot before publishing it. Reuse the same native
// commands as the editors so creation does not consume an undo step.
export async function initializeTemplate(doc,key,canvas){
  if(!Object.hasOwn(projectTemplates,key))throw Error('不支持的工程模板');
  const operations=[];
  if(key==='general'||key==='product'){
    // The Rust GLB registrar measures the complete scene, including imported transforms.
    const file=path.join(path.dirname(doc.source.reviewSource),'registration.json');
    const {cameras:{center,views:{top:{span}}}}=JSON.parse(await fsp.readFile(file,'utf8'));
    const studio=key==='product',lights=presetRenderLights('studio').slice(0,studio?3:1);
    const eye=[.86,studio ? .47 : .72,1.12].map((v,i)=>center[i]+v*span);
    const camera={projection:'perspective',eye,target:center,up:[0,1,0],fov:38,orthoHeight:span};
    const lighting={...renderLightingDefaults,preset:'custom',lights,
      ...(studio?{ground:{...studioGroundDefaults,enabled:true}}:{})};
    operations.push({op:'renderCamera',camera},{op:'renderLighting',lighting});
    if(studio)operations.push({op:'renderPreset',preset:captureRenderPreset({size:'custom',width:2400,height:1800,framing:'saved'})});
  }
  if(key==='texture')operations.push({op:'add',kind:'paint',patch:{name:'绘制层'}});
  if(key==='drawing'){
    const {width=2048,height=2048}=canvas??{},documentId=crypto.randomUUID();
    operations.push({op:'image',action:'create',documentId,patch:{name:'画布',width,height}},
      {op:'image',action:'addLayer',documentId,layerId:crypto.randomUUID(),kind:'pixel'});
  }
  return operations.length?applyOperations(doc,operations):doc;
}
export async function createPaint({sourceProjectId,name,modelTemplate,workingColorSpace,projectTemplate,canvas}){
  const title=typeof name==='string'?name.trim().slice(0,100):'';
  const working=checkedProjectColorSpace(workingColorSpace);
  if(projectTemplate!==undefined){
    if(typeof projectTemplate!=='string'||!Object.hasOwn(projectTemplates,projectTemplate))throw Error('不支持的工程模板');
    if(sourceProjectId||modelTemplate!==undefined)throw Error('请选择一种模型来源');
    const {shape,label}=projectTemplates[projectTemplate];
    const next=structuredClone(await primitiveRegistration(shape??'empty'));
    if(working)next.paint.workingColorSpace=working;
    await initializeTemplate(next,projectTemplate,canvas);
    if(!title)next.untitled=true;
    return forkProject(next.id,next,title||'未命名 · '+label);
  }
  if(modelTemplate!==undefined){
    if(sourceProjectId)throw Error('请选择一种模型来源');
    if(typeof modelTemplate!=='string'||!Object.hasOwn(modelTemplates,modelTemplate))throw Error('不支持的模型模板');
    const document=await primitiveRegistration(modelTemplate);
    const next=working?{...document,paint:{...document.paint,workingColorSpace:working}}:document;
    return forkProject(document.id,next,title||modelTemplates[modelTemplate]+' · PBR 涂装');
  }
  let doc;
  for(const id of sourceProjectId?[sourceProjectId]:[nativeDemoProjectId]){
    try{doc=read(id);break;}
    catch(error){if(error.code!=='ENOENT')throw error;}
  }
  if(!doc)throw Error(sourceProjectId?'找不到指定的模型工程':'示例模型尚未生成，请先运行 npm run seed:demo');
  if(usesLegacyBlend(doc))throw Object.assign(Error(legacyBlendNotice),{status:422});
  await checkRegisteredSource(doc);
  paintTemplate(doc,{base:{...defaultValues},layers:[],assets:{},...(working?{workingColorSpace:working}:{})});
  return forkProject(doc.id,doc,title||'示例模型 · PBR 涂装');
}
export async function savePaintCopy(doc,request){
  const {revision,name}=fields(request,['revision','name']);
  if(doc.revision!==revision)throw revisionError(doc);
  const title=typeof name==='string'?name.trim():'';
  if(!title||title.length>100||/[\u0000-\u001f\u007f]/.test(title))throw Error('请输入有效的工程名称');
  const {untitled,...snapshot}=doc;
  return forkProject(doc.id,snapshot,title,{copyPaintAssets:true});
}
// The original stack stays in its on-disk location. A secondary stack shares
// project assets and runs through the same commands, compositor and history.
function scopedTextureSet(doc,name){
  const {textureSets,materialGraph,baseChannels,sourceMaterials,...shared}=doc.paint;
  return {...doc,textureSetName:name,source:{...doc.source,material:name},paint:{...shared,...textureSets[name]}};
}
export function textureSetDocument(doc,name){
  if(name===undefined)return doc;
  const primary=processTextureSets({action:'open',primary:doc.source.material,glb:doc.source.format==='glb',name,
    existing:Object.keys(doc.paint.textureSets??{})});
  return primary?doc:scopedTextureSet(doc,name);
}
// Decode an existing material only on the first authored edit, before committing
// any project state. The files become ordinary project assets in the same revision.
export async function prepareTextureSetMaps(doc,request,registered){
  if(doc.source.format!=='glb'||doc.revision!==request.revision||!Array.isArray(request.operations)||!allowedCommands(request.operations))return null;
  const candidates=processTextureSets({action:'seedCandidates',primary:doc.source.material,
    existing:Object.keys(doc.paint.textureSets??{}),commands:request.operations.map(o=>({op:o?.op,name:o?.name,editOp:o?.edit?.op}))});
  if(!candidates.length)return null;
  const slots=registered.textureSlots;
  const overrides=doc.paint.sourceMaterials??{};
  const textured=processTextureSets({action:'seedSlots',candidates,
    slots:Object.fromEntries(candidates.map(name=>[name,slots[name]])),
    marks:candidates.filter(name=>overrides[name]?.mark)});
  if(!textured.length)return null;
  const folder=await fsp.mkdtemp(path.join(projectDir(doc.id),'slot-maps-'));
  try{
    const result=await seedGlbSlotMaps(doc.source.reviewSource,folder,textured.map(name=>({
      name,overrides:overrides[name],layerId:crypto.randomUUID(),allChannels:!!doc.paint.wtBinding
    })));
    return {folder,slots:new Map(Object.entries(result))};
  }catch(error){
    await fsp.rm(folder,{recursive:true,force:true});
    throw error;
  }
}
// One server-issued id identifies all recipients of a world-space layer.
// Expansion runs before slot seeding, but writes stay in a single commitCurrent.
export const mergeChannels=Symbol('mergeChannels');
export const batchId=Symbol('batchId');
const surfaceId=Symbol('surfaceId');
// The wire limit counts user commands, never the number of materials in one
// surface gesture. Only this server can mark its expanded recipient list.
const expandedLists=new WeakSet();
const allowedCommands=operations=>operations.length<=128||expandedLists.has(operations);
function expandSurface(body){
  if(!Array.isArray(body.operations)||!body.operations.some(o=>o?.op==='surface'))return body;
  if(body.operations.length>128)throw Error('制作命令过多');
  const operations=[];
  for(const item of body.operations){
    if(item.op!=='surface'){operations.push(item);continue;}
    const {names,edit}=fields(item,['op','names','edit']);
    if(!Array.isArray(names)||!names.length||names.length!==new Set(names).size||
      names.some(n=>typeof n!=='string'||!n.trim())||edit?.op!=='add'||
      !['decal','paint'].includes(edit.kind)||edit.parentId!=null||
      names.length>1&&edit.kind==='decal'&&(!edit.patch?.projector||edit.patch.space==='uv'))
      throw Error('请指定有效贴图组，跨组贴花须使用表面投射');
    const id=names.length>1?'surface-'+crypto.randomUUID():crypto.randomUUID();
    for(const name of names)operations.push({op:'textureSet',name,edit:structuredClone(edit),[surfaceId]:id});
  }
  expandedLists.add(operations);
  return {...body,operations};
}
function hostsOf(doc,id){
  const names=[doc.source.material,...Object.keys(doc.paint.textureSets??{})];
  return names.filter(name=>(name===doc.source.material?doc.paint:doc.paint.textureSets[name]).layers.some(l=>l.id===id));
}
function updateRecipients(doc,edit,names,compact){
  for(const name of names){
    const target=name===doc.source.material?doc:scopedTextureSet(doc,name);
    applyOperations(target,[structuredClone(edit)],undefined,{compact,replica:true});
    if(target!==doc){
      const {layers,materialGraph}=target.paint;
      if(layers.length||materialGraph)doc.paint.textureSets[name].layers=layers;
      else delete doc.paint.textureSets[name];
    }
  }
  if(doc.paint.textureSets&&!Object.keys(doc.paint.textureSets).length)delete doc.paint.textureSets;
}
export function installSlotSeeds(doc,seeds){
  if(!seeds)return;
  const files=Array.from(seeds.slots.values(),({directory,paint})=>[directory,Object.keys(paint.assets)]);
  if(!installProjectSlotAssets(projectDir(doc.id),path.basename(seeds.folder),files))
    throw Error('无法安装原材质贴图');
}
function openSlotEdit(doc,name,registered,seeds,addingLayer){
  const glb=doc.source.format==='glb',slot=registered?.textureSlots[name];
  const seed=seeds?.slots.get(name)?.paint;
  const existingAssets=Object.fromEntries(Object.values(seed?.assets??{}).map(({id})=>[id,asset(doc,id)]));
  const setup=processTextureSets({action:'initialize',glb,slot,addingLayer,
    existing:Object.hasOwn(doc.paint.textureSets??{},name),overrides:doc.paint.sourceMaterials?.[name],seed,existingAssets});
  if(setup){
    if(doc.paint.wtBinding)hideWtReference(setup.layers);
    Object.assign(doc.paint.assets,setup.assets);
    doc.paint.textureSets={...doc.paint.textureSets,[name]:{base:setup.base,layers:setup.layers}};
  }
  return scopedTextureSet(doc,name);
}
// For a first UDIM stroke on an untouched GLB material, read its source
// maps without creating a layer, publishing assets or taking an undo step.
export async function tileBasePreview(doc,{textureSet:name,revision}){
  if(typeof name!=='string'||name===doc.source.material||Object.hasOwn(doc.paint.textureSets??{},name))return null;
  if(doc.revision!==revision)throw revisionError(doc);
  const registered=await renderSceneObjects(doc);
  if(!Object.hasOwn(registered.textureSlots,name))throw Error('请选择可绘制的纹理集');
  const operations=[{op:'textureSet',name,edit:{op:'add'}}];
  const seeds=await prepareTextureSetMaps(doc,{revision,operations},registered);
  const cleanup=async()=>{if(seeds)await fsp.rm(seeds.folder,{recursive:true,force:true});};
  try{
    const view=openSlotEdit({...doc,paint:{...doc.paint,assets:{...doc.paint.assets}}},name,registered,seeds,true);
    const seed=seeds?.slots.get(name),assets={};
    for(const entry of Object.values(seed?.paint.assets??{}))
      assets[entry.id]=path.join(seeds.folder,String(seed.directory),entry.file);
    return {view,assets,[Symbol.asyncDispose]:cleanup};
  }catch(error){await cleanup();throw error;}
}
function writeSlot(doc,scoped,{removeEmpty=false}={}){
  if(doc===scoped)return;
  const name=scoped.textureSetName,{base,baseChannels,layers,materialGraph,surfaceBindings}=scoped.paint;
  // pinSurfaceInputs on a scoped document sees only this stack. Merge new
  // projection bindings before pruning against all stacks at commit time.
  for(const key of ['materials','imageDocuments'])if(scoped.paint[key]!==undefined)doc.paint[key]=scoped.paint[key];
  if(surfaceBindings)doc.paint.surfaceBindings={...doc.paint.surfaceBindings,...surfaceBindings};
  if(!removeEmpty||layers.length||materialGraph){
    doc.paint.textureSets[name]={base,layers,...(baseChannels?{baseChannels}:{}),...(materialGraph?{materialGraph}:{})};
  }else{
    delete doc.paint.textureSets[name];
    if(!Object.keys(doc.paint.textureSets).length)delete doc.paint.textureSets;
  }
}
// File-backed edits (text, images and masks) must seed and publish the slot
// in the same undo record as their asset, even on a previously untouched GLB.
export async function withSlotAssets(doc,request,action){
  const {textureSet:name,revision}=request;
  if(name===undefined||name===doc.source.material)return action(doc,(next,edit)=>edit(next));
  if(doc.revision!==revision)throw revisionError(doc);
  const add={op:'textureSet',name,edit:{op:'add'}};
  processTextureSets({action:'edit',primary:doc.source.material,command:{keys:Object.keys(add),name,editOp:'add'}});
  const registered=await renderSceneObjects(doc);
  const seeds=await prepareTextureSetMaps(doc,{revision,operations:[add]},registered);
  try{
    const view=openSlotEdit({...doc,paint:{...doc.paint,assets:{...doc.paint.assets}}},name,registered,seeds,true);
    return await action(view,(next,edit)=>{
      const scoped=openSlotEdit(next,name,registered,seeds,true);
      edit(scoped);
      writeSlot(next,scoped);
      pinSurfaceInputs(next);
      validate(next);
      installSlotSeeds(next,seeds);
    });
  }finally{if(seeds)await fsp.rm(seeds.folder,{recursive:true,force:true});}
}
function applyTextureSet(doc,operation,compact,seeds,registered,created){
  const {name,edit}=operation;
  const primary=processTextureSets({action:'edit',primary:doc.source.material,command:{keys:patchKeys(operation),name,
    editOp:edit?.op,imageAction:edit?.action}});
  const operationId=operation[surfaceId]??operation[batchId];
  function applySlotEdit(target){
    if(edit.op==='instance'){
      fields(edit,['op','id','sourceSet']);
      const stack=edit.sourceSet===doc.source.material?doc.paint:
        Object.hasOwn(doc.paint.textureSets??{},edit.sourceSet)?doc.paint.textureSets[edit.sourceSet]:null;
      const source=stack?.layers.find(l=>l.id===edit.id);
      if(!source||edit.sourceSet===name)throw Error('请选择另一个纹理集');
      requireUnlocked(stack.layers,source);
      if(source.instanceId&&target.paint.layers.some(l=>l.instanceId===source.instanceId))
        throw Error('目标纹理集已有此实例');
      if(source.kind==='group'){
        instanceFolder(stack.layers,source,target.paint.layers,created);
        return;
      }
      if(source.kind!=='fill')throw Error('请选择填充层或文件夹进行实例化');
      const patch=instancePatch(source);
      const added=[];
      applyOperations(target,[{op:'add',kind:'fill',patch:{...patch,name:source.name}}],undefined,{compact,created:added});
      added[0].instanceId=source.instanceId??=crypto.randomUUID();
      created?.push(added[0]);
      return;
    }
    let operation=edit;
    if(edit.op==='update'&&patchKeys(edit.patch?.values)?.length){
      const layer=target.paint.layers.find(layer=>layer.id===edit.id);
      operation={...edit,patch:{...edit.patch,values:{...layer?.values,...edit.patch.values}}};
    }
    applyOperations(target,[operation],undefined,{compact,created,root:doc,replica:true,issuedId:operationId});
  }
  if(primary){applySlotEdit(doc);return;}
  // Synchronous CLI edits can only change a layer in an existing stack.
  // Creating or seeding a material still requires registered scene geometry.
  const existingUpdate=!registered&&doc.source.format==='glb'&&edit.op==='update'&&
    Object.hasOwn(doc.paint.textureSets??{},name)&&doc.paint.textureSets[name].layers.some(layer=>layer.id===edit.id);
  const scoped=existingUpdate?textureSetDocument(doc,name):openSlotEdit(doc,name,registered,seeds,['instance','add','addMasked','base','baseChannels','shader','image'].includes(edit.op));
  applySlotEdit(scoped);
  writeSlot(doc,scoped,{removeEmpty:edit.op==='remove'||edit.op==='shader'&&!edit.graph});
}

function checkedTextureSetNames(sets,primary){
  return processTextureSets({action:'stored',primary,sets:patchKeys(sets)?.map(name=>({
    name,keys:patchKeys(sets[name]),layersArray:Array.isArray(sets[name]?.layers)
  }))??null});
}
function validate(doc,{unpackBlocks=false,checkPending=true,checkRender=true}={}){
  if(doc.paint.textureSets!==undefined){
    const sets=doc.paint.textureSets;
    for(const name of checkedTextureSetNames(sets,doc.source?.material)){
      const {textureSets,materialGraph,baseChannels,...shared}=doc.paint;
      const stack={...shared,...sets[name]};
      validateMaterialStack({...doc,paint:stack},{checkPending});
      compileMaterialGraph(stack.materialGraph,stack.assets);
    }
  }
  if(!doc.textureSetName&&doc.paint.designSystem?.groups)componentAction(doc.paint,'validate');
  if(!doc.textureSetName&&doc.paint.designSystem?.tileLinks!==undefined){
    const groups=doc.paint.designSystem.tileLinks,used=new Set();
    if(!Array.isArray(groups)||groups.length>doc.paint.layers.length)throw Error('材质联动记录无效');
    for(const g of groups){
      if(!Array.isArray(g)||g.length<2||g.length>128)throw Error('材质联动成员无效');
      for(const k of g){
        if(typeof k!=='string'||used.has(k)||!doc.paint.layers.some(l=>l.id===k&&l.kind==='fill'))throw Error('材质联动图层缺失或重复');
        used.add(k);
      }
    }
  }
  validateViews(doc.paint);
  validateObjectNames(doc.paint.objectNames);
  validateObjectShading(doc.paint.objectShading);
  validateSceneCollections(doc.paint.sceneCollections);
  for(const {mark} of Object.values(doc.paint.sourceMaterials||{}))if(mark&&(!asset(doc,mark.image)||!asset(doc,mark.coverage)))throw Error('缺少投影标记素材');
  if(doc.paint.sourceMaterials!==undefined)checkSourceMaterials(doc.paint.sourceMaterials,doc.source?.material);
  if(checkRender)normalizeProjectRender(doc.paint);
  for(const [id,entry] of Object.entries(textFontRegistry(doc)))checkedFontEntry(id,entry);
  validateSurfaceBindings(doc.paint);
  validateLibraries(doc.paint);
  validateImageDocuments(doc.paint,{checkStroke:validatePaintStroke,checkedUVTransform:validateSelectionTransform,
    unpackStrokeBlock:unpackBlocks?unpackStrokeBlock:undefined,checkPending});
  compileMaterialGraph(doc.paint.materialGraph,doc.paint.assets);
  return validateMaterialStack(doc,{checkPending});
}
function validateMaterialStack(doc,{checkPending}){
  const {base,baseChannels,layers,assets,materials}=doc.paint;
  const order=validateMaterialStackProperties({base,baseChannels,
    assets:Object.keys(assets).filter(id=>assets[id]),materials:Object.keys(materials??{}),
    layers:layers.map(({strokes,maskStrokes,surfaceBinding,text,name,...properties})=>({
      ...properties,name:typeof name==='string'&&name.length<=100?
        Array.from({length:name.length},(_,index)=>name.charCodeAt(index)):null
    }))
  });
  const groups=[];
  for(const layer of layers){
    for(const [key,mask] of [['strokes',false],['maskStrokes',true]]){
      const strokes=layer[key]??[];
      const stored=checkPending?strokes:strokes.filter(isStrokeBlock);
      if(stored.length)groups.push([mask,stored.map(strokeStorageEntry)]);
    }
    if(layer.kind!=='group'&&layer.text!==undefined&&
       (layer.space!=='uv'||!isDeepStrictEqual(checkedText(layer.text,textFontRegistry(doc)),layer.text)))
      throw Error('文字层属性无效');
  }
  if(groups.length)validateStrokeStorage({groups,spatial:true,checkPending});
  return order;
}
export {validate as validateProjectPaint};
// Keep the same layer validators and native glyph staging for candidate edits.
// These helpers operate on a private draft. Only its caller publishes a revision.
export {applyOperations as applyDraftOperations,withRenderedText,ensurePaintAsset};
const lockedError=owner=>Object.assign(Error('「'+owner.name+'」已锁定'),{status:423});
function requireUnlocked(layers,...items){
  for(const item of items){
    const owner=layerLockOwner(layers,item);
    if(owner)throw lockedError(owner);
  }
}
function applyImageOperation(doc,operation){
  if(['resizeCanvas','cropCanvas','resizeImage','remove'].includes(operation.action)&&
     doc.paint.surfaceDesigns?.some(d=>d.imageDocumentId===operation.documentId))
    throw Error('画布绑定了表面设计稿，请从稿件使用「扩大画布」，不能直接改尺寸或删除');
  const clone=operation.action==='stroke'?operation.stroke?.clone:undefined;
  if(clone?.asset!==undefined)registerImageSnapshot(doc,clone.asset,'像素取样');
  if(clone?.backdrop!==undefined)registerImageSnapshot(doc,clone.backdrop,'修复画笔目标取样');
  for(const coverage of imageCoverageSources(operation))registerImageSnapshot(doc,coverage,'选区覆盖图',true);
  imageDocumentOperation(doc.paint,operation);
}
// Keep the original UV space of a copied layer or mask. A mask may be
// moved to a layer created after the unwrap, with its own, newer artwork.
function editLayoutBindings(doc,edit){
  for(const change of doc.paint.uvTransfers??[]){
    if(change.material===doc.source.material)edit(change.layers);
  }
}
// Rust builds the subtree and remaps parent IDs and internal anchor references.
// Keep masks local, including on nested folders. Geometry IDs belong to the source slot.
function instanceFolder(layers,folder,destination,created){
  const {copies,name}=planMaterialLayers('materialCopy',layers,{targetId:folder.id});
  const originals=copies.map(c=>layers[c.source]);
  requireUnlocked(layers,...originals);
  const existing=new Set(destination.map(l=>l.instanceId).filter(Boolean));
  if(originals.some(l=>existing.has(l.instanceId)))throw Error('目标纹理集已有此文件夹中的实例');
  const added=applyMaterialLayers({duplicate:{name,copies:copies.map(({source,parent,anchors})=>({
    layer:layers[source],id:crypto.randomUUID(),parent,anchors
  }))}});
  added[0].name=folder.name;
  added[0].parentId=null;
  for(const [index,item] of added.entries()){
    delete item.geometryMask;
    item.instanceId=originals[index].instanceId??=crypto.randomUUID();
  }
  destination.push(...added);
  created?.push(...added);
}
function detachInstance(root,layers,current){
  const items=[current];
  if(current.kind==='group'){
    const peers=new Set();
    for(const stack of [root.paint,...Object.values(root.paint.textureSets??{})]){
      const other=stack.layers.find(l=>l!==current&&l.instanceId===current.instanceId);
      if(!other)continue;
      const {copies}=planMaterialLayers('materialCopy',stack.layers,{targetId:other.id});
      for(const {source} of copies)peers.add(stack.layers[source].instanceId);
    }
    const {copies}=planMaterialLayers('materialCopy',layers,{targetId:current.id});
    for(const {source} of copies.slice(1)){
      const child=layers[source];
      if(child.instanceId&&peers.has(child.instanceId))items.push(child);
    }
  }
  requireUnlocked(layers,...items);
  for(const item of items)delete item.instanceId;
  unlinkSingletons(root.paint);
}
function instancePatch(layer,keys){
  const {name,maskStrokes,maskEffects,strokes,text,...source}=layer;
  return processTextureSets({action:'instance',source,keys});
}
function syncInstances(root,source,keys){
  if(!source.instanceId)return;
  const patch=instancePatch(source,keys);
  if(!Object.keys(patch).length)return;
  for(const stack of [root.paint,...Object.values(root.paint.textureSets??{})]){
    for(const item of stack.layers){
      if(item===source||item.instanceId!==source.instanceId)continue;
      requireUnlocked(stack.layers,item);
      Object.assign(item,structuredClone(patch));
    }
  }
}
function unlinkSingletons(paint){
  const groups=new Map();
  for(const stack of [paint,...Object.values(paint.textureSets??{})]){
    for(const item of stack.layers)if(item.instanceId)
      groups.set(item.instanceId,groups.has(item.instanceId)?null:item);
  }
  for(const item of groups.values())if(item)delete item.instanceId;
}
export function applyMaskPreset(view,id,preset){
  const layer=view.paint.layers.find(l=>l.id===id);
  if(!layer)throw Error('请先选中要应用智能蒙版的图层');
  requireUnlocked(view.paint.layers,layer);
  const effects=preset.layers[0].maskEffects.map(e=>({...e,id:crypto.randomUUID()}));
  applyOperations(view,[{op:'update',id,patch:{maskEnabled:true,maskEffects:[...(layer.maskEffects||[]),...effects]}}]);
}

function componentAction(p,action,id,reproject=[],copies=[],keys=[]){
  const groups=p.designSystem?.groups??[];
  const result=componentPlan({action,id,groups,keys,copies,
    layers:p.layers.map(({id,kind,parentId,instanceId})=>({id,kind,parentId,instanceId}))});
  if(action==='validate')return;
  for(const [from,to,paths] of result.edits){
    const source=p.layers.find(l=>l.id===from),target=p.layers.find(l=>l.id===to);
    requireUnlocked(p.layers,target);
    for(const path of paths){
      const [key,part]=path.split('.');
      if(part){
        const field=target[key]={...target[key]};
        if(Object.hasOwn(source[key]??{},part))field[part]=structuredClone(source[key][part]);
        else delete field[part];
      }else{
        if(key==='image'&&(target.text||source.text))throw Error('文字图层不能替换为组件图片');
        if(Object.hasOwn(source,key))target[key]=structuredClone(source[key]);
        else delete target[key];
        if(key==='projector')reproject.push(target.id);
      }
    }
  }
  p.designSystem={...p.designSystem,groups:result.groups};
}

function componentKeys(current,values){
  return Object.keys(values).flatMap(k=>['values','channels'].includes(k)?
    Object.keys(values[k]??{}).filter(c=>current[k]?.[c]!==values[k][c]).map(c=>k+'.'+c):
    JSON.stringify(current[k])===JSON.stringify(values[k])?[]:[k]);
}

// Prepared text comes from the local glyph renderer, never from a JSON property.
export const renderedStyle=Symbol('renderedStyle');
function applyOperations(next,operations,registered,{compact=false,textureSeeds,created,replica=false,issuedId,root=next}={}){
  if(!Array.isArray(operations)||!operations.length||!allowedCommands(operations))throw Error('需要 1–128 条制作命令');
  const p=next.paint,reproject=[];
  for(const o of operations){
    const {op,id,patch}=o;
    if(op==='linkTiling'){
      fields(o,['op','id','ids']);
      const members=o.ids;
      if(!Array.isArray(members)||members.length>128||members.some(k=>typeof k!=='string')||new Set(members).size!==members.length)
        throw Error('请检查联动图层');
      const source=p.layers.find(l=>l.id===id);
      if(!source||source.kind!=='fill'||source.instanceId||source.id.startsWith('surface-'))throw Error('请选择独立填充层');
      requireUnlocked(p.layers,source);
      if(next.textureSetName)throw Error('请在主贴图组设置联动');
      const links=p.designSystem?.tileLinks??[];
      const old=links.find(g=>g.includes(id));
      const group=members.length?[id,...members.filter(k=>k!==id)]:[];
      const retained=links.filter(g=>g!==old);
      if(group.length&&group.length<2)throw Error('至少选两层');
      if(!members.length&&old){
        const rest=old.filter(k=>k!==id);
        if(rest.length>1)retained.push(rest);
      }
      for(const k of group){
        const l=p.layers.find(row=>row.id===k);
        if(!l||l.kind!=='fill'||l.instanceId||l.id.startsWith('surface-')||l.fillProjection?.mode&&l.fillProjection.mode!=='uv'||retained.some(g=>g.includes(k)))
          throw Error('仅可联动同一贴图组中未占用的 UV 填充层');
        requireUnlocked(p.layers,l);
      }
      if(group.length){
        for(const k of group.slice(1)){
          const l=p.layers.find(row=>row.id===k);
          for(const attr of ['tiling','mask','maskBase','maskEnabled']){
            if(Object.hasOwn(source,attr))l[attr]=structuredClone(source[attr]);
            else delete l[attr];
          }
        }
        retained.push(group);
      }
      if(retained.length)p.designSystem={...p.designSystem,tileLinks:retained};else delete p.designSystem?.tileLinks;
      continue;
    }
    const edit=op==='textureSet'?o.edit:o;
    if(!replica&&typeof edit?.id==='string'&&edit.id.startsWith('surface-')&&
       ['update','stroke','remove','removeMask'].includes(edit.op)){
      const names=hostsOf(next,edit.id);
      if(!names.includes(op==='textureSet'?o.name:next.source.material))throw Error('目标组中没有此关联图层');
      // UV coordinates belong to a single map. World strokes and layer
      // properties still share the same identity and atomic history entry.
      const localUV=edit.op==='stroke'&&edit.stroke?.uv;
      updateRecipients(next,edit,localUV?[op==='textureSet'?o.name:next.source.material]:names,compact);
      continue;
    }
    if(op==='textureSet'){applyTextureSet(next,o,compact,textureSeeds,registered,created);continue;}
    if(op==='detachInstance'){
      fields(o,['op','id']);
      const current=p.layers.find(l=>l.id===id);
      if(!current?.instanceId)throw Error('图层未关联其他纹理集');
      detachInstance(root,p.layers,current);
      continue;
    }
    if(op==='sourceMaterial'){
      if(Object.hasOwn(p.textureSets??{},o.name)&&(!patch||['color','metallic','roughness','mark'].some(k=>Object.hasOwn(patch,k))))
        throw Error('此材质槽已有贴图组，请在「贴图组」中选择后编辑图层');
      fields(o,['op','name','patch']);
      if(next.source.format!=='glb')throw Error('无法编辑该模型材质');
      const records=editSourceMaterial(p.sourceMaterials,next.source.material,registered,o);
      if(Object.keys(records).length)p.sourceMaterials=records;else delete p.sourceMaterials;
      continue;
    }
    if(op==='shadeObjects'){changeObjectShading(p,o);continue;}
    if(op==='renameObjects'){validateObjectNames(o.names);if(!o.names||!Object.keys(o.names).length)throw Error('请选择物体');p.objectNames={...p.objectNames,...o.names};continue;}
    if(op==='sceneCollections'){const updated=applySceneCollectionsCommand(p.sceneCollections,o);if(updated)p.sceneCollections=updated;else delete p.sceneCollections;continue;}
    if(isProjectRenderCommand(op)){
      applyProjectRender(p,o,registered?.visibility);
      if(op==='textureLayout')for(const layout of Object.values(p.textureLayout||{})){
        for(const t of layout.tiles)for(const map of [t,...Object.values(t.maps??{})]){
          if(map.asset&&!asset(next,map.asset))throw Error('UDIM 贴图不存在 · '+t.number);
        }
      }
      continue;
    }
    if(op==='image'){
      applyImageOperation(next,o);
      if(o.action==='bind'&&o.materialLayerId){
        const layer=p.layers.find(item=>item.id===o.materialLayerId);
        if(layer?.instanceId)syncInstances(root,layer,['documentMaps','channels','maps']);
      }
      continue;
    }
    if(op==='library'){libraryOperation(p,o);continue;}
    if(op==='shader'){if(o.graph===undefined)throw Error('请提供完整节点材质或 null');compileMaterialGraph(o.graph,p.assets);if(o.graph==null)delete p.materialGraph;else p.materialGraph=structuredClone(o.graph);continue;}
    if(op==='baseChannels'||op==='base'){
      p[op]=applyMaterialLayers({base:{previous:p[op],patch}});
      continue;
    }
    if(op==='addScopedDecal'){
      fields(o,['op','patch','hit','protectedHits','parentId']);
      fields(patch,['name','image','projector']);
      if(!patch.projector||!Array.isArray(o.protectedHits)||o.protectedHits.length>8)
        throw Error('贴花范围无效');
      const layerFields={...patch,maskEnabled:true,maskBase:0};
      const edit=editMaterialProperties('materialAdd',p.layers,{
        newId:crypto.randomUUID(),kind:'decal',targetId:o.parentId,materialEdit:{}
      },layerFields);
      const strokes=[{region:'mesh',hit:o.hit,value:1,opacity:1},
        ...o.protectedHits.map(hit=>({region:'polygon',hit,value:0,opacity:1}))];
      for(const stroke of strokes)validatePaintStroke(stroke,true);
      p.layers.splice(edit.plan.index,0,{...edit.fields,maskStrokes:strokes});
      continue;
    }
    if(op==='add'||op==='addMasked'||op==='group'){
      const grouping=op==='group',newId=issuedId??o[batchId]??crypto.randomUUID();
      const placement=o.placement===null?{}:o.placement;
      const edit=editMaterialProperties(grouping?'materialGroup':'materialAdd',p.layers,{
        ids:grouping?(o.ids===undefined?[id]:o.ids):undefined,newId,
        targetId:o.parentId,kind:o.kind,materialEdit:{placement}
      },patch);
      // Create the fill and its UV mask in one undoable edit. Never expose an
      // unmasked intermediate layer or require callers to predict layer IDs.
      if(op==='addMasked'){
        if(o.kind!=='fill'||o.stroke?.uv!==true||!o.stroke.rect)throw Error('请指定填充层 UV 蒙版');
        validatePaintStroke(o.stroke,true);
        edit.fields.maskStrokes=[o.stroke];
      }
      // Commit a new local layer and its first mark in the same history entry.
      if(o.initialStroke!==undefined){
        if(op!=='add'||o.kind!=='paint'||o.initialStroke?.marking||issuedId?.startsWith('surface-'))
          throw Error('首笔仅支持独立绘画图层');
        const s=o.initialStroke;
        const stroke=s?.uv===true?{...s,values:{...edit.fields.values,...s.values},
          channels:{...Object.fromEntries(Object.keys(edit.fields.channels).map(k=>[k,false])),...s.channels}}:s;
        validatePaintStroke(stroke,false);
        edit.fields.strokes=[stroke];
      }
      for(const index of edit.plan.selected??[])p.layers[index].parentId=newId;
      if(o[renderedStyle])edit.fields.text=o[renderedStyle];
      p.layers.splice(edit.plan.index,0,edit.fields);
      created?.push(edit.fields);
      continue;
    }
    if(op==='arrange'){
      const plan=planMaterialLayers('materialArrange',p.layers,{ids:o.ids===undefined?[id]:o.ids,
        targetId:o.parentId,anchorId:o.anchorId,placement:o.placement});
      p.layers=applyMaterialLayerArrangement(p.layers,plan);
      continue;
    }
    if(op==='updateMark'){
      fields(o,['op','id','stroke','convert','patch']);
      const item=p.layers.find(layer=>layer.id===id);
      const target=markingLayer(item,p,next.source.material);
      if(!target)throw Error('请选择参数化图形或仅含一个实心 UV 选区的填充层');
      requireUnlocked(p.layers,item);
      if(target.blocked)throw Error(target.blocked);
      if(target.convert!==(o.convert===true))throw Error('替换原有 UV 选区需要明确选择「转换为参数化图形」');
      if(!o.stroke?.marking)throw Error('缺少参数化图形参数');
      validatePaintStroke(o.stroke,true);
      if(patch!==undefined){
        fields(patch,['name','values']);
        const changes={...patch};
        if(patch.values!==undefined)changes.values={...item.values,...fields(patch.values,['color','metallic','roughness'])};
        const edit=editMaterialProperties('materialUpdate',p.layers,{targetId:id},changes,item);
        Object.assign(item,edit.fields);
        syncInstances(root,item,Object.keys(edit.fields));
      }
      item.maskStrokes[0]=o.stroke;
      created?.push(item);
      continue;
    }
    if(op==='remove'){
      const plan=planMaterialLayers('materialRemove',p.layers,{targetId:id});
      p.layers=applyMaterialLayerArrangement(p.layers,plan);
      editLayoutBindings(next,records=>{
        const kept=new Set(p.layers.map(layer=>layer.id));
        for(let i=records.length-1;i>=0;i--)if(!kept.has(records[i].id))records.splice(i,1);
      });
      continue;
    }
    if(op==='version'){
      fields(o,['op','action','name','id','layerId']);
      if(next!==root||next.textureSetName||operations.length!==1)throw Error('方案须独立提交');
      changeVersion(next,o,created);
      continue;
    }
    if(op==='component'){
      fields(o,['op','id','action']);
      const current=p.layers.find(l=>l.id===id);
      if(next.textureSetName||!current||!['create','copy','detach','reset'].includes(o.action))throw Error('请选择主贴图组中的组件');
      requireUnlocked(p.layers,current);
      if(o.action!=='copy'){
        componentAction(p,o.action,id,reproject);
        continue;
      }
    }
    if(op==='duplicate'||op==='component'){
      const {index,copies,name}=planMaterialLayers('materialCopy',p.layers,{targetId:id});
      const layers=applyMaterialLayers({duplicate:{name,copies:copies.map(({source,parent,anchors})=>({
        layer:p.layers[source],id:crypto.randomUUID(),parent,anchors
      }))}});
      editLayoutBindings(next,records=>{
        for(const [i,copy] of copies.entries()){
          const original=records.find(item=>item.id===p.layers[copy.source].id);
          if(original)records.push({...original,id:layers[i].id});
        }
      });
      const links=op==='component'?copies.map(({source},i)=>({source:p.layers[source].id,target:layers[i].id})):null;
      p.layers.splice(index,0,...layers);
      if(links){
        created?.push(...layers);
        componentAction(p,'copy',id,reproject,links);
      }
      if(Object.hasOwn(o,'copyProjector')){
        const copy=layers[0];
        if(layers.length!==1||copy.kind!=='decal'||!copy.projector||copy.instanceId||!o.copyProjector)
          throw Error('只能拖动复制单个独立投射贴花');
        const update=editMaterialProperties('materialUpdate',p.layers,{targetId:copy.id},{projector:o.copyProjector},copy);
        Object.assign(copy,update.fields);
        reproject.push(copy.id);
      }
      continue;
    }
    if(op==='move'){
      const order=planMaterialLayers('materialMove',p.layers,{targetId:id,index:o.index});
      p.layers=order.map(index=>p.layers[index]);
      continue;
    }
    if(op==='update'){
      const current=p.layers.find(layer=>layer.id===id);
      if(o[mergeChannels]&&current){
        for(const key of ['values','channels'])patch[key]={...current[key],...patch[key]};
      }
      const {plan,fields:values}=editMaterialProperties('materialUpdate',p.layers,{targetId:id},patch,current);
      const item=p.layers[plan.index];
      if(plan.clearText)delete item.text;
      if(plan.reproject)reproject.push(item.id);
      const keys=!next.textureSetName&&p.designSystem?.groups?.length?componentKeys(item,values):[];
      Object.assign(item,values);
      if(o[renderedStyle])item.text=o[renderedStyle];
      const peers=!next.textureSetName&&p.designSystem?.tileLinks?.find(g=>g.includes(id));
      if(peers){
        if(item.fillProjection?.mode&&item.fillProjection.mode!=='uv')throw Error('更改投影前请先解除平铺联动');
        const shared=['tiling','mask','maskBase','maskEnabled'].filter(k=>Object.hasOwn(patch,k));
        if(shared.length)for(const other of peers){
          if(other===id)continue;
          const l=p.layers.find(x=>x.id===other);
          if(!l)throw Error('联动图层缺失');
          requireUnlocked(p.layers,l);
          for(const k of shared){
            if(Object.hasOwn(item,k))l[k]=structuredClone(item[k]);else delete l[k];
          }
        }
      }
      if(keys.length)componentAction(p,'update',id,reproject,[],keys);
      syncInstances(root,item,Object.keys(values));
      continue;
    }
    if(op==='transferMask'||op==='removeMask'){
      const operation=op==='transferMask'?'materialTransferMask':'materialRemoveMask';
      const {edits}=planMaterialLayers(operation,p.layers,{targetId:id,
        materialEdit:{keys:Object.keys(o),sourceId:o.sourceId,copy:typeof o.copy==='boolean'?o.copy:undefined}});
      const sources=edits.map(([,origin])=>origin===null?null:
        Object.fromEntries(materialMaskFields.map(key=>[key,p.layers[origin][key]])));
      const changes=applyMaterialLayers({masks:{sources}});
      editLayoutBindings(next,records=>{
        const snapshot=new Map(records.map(({id,mask,strokes})=>[id,{mask,strokes}]));
        for(const [target,origin] of edits){
          const id=p.layers[target].id;
          const source=origin===null?null:snapshot.get(p.layers[origin].id);
          const entry=records.find(item=>item.id===id);
          if(entry)Object.assign(entry,source??{mask:null,strokes:0});
          else if(source)records.push({id,paint:0,mask_only:true,...source});
        }
      });
      for(const [index,[target]] of edits.entries()){
        const item=p.layers[target],{remove,patch}=changes[index];
        for(const key of remove)delete item[key];
        Object.assign(item,patch);
      }
      continue;
    }
    if(op==='transformUV'||op==='clearUV'){
      const transform=op==='transformUV';
      const {index,stroke}=planMaterialLayers(transform?'materialTransformUv':'materialClearUv',p.layers,
        {targetId:id,selection:transform?o.transform:o});
      p.layers[index].strokes.push(stroke);
      continue;
    }
    if(op==='stroke'){
      if(o.stroke?.marking)throw Error('参数化图形需要独立填充层');
      const {index,field,mask}=planMaterialLayers('materialStroke',p.layers,{targetId:id,selection:o.target});
      validatePaintStroke(o.stroke,mask);
      (p.layers[index][field]??=[]).push(o.stroke);
      continue;
    }
    throw Error('制作命令无效');
  }
  if(!next.textureSetName&&p.designSystem?.tileLinks&&operations.some(o=>o.op==='remove')){
    const ids=new Set(p.layers.map(l=>l.id));
    p.designSystem.tileLinks=p.designSystem.tileLinks.map(g=>g.filter(k=>ids.has(k))).filter(g=>g.length>1);
    if(!p.designSystem.tileLinks.length)delete p.designSystem.tileLinks;
  }
  if(next===root&&operations.some(o=>o.op==='remove'||o.edit?.op==='remove'))unlinkSingletons(root.paint);
  pinSurfaceInputs(next,{reproject});
  if(operations.some(o=>o.op==='image'))reconcileViews(p);
  const stackOrder=validate(next,{checkPending:!compact});
  if(compact)compactPaintStrokes(p);
  p.layers=stackOrder.map(index=>p.layers[index]);
  return next;
}
export function applyPlacedMaterial(doc,materialId,placement){
  const existing=new Set(doc.paint.layers.map(layer=>layer.id));
  const atTop=placement?.zone==='top'&&Object.keys(placement).length===1;
  applyOperations(doc,[libraryFill(doc.paint,materialId,atTop?{}:{placement})]);
  return doc.paint.layers.find(layer=>!existing.has(layer.id)).id;
}
// Only new UV text and explicit re-fits adopt the current surface metric.
// Content edits keep the saved transform, including on older projects.
export async function measurePanels(doc,{revision,slot=doc.source.material,regions=[],limit=0,mirror}){
  if(revision!==doc.revision)throw revisionError(doc);
  if(doc.source.format!=='glb')throw Error('测量印刷面需要 GLB 模型');
  if(typeof slot!=='string'||!slot||!Array.isArray(regions)||regions.length>128||
    !Number.isInteger(limit)||!ranged(limit,0,512)||regions.some(r=>!Array.isArray(r)||r.length!==4||!r.every(unit)))
    throw Error('请指定有效的图形区域与材质槽');
  if(mirror!==undefined&&(regions.length!==1||!['x','y','z'].includes(mirror)))throw Error('请选择一块平面和镜像轴');
  const output=await runPaintToolJson(['uv-panels'],'无法测量模型表面',{
    input:{source:doc.source,modeling:doc.modeling,slot,regions,limit,mirror}
  });
  return JSON.parse(output);
}

async function textAxes(doc,places){
  if(!places.length||doc.source?.format!=='glb')return [];
  const points=places.map(place=>{
    if(!place||!unit(place.x)||!unit(place.y))throw Error('文字放置位置无效');
    return [place.x,place.y];
  });
  const output=await runPaintToolJson(['text-uv-axes'],'无法读取文字所在的模型表面',{
    input:{source:doc.source,modeling:doc.modeling,points}
  });
  return JSON.parse(output);
}
function fitTextScale(place,{width,height},[sx,sy]=[1,1]){
  if(!place?.fit)return undefined;
  const edge=Math.max(width,height);
  const scale=Math.min(4,place.fit[0]*edge/(width*sx),place.fit[1]*edge/(height*sy));
  if(scale<.01)throw Error('文字框太小，无法保持比例，请扩大适配区域');
  return scale;
}

// Stage the rendered PNGs before committing. Only the ordinary layer operations
// enter the project transaction, so all shapes and labels share one undo step.
async function drawWithLabels(doc,{revision,operations},preview){
  if(doc.revision!==revision)throw revisionError(doc);
  if(!Array.isArray(operations)||!operations.length||operations.length>64)throw Error('每批需要 1–64 层');
  const axes=await textAxes(doc,operations.filter(o=>o?.op==='fittedText').map(o=>o.placement));
  const edits=[],labels=new Map(),images=new Map(),fonts=textFontRegistry(doc);
  async function prepare(index){
    for(;index<operations.length;index++){
      const item=operations[index];
      if(item.op==='textureSet'&&item.name===doc.source.material&&['addMasked','updateMark'].includes(item.edit?.op)){
        edits.push(item);
        continue;
      }
      if(item.op!=='fittedText'||item.slot!==doc.source.material)throw Error('混合绘制只支持主材质槽上的填充和文字');
      const {x,y,fit}=item.placement??{};
      if(!unit(x)||!unit(y)||!Array.isArray(fit)||fit.length!==2||!fit.every(n=>unit(n)&&n>0))
        throw Error('文字适配区域无效');
      const style=checkedText({...textDefaults,...item.text},fonts);
      return withRenderedText(doc,style,(png,file)=>{
        const {entry}=png;
        images.set(entry.id,{...png,file});
        const uvScale=axes[labels.size];
        labels.set(index,{style,entry});
        edits.push({op:'add',kind:'decal',patch:{image:entry.id,name:item.name??textLayerName(style),
          space:'uv',x,y,uvScale,scale:fitTextScale(item.placement,entry,uvScale)}});
        return prepare(index+1);
      });
    }
    const created=[];
    function apply(next){
      for(const {entry} of images.values())next.paint.assets[entry.id]=entry;
      applyOperations(next,edits,undefined,{created});
      for(const [i,{style}] of labels)created[i].text=style;
      validate(next);
      return next;
    }
    // The staged assets live until this callback finishes. No asset is published
    // and no project transaction is opened when preparing a proof.
    if(preview)return preview(apply(structuredClone(doc)),images);
    const saved=commit(doc.id,revision,next=>{
      apply(next);
      for(const png of images.values())ensurePaintAsset(doc,png);
      return next;
    },'批量绘制图形与文字');
    return {revision:saved.revision,createdLayers:created.map(({id,name,x,y,scale,uvScale=[1,1]},i)=>{
      if(!labels.has(i))return {id,name};
      const {width,height}=labels.get(i).entry,unit=scale/Math.max(width,height)/2;
      const dx=width*unit*uvScale[0],dy=height*unit*uvScale[1];
      return {id,name,bounds:[x-dx,y-dy,x+dx,y+dy]};
    })};
  }
  return prepare(0);
}

export async function previewDrawing(doc,body){
  if(body.textureSet!==doc.source.material)throw Error('试绘需要主材质槽');
  return drawWithLabels(doc,body,async(next,images)=>{
    const input=livePaintInput(next,{revision:body.revision,resolution:512,format:'pbr8'});
    for(const [id,{file}] of images)input.assets[id]=file;
    const direct=await tryCoveragePreview(next,input);
    if(direct!==null)return direct;
    const {source,surfaceSources}=await preparePaintGeometry(next);
    return livePaint({...input,source,surfaceSources});
  });
}

async function applyGlobalStyle(doc,body,receipt,batch){
  const {revision,operations}=body;
  if(revision!==doc.revision)throw revisionError(doc);
  if(operations.length!==1||body.strokeRequestId!==undefined)throw Error('全局样式须单独提交');
  const {palette,bindings}=fields(operations[0],['op','palette','bindings']);
  const plan=resolveStyles(doc.paint,palette,bindings);
  if(plan.labels.length>32)throw Error('一次最多重新生成 32 个文字图层');
  const rendered=[],fonts=textFontRegistry(doc);
  function prepare(i){
    if(i<plan.labels.length){
      const {text,id,documentId}=plan.labels[i];
      const style=checkedText(text,fonts);
      return withRenderedText(doc,style,(png,_,origin)=>{
        rendered.push({id,documentId,style,png,origin});
        return prepare(i+1);
      });
    }
    const saved=commit(doc.id,revision,next=>{
      batch?.prepare(next);
      if(plan.operations.length)applyOperations(next,plan.operations);
      for(const {id,documentId,style,png,origin} of rendered){
        const layers=documentId?next.paint.imageDocuments[documentId].layers:next.paint.layers;
        const layer=layers.find(l=>l.id===id);
        requireUnlocked(layers,layer);
        next.paint.assets[png.entry.id]=png.entry;
        replaceTextLayer(next,layer,style,png.entry,documentId?'asset':'image',origin);
      }
      next.paint.designSystem={...next.paint.designSystem,styles:plan.styles};
      validate(next);
      if(batch){admitEdits(doc,next,revision,{});batch.record(doc,next)}
      for(const {png} of rendered)ensurePaintAsset(doc,png);
      return next;
    },[{op:'globalStyle',ids:bindings.map(b=>b.id)}]);
    return receipt?{revision:saved.revision,createdLayers:[],changes:plan.styles.bindings}:saved;
  }
  return prepare(0);
}

// CLI receipts identify the actual inserted layers, including duplicate names and seeded slots.
export async function runPaintCommands(doc,body,{receipt=false,deferred=false,batch}={}){
  if(Array.isArray(body.operations)&&body.operations.some(o=>o?.op==='globalStyle'))return applyGlobalStyle(doc,body,receipt,batch);
  if(receipt&&Array.isArray(body.operations)&&body.operations.some(o=>o?.op==='fittedText'))
    return drawWithLabels(doc,body);
  const glb=doc.source.format==='glb';
  if(Array.isArray(body.operations)&&body.operations.some(op=>
      (op?.op==='textureSet'?op.edit:op)?.op==='transformDecals')){
    if(body.revision!==doc.revision)throw revisionError(doc);
    if(body.operations.length!==1||body.strokeRequestId!==undefined)throw Error('组合变换必须单独提交');
    const op=body.operations[0],scoped=op.op==='textureSet';
    if(scoped&&(!op.name||Object.keys(op).some(k=>!['op','name','edit'].includes(k))))throw Error('无效的贴图组');
    const edits=scoped?planGroup(textureSetDocument(doc,op.name),op.edit):planGroup(doc,op);
    body={...body,operations:scoped?edits.map(edit=>({op:'textureSet',name:op.name,edit})):edits};
  }
  body=expandSurface(body);
  const usesScene=body.revision===doc.revision&&Array.isArray(body.operations)&&allowedCommands(body.operations)&&body.operations.some(command=>
    command?.op==='renderVisibility'||glb&&(command?.op==='sourceMaterial'||
      command?.op==='textureSet'&&command.name!==doc.source.material));
  const registered=usesScene?await renderSceneObjects(doc):undefined;
  const seeds=usesScene?await prepareTextureSetMaps(doc,body,registered):undefined;
  const created=receipt?[]:undefined;
  const changes=receipt==='design'?[]:undefined;
  try{
    const saved=editPaint(usesScene?read(doc.id):doc,body,registered,seeds,{deferred:deferred&&!receipt,created,changes,batch});
    return receipt?{revision:saved.revision,createdLayers:created,...(changes?{changes}:{})}:saved;
  }finally{
    if(seeds)await fsp.rm(seeds.folder,{recursive:true,force:true});
  }
}

function applyBatches(next,operations,registered,context){
  if(!expandedLists.has(operations)||operations.length<=128)return applyOperations(next,operations,registered,context);
  // Keep batches inside the same commit, sharing IDs, seeds and undo.
  for(let i=0;i<operations.length;i+=128)
    next=applyOperations(next,operations.slice(i,i+128),registered,context);
  return next;
}
export function editPaint(doc,{revision,operations,strokeRequestId,confirmedReplacements},registered,textureSeeds,options={}){
  let receipt;
  if(strokeRequestId!==undefined){
    if(!Array.isArray(operations)||operations.length!==1)
      throw Error('笔触保存编号无效');
    const plan=processStrokeQueue({check:'planReceipt',request:strokeRequestId,operation:strokeHeader(operations[0]?.op==='textureSet'?operations[0].edit:operations[0]),
      expected:revision??null,current:doc.revision,receipts:doc.strokeSaveReceipts??[]},Buffer.from(JSON.stringify(operations)));
    if(plan.action==='replay')return doc;
    if(plan.action==='conflict')throw Object.assign(Error('笔触保存编号已被使用'),{status:409,currentRevision:doc.revision});
    if(plan.action==='stale')throw revisionError(doc);
    receipt=plan.receipt;
  }
  if(doc.revision!==revision)throw revisionError(doc);
  return commitCurrent(doc,revision,next=>{
    const context={compact:true,textureSeeds,created:options.created};
    options.batch?.prepare(next);
    const edited=applyBatches(next,operations,registered,context);
    if(confirmedReplacements!==undefined&&(!Array.isArray(confirmedReplacements)||confirmedReplacements.length>128))
      throw Error('原稿替换确认无效');
    const changes=admitEdits(doc,edited,revision,{confirmedReplacements});
    options.changes?.push(...changes);
    options.batch?.record(doc,edited);
    installSlotSeeds(doc,textureSeeds);
    if(receipt)edited.strokeSaveReceipts=processStrokeQueue({check:'appendReceipt',receipt,receipts:next.strokeSaveReceipts??[]});
    return edited;
  },Array.isArray(operations)?operations.map(o=>({
    op:o?.op,id:o?.id,...(Array.isArray(o?.ids)?{ids:o.ids}:{})
  })):[],undefined,{deferred:Boolean(options.deferred&&!textureSeeds)});
}
function paintBinding(doc){
  const model=modelFingerprint(doc),base=bindingFingerprint(doc);
  return model?processPaintFingerprint({kind:'binding',base,model}):base;
}
export function paintBakeFingerprint(doc,binding=paintBinding(doc)){
  // The executable includes the bake implementation and its ICC profiles.
  // The report separately records the compiled material plan and source binding.
  const {designSystem,surfaceSelections,surfaceDesigns,...paint}=doc.paint;
  const installed=periodicOutputs(doc).map(({draft,layer,faces})=>({
    id:layer.id,image:layer.image,model:draft.modelSha256,uv:draft.uvSha256,faces
  }));
  return processPaintFingerprint({kind:'bake',worker:surfaceWorkerFingerprint(),binding,
    paint:installed.length?{...paint,periodicD3Fingerprint:installed}:paint});
}
function outputStack(paint){
  if(!paint.layers.some(l=>l.reference))return paint;
  return {...paint,layers:paint.layers.filter(l=>!l.reference)};
}
export function materialFingerprint(doc){
  const compiled=compilePaintMaterials(outputStack(doc.paint));
  return compiledMaterialFingerprint(compiled,materialImageSources(doc.paint.imageDocuments,compiled.bindings));
}
function compiledMaterialFingerprint({materialPlan:output,fillMaterialPlans:fills,bindings},imageDocuments){
  return processPaintFingerprint({kind:'material',output,fills,bindings,imageDocuments:bindings.length?imageDocuments:undefined});
}
const materialAssetPaths=doc=>Object.fromEntries(Object.keys(doc.paint.assets).map(id=>[id,assetPath(doc,id)]));
export function paintInput(doc,binding=paintBinding(doc),preview=false){
  // Authoring metadata and inactive plans never enter the live composition payload.
  const {designSystem,surfaceSelections,surfaceDesigns,textureSets,imageDocuments,uvTransfers,...paint}=preview?doc.paint:outputStack(doc.paint);
  if(uvTransfers)paint.uvTransfers=uvTransfers.filter(item=>item.material===doc.source.material);
  const compiled=compilePaintMaterials(paint),model=modelFingerprint(doc);
  const sources=materialImageSources(imageDocuments,compiled.bindings);
  return {activeChannels:compiled.activeChannels,fillMaterialPlans:compiled.fillMaterialPlans,materialPlan:compiled.materialPlan,
    materialFingerprint:compiledMaterialFingerprint(compiled,sources),source:doc.source,
    paint:{...paint,...(imageDocuments?{imageDocuments:imageCompositionDocuments(sources)}:{})},
    revision:doc.revision,bindingFingerprint:binding,
    ...(model?{modelFingerprint:model}:{}),assets:materialAssetPaths(doc)};
}
export async function bakeMaterialStack(compose,input,run,{signal,onRasterize,onBake}={}){
  signal?.throwIfAborted();
  atomic(input,compose);
  await run(paintToolsExecutable(),['bake-material-fills',input],{onLine:line=>{
    if(signal?.aborted)return;
    if(line==='material-documents')onRasterize?.();
    if(line==='material-bake')onBake?.();
  }});
}
function liveDraftOperations(doc,operation,operations,imageDocumentId){
  const hasBatch=operations!==undefined;
  if(!operation&&!hasBatch)return [];
  const item=operation?.op==='update'?doc.paint.layers.find(layer=>layer.id===operation.id):null;
  const header=o=>({...strokeHeader(o),kind:o?.kind,hasMarking:!!o?.stroke?.marking});
  processPreviewRequest({check:'drafts',documentId:imageDocumentId,inDocument:imageDocumentId!==undefined,hasBatch,
    operation:operation?{...header(operation),library:operation.library,
      keys:Object.keys(operation.patch||{})}:undefined,
    batch:Array.isArray(operations)&&operations.length<=imageStrokeQueueLimit?operations.map(header):null,
    layer:item?{kind:item.kind,projected:!!item.projector,uv:item.space==='uv'}:null,
    registeredMaterial:operation?.op==='library'&&Object.hasOwn(doc.paint.materials??{},operation.id),
    channels:operation?.op==='base'||operation?.op==='baseChannels'?channels:undefined});
  return hasBatch?operations:[operation];
}
export function livePaintInput(doc,{revision,operation,operations,inspectMask,isolatedLayer,pickUv,uvGuide,rawLayer=false,resolution=256,format='legacy'}){
  if(doc.revision!==revision)throw revisionError(doc);
  // Validate the same material draft contract for the two additional preview sizes.
  const intermediate=format==='pbr8'&&!rawLayer&&pickUv===undefined&&(resolution===1024||resolution===2048);
  processPreviewRequest({check:'material',format,resolution:intermediate?512:resolution,rawLayer,hasDrafts:!!(operation||operations),
    inspect:!!inspectMask,isolated:isolatedLayer!==undefined,picking:pickUv!==undefined,pickUv});
  if(pickUv!==undefined){
    return {source:doc.source,bindingFingerprint:paintBinding(doc),pickUv};
  }
  // A temporary image swap is restricted to one existing asset on one projected decal.
  const replacement=operation?.patch?.image;
  const compare=operations===undefined&&operation?.op==='update'&&typeof replacement==='string'&&
    Object.keys(operation.patch).length===1&&Object.hasOwn(doc.paint.assets,replacement)&&
    doc.paint.layers.some(layer=>layer.id===operation.id&&layer.kind==='decal'&&layer.projector&&!layer.text)&&
    !rawLayer&&!inspectMask&&resolution!==4096;
  const projected=operation===undefined&&Array.isArray(operations)&&isDecalProjectionUpdate(operations);
  // Validate every projector against the saved layer before applying the whole draft.
  const edits=projected?operations.map(op=>{
    liveDraftOperations(doc,op);
    if(!doc.paint.layers.some(layer=>layer.id===op.id&&layer.kind==='decal'&&layer.projector))
      throw Error('联合变换仅适用于已有投射贴花');
    return op;
  }):compare?[{op:'update',id:operation.id,patch:{image:replacement}}]:liveDraftOperations(doc,operation,operations);
  if(resolution===4096&&edits.length&&!edits.every(op=>op.op==='stroke')&&!projected&&(!isDecalProjectionUpdate(operation)||operations!==undefined||
    !doc.paint.layers.some(layer=>layer.id===operation.id&&layer.projector)))
    throw Error('4K 实时预览仅接受已保存的工程修订、笔触或已有贴花的投射调整');
  const next=edits.length?applyOperations(structuredClone(doc),edits):doc;
  if(inspectMask&&!next.paint.layers.some(l=>l.id===inspectMask))throw Error('蒙版图层不存在');
  if(isolatedLayer!==undefined&&(inspectMask||!next.paint.layers.some(l=>l.id===isolatedLayer)))throw Error('独显图层无效');
  const input=paintInput(next,undefined,true);
  if(rawLayer){input.paint={...input.paint,base:{color:'#383838',metallic:0,roughness:.5}};delete input.paint.baseChannels;delete input.paint.materialGraph;input.materialPlan=null;delete input.materialFingerprint;}
  return {...input,inspectMask,isolatedLayer,uvGuide:uvGuide===true,liveResolution:resolution,liveFormat:format};
}
function imageSourceDocument(doc,documentId){
  if(!Object.hasOwn(doc.paint.imageDocuments??{},documentId))throw Error('图像文档不存在');
  return doc.paint.imageDocuments[documentId];
}
function applyImageDrafts(doc,documentId,edits){
  const {paint}=doc;
  // The preview request policy restricts edits to the displayed document.
  // Commands may also register temporary sampling and selection assets.
  const image=structuredClone(imageSourceDocument(doc,documentId));
  const draft={...doc,paint:{...paint,assets:{...paint.assets},imageDocuments:{...paint.imageDocuments,[documentId]:image}}};
  for(const edit of edits)applyImageOperation(draft,edit);
  validate(draft);
  return draft;
}
function assembleImageInput(doc,documentId,image,{layers,assets,resolution,editingGrid=false},embeddedLayers=layers){
  const embedded=embeddedDependencies(doc.paint.imageDocuments,embeddedLayers);
  const embeddedAssets=Object.fromEntries(Object.values(embedded).flatMap(source=>source.layers.flatMap(imageLayerAssets)).map(id=>[id,assetPath(doc,id)]));
  const {width,height,frame}=image;
  const dimensions=editingGrid?{}:{width,height,...(frame?{frame}:{})};
  return {
    ...(Object.keys(embedded).length?{embeddedDocuments:imageCompositionDocuments(embedded),embeddedAssets}:{}),
    paint:{imageDocuments:{[documentId]:{...dimensions,colorSpace:imageCompositionSpace(image),layers:imageCompositionLayers(layers)}}},
    assets:Object.fromEntries(assets.map(id=>[id,assetPath(doc,id)])),
    revision:doc.revision,imageDocumentId:documentId,liveResolution:resolution,liveFormat:'rgba'
  };
}
export function imageDocumentInput(doc,{revision,documentId,operation,operations,inspectMask,isolatedImageLayer,beforeImageLayer,window,windowOnly=false,movePlane,brushTile,opacityLayer,documentView=false,resolution=256,histogram=false,hueSample}){
  if(doc.revision!==revision)throw revisionError(doc);
  const edits=liveDraftOperations(doc,operation,operations,documentId);
  processPreviewRequest({check:'image',resolution,window,hasWindow:window!==undefined,windowOnly,
    brushTile:brushTile===undefined?undefined:{layerId:brushTile?.layerId,window:brushTile?.window},hasBrushTile:brushTile!==undefined,
    inspect:!!inspectMask,isolated:!!isolatedImageLayer,beforeAdjustment:beforeImageLayer!==undefined,opacity:opacityLayer!==undefined,
    moving:movePlane!==undefined,documentView:!!documentView,histogram,hueSample,hasHueSample:hueSample!==undefined,
    hasEdits:!!edits.length,imageEdits:edits.every(edit=>edit?.op==='image')});
  const next=edits.length?applyImageDrafts(doc,documentId,edits):doc;
  const image=imageSourceDocument(next,documentId);
  const opacityPlan=opacityLayer===undefined?null:imageOpacityPlan(image,opacityLayer,next.paint.assets??{});
  if(opacityLayer!==undefined&&!opacityPlan)throw Error('不透明度交互预览参数无效');
  const {layers,assets,thumbnail,size}=prepareImagePreview(image.layers,{
    inspect:inspectMask||undefined,isolated:isolatedImageLayer||undefined,beforeAdjustment:beforeImageLayer,
    hasBefore:beforeImageLayer!==undefined,movePlane,moving:movePlane!==undefined,resolution,
    view:documentView?[image.width,image.height,...documentFrame(image).slice(2)]:undefined
  });
  return {
    ...assembleImageInput(next,documentId,image,{layers,assets,resolution},image.layers),
    ...(thumbnail?{imageThumbnail:true}:{}),...(size?{imageViewSize:size}:{}),
    imageInspectMask:inspectMask,...(histogram?{imageHistogram:true}:{}),...(hueSample!==undefined?{imageHueSample:hueSample}:{}),
    ...(brushTile?{imageBrushTile:brushTile}:{}),...(window?{imageWindow:window}:{}),...(windowOnly?{imageWindowOnly:true}:{}),
    ...(opacityPlan?{imageOpacityPlanes:opacityPlan.planes}:{})
  };
}
export function imageMoveTilesInput(doc,{revision,documentId,moveTiles}){
  if(doc.revision!==revision)throw revisionError(doc);
  const documents=doc.paint.imageDocuments??{};
  if(!Object.hasOwn(documents,documentId))throw Error('图像文档不存在');
  const image=documents[documentId],{jobs,assets}=prepareImageMoveTiles(image.layers,moveTiles);
  const paths=Object.fromEntries(assets.map(id=>[id,assetPath(doc,id)]));
  const {width,height,frame}=image;
  const document={width,height,...(frame?{frame}:{}),colorSpace:imageCompositionSpace(image)};
  const imageMoveTiles=jobs.map(({window,planes})=>planes.map(({layers,assets})=>({
    revision,imageDocumentId:documentId,liveResolution:256,liveFormat:'rgba',imageWindow:window,imageWindowOnly:true,
    paint:{imageDocuments:{[documentId]:{...document,layers:imageCompositionLayers(layers)}}},
    assets:Object.fromEntries(assets.map(id=>[id,paths[id]]))
  })));
  return {imageDocumentId:documentId,imageMoveTiles,assets:paths,liveResolution:256};
}

export function imageClipboardInput(doc,request){
  const {revision,documentId,layerId,rect,merged=false,cut=false,coverage}=fields(request,['revision','documentId','layerId','rect','merged','cut',...imageSelectionFields]);
  if(!validSelectionGeometry(request,rect,true))throw Error('图像复制选区无效');
  if(doc.revision!==revision)throw revisionError(doc);
  const image=imageSourceDocument(doc,documentId);
  const plan=prepareImageSample(image.layers,{kind:'clipboard',target:layerId,targetSpecified:layerId!==undefined,merged,cut});
  const input=assembleImageInput(doc,documentId,image,plan);
  if(coverage!==undefined)input.assets[coverage]=imageSnapshotPath(doc,coverage,'选区覆盖图',true);
  return {...input,clipboardRegion:{rect,...uvShapePayload(request)}};
}
export async function imageExportInput(doc,request,{scratch,signal}={}){
  const {revision,documentId,imageChannel,...settings}=fields(request,['revision','documentId','outputSpace','outputProfile','proof','exr','imageChannel']);
  const input=imageDocumentInput(doc,{revision,documentId,resolution:4096});
  if(imageChannel!==undefined){
    const index=['r','g','b','a'].indexOf(imageChannel);
    if(index<0||Object.keys(settings).length)throw Error('单通道输出仅支持 R、G、B 或 A 原始灰度值');
    return {...input,exportDocument:true,imagePng:true,imageChannel:index};
  }
  const image=doc.paint.imageDocuments[documentId],{width,height}=image;
  const source=imageCompositionSpace(image);
  if(settings.outputSpace===undefined&&!settings.exr&&!settings.outputProfile&&source!==image.colorSpace)
    settings.outputSpace=image.colorSpace;
  const profile=settings.outputProfile;
  if(profile&&typeof profile==='object'&&!Array.isArray(profile)){
    settings.outputProfile={...profile,data:typeof profile.data==='string'?profile.data.length:null};
  }
  const options={source,width,height,settings};
  const plan=planDocumentExport(options);
  if(!plan.profilePending)return {...input,...plan};
  const file=path.join(scratch,'profile.icc');
  const header=await runAssetIntake(['prepare-icc-upload',file],[profile.data],{signal});
  const resolved=planDocumentExport(options,header);
  resolved.exportProfile.file=file;
  resolved.exportProfile.length=header.length;
  return {...input,...resolved};
}
export function imageLayoutProbeInput(doc,request){
  const {revision,documentId,layerIds,point,resolution=256}=fields(request,['revision','documentId','layerIds','point','resolution']);
  if(doc.revision!==revision)throw revisionError(doc);
  const image=imageSourceDocument(doc,documentId);
  const plan=prepareImageSample(image.layers,{kind:'layout',layerIds,point,hasPoint:point!==undefined,resolution});
  return {...assembleImageInput(doc,documentId,image,plan),imageLayoutProbe:plan.probe};
}
function describePaintAsset(doc,{id,width,height},name){
  const file='paint-'+id+'.png',existing=asset(doc,id),label=String(name||'PNG').trim().slice(0,100)||'PNG';
  const entry={...(existing||{id,file,sha256:id,name:label}),width,height};
  return {entry,existing,label};
}
function ensurePaintAsset(doc,{entry,existing,staging}){
  const installed=publishProjectPreparedAssets(projectDir(doc.id),staging,[[entry.id,entry.file,!!existing]]);
  if(!installed)throw Error('涂装素材路径无效');
}
async function withPaintAssetStage(doc,consume){
  const stage=await fsp.mkdtemp(path.join(projectDir(doc.id),'.file-import-'));
  try{return await consume(stage);}
  finally{await fsp.rm(stage,{recursive:true,force:true});}
}

// Stage generated artwork through the same native decoder as uploaded PNGs.
export async function withDesignAssets(doc,signal,work){
  return withPaintAssetStage(doc,async stage=>{
    const folder=path.join(stage,'prepared'),files=new Map();
    await fsp.mkdir(folder);
    async function prepare(bytes,name){
      return withPaintAssetStage(doc,async scratch=>{
        const asset=await runAssetIntake(['prepare-binary-png',scratch],[bytes],{signal});
        const png=stagedPaintAsset(doc,stage,asset,name);
        if(!files.has(asset.id)){
          await fsp.copyFile(path.join(scratch,'prepared',png.entry.file),path.join(folder,png.entry.file));
          files.set(asset.id,png);
        }
        return asset.id;
      });
    }
    return work(prepare,next=>{
      for(const {entry} of files.values())next.paint.assets[entry.id]??=entry;
      return ()=>{
        const records=[...files.values()].map(({entry,existing})=>[entry.id,entry.file,!!existing]);
        if(records.length&&!publishProjectPreparedAssets(projectDir(doc.id),path.basename(stage),records))throw Error('invalid_asset');
      };
    });
  });
}
function stagedPaintAsset(doc,stage,asset,name){
  return {...describePaintAsset(doc,asset,name),staging:path.basename(stage)};
}

function withBakedImageAsset(doc,input,name,signal,consume){
  return withPaintAssetStage(doc,async stage=>{
    const bytes=await livePaint({...input,imagePng:true},{signal,assetStage:stage});
    signal?.throwIfAborted();
    return consume(stagedPaintAsset(doc,stage,JSON.parse(bytes),name));
  });
}

function imageSnapshotPath(doc,id,label,grayscale=false){
  const folder=projectDir(doc.id),status=checkProjectPngSnapshot(folder,id,grayscale);
  if(!status||status==='invalidId')throw Error(label+'无效');
  if(status==='missing')throw Error(label+'已失效，请重新取样');
  if(status!=='ready')throw Error(label+'格式无效，请重新取样');
  return path.join(folder,'assets','paint-'+id+'.png');
}
function registerImageSnapshot(doc,id,label,grayscale=false){
  if(asset(doc,id)&&!grayscale)return;
  imageSnapshotPath(doc,id,label,grayscale);
  doc.paint.assets[id]??={id,file:'paint-'+id+'.png',sha256:id,name:label,width:4096,height:4096,
    ...(grayscale?{purpose:'selection'}:{})};
}
function writePaintAsset(doc,revision,png,summary,update){
  const {entry}=png;
  const document=commit(doc.id,revision,p=>{
    p.paint.assets[entry.id]=entry;
    update(p);
    ensurePaintAsset(doc,png);
    return p;
  },summary);
  return {document,asset:entry};
}
// Only a new, independent root image layer under existing authored layers.
// Asset and layer registration share the established one-revision history path.
export async function commitSurfaceReferenceLayer(doc,input,proof,{signal,beforeCommit}={}){
  const {draft,visible}=proof,{revision,name,bytes,restoredSha256}=input,documentId=draft.imageDocumentId;
  const layerId=crypto.randomUUID();
  const eligible=p=>{
    if(p.revision!==revision)throw revisionError(p);
    const current=p.paint.surfaceDesigns?.find(row=>row.id===draft.id);
    if(!isDeepStrictEqual(current,draft))
      throw Object.assign(Error('参考稿件或绑定已变化'),{status:409});
    const view=p.paint.imageDocuments?.[documentId],documents=p.paint.imageDocuments??{};
    if(!view||view.width!==draft.width||view.height!==draft.height)
      throw Object.assign(Error('参考稿的独立可编辑画布不存在或已改变'),{status:409});
    const materialLayers=[...(p.paint.layers??[]),...Object.values(p.paint.textureSets??{}).flatMap(set=>set.layers)];
    if(p.paint.surfaceDesigns.some(d=>d.id!==draft.id&&d.imageDocumentId===documentId)||
       Object.hasOwn(materialImageSources(documents,materialLayers),documentId)||
       Object.hasOwn(embeddedDependencies(documents,Object.values(documents).flatMap(image=>image.layers)),documentId))
      throw Object.assign(Error('该画布被其他稿件或对象共用，请先建立独立稿再回读'),{status:409});
    return view;
  };
  eligible(doc);
  return withPaintAssetStage(doc,async stage=>{
    const prepared=await runAssetIntake(['prepare-binary-png',stage],[bytes],{signal});
    signal?.throwIfAborted();
    if(prepared.id!==restoredSha256||prepared.width!==draft.width||prepared.height!==draft.height)
      throw Object.assign(Error('素材登记后的 PNG 指纹或画布尺寸改变'),{status:422});
    const latest=read(doc.id);
    eligible(latest);
    const png=stagedPaintAsset(latest,stage,prepared,name+'.png');
    if(png.entry.purpose==='selection')throw Object.assign(Error('回读颜色素材不能复用选区蒙版资产'),{status:422});
    beforeCommit?.();
    const result=writePaintAsset(latest,revision,png,'回读设计参考 · 新增图层',next=>{
      const canvas=eligible(next),[x,y,w,h]=documentFrame(canvas);
      const extent=Math.max(w,h),longest=Math.max(draft.width,draft.height);
      imageDocumentOperation(next.paint,{op:'image',action:'addLayer',documentId,layerId,kind:'image',index:0,
        patch:{name,asset:prepared.id,x:(x+w/2)/4096,y:(y+h/2)/4096,scale:extent/4096,
          stretch:[w*longest/(draft.width*extent),h*longest/(draft.height*extent)]}});
      validate(next);
    });
    return {...result,draftId:draft.id,documentId,layerId,visible,restoredSha256,saved:true,applied:false};
  });
}
export async function captureImageCloneSource(doc,request,{signal}={}){
  const {revision,documentId,layerId,mode}=fields(request,['revision','documentId','layerId','mode']);
  if(doc.revision!==revision)throw revisionError(doc);
  const image=imageSourceDocument(doc,documentId);
  const plan=prepareImageSample(image.layers,{kind:'clone',target:layerId,mode});
  const input=assembleImageInput(doc,documentId,image,plan);
  return withBakedImageAsset(doc,input,'像素取样',signal,png=>{
    const latest=read(doc.id);
    if(latest.revision!==revision)throw revisionError(latest);
    ensurePaintAsset(doc,png);
    return {asset:png.entry.id};
  });
}
export function imageEdgeViewInput(doc,request){
  const {revision,documentId,layerId,view,selection}=fields(request,['revision','documentId','layerId','view','selection']);
  if(doc.revision!==revision)throw revisionError(doc);
  const image=imageSourceDocument(doc,documentId);
  const plan=prepareImageSelection(image.layers,'edgeView',layerId,view);
  const selectionAssets={};
  if(selection){
    fields(selection,['rect',...imageSelectionFields]);
    if(!validSelectionGeometry(selection,selection.rect,true))throw Error('当前选区无效');
    if(selection.coverage)selectionAssets[selection.coverage]=imageSnapshotPath(doc,selection.coverage,'选区覆盖图',true);
  }
  if(plan.direct){
    return {imageDocumentId:documentId,assets:selectionAssets,
      selectionPreview:{view,selection,frame:documentFrame(image),width:image.width,height:image.height}};
  }
  const input=assembleImageInput(doc,documentId,image,plan);
  Object.assign(input.assets,selectionAssets);
  return {...input,imageEdgeView:{view,selection}};
}
export async function sampleImageSelection(doc,request,{signal}={}){
  validateSelectionSample(request);
  const {revision,documentId,layerId,source,point,tolerance,contiguous,operation,previous,pixels,candidate,transform,path:curve,feather,edge}=request;
  const pen=source==='path';
  if(doc.revision!==revision)throw revisionError(doc);
  const image=imageSourceDocument(doc,documentId);
  const sampling=edge?.layerId===undefined?prepareImageSelection(image.layers,source,layerId):
    prepareImageSelection(image.layers,'edge',edge.layerId);
  const {layers,base,ancestors,maskId}=sampling;
  const input=assembleImageInput(doc,documentId,image,sampling,[...layers,...(base??[]),...(ancestors??[])]);
  for(const shape of [previous,candidate])if(shape!==undefined){
    if(shape.coverage)input.assets[shape.coverage]=imageSnapshotPath(doc,shape.coverage,'选区覆盖图',true);
  }
  const imageSelectionSample={source,point,tolerance,contiguous,operation,previous,pixels,candidate,transform,edge,
    ...(pen?{path:curve,feather}:{}),...(maskId?{maskId}:{}),
    ...(ancestors?{alphaInput:{base:base&&imageCompositionLayers(base),ancestors:imageCompositionLayers(ancestors)}}:{})};
  return withPaintAssetStage(doc,async stage=>{
    const result=await livePaint({...input,imageSelectionSample},{signal,assetStage:stage});
    signal?.throwIfAborted();
    const latest=read(doc.id);
    if(latest.revision!==revision)throw revisionError(latest);
    const selection=JSON.parse(result);
    if(!selection)return null;
    const {asset,...outline}=selection;
    const png=stagedPaintAsset(latest,stage,asset,'选区覆盖图');
    ensurePaintAsset(latest,png);
    return {...outline,coverage:png.entry.id};
  });
}
export async function bakeImageLayers(doc,request,{signal}={}){
  const {revision,documentId,action,layerIds,newLayerId}=fields(request,['revision','documentId','action','layerIds','newLayerId']);
  if(doc.revision!==revision)throw revisionError(doc);
  const image=imageSourceDocument(doc,documentId);
  const plan=planImageCombine(image.layers,action,layerIds,{persist:true,bakeInputs:true,newId:newLayerId});
  const layers=plan.render;
  const input=assembleImageInput(doc,documentId,image,{layers,assets:plan.assets,resolution:4096,editingGrid:true});
  return withBakedImageAsset(doc,input,plan.name+' · 像素',signal,png=>
    writePaintAsset(doc,revision,png,imageCombineLabels[action],next=>{
      const target=next.paint.imageDocuments[documentId];
      target.layers=applyImageCombine(target.layers,plan,png.entry.id);
      validate(next);
    }).document);
}
// Rebuild masks from the target geometry before committing a smart material.
// No project revision, asset metadata or personal library record is written during baking.
export async function rebindMeshMasks(doc,preset,signal,finish){
  const jobs=preset.layers.filter(l=>l.mask&&l.mask===l.meshRecipe?.mask);
  if(!jobs.length)return finish();
  if(jobs.length>64)throw Error('预设中的网格蒙版过多');
  const {source}=await prepareModelGeometry(doc,{signal}),folder=projectDir(doc.id);
  const stages=[],bakes=new Map(),masks=new Map(),outputs=[];
  async function prepare(config){
    signal.throwIfAborted();
    const scratch=await fsp.mkdtemp(path.join(folder,'.mesh-bake-'));stages.push(scratch);
    await fsp.writeFile(path.join(scratch,'input.json'),JSON.stringify(config));
    const {stdout}=await renderTextFile(paintToolsExecutable(),['prepare-mesh-operation',scratch,'--owned'],
      {windowsHide:true,signal,timeout:180000});
    return {scratch,assets:JSON.parse(stdout).assets};
  }
  try{
    for(const layer of jobs){
      const {resolution,idSource,mode,color}=layer.meshRecipe;
      const plan=planMeshMapOperation('mesh-bake',{resolution,idSource});
      const sample=planMeshMapOperation('mesh-mask',{mode,color,image:layer.mask,layerId:layer.id});
      const key=JSON.stringify(plan),tag=JSON.stringify([key,mode,color]);
      if(!bakes.has(key))bakes.set(key,await prepare({plan,source}));
      if(!masks.has(tag)){
        const {scratch,assets}=bakes.get(key);
        const map=assets[mode==='id'?'id':mode==='cavity'?'ao':'curvature'];
        if(!/^[a-f0-9]{64}$/.test(map?.id))throw Error('无法重新生成网格贴图');
        const imageFile=path.join(scratch,'prepared','paint-'+map.id+'.png');
        const baked=await prepare({plan:{...sample,image:map.id},imageFile});
        const png=stagedPaintAsset(doc,baked.scratch,baked.assets.mask,baked.assets.mask.name);
        masks.set(tag,png.entry.id);outputs.push(png);
      }
      layer.mask=masks.get(tag);
      layer.meshRecipe={resolution,idSource,mode,...(mode==='id'?{color}:{}),mask:layer.mask};
    }
    signal.throwIfAborted();
    return finish(next=>{
      for(const png of outputs){
        next.paint.assets[png.entry.id]??=png.entry;ensurePaintAsset(doc,png);
      }
    });
  }finally{
    for(const scratch of stages)await fsp.rm(scratch,{recursive:true,force:true});
  }
}
export async function meshMapOperation(doc,request,operation,signal,highModel){
  const {textureSet,...options}=request;
  return withSlotAssets(doc,request,(view,write)=>runMeshMap(view,options,operation,signal,highModel,write));
}
async function runMeshMap(doc,request,operation,signal,highModel,write){
  const {replaceImage,...params}=request;
  const plan=planMeshMapOperation(operation,params),{revision}=request;
  if(replaceImage!==undefined&&(operation!=='mesh-bake'||!plan.only||plan.only==='all'||!asset(doc,replaceImage)))
    throw Error('请指定一张重烘焙的贴图和有效的替换来源');
  const config={plan};
  let target;
  if(plan.kind==='mesh-mask'){
    if(!asset(doc,plan.image))throw Error('请选择有效的网格贴图与取样方式');
    target=doc.paint.layers.find(layer=>layer.id===plan.layerId);
    if(!target)throw Error('请选择材质图层或文件夹');
    requireUnlocked(doc.paint.layers,target);
    config.imageFile=assetPath(doc,plan.image);
  }else{
    if(doc.revision!==revision)throw revisionError(doc);
    const {source}=await prepareModelGeometry(doc,{signal});
    config.source=source;
    if(plan.kind==='mesh-normal')Object.assign(config,{highModel,steps:doc.modeling?.steps??[]});
  }
  const folder=projectDir(doc.id),scratch=await fsp.mkdtemp(path.join(folder,'.mesh-bake-'));
  try{
    await fsp.writeFile(path.join(scratch,'input.json'),JSON.stringify(config));
    let prepared;
    try{
      const {stdout}=await renderTextFile(paintToolsExecutable(),['prepare-mesh-operation',scratch,'--owned'],{windowsHide:true,signal});
      prepared=JSON.parse(stdout);
    }catch(error){
      if(signal?.aborted)throw error;
      throw Error(error.stderr?.trim().split(/\r?\n/).at(-1)||error.message);
    }
    const {assets,coverage}=prepared;
    const pictures=Object.fromEntries(Object.entries(assets).map(([key,map])=>[key,describePaintAsset(doc,map,map.name)]));
    const unique=[...new Map(Object.values(pictures).map(png=>[png.entry.id,png])).values()];
    signal?.throwIfAborted();
    const updated=commit(doc.id,revision,next=>{
      for(const {entry} of unique)next.paint.assets[entry.id]=entry;
      if(plan.kind==='mesh-normal'&&plan.createLayer)write(next,view=>{
        applyOperations(view,[{op:'add',kind:'fill',patch:{name:'高模法线',channels:Object.fromEntries(channels.map(k=>[k,k==='normal'])),maps:{normal:pictures.normal.entry.id}}}]);
        validate(view);
      });
      if(replaceImage)write(next,view=>{
        const replacement=pictures[plan.only].entry.id;
        for(const layer of view.paint.layers){
          const patch={};
          if(layer.mask===replaceImage)patch.mask=replacement;
          if(Object.values(layer.maps||{}).includes(replaceImage))
            patch.maps=Object.fromEntries(Object.entries(layer.maps).map(([k,id])=>[k,id===replaceImage?replacement:id]));
          if(layer.maskEffects?.some(e=>e.asset===replaceImage))
            patch.maskEffects=layer.maskEffects.map(e=>e.asset===replaceImage?{...e,asset:replacement}:e);
          if(Object.keys(patch).length){
            requireUnlocked(view.paint.layers,layer);
            applyOperations(view,[{op:'update',id:layer.id,patch}],undefined,{root:next});
          }
        }
        validate(view);
      });
      if(plan.kind==='mesh-bake'){
        for(const [kind,{entry}] of Object.entries(pictures))
          entry.meshOrigin={kind,resolution:plan.resolution,idSource:plan.idSource};
      }
      if(target)write(next,view=>{
        const item=view.paint.layers.find(layer=>layer.id===target.id);
        item.mask=pictures.mask.entry.id;item.maskEnabled=true;
        const origin=next.paint.assets[plan.image].meshOrigin;
        const expected=plan.mode==='id'?'id':plan.mode==='cavity'?'ao':'curvature';
        if(origin?.kind===expected)item.meshRecipe={resolution:origin.resolution,idSource:origin.idSource,
          mode:plan.mode,...(plan.mode==='id'?{color:plan.color}:{}),mask:item.mask};
        else delete item.meshRecipe;
      });
      if(!publishProjectPreparedAssets(folder,path.basename(scratch),unique.map(({entry,existing})=>[entry.id,entry.file,!!existing])))
        throw Error('无法安装网格贴图');
      return next;
    },plan.kind==='mesh-normal'?'烘焙高模切线法线':target?'从网格贴图提取蒙版':'烘焙网格贴图');
    return {revision:updated.revision,...(coverage?{coverage}:{}),maps:Object.fromEntries(Object.entries(pictures).map(([key,png])=>[key,png.entry.id]))};
  }finally{await fsp.rm(scratch,{recursive:true,force:true});}
}

async function runAssetIntake(args,input,{signal}={}){
  signal?.throwIfAborted();
  const task=renderTextFile(paintToolsExecutable(),args,{windowsHide:true,timeout:90000,maxBuffer:64*1024,signal});
  const writing=input===undefined?Promise.resolve():pipeline(Readable.from(input),task.child.stdin);
  const [result,sent]=await Promise.allSettled([task,writing]);
  signal?.throwIfAborted();
  if(result.status==='rejected'){
    const error=result.reason,reason=error.stderr?.trim().split(/\r?\n/).at(-1)||error.message;
    throw Error(reason&&/^(?:ICC |[\u4e00-\u9fff])/.test(reason)?reason:'素材处理失败',{cause:error});
  }
  if(sent.status==='rejected')throw Error('无法提交素材',{cause:sent.reason});
  return JSON.parse(result.value.stdout);
}

export async function importPaintMaps(id,revision,files,scratch,pattern=false,stroke=null,ddsSlot=null,replacement=null){
  const before=read(id);
  if(before.revision!==revision)throw revisionError(before);
  const manifest=path.join(scratch,'maps.json');
  await fsp.writeFile(manifest,JSON.stringify({files,existing:before.paint.assets}),{flag:'wx'});
  const {uploaded,entries,install,changed}=await runAssetIntake(['prepare-material-maps',manifest,'--owned']);
  const current=read(id);
  if(current.revision!==revision)throw revisionError(current);
  const publish=()=>{
    if(!publishProjectPreparedAssets(projectDir(id),path.basename(scratch),install))
      throw Error('无法安装材质贴图');
  };
  if(ddsSlot!==null){
    if(!ddsSlot||pattern||stroke||uploaded.length!==2||
       (ddsSlot!==current.source.material&&!Object.hasOwn(current.paint.textureSets??{},ddsSlot)))
      throw Error('请选择已有贴图组，并同时提供颜色与透明度');
  }
  if(replacement&&(pattern||stroke||ddsSlot!==null||uploaded.length!==1))
    throw Error('单个通道请只选一张贴图');
  const targetSlot=replacement?.slot??ddsSlot;
  const ddsScene=targetSlot!==null&&targetSlot!==current.source.material?await renderSceneObjects(current):undefined;
  if(!changed&&!pattern&&!stroke&&ddsSlot===null&&!replacement){
    publish();
    return {document:current,uploaded};
  }
  const saved=commit(id,revision,next=>{
    for(const entry of entries)next.paint.assets[entry.id]=entry;
    if(replacement){
      const {slot,id:target,channel}=replacement;
      const stack=slot===next.source.material?next.paint:next.paint.textureSets?.[slot];
      const layer=stack?.layers?.find(l=>l.id===target);
      if(!layer||!['fill','decal'].includes(layer.kind)||layer.materialId||layer.text||
         layerLockOwner(stack.layers,layer)||!paintChannels.includes(channel))
        throw Error('当前图层或通道无法替换，请选取未锁定的填充或贴花图层');
      const image=uploaded[0].id;
      const patch=layer.kind==='decal'&&channel==='color'?{image}:{maps:{...layer.maps,[channel]:image}};
      if(layer.kind==='fill'&&layer.documentMaps?.[channel]){
        patch.documentMaps={...layer.documentMaps};
        delete patch.documentMaps[channel];
      }
      if(!layer.channels?.[channel])patch.channels={...layer.channels,[channel]:true};
      const edit={op:'update',id:target,patch};
      applyOperations(next,[slot===next.source.material?edit:{op:'textureSet',name:slot,edit}],ddsScene);
      validate(next);
    }
    if(ddsSlot!==null){
      const [color,alpha]=uploaded.map(({id})=>asset(next,id));
      if([color,alpha].some(a=>a.width!==4096||a.height!==4096))throw Error('需要 4096 × 4096 颜色与透明度');
      const edit={op:'add',kind:'fill',patch:{name:'DDS 回贴 · '+color.name.slice(0,45),
        maps:{color:color.id,alpha:alpha.id},channels:{color:true,alpha:true,metallic:false,roughness:false},
        values:{color:'#ffffff',roughness:.5,metallic:0,alpha:1}}};
      applyOperations(next,[ddsSlot===next.source.material?edit:{op:'textureSet',name:ddsSlot,edit}],ddsScene);
      validate(next);
    }
    if(pattern){
      const keys=['color','roughness','height','normal',...(uploaded.length===6?['metallic','ao']:[])];
      const maps=Object.fromEntries(keys.map((k,i)=>[k,uploaded[i]?.id]));
      const size=next.paint.assets[maps.color]?.width;
      if(![4,6].includes(uploaded.length)||![2048,4096].includes(size)||uploaded.some(({id})=>{
        const image=next.paint.assets[id];return image?.width!==size||image.height!==size;
      }))throw Error('需要同尺寸 2K 或 4K 的颜色、粗糙度、高度和法线贴图');
      applyOperations(next,[{op:'add',kind:'fill',patch:{name:'无缝图案 · '+size,maps,
        channels:{color:true,roughness:true,metallic:keys.length===6,height:true,normal:true,...(keys.length===6?{ao:true}:{})}}}]);
      validate(next);
    }
    // Install every affected tile in one revision, including reused asset IDs.
    if(stroke){
      const {slot,channel}=stroke;
      if(!slot||!['color','metallic','roughness','normal','height','emission','alpha','ao'].includes(channel))
        throw Error('无效的 UDIM 绘制目标');
      const layout=textureLayout(next,slot),numbers=tileFiles(uploaded);
      const patches=uploaded.map(({id},i)=>{
        const map=asset(next,id);
        if(map?.width!==layout.size||map.height!==layout.size)throw Error('瓦片与纹理集尺寸不符');
        return {number:numbers[i],asset:id};
      });
      applyProjectRender(next.paint,{op:'textureLayout',layout:{
        ...next.paint.textureLayout,[slot]:patchTiles(layout,channel,patches)
      }});
    }
    publish();
    return next;
  },replacement?'替换贴图':ddsSlot!==null?'回贴 DDS':pattern?'生成无缝图案':stroke?'三维绘制 UDIM':'导入材质贴图');
  return {document:saved,uploaded};
}
function withUploadedPhoto(doc,options,data,profileData,consume){
  return withPaintAssetStage(doc,async stage=>{
    const entry={...options,source:path.join(stage,'source'),destination:path.join(stage,'picture.png')};
    const upload=[data];
    if(profileData!==undefined){
      entry.profileFile=path.join(stage,'source.icc');
      upload.push(profileData);
    }
    const manifest=path.join(stage,'maps.json');
    await fsp.writeFile(manifest,JSON.stringify([entry]),{flag:'wx'});
    const photos=await runAssetIntake(['prepare-document-photo',manifest,String(Buffer.byteLength(data))],upload);
    if(!Array.isArray(photos)||photos.length!==1)throw Error('图片转换结果不完整');
    return consume(photos[0],stage);
  });
}
export async function openDocumentPhoto(doc,request){
  const {revision,name,data,inputFormat,openWorkingSpace,sourceSpace,sourceProfile:profileData}=fields(request,['revision','name','data','inputFormat','openWorkingSpace','sourceSpace','sourceProfile']);
  if(doc.revision!==revision)throw revisionError(doc);
  const working=doc.paint.workingColorSpace;
  if(working&&openWorkingSpace!==undefined&&!['auto','linear',working].includes(openWorkingSpace))
    throw Error('请将图片导入工程工作色彩空间');
  const target=working&&openWorkingSpace!=='linear'?working:openWorkingSpace;
  const options=planFileUpload({operation:'photoOptions',open:true,inputFormat:inputFormat??null,
    hasName:typeof name==='string',hasData:typeof data==='string',
    source:{working:target,space:sourceSpace,
      profileLength:profileData===undefined?undefined:typeof profileData==='string'?profileData.length:null}});
  return withUploadedPhoto(doc,{name:options.fileName,openWorkingSpace:target,sourceSpace},data,profileData,(photo,stage)=>{
    const {colorSpace,sourceProfile}=photo.document;
    const title=(path.basename(name).replace(/\.[^.]*$/,'').trim()||'打开的图像').slice(0,100);
    const png=stagedPaintAsset(doc,stage,photo,title);
    const patch={name:title,colorSpace,width:photo.width,height:photo.height};
    const documentId=crypto.randomUUID(),layerId=crypto.randomUUID();
    const result=writePaintAsset(doc,revision,png,'打开图像 · '+title,current=>applyOperations(current,[
      {op:'image',action:'create',documentId,patch},
      {op:'image',action:'addLayer',documentId,layerId:crypto.randomUUID(),kind:'image',
       patch:{asset:png.entry.id,name:title,x:photo.x,y:photo.y,scale:photo.scale}},
      {op:'image',action:'addLayer',documentId,layerId,kind:'pixel'}
    ]));
    return {...result,documentId,layerId,sourceProfile,colorSpace};
  });
}
export async function importDocumentPhoto(doc,request){
  const {revision,imageLayer,inputFormat,name,data,pixelSize=false}=request;
  if(doc.revision!==revision)throw revisionError(doc);
  const documents=doc.paint.imageDocuments??{};
  const options=planFileUpload({operation:'photoOptions',open:false,inputFormat:inputFormat??null,
    hasName:typeof name==='string',hasData:typeof data==='string',targetExists:Object.hasOwn(documents,imageLayer?.documentId),pixelSize});
  return withUploadedPhoto(doc,{name:options.fileName,workingSpace:imageCompositionSpace(documents[imageLayer.documentId]),pixelSize},data,undefined,(photo,stage)=>{
    const label=(name.replace(/\.[^.]*$/,'')||'导入图片')+'.png';
    const current=read(doc.id);
    const target={...request,imageLayer:{...imageLayer,scale:imageLayer.scale??photo.scale}};
    return applyImportedPaint(current,target,stagedPaintAsset(current,stage,photo,label),current,(next,edit)=>edit(next));
  });
}
// Import one confirmed raster and one reconstructed base. All foreground
// layers share the exact same source. Only their editable masks differ.
import {elements} from './element-service.mjs';
import {faces as elementFaces} from './public/element-fonts.mjs';
async function elementStyle(doc,input,fonts,folder){
 const face=Object.hasOwn(elementFaces,input.font)&&elementFaces[input.font];
 const registry=textFontRegistry(doc);
 if(!face)return {style:checkedText({...textDefaults,...input},registry)};
 const {id,...entry}=face.info;
 const primary=path.join(ROOT,'element-fonts',face.input);
 if(!fonts.has(id)){
  if(await sha256File(primary)!==id)throw Error('内置字体文件已改变');
  if(folder&&!registry[id])await fsp.copyFile(primary,path.join(folder,entry.file));
  fonts.set(id,entry);
 }
 const style=checkedText({...textDefaults,...input,font:id,weight:entry.weight},{...registry,[id]:entry});
 return {style,primary};
}
// Batch candidates need the same registered typefaces as the element editor.
// Hold new font files in the private asset stage until the owner commits.
export async function withDraftFonts(doc,tasks,finish){
  if(!tasks.some(task=>task.style))return finish(()=>{});
  return withPaintAssetStage(doc,async stage=>{
    const fonts=new Map(),prepared=path.join(stage,'prepared');
    await fsp.mkdir(prepared);
    for(const task of tasks){
      if(!task.style)continue;
      const {style,primary}=await elementStyle(doc,task.style,fonts,prepared);
      task.style=style;task.primary=primary;
    }
    return finish(next=>{
      for(const [id,entry] of fonts){
        if(next.paint.textFonts?.[id])continue;
        if(!publishProjectFont(projectDir(next.id),{
          staging:path.basename(stage),id,source:entry.file,destination:entry.file,existing:false
        }))throw Error('工程字体登记无效');
        (next.paint.textFonts??={})[id]=entry;
      }
    });
  });
}
async function writeElement(doc,revision,placement){
  return withPaintAssetStage(doc,async stage=>{
    const fonts=new Map(),files=new Map(),prepared=path.join(stage,'prepared');
    await fsp.mkdir(prepared);
    for(const n of placement.nodes){
      if(n.picture){
        await withPaintAssetStage(doc,async scratch=>{
          const asset=await runAssetIntake(['prepare-png-upload',scratch],[n.picture]);
          const {entry}=stagedPaintAsset(doc,scratch,asset,'元素图片');
          await fsp.copyFile(path.join(scratch,'prepared',entry.file),path.join(prepared,entry.file));
          files.set(entry.id,entry);n.entry=entry;
        });
      }
      if(!n.style)continue;
      const {style,primary}=await elementStyle(doc,n.style,fonts,prepared);n.style=style;
      await withRenderedText(doc,n.style,async({entry},file)=>{
        await fsp.copyFile(file,path.join(prepared,entry.file));
        files.set(entry.id,entry);n.entry=entry;
      },{primaryOverride:primary});
    }
    return commit(doc.id,revision,next=>{
      const install=[...files.values()].map(f=>[f.id,f.file,!!asset(next,f.id)]);
      for(const [id,entry] of files)next.paint.assets[id]??=entry;
      const additions=[...fonts].filter(([id])=>!next.paint.textFonts?.[id]);
      for(const [id,entry] of additions)(next.paint.textFonts??={})[id]=entry;
      placement.install(next.paint);
      validate(next);
      for(const [id,entry] of additions)if(!publishProjectFont(projectDir(doc.id),{
        staging:path.basename(stage),id,source:entry.file,destination:entry.file,existing:false
      }))throw Error('工程字体登记无效');
      if(install.length&&!publishProjectPreparedAssets(projectDir(doc.id),path.basename(stage),install))throw Error('元素资源写入失败');
      return next;
    },'置入设计元素');
  });
}
async function previewElementText(doc,input){
  const {style,primary}=await elementStyle(doc,input,new Map());
  return withRenderedText(doc,style,async({entry},file)=>({
    width:entry.width,height:entry.height,png:await fsp.readFile(file,'base64')
  }),{primaryOverride:primary});
}
export const handleElements=(doc,body,store,assistant=false)=>elements(doc,body,writeElement,previewElementText,store,assistant);

export async function createBoards(doc,{revision,...options}){
  if(revision!==doc.revision)throw revisionError(doc);
  const plan=boardPlan(doc.paint,options);
  return withPaintAssetStage(doc,async stage=>{
    const assets=new Map(),files=new Map(),prepared=path.join(stage,'prepared');
    await fsp.mkdir(prepared);
    let scene;
    if(options.artwork){
      const png=await withPaintAssetStage(doc,async scratch=>{
        const item=await runAssetIntake(['prepare-png-upload',scratch],[options.artwork]);
        const file='paint-'+item.id+'.png';
        await fsp.copyFile(path.join(scratch,'prepared',file),path.join(prepared,file));
        return item;
      });
      if(Math.max(png.width,png.height)>4096)throw Error('请将氛围图限制在 4096 px 以内');
      scene=stagedPaintAsset(doc,stage,png,'海报氛围背景.png').entry;
      files.set(scene.id,scene);
    }
    for(const {captions,items} of plan.boards)for(const {key,color} of items){
      if(!key)continue;
      const content=captions[key],id=content+'|'+color+'|'+key;
      if(assets.has(id))continue;
      const style=checkedText({...textDefaults,content,color,fontSize:key==='title'?144:64,weight:key==='title'?700:400},textFontRegistry(doc));
      await withRenderedText(doc,style,async({entry},file)=>{
        await fsp.copyFile(file,path.join(prepared,entry.file));
        files.set(entry.id,entry);assets.set(id,{style,entry});
      });
    }
    let view;
    const document=commit(doc.id,revision,next=>{
      const install=[...files.values()].map(f=>[f.id,f.file,!!asset(next,f.id)]);
      for(const [id,entry] of files)next.paint.assets[id]??=entry;
      view=plan.apply(next.paint,assets,scene);
      validate(next);
      if(!publishProjectPreparedAssets(projectDir(doc.id),path.basename(stage),install))throw Error('标题保存失败');
      return next;
    },'新建海报画板');
    return {document,view,ids:plan.boards.map(b=>b.id)};
  });
}

export async function modelViewOperation(doc,body){
  const {revision,action,layerId,documentId}=body;
  if(revision!==doc.revision)throw revisionError(doc);
  const settings=viewSettings(body.settings);
  const key=viewKey(doc,settings,name=>materialFingerprint(textureSetDocument(doc,name)));
  const cached=doc.paint.modelViews?.find(v=>v.key===key);
  if(action==='check')return {key,cached:cached??null};
  if(!['save','reuse'].includes(action)||key!==body.key)throw Error('视图输入已变化，请重新预览');
  if(action==='reuse'&&!cached)throw Error('此缓存已失效，请重新出图');
  if(layerId&&cached?.documentId===documentId&&cached?.layerId===layerId&&action==='reuse')
    return {document:doc,view:cached};
  return withPaintAssetStage(doc,async stage=>{
    const files=new Map(),prepared=path.join(stage,'prepared');
    await fsp.mkdir(prepared);
    async function prepare(data,name){
      if(typeof data!=='string'||!data.length||data.length>64*1024*1024)throw Error('摄影棚图像无效');
      const png=await withPaintAssetStage(doc,async scratch=>{
        const image=await runAssetIntake(['prepare-png-upload',scratch],[data]);
        if(image.width!==settings.size||image.height!==settings.size)throw Error('模型视图分辨率与出图设置不符');
        const file='paint-'+image.id+'.png';
        await fsp.copyFile(path.join(scratch,'prepared',file),path.join(prepared,file));
        return image;
      });
      const {entry}=stagedPaintAsset(doc,stage,png,name);
      files.set(entry.id,entry);return entry.id;
    }
    const main=action==='save'?await prepare(body.image,'摄影棚主体.png'):cached.asset;
    const shadow=settings.shadow?(action==='save'?await prepare(body.shadow,'摄影棚投影.png'):cached.shadowAsset):null;
    const background=settings.transparent?null:action==='save'?await prepare(body.background,'摄影棚背景.png'):cached.backgroundAsset;
    const {ops,result}=planView(doc,{documentId,layerId,settings,key},main,shadow,background);
    const document=commit(doc.id,revision,next=>{
      const install=[...files.values()].map(f=>[f.id,f.file,!!asset(next,f.id)]);
      for(const [id,entry] of files)next.paint.assets[id]??=entry;
      const views=next.paint.modelViews??=[];
      const index=views.findIndex(v=>v.documentId===result.documentId&&v.layerId===result.layerId);
      if(index<0)views.push(result);else views[index]=result;
      applyOperations(next,ops);
      if(!next.paint.modelViews?.includes(result))throw Error('模型视图无法绑定，请重试');
      if(install.length&&!publishProjectPreparedAssets(projectDir(doc.id),path.basename(stage),install))
        throw Error('摄影棚图层写入失败');
      return next;
    },layerId?'刷新模型视图':'置入模型视图');
    return {document,view:result};
  });
}

export async function designTheme(doc,request){
  if(doc.revision!==request.revision)throw revisionError(doc);
  if(request.action==='export')return extractTheme(doc,request);
  if(request.action!=='apply')throw Error('请选择主题操作');
  return withPaintAssetStage(doc,async stage=>{
    const folder=path.join(stage,'prepared');
    await fsp.mkdir(folder);
    async function keep(png,file){
      await fsp.copyFile(file,path.join(folder,png.entry.file));
      return png.entry;
    }
    const intake=data=>withPaintAssetStage(doc,async scratch=>{
      const asset=await runAssetIntake(['prepare-png-upload',scratch],[data]);
      const png=stagedPaintAsset(doc,scratch,asset,'主题素材');
      return keep(png,path.join(scratch,'prepared',png.entry.file));
    });
    const render=(layer,style,files)=>withRenderedText(doc,style,async(png,file,origin)=>{
      replaceTextLayer({paint:{assets:Object.fromEntries(files)}},layer,style,png.entry,layer.asset?'asset':'image',origin);
      return keep(png,file);
    });
    const {files,install}=await prepareTheme(doc,request,intake,render);
    return withSlotAssets(doc,request,(_,write)=>commit(doc.id,request.revision,next=>{
      const batch=[...files.values()].map(f=>[f.id,f.file,!!asset(next,f.id)]);
      for(const [id,entry] of files)next.paint.assets[id]??=entry;
      write(next,target=>install(target.paint,target===next,(paint,id)=>componentAction(paint,'create',id)));
      pinSurfaceInputs(next);
      validate(next);
      if(batch.length&&!publishProjectPreparedAssets(projectDir(doc.id),path.basename(stage),batch))
        throw Error('主题图片写入失败');
      return next;
    },'应用设计主题'));
  });
}

export async function importDesign(doc,body){
  const {revision,source,base,layers,redrawn=false}=fields(body,['revision','source','base','layers','redrawn']);
  if(typeof redrawn!=='boolean')throw Error('图层类型无效');
  if(revision!==doc.revision)throw revisionError(doc);
  if(!Array.isArray(layers)||layers.length<2||layers.length>16||
    ![source,base].every(v=>typeof v==='string'&&v.length<=33554432))throw Error('需要底图和 1 到 15 个前景层');
  if(doc.paint.workingColorSpace&&doc.paint.workingColorSpace!=='srgb')throw Error('分层文档当前支持 sRGB 工程，请先保存分层 PNG');
  const documentId=crypto.randomUUID(),op={op:'image',documentId};
  return withPaintAssetStage(doc,async stage=>{
    const files=new Map(),prepared=path.join(stage,'prepared');
    await fsp.mkdir(prepared);
    async function prepare(data,name){
      const png=await withPaintAssetStage(doc,async scratch=>{
        const png=await runAssetIntake(['prepare-png-upload',scratch],[data]);
        const file='paint-'+png.id+'.png';
        await fsp.copyFile(path.join(scratch,'prepared',file),path.join(prepared,file));
        return png;
      });
      const {entry}=stagedPaintAsset(doc,stage,png,name);
      files.set(entry.id,entry);return entry;
    }
    const original=await prepare(source,'确认稿.png'),bottom=source===base?original:await prepare(base,'拆层底图.png');
    const {width,height}=original;
    if(width!==bottom.width||height!==bottom.height||Math.max(width,height)>4096)throw Error('图层尺寸不匹配');
    const frame=documentFrame({width,height});
    const operations=[{...op,action:'create',patch:{width,height,name:'设计拆层',colorSpace:'srgb'}}],ids=[];
    for(const [i,row] of layers.entries()){
      const {name,bits,data:art}=fields(row,redrawn?['name','data']:['name','bits']);
      if(typeof name!=='string'||!name.trim()||name.length>48)throw Error('请填写图层名称');
      if(redrawn){
        if(i===0&&art!==undefined||i>0&&(typeof art!=='string'||!art||art.length>33554432))throw Error('重绘图层文件无效');
        const image=i?await prepare(art,name+'.png'):bottom;
        if(image.width!==width||image.height!==height)throw Error('重绘图层画布尺寸不同');
        const layerId=crypto.randomUUID();ids.push(layerId);
        operations.push({...op,action:'addLayer',layerId,kind:'image',patch:{name,asset:image.id,
          x:(frame[0]+width/2)/4096,y:(frame[1]+height/2)/4096,scale:Math.max(width,height)/4096}});
        continue;
      }
      const data=await coveragePng(bits,frame),coverage=crypto.createHash('sha256').update(data).digest('hex');
      const file='paint-'+coverage+'.png';
      await fsp.writeFile(path.join(prepared,file),data);
      files.set(coverage,{id:coverage,sha256:coverage,file,width:4096,height:4096,purpose:'selection',name:'分层蒙版'});
      const layerId=crypto.randomUUID();ids.push(layerId);
      operations.push({...op,action:'addLayer',layerId,kind:'image',patch:{name,asset:i?original.id:bottom.id,
        x:(frame[0]+width/2)/4096,y:(frame[1]+height/2)/4096,scale:Math.max(width,height)/4096}},
        {...op,action:'createMask',layerId,reveal:true,rect:[0,0,1,1],coverage});
    }
    operations.push({...op,action:'groupLayers',layerId:crypto.randomUUID(),layerIds:ids});
    const document=commit(doc.id,revision,next=>{
      const install=[...files.values()].map(f=>[f.id,f.file,!!asset(next,f.id)]);
      if(!publishProjectPreparedAssets(projectDir(doc.id),path.basename(stage),install))throw Error('分层素材写入失败');
      for(const [id,entry] of files)next.paint.assets[id]??=entry;
      applyOperations(next,operations);
      return next;
    },'设计拆层');
    return {document,documentId,asset:original.id};
  });
}

// Existing color fill or ordinary UV decal only. Reuse the native material
// properties and the same one-step paint/asset transaction.
export function surfaceSelectionMaskTarget(doc,target,layerId,kind){
  const scoped=textureSetDocument(doc,target);
  const layer=scoped.paint.layers.find(row=>row.id===layerId);
  if(!layer)throw Object.assign(Error('找不到所选贴图组中的目标图层'),{status:409});
  if(!['fill','decal'].includes(kind)||layer.kind!==kind)
    throw Error('目标图层类型不受此蒙版路径支持');
  if(kind==='decal'&&(layer.space!=='uv'||layer.projector))
    throw Object.assign(Error('只支持普通 UV 贴花，不能限制三维投射贴花'),{status:409});
  if(scoped.paint.uvTransfers?.length)
    throw Object.assign(Error('工程已有 UV 重映射，不能把原 UV 选区直接用作当前纹理蒙版'),{status:409});
  requireUnlocked(scoped.paint.layers,layer);
  if(layer.mask||layer.maskEnabled||layer.maskBase!==undefined||layer.maskStrokes?.length||
     layer.maskEffects?.length||layer.maskGradient||layer.maskTransform||layer.maskWarpSteps?.length||layer.geometryMask)
    throw Object.assign(Error('目标已有蒙版、蒙版效果或几何范围，不能替换'),{status:409});
  return scoped;
}

export async function commitSurfaceSelectionLayerMask(doc,{revision,target,layerId,kind,data,side},{signal}={}){
  if(doc.revision!==revision)throw revisionError(doc);
  surfaceSelectionMaskTarget(doc,target,layerId,kind);
  return withPaintAssetStage(doc,async stage=>{
    const file=await runAssetIntake(['prepare-png-upload',stage],[data]);
    if(file.width!==side||file.height!==side)throw Error('选区蒙版像素尺寸与目标贴图不符');
    signal?.throwIfAborted();
    const latest=read(doc.id);
    if(latest.revision!==revision)throw revisionError(latest);
    surfaceSelectionMaskTarget(latest,target,layerId,kind);
    const registered=await renderSceneObjects(latest);
    signal?.throwIfAborted();
    const png=stagedPaintAsset(latest,stage,file,'表面选区蒙版.png');
    // A plain decal mask follows the decal's local image coordinates. The
    // existing texture effect instead samples the absolute destination atlas.
    // At full res the renderer provides UV x/(n−1), y/(n−1), while
    // the effect's sampler centers texels at (x+.5)/n. Contract around .5.
    const patch=kind==='decal'?{maskEnabled:true,maskBase:0,maskEffects:[{
      id:crypto.randomUUID(),kind:'texture',asset:png.entry.id,pattern:'image',projection:'uv',
      scale:side===4096?4095/4096:1,rotation:0,offsetX:0,offsetY:0,opacity:1,enabled:true,blend:'replace'
    }]}:{mask:png.entry.id,maskEnabled:true};
    return writePaintAsset(latest,revision,png,kind==='decal'?'表面选区限制普通 UV 贴花':'将表面选区用于现有填充蒙版',next=>{
      surfaceSelectionMaskTarget(next,target,layerId,kind);
      applyBatches(next,[{op:'textureSet',name:target,edit:{op:'update',id:layerId,patch}}],registered);
    });
  });
}

// Reject unknown bindings before staging any images. Linked instances are one
// logical edit; differing absolute atlases cannot share the same mask asset.
export function surfaceSelectionScopeTarget(doc,target,layerId){
  const scoped=textureSetDocument(doc,target);
  const layer=scoped.paint.layers.find(row=>row.id===layerId);
  const block=surfaceSelectionScopeBlock(layer,maskEffectLimit);
  const refuse=message=>Object.assign(Error(message),{status:409});
  if(block)throw refuse(block);
  if(doc.paint.uvTransfers?.length||scoped.paint.uvTransfers?.length||doc.modeling?.steps?.length||doc.source.preservedSurface)
    throw refuse('当前表面已修改或重映射，无法核对原 UV 限制');
  if(layer.id.startsWith('surface-')||hostsOf(doc,layer.id).length!==1)
    throw refuse('暂不限制跨贴图组的同一个关联图层，请选择各组独立图层');
  if(layer.projector&&!projectionIsCurrent(doc,layer))
    throw refuse('投射贴花的原模型绑定已经失效');
  requireUnlocked(scoped.paint.layers,layer);
  return {scoped,layer};
}
export async function commitSurfaceSelectionScopes(doc,{revision,rasters,erase=false},{signal}={}){
  if(doc.revision!==revision)throw revisionError(doc);
  return withPaintAssetStage(doc,async stage=>{
    const files=new Map(),slots=[],prepared=path.join(stage,'prepared');
    await fsp.mkdir(prepared);
    for(const {target,layerId,side,data} of rasters){
      surfaceSelectionScopeTarget(doc,target,layerId);
      // Solid-white Coverage::Pieces is boolean at native texel centers;
      // extract-mesh-mask uses an exact id match and emits opaque grayscale
      // (outside black), not a partially transparent decal PNG.
      const scratch=await fsp.mkdtemp(path.join(stage,'scope-'));
      const raw=path.join(scratch,'selection-overlay.png'),opaque=path.join(scratch,'selection-opaque.png');
      await fsp.writeFile(raw,Buffer.from(data,'base64'),{signal});
      try{
        await renderTextFile(paintToolsExecutable(),['extract-mesh-mask',raw,'id',opaque,'#ffffff'],
          {windowsHide:true,timeout:90000,maxBuffer:64*1024,signal});
      }catch(cause){
        signal?.throwIfAborted();
        throw Object.assign(Error('没有可安装的黑白选区限制，请验证目标尺寸及有效表面',{cause}),{status:409});
      }
      const file=await runAssetIntake(['prepare-binary-png',scratch],[await fsp.readFile(opaque,{signal})],{signal});
      if(file.width!==side||file.height!==side)throw Error('选区限制像素尺寸与目标贴图不符');
      const {entry}=stagedPaintAsset(doc,stage,file,erase?'擦除选区.png':'表面选区限制.png');
      if(!files.has(entry.id))await fsp.rename(path.join(scratch,'prepared',entry.file),path.join(prepared,entry.file));
      await fsp.rm(scratch,{recursive:true,force:true});
      files.set(entry.id,entry);
      slots.push({target,layerId,effectId:(erase?'selection-erase-':'selection-scope-')+crypto.randomUUID(),asset:entry.id,side});
    }
    const latest=read(doc.id);
    if(latest.revision!==revision)throw revisionError(latest);
    const registered=await renderSceneObjects(latest);
    signal?.throwIfAborted();
    const document=commitCurrent(read(doc.id),revision,next=>{
      const install=[...files.values()].map(f=>[f.id,f.file,!!asset(next,f.id)]);
      for(const [id,entry] of files)next.paint.assets[id]??=entry;
      const operations=slots.map(({target,layerId,effectId,asset})=>{
        const {layer}=surfaceSelectionScopeTarget(next,target,layerId);
        return {op:'textureSet',name:target,edit:{op:'update',id:layerId,patch:{maskEnabled:true,
          maskEffects:[...(layer.maskEffects??[]),{id:effectId,kind:'colorId',asset,colors:[erase?'#000000':'#ffffff'],
            tolerance:0,blend:'multiply',opacity:1,enabled:true}]}}};
      });
      applyBatches(next,operations,registered);
      validate(next);
      if(!publishProjectPreparedAssets(projectDir(doc.id),path.basename(stage),install))
        throw Error('无法安装选区限制贴图');
      return next;
    },erase?'擦除选区':'叠加表面选区限制');
    return {document,scopes:slots};
  });
}

export async function importPaint(doc,request,checkControl){
  const {revision,data}=request;
  if(doc.revision!==revision)throw revisionError(doc);
  return withPaintAssetStage(doc,async stage=>{
    const asset=await runAssetIntake(['prepare-png-upload',stage],[typeof data==='string'?data:'']);
    return importPreparedPaint(read(doc.id),request,stage,asset,checkControl);
  });
}
export async function importBinaryPaint(id,request,stage,chunks,files,checkControl){
  let asset;
  if(files){
    const manifest=path.join(stage,'maps.json');
    await fsp.writeFile(manifest,JSON.stringify({files,existing:{}}),{flag:'wx'});
    const {entries}=await runAssetIntake(['prepare-material-maps',manifest,'--owned']);
    if(entries.length!==1||!entries[0].width||!entries[0].height)throw Error('PNG 素材尺寸无效');
    asset=entries[0];
  }else asset=await runAssetIntake(['prepare-binary-png',stage],chunks);
  // A streamed upload may overlap a paint edit. Re-read before committing.
  return importPreparedPaint(read(id),request,stage,asset,checkControl);
}
export async function importPreparedPaint(doc,request,stage,asset,checkControl){
  if(doc.workflowType!==PAINT)throw Error('请选择涂装工程');
  const png=stagedPaintAsset(doc,stage,asset,request.name);
  const result=request.uvTarget!==undefined?await importUVTexture(doc,request,png,checkControl):
    await withSlotAssets(doc,request,(view,write)=>{
      checkControl?.();
      return applyImportedPaint(doc,request,png,view,write);
    });
  // Reusing bytes may still place a new layer and advance the document.
  return {...result,reused:!!png.existing};
}
// Reuse the native per-slot edits, including lazy GLB material seeding. Every
// layer has its own id, but the PNG and all recipients share one undo entry.
async function importUVTexture(doc,request,png,checkControl){
  const {revision,uvTarget}=fields(request,['revision','data','name','uvTarget']);
  if(doc.revision!==revision)throw revisionError(doc);
  const {scope,slots}=fields(uvTarget,['scope','slots']);
  if(!['uv','model'].includes(scope)||!Array.isArray(slots)||!slots.length||
    (scope==='uv'&&slots.length!==1)||slots.some(s=>typeof s!=='string'||!s.trim())||new Set(slots).size!==slots.length)
    throw Error('请选择当前贴图或整个模型，贴图组不能重复');
  const registered=await renderSceneObjects(doc);
  const available=registered.textureSlots;
  if(slots.some(s=>!Object.hasOwn(available,s))||scope==='model'&&slots.length!==Object.keys(available).length)
    throw Error('可绘贴图已变化，请重新核对应用范围');
  const {id:image,width:w,height:h}=png.entry;
  const operations=slots.map(name=>({op:'textureSet',name,edit:{op:'add',kind:'decal',patch:{
    name:png.label,image,space:'uv',x:.5,y:.5,scale:1,uvScale:[Math.max(1,h/w),Math.max(1,w/h)]
  }}}));
  expandedLists.add(operations);
  const seeds=await prepareTextureSetMaps(doc,{revision,operations},registered);
  try{
    checkControl?.();
    return writePaintAsset(doc,revision,png,'AI 贴图 · '+slots.length+' 张',next=>{
      applyBatches(next,operations,registered,{textureSeeds:seeds});
      installSlotSeeds(next,seeds);
    });
  }finally{
    if(seeds)await fsp.rm(seeds.folder,{recursive:true,force:true});
  }
}
// Use the same Rust image command as the artwork editor, but stage it on a
// private document record and preserve every authored layer/asset coordinate.
export function prepareSurfaceCanvasGrowth(doc,draft,{width,height,anchor,copyShared}){
  const id=draft.imageDocumentId,documents=doc.paint.imageDocuments??{};
  const before=documents[id];
  if(!id||!before||before.width!==draft.width||before.height!==draft.height)
    throw Error('已绑定画布与稿件尺寸不一致，未扩大');
  if(width<before.width||height<before.height||width===before.width&&height===before.height)
    throw Error('只能扩大画布，不能缩小、裁切或重复原尺寸');
  const layers=[...(doc.paint.layers??[]),...Object.values(doc.paint.textureSets??{}).flatMap(set=>set.layers)];
  const shared=doc.paint.surfaceDesigns.some(item=>item.id!==draft.id&&item.imageDocumentId===id)||
    Object.hasOwn(materialImageSources(documents,layers),id)||
    Object.hasOwn(embeddedDependencies(documents,Object.values(documents).flatMap(image=>image.layers)),id);
  if(shared&&!copyShared)
    throw Object.assign(Error('素材画布也被其他稿件或对象引用，请确认创建本稿的独立副本'),
      {status:409,copyRequired:true});
  const imageDocumentId=shared?crypto.randomUUID():id;
  const staging={...doc.paint,imageDocuments:{...documents,[id]:structuredClone(before)}};
  if(shared)imageDocumentOperation(staging,{op:'image',action:'duplicate',documentId:id,newDocumentId:imageDocumentId});
  imageDocumentOperation(staging,{op:'image',action:'resizeCanvas',documentId:imageDocumentId,patch:{width,height,anchor}});
  const image=staging.imageDocuments[imageDocumentId];
  const [x,y,w,h]=documentFrame(before),[nx,ny,nw,nh]=documentFrame(image);
  const dx=(x-nx)*before.width/w,dy=(y-ny)*before.height/h;
  const offset=[Math.round(dx),Math.round(dy)];
  if(Math.abs(dx-offset[0])>1e-6||Math.abs(dy-offset[1])>1e-6||
     Math.abs(nw/w-width/before.width)>1e-7||Math.abs(nh/h-height/before.height)>1e-7||
     offset.some(n=>n<0)||offset[0]+before.width>width||offset[1]+before.height>height||
     !isDeepStrictEqual(image.layers,before.layers))
    throw Error('扩大将改变原像素或图层坐标，未保存');
  return {image,sourceId:id,imageDocumentId,offset,copied:shared};
}
export function commitSurfaceCanvasGrowth(doc,revision,replacement,growth,receipt){
  return commitCurrent(read(doc.id),revision,next=>{
    const previous=next.paint.surfaceDesigns?.find(d=>d.id===replacement.id);
    if(!previous||previous.version+1!==replacement.version||previous.imageDocumentId!==growth.sourceId||
       replacement.imageDocumentId!==growth.imageDocumentId||
       !isDeepStrictEqual(previous.outputs??[],replacement.outputs??[])||
       growth.copied&&Object.hasOwn(next.paint.imageDocuments,growth.imageDocumentId))
      throw revisionError(next);
    next.paint.imageDocuments[growth.imageDocumentId]=growth.image;
    next.paint.surfaceDesigns=next.paint.surfaceDesigns.map(d=>d.id===replacement.id?replacement:d);
    next.surfaceApplyReceipts=[...(next.surfaceApplyReceipts??[]).slice(-63),
      {...receipt,expectedRevision:revision,appliedRevision:revision+1,drafts:[{designId:replacement.id,outputs:replacement.outputs??[]}]}];
    validate(next);
    return next;
  },[{op:'growSurfaceDesignCanvas',id:replacement.id}]);
}

// Layout forks use the native copy operation; authored paths, editable layers
// and masks are not flattened. Existing projects and visible overlays stay put.
export function commitSurfaceLayoutFork(doc,revision,sourceId,draft,receipt){
  return commitCurrent(read(doc.id),revision,next=>{
    const source=next.paint.surfaceDesigns?.find(d=>d.id===sourceId);
    if(!source?.imageDocumentId||!next.paint.imageDocuments?.[source.imageDocumentId]||draft.version!==1||
       draft.outputs?.length||next.paint.surfaceDesigns.some(d=>d.id===draft.id)||
       Object.hasOwn(next.paint.imageDocuments,draft.imageDocumentId))throw revisionError(next);
    imageDocumentOperation(next.paint,{op:'image',action:'duplicate',documentId:source.imageDocumentId,newDocumentId:draft.imageDocumentId});
    imageDocumentOperation(next.paint,{op:'image',action:'update',documentId:draft.imageDocumentId,patch:{name:draft.name}});
    next.paint.surfaceDesigns=[...next.paint.surfaceDesigns,draft];
    next.surfaceApplyReceipts=[...(next.surfaceApplyReceipts??[]).slice(-63),
      {...receipt,expectedRevision:revision,appliedRevision:revision+1,drafts:[{designId:draft.id,outputs:[]}]}];
    validate(next);
    return next;
  },[{op:'forkSurfaceDesignLayout',id:draft.id}]);
}

// Opposite-side transfer installs only the independently authored alternative.
export function commitSurfaceOppositeFork(doc,revision,draft,image,receipt){
  return commitCurrent(read(doc.id),revision,next=>{
    if(draft.version!==1||draft.outputs?.length||
       next.paint.surfaceDesigns.some(prior=>prior.id===draft.id)||
       Object.hasOwn(next.paint.imageDocuments??{},draft.imageDocumentId)||
       draft.width!==image.width||draft.height!==image.height)
      throw revisionError(next);
    next.paint.imageDocuments={...next.paint.imageDocuments,[draft.imageDocumentId]:structuredClone(image)};
    next.paint.surfaceDesigns=[...next.paint.surfaceDesigns,draft];
    next.surfaceApplyReceipts=[...(next.surfaceApplyReceipts??[]).slice(-63),
      {...receipt,expectedRevision:revision,appliedRevision:revision+1,drafts:[{designId:draft.id,outputs:[]}]}];
    validate(next);
    return next;
  },[{op:'forkSurfaceOppositeCopy',id:draft.id}]);
}

// Shared guides are editor-only; install all concrete draft lines and the
// link record in one project revision, with no image or compositor updates.
export function commitSurfaceGuideLinks(doc,revision,plan,receipt){
  return commitCurrent(read(doc.id),revision,next=>{
    const list=next.paint.surfaceDesigns??[],updates=new Map(plan.update.map(d=>[d.id,d]));
    for(const d of plan.update){
      const previous=list.find(item=>item.id===d.id);
      if(!previous||previous.version+1!==d.version||
        previous.imageDocumentId!==d.imageDocumentId||
        !isDeepStrictEqual(previous.faces,d.faces)||
        !isDeepStrictEqual(previous.outputs??[],d.outputs??[]))throw revisionError(next);
    }
    next.paint.surfaceDesigns=list.map(item=>updates.get(item.id)??item);
    const system={...next.paint.designSystem};
    if(plan.next.length)system.surfaceGuideLinks=structuredClone(plan.next);
    else delete system.surfaceGuideLinks;
    if(Object.keys(system).length)next.paint.designSystem=system;
    else delete next.paint.designSystem;
    const drafts=next.paint.surfaceDesigns.filter(d=>plan.record.members.includes(d.id))
      .map(d=>({designId:d.id,outputs:d.outputs??[]}));
    if(!drafts.length)throw revisionError(next);
    next.surfaceApplyReceipts=[...(next.surfaceApplyReceipts??[]).slice(-63),
      {...receipt,batch:drafts.length>1,expectedRevision:revision,appliedRevision:revision+1,drafts}];
    validate(next);
    return next;
  },[{op:'updateSurfaceGuideLinks',id:plan.record.id}]);
}

// Only called with a server-derived chart verified by the Rust project kernel.
export function commitSurfaceCreation(doc,revision,draft,identity,receipt){
  const {designId,imageDocumentId,layerId}=identity;
  return commitCurrent(read(doc.id),revision,next=>{
    const originSelection=next.paint.surfaceSelections?.find(s=>s.id===draft.selectionId);
      if(originSelection&&originSelection.modelSha256===draft.modelSha256&&originSelection.uvSha256==null)
        originSelection.uvSha256=draft.uvSha256;
      if(draft.id!==designId||draft.imageDocumentId!==imageDocumentId||draft.version!==1||draft.outputs?.length||
       !next.paint.surfaceSelections?.some(s=>s.id===draft.selectionId&&s.modelSha256===draft.modelSha256&&s.uvSha256===draft.uvSha256)||
       next.paint.surfaceDesigns?.some(row=>row.id===designId)||Object.hasOwn(next.paint.imageDocuments??{},imageDocumentId))
      throw revisionError(next);
    imageDocumentOperation(next.paint,{op:'image',action:'create',documentId:imageDocumentId,
      patch:{name:draft.name,colorSpace:'srgb',width:draft.width,height:draft.height}});
    imageDocumentOperation(next.paint,{op:'image',action:'addLayer',documentId:imageDocumentId,layerId,kind:'pixel',
      patch:{name:'涂装内容'}});
    next.paint.surfaceDesigns=[...(next.paint.surfaceDesigns??[]),draft];
    next.surfaceApplyReceipts=[...(next.surfaceApplyReceipts??[]).slice(-63),
      {...receipt,expectedRevision:revision,appliedRevision:revision+1,batch:false,drafts:[{designId,outputs:[]}]}];
    validate(next);
    return next;
  },[{op:'saveSurfaceDesign',id:designId},{op:'image',action:'create',documentId:imageDocumentId}]);
}

// Read only the current head's owned stable output for sparse composition.
// An incompatible legacy asset falls back to whole-target replacement;
// never guess opaque bounds, or accept a request-provided path.
export async function previousSurfaceOverlay(doc,draft,target,side){
  const output=draft.outputs?.find(row=>row.target===target);
  if(!output)return {incremental:true};
  const id='sd-'+crypto.createHash('sha256').update(JSON.stringify([draft.id,target])).digest('hex');
  if(output.layerId!==id)return {incremental:false};
  const stack=target===doc.source.material?doc.paint:doc.paint.textureSets?.[target];
  const layer=stack?.layers.find(item=>item.id===id);
  const entry=asset(doc,layer?.image);
  if(!entry||!sha256(entry.id)||entry.width!==side||entry.height!==side||entry.file!=='paint-'+entry.id+'.png')
    return {incremental:false};
  const file=assetPath(doc,entry.id);
  const st=await fsp.stat(file);
  if(!st.isFile()||!st.size||st.size>64*1024*1024)throw Error('旧回贴颜色图无效：'+target);
  const bytes=await fsp.readFile(file);
  if(!bytes.length||bytes.length>64*1024*1024||crypto.createHash('sha256').update(bytes).digest('hex')!==entry.id)
    throw Error('旧回贴颜色图与登记指纹不符：'+target);
  return {incremental:true,previousOverlayPng:bytes.toString('base64')};
}

// Only the server-side Rust bake may supply these composed overlay PNGs.
// Unlike importUVTexture each target has its own image and persistent layer;
// the untouched game-alpha/data channels never receive this RGB contribution.
export async function commitSurfaceDesignOverlays(doc,{revision,designId,baseVersion,overlays}){
  const saved=await commitSurfaceDesignBatch(doc,{revision,drafts:[{designId,baseVersion,overlays}]});
  return {document:saved.document,outputs:saved.drafts[0].outputs};
}
// drafts order is bottom to top. Only explicitly selected/validated design
// layers participate; unrelated ordinary layers or draft versions are unchanged.
const surfaceOutputChannels=Object.fromEntries(paintChannels.map(key=>[key,key==='color']));
const stableSurfaceOutput=(designId,target)=>'sd-'+crypto.createHash('sha256').update(JSON.stringify([designId,target])).digest('hex');
function surfaceOutputLayer(project,target,id){
  const stack=target===project.source.material?project.paint:project.paint.textureSets?.[target];
  return {layers:stack?.layers??[],layer:stack?.layers.find(item=>item.id===id)};
}
function checkSurfaceOutputLayer(project,designId,target,id,{display=false}={}){
  const {layers,layer}=surfaceOutputLayer(project,target,id);
  if(id!==stableSurfaceOutput(designId,target)||!layer||layer.kind!=='decal'||layer.space!=='uv'||layer.projector||
     layer.x!==.5||layer.y!==.5||layer.scale!==1||(layer.rotation??0)!==0||
     (layer.opacity??1)!==1||(layer.blend??'normal')!=='normal'||layer.parentId||
     layer.maskEnabled||layer.mask||layer.maskStrokes?.length||layer.maskEffects?.length||
     layer.geometryMask||layer.layerEffects?.length||layer.reference||layer.materialId||
     layer.instanceId||layer.text||layer.visible===false||
     Object.values(layer.channelOpacity??{}).some(value=>value!==1)||
     Object.values(layer.channelBlend??{}).some(value=>value!=='normal')||
     Object.entries(surfaceOutputChannels).some(([key,enabled])=>(layer.channels?.[key]??(key==='color'))!==enabled))
    throw Error('已有回贴图层被改动或删除，请先恢复或解绑：'+target);
  if(!display)requireUnlocked(layers,layer);
  return layer;
}
export const genuineSeamFace=({gameUv})=>Array.isArray(gameUv)&&[0,1].some(axis=>{
  const values=gameUv.map(point=>point[axis]),lo=Math.min(...values),hi=Math.max(...values);
  return Math.floor(lo)+1<hi;
});
function periodicOutputs(doc){
  const target=doc.source.material;
  if(doc.source.format!=='glb'||doc.modeling?.steps?.length||doc.source.preservedSurface||doc.paint.uvTransfers?.length)return [];
  const out=[];
  for(const draft of doc.paint.surfaceDesigns??[]){
    const output=draft.outputs?.find(item=>item.target===target);
    const faces=draft.faces.filter(face=>face.target===target);
    if(!output||!faces.some(genuineSeamFace))continue;
    let layer;
    try{layer=checkSurfaceOutputLayer(doc,draft.id,target,output.layerId,{display:true});}
    catch{continue;}
    const entry=doc.paint.assets?.[layer.image];
    if(!entry||!sha256(entry.id)||entry.id!==layer.image||entry.sha256!==entry.id||
       ![256,512,4096].includes(entry.width)||entry.width!==entry.height||entry.file!=='paint-'+entry.id+'.png')continue;
    out.push({draft,layer,faces:faces.map(({id,gameUv,coverage})=>({id,gameUv,coverage}))});
  }
  return out;
}
// Authorize only the one installed centered UV D3 output in a simple static
// stack. The Rust worker recomputes ownership from the current exact model,
// and checks every original owner, including unselected and hidden neighbors.
export const hasPeriodicComposition=doc=>periodicOutputs(doc).length>0;
export async function preparePeriodicComposition(doc,compose,source,side,{signal}={}){
  const candidates=periodicOutputs(doc);
  if(!candidates.length)return {};
  if(candidates.length!==1||!source.cacheRun||!verifyPeriodicLower(doc,doc,compose))
    throw Error('已回贴的跨瓦片目标需要一个登记原材质和不依赖几何的静态图层，请恢复其兼容的图层范围');
  const [{draft,layer,faces}]=candidates;
  const actual=compose.paint.layers.find(item=>item.id===layer.id);
  if(!isDeepStrictEqual(actual,layer)||!compose.assets[layer.image]||
     compose.assets[layer.image]!==assetPath(doc,layer.image))return {};
  const {registeredViewportModel}=await import('./viewport.mjs');
  const model=await registeredViewportModel(doc,{signal});
  if(draft.modelSha256!==model.sha256||draft.uvSha256!==model.uvSha256)return {};
  if(await sha256File(compose.assets[layer.image],{signal})!==layer.image)
    throw Error('表面稿已安装原 UV 输出未通过素材指纹校验');
  const target=doc.source.material;
  const checked=await computeSurfaceDesign({modelPath:model.file,modelSha256:model.sha256,
    uvSha256:model.uvSha256,cacheRun:source.cacheRun,target,resolution:side,compositor:faces},
    'surface-design-periodic-domain',{signal,resolution:side});
  if(!checked.ok||checked.modelSha256!==model.sha256||checked.uvSha256!==model.uvSha256||
     checked.target!==target||checked.resolution!==side||
     typeof checked.allowBottomLeft!=='string'||checked.allowBottomLeft.length!==Math.ceil(side*side/24)*4)
    throw Error(checked.message||'表面稿跨瓦片输出未通过登记接收域校验');
  return {periodicD3:{target,layerId:layer.id,side,extra:checked.allowBottomLeft}};
}
export async function checkSurfaceEditPreflightTargets(doc,draft,targets,{signal}={}){
  const registered=await renderSceneObjects(doc);
  signal?.throwIfAborted();
  for(const target of targets){
    if(!Object.hasOwn(registered.textureSlots,target))throw Error('模型材质槽已变化：'+target);
    const old=draft.outputs?.find(row=>row.target===target);
    if(old)checkSurfaceOutputLayer(doc,draft.id,target,old.layerId);
    else if(surfaceOutputLayer(doc,target,stableSurfaceOutput(draft.id,target)).layer)
      throw Error('发现已被占用的回贴图层：'+target);
  }
}

export async function commitSurfaceDesignBatch(doc,{revision,drafts,signal,receipt,replacement,teardown,independent=false}){
  signal?.throwIfAborted();
  if(doc.revision!==revision)throw revisionError(doc);
  if(!Array.isArray(drafts)||!drafts.length||drafts.length>8||
     new Set(drafts.map(item=>item?.designId)).size!==drafts.length)throw Error('回贴稿件列表无效');
  if((replacement||teardown)&&drafts.length!==1||replacement&&teardown)
    throw Error('绑定更新或彻底删除须单稿独立提交');
  const plans=drafts.map(({designId,baseVersion,overlays})=>{
    const draft=doc.paint.surfaceDesigns?.find(item=>item.id===designId);
    if(!draft||draft.version!==baseVersion)throw Error('设计稿版本已变化，请重新打开');
    if(replacement&&(replacement.id!==designId||replacement.version!==baseVersion+1||
       replacement.imageDocumentId!==draft.imageDocumentId||!isDeepStrictEqual(replacement.outputs??[],draft.outputs??[])))
      throw Error('缩小范围没有继承当前稿件的画布或回贴输出');
    const mapped=new Set((replacement??draft).faces.map(face=>face.target));
    // Independent decals are snapshots. Existing draft outputs keep their IDs and edits.
    const previous=new Map((independent?[]:draft.outputs??[]).map(item=>[item.target,item.layerId]));
    if(teardown&&(designId!==teardown||!previous.size||!Array.isArray(overlays)||
       overlays.length!==previous.size||overlays.some(item=>item?.png!==null||item.reuse||!previous.has(item.target))))
      throw Error('彻底删除只能清除原稿已登记的全部回贴层');
    if(!Array.isArray(overlays)||!overlays.length||overlays.length>128||
       new Set(overlays.map(item=>item?.target)).size!==overlays.length||
       overlays.some(item=>!item||typeof item.target!=='string'||
         (item.reuse===true?item.png!==null||!mapped.has(item.target)||!previous.has(item.target):
           item.png===null?!mapped.has(item.target)&&!previous.has(item.target):
           !mapped.has(item.target)||!Buffer.isBuffer(item.png)||item.png.length>64*1024*1024)))
      throw Error('回贴输出或材质槽无效');
    return {designId,previous,shortName:draft.name.slice(0,75),
      outputs:new Map(previous),overlays:overlays.map(({target,png,reuse})=>({target,png,reuse}))};
  });
  const count=plans.reduce((n,p)=>n+p.overlays.length,0);
  if(count>128)throw Error('选定设计稿的回贴输出超过批量上限');
  const registered=await renderSceneObjects(doc);
  if(plans.some(p=>p.overlays.some(({target})=>!Object.hasOwn(registered.textureSlots,target))))
    throw Error('模型材质槽已变化，请重新绑定设计稿');
  const verifyExisting=project=>{
    for(const {designId,overlays,previous} of plans)
      for(const {target} of overlays)if(previous.has(target))checkSurfaceOutputLayer(project,designId,target,previous.get(target));
  };
  signal?.throwIfAborted();
  verifyExisting(doc);
  const stage=await fsp.mkdtemp(path.join(projectDir(doc.id),'.file-import-'));
  let seeds;
  try{
    const files=[];
    for(const {overlays,shortName} of plans)for(const overlay of overlays){
      if(overlay.png===null)continue;
      overlay.file=files.length;
      const source='overlay-'+overlay.file+'.png',destination='converted-'+overlay.file+'.png';
      await fsp.writeFile(path.join(stage,source),overlay.png,{flag:'wx'});
      files.push({source,destination,name:'表面设计 · '+shortName+'.png'});
    }
    let prepared={uploaded:[],entries:[],install:[]};
    if(files.length){
      const manifest=path.join(stage,'maps.json');
      await fsp.writeFile(manifest,JSON.stringify({files,existing:doc.paint.assets}),{flag:'wx'});
      prepared=await runAssetIntake(['prepare-material-maps',manifest,'--owned']);
      if(prepared.uploaded.length!==files.length)throw Error('回贴颜色图读取不完整');
    }
    const entries=new Map(prepared.entries.map(entry=>[entry.id,entry]));
    const decalKey=independent?'decal-'+crypto.randomUUID():null;
    const operations=[],touched=new Map();
    for(const {designId,overlays,previous,outputs,shortName} of plans)for(const {target,png,file,reuse} of overlays){
      if(!touched.has(target))touched.set(target,[]);
      const old=previous.get(target);
      if(reuse===true){
        // No image re-encode/stage. A batch may still intentionally reorder
        // this verified layer above unchanged neighbouring layers.
        checkSurfaceOutputLayer(doc,designId,target,old);
        touched.get(target).push(old);
        continue;
      }
      if(png===null){
        if(old){
          operations.push({op:'textureSet',name:target,edit:{op:'remove',id:old}});
          outputs.delete(target);
        }
        continue;
      }
      const image=prepared.uploaded[file]?.id,entry=entries.get(image);
      if(!entry)throw Error('缺少预备回贴颜色图');
      const {width:w,height:h}=entry,uvScale=[Math.max(1,h/w),Math.max(1,w/h)];
      if(old){
        const layer=checkSurfaceOutputLayer(doc,designId,target,old);
        if(!isDeepStrictEqual(layer.uvScale??[1,1],uvScale))throw Error('回贴颜色图的比例已变化，请重新绑定：'+target);
        if(layer.image!==image)operations.push({op:'textureSet',name:target,edit:{op:'update',id:old,patch:{image}}});
      }else{
        const id=stableSurfaceOutput(independent?decalKey:designId,target);
        if(surfaceOutputLayer(doc,target,id).layer)throw Error('发现已被占用的回贴图层：'+target);
        operations.push({op:'textureSet',name:target,[surfaceId]:id,edit:{op:'add',kind:'decal',patch:{
          name:(independent?'贴花 · ':'表面设计 · ')+shortName,image,space:'uv',x:.5,y:.5,scale:1,uvScale,channels:surfaceOutputChannels
        }}});
        outputs.set(target,id);
      }
      touched.get(target).push(outputs.get(target));
    }
    if(plans.length>1){
      // On each target a selected group is placed above its remaining stack.
      // Project-side arrangement machinery validates locks and preserves other
      // layers' relative order; don't emit no-op moves on repeated applies.
      for(const [target,ids] of touched){
        if(!ids.length)continue;
        const existing=surfaceOutputLayer(doc,target).layers.map(layer=>layer.id);
        const removed=new Set(operations.filter(o=>o.name===target&&o.edit.op==='remove').map(o=>o.edit.id));
        const added=operations.filter(o=>o.name===target&&o.edit.op==='add').map(o=>o[surfaceId]);
        const after=[...existing.filter(id=>!removed.has(id)),...added];
        if(!isDeepStrictEqual(after.slice(-ids.length),ids))
          operations.push(...ids.map(id=>({op:'textureSet',name:target,edit:{op:'arrange',id,placement:'above'}})));
      }
    }
    const result=plans.map(({designId,outputs})=>({designId,outputs:Array.from(outputs,([target,layerId])=>({target,layerId}))}));
    const record=(next,appliedRevision)=>{
      if(receipt)next.surfaceApplyReceipts=[...(next.surfaceApplyReceipts??[]).slice(-63),
        {...receipt,expectedRevision:revision,appliedRevision,drafts:independent?[{designId:decalKey,outputs:result[0].outputs}]:result}];
      return next;
    };
    signal?.throwIfAborted();
    if(teardown&&(!operations.length||result[0].outputs.length))
      throw Error('彻底删除没有清除完整输出');
    if(!operations.length&&!replacement){
      const current=read(doc.id);
      if(current.revision!==revision)throw revisionError(current);
      const saved=receipt?commitCurrent(current,revision,next=>record(next,revision),null,undefined,{surfaceReceiptOnly:true}):current;
      return {document:saved,drafts:result};
    }
    if(operations.length){
      expandedLists.add(operations);
      seeds=await prepareTextureSetMaps(doc,{revision,operations},registered);
    }
    signal?.throwIfAborted();
    const current=read(doc.id);
    const saved=commitCurrent(current,revision,next=>{
      verifyExisting(next);
      for(const entry of prepared.entries)next.paint.assets[entry.id]=entry;
      if(operations.length)applyBatches(next,operations,registered,{textureSeeds:seeds});
      if(!independent)for(const {designId,outputs} of result){
        const i=next.paint.surfaceDesigns.findIndex(item=>item.id===designId);
        if(teardown)next.paint.surfaceDesigns.splice(i,1);
        else if(replacement)next.paint.surfaceDesigns[i]={...replacement,outputs};
        else next.paint.surfaceDesigns[i].outputs=outputs;
      }
      pinSurfaceInputs(next);
      validate(next);
      if(prepared.install.length&&!publishProjectPreparedAssets(projectDir(doc.id),path.basename(stage),prepared.install))
        throw Error('无法安装回贴颜色图');
      installSlotSeeds(next,seeds);
      return record(next,revision+1);
    },plans.map(({designId})=>({op:independent?'applySurfaceDesignDecal':teardown?'teardownApplySurfaceDesign':replacement?'shrinkApplySurfaceDesign':'applySurfaceDesign',id:designId})));
    return {document:saved,drafts:result};
  }finally{
    await fsp.rm(stage,{recursive:true,force:true});
    if(seeds)await fsp.rm(seeds.folder,{recursive:true,force:true});
  }
}
// Use the same native duplicate operation for the temporary preview and one-step commit.
export function copyCandidateLayer(doc,id,image){
  const layers=doc.paint.layers,layer=layers.find(l=>l.id===id);
  if(!image||layer?.image!==image||layer.kind!=='decal'||layer.text||(!layer.projector&&layer.space!=='uv')||
     !layerIsVisible(layers,layer)||!projectionIsCurrent(doc,layer)||hostsOf(doc,id).length!==1)
    throw Error('请重新选择单贴图组中可见的贴花');
  requireUnlocked(layers,layer);
  const ids=new Set(layers.map(l=>l.id));
  applyOperations(doc,[{op:'duplicate',id}]);
  const added=doc.paint.layers.filter(l=>!ids.has(l.id));
  if(added.length!==1)throw Error('无法单独复制此图层');
  return added[0];
}
function applyImportedPaint(doc,{revision,maskLayerId,placement,nodeId,materialId,textureSet,imageLayer,decalTarget},png,view,write){
  if(doc.revision!==revision)throw revisionError(doc);
  if(decalTarget!==undefined){
    if([maskLayerId,placement,nodeId,materialId,textureSet,imageLayer].some(v=>v!==undefined))throw Error('只能选择一个回贴目标');
    const {id,image,ids=[id],copy=false,confirmDowngrade=false}=fields(decalTarget,['id','image','ids','copy','confirmDowngrade']);
    if(typeof confirmDowngrade!=='boolean')throw Error('降级确认无效');
    if(copy===true){
      if(!id||ids?.length!==1||ids[0]!==id)throw Error('请选择一个贴花');
      return writePaintAsset(doc,revision,png,'AI 候选 · 新建图层',p=>{
        const layer=copyCandidateLayer(p,id,image);
        layer.image=png.entry.id;
        pinSurfaceInputs(p);validate(p);
      });
    }
    if(!Array.isArray(ids)||!ids.length||ids.length>128||!ids.includes(id)||ids.length!==new Set(ids).size)
      throw Error('请指定 1–128 个不同的回贴位置');
    const edits=ids.map(key=>{
      if(typeof key!=='string'||!key)throw Error('回贴目标无效');
      const names=hostsOf(doc,key);
      if(!names.length||names.length>1&&!key.startsWith('surface-'))throw Error('回贴目标缺失或不唯一');
      for(const name of names){
        const layers=textureSetDocument(doc,name).paint.layers,target=layers.find(l=>l.id===key);
        if((!target?.projector&&target?.space!=='uv')||target.kind!=='decal'||target.text||!image||target.image!==image)
          throw Error('原贴花已删除或换图，请另存素材或重新打开目标贴花');
        requireUnlocked(layers,target);
        if(!layerIsVisible(layers,target)||!projectionIsCurrent(doc,target))throw Error('请先显示贴花并检查模型绑定');
      }
      return {key,names};
    });
    if(png.entry.id===image){
      ensurePaintAsset(doc,png);
      return {document:doc,asset:png.entry};
    }
    return writePaintAsset(doc,revision,png,'原位回贴 · '+ids.length+' 处',p=>{
      for(const {key,names} of edits)updateRecipients(p,{op:'update',id:key,patch:{image:png.entry.id}},names,false);
      admitEdits(doc,p,revision,{staging:png.staging,confirmed:confirmDowngrade?image:undefined});
      pinSurfaceInputs(p);validate(p);
    });
  }
  const image=imageLayer===undefined?null:fields(imageLayer,['documentId','layerId','x','y','scale','index','parentId','writeChannel']);
  if(image&&(image.x!==undefined||image.y!==undefined)&&(!unit(image.x)||!unit(image.y)))throw Error('图像图层放置参数无效');
  if(image?.scale!==undefined&&!ranged(image.scale,1/4096,4))throw Error('图像图层缩放无效');
  if(image&&(maskLayerId!==undefined||placement!==undefined||nodeId!==undefined||materialId!==undefined||textureSet!==undefined))throw Error('请选择单个图像导入目标');
  if(materialId!==undefined&&(typeof materialId!=='string'||!Object.hasOwn(doc.paint.materials??{},materialId)||nodeId===undefined))throw Error('节点材质不存在');
  if(textureSet!==undefined&&(materialId!==undefined||nodeId===undefined&&maskLayerId===undefined&&placement===undefined))throw Error('请选择单个材质槽的导入目标');
  const graphIn=project=>materialId===undefined?project.paint.materialGraph:project.paint.materials[materialId].graph;
  const targetGraph=graphIn(view);
  const imageNode=nodeId===undefined?null:targetGraph?.nodes.find(node=>node.id===nodeId&&node.type==='image');
  if(nodeId!==undefined&&(!imageNode||maskLayerId!==undefined||placement!==undefined))throw Error('请选择单个图像节点导入 PNG');
  const place=placement===undefined?null:fields(placement,['x','y','parentId','scale']);
  if(place?.scale!==undefined&&!ranged(place.scale,1/4096,1))throw Error('选区图片缩放无效');
  if(place&&(!unit(place.x)||!unit(place.y)||maskLayerId!==undefined))throw Error('画布图片放置参数无效');
  const target=maskLayerId===undefined?null:view.paint.layers.find(layer=>layer.id===maskLayerId);
  if(maskLayerId!==undefined&&!target)throw Error('蒙版图层不存在');
  requireUnlocked(view.paint.layers,target);
  const {entry,existing,label}=png;
  let channelPatch;
  if(image?.writeChannel!==undefined){
    const target=doc.paint.imageDocuments?.[image.documentId];
    if(!target||!['r','g','b','a'].includes(image.writeChannel))throw Error('请选择有效的图像通道');
    const [left,top,w,h]=documentFrame(target);
    const longest=Math.max(entry.width,entry.height),extent=Math.max(w,h);
    channelPatch={writeChannel:image.writeChannel,x:(left+w/2)/4096,y:(top+h/2)/4096,scale:extent/4096,
      stretch:[w*longest/(entry.width*extent),h*longest/(entry.height*extent)]};
    if(channelPatch.stretch.some(n=>n<.05||n>8))throw Error('通道图片宽高比相差过大，请调整到与画布相近的比例');
  }
  if(existing&&!image&&!place&&(!target||target.mask===entry.id)&&(!imageNode||imageNode.params.asset===entry.id)){
    ensurePaintAsset(doc,png);
    return {document:doc,asset:entry};
  }
  return writePaintAsset(doc,revision,png,image?'导入图像图层':place?'导入并放置画布图片':target?'保存图层蒙版':imageNode?'导入节点图像':'导入涂装素材',next=>write(next,p=>{
    if(imageNode){graphIn(p).nodes.find(node=>node.id===nodeId).params.asset=entry.id;validate(p);}
    if(target)p.paint.layers.find(layer=>layer.id===target.id).mask=entry.id;
    if(image)applyOperations(p,[{op:'image',action:'addLayer',documentId:image.documentId,layerId:image.layerId,kind:'image',
      index:image.index,parentId:image.parentId,patch:{asset:entry.id,name:label,...(image.x===undefined?{}:{x:image.x,y:image.y}),
        ...(image.scale===undefined?{}:{scale:image.scale}),...channelPatch}}]);
    if(place)applyOperations(p,[{op:'add',kind:'decal',parentId:place.parentId,patch:{
      image:entry.id,name:label,space:'uv',x:place.x,y:place.y,scale:place.scale??.25
    }}]);
  }));
}
const renderTextFile=promisify(execFile);
export async function importPaintFont(doc,request){
  const {revision,name,data}=fields(request,['revision','name','data']);
  if(doc.revision!==revision)throw revisionError(doc);
  return withPaintAssetStage(doc,async stage=>{
    const args=['prepare-font-upload',stage,typeof name==='string'?name:''];
    const {id,...entry}=await runAssetIntake(args,[typeof data==='string'?data:'']);
    const current=read(doc.id);
    if(current.revision!==revision)throw revisionError(current);
    const registered=textFontRegistry(current)[id];
    if(!publishProjectFont(projectDir(doc.id),{
      staging:path.basename(stage),id,source:entry.file,destination:registered?.file??entry.file,existing:!!registered
    }))throw Error('工程字体登记无效');
    const document=registered?current:commit(doc.id,revision,next=>{
      next.paint.textFonts??={};
      next.paint.textFonts[id]=entry;
      return next;
    },'添加工程字体');
    return {document,id};
  });
}
function withRenderedText(doc,style,consume,{signal,previous,anchor,primaryOverride}={}){
  return withPaintAssetStage(doc,async stage=>{
    const input=path.join(stage,'text.json');
    await fsp.writeFile(input,JSON.stringify(style));
    const files=textFonts[style.font||'sourceHan']?.paths;
    const primary=primaryOverride??(files?path.join(ROOT,'public',files[style.weight===700&&files.length===2?1:0]):await paintFontFile(doc,style.font));
    let prepared;
    try{
      const reuse=sha256(previous?.id)
        ?[path.join(projectDir(doc.id),'assets','paint-'+previous.id+'.png'),previous.id]:[];
      if(anchor){
        const prior=path.join(stage,'prior.json');
        await fsp.writeFile(prior,JSON.stringify(anchor));
        reuse.push('--anchor',prior);
      }
      const {stdout}=await renderTextFile(paintToolsExecutable(),['prepare-text-asset',
        input,path.join(ROOT,'public',textFonts.sourceHan.paths[0]),primary,...reuse],
      {windowsHide:true,timeout:10_000,maxBuffer:256*1024,signal});
      prepared=JSON.parse(stdout);
    }catch(error){
      if(signal?.aborted)throw error;
      throw Error(error.stderr?.trim().split(/\r?\n/).at(-1)||'无法生成文字贴图');
    }
    if(prepared.reusePrevious)return consume(null);
    const png=stagedPaintAsset(doc,stage,prepared.asset,textLayerName(style)+'.png');
    return consume(png,path.join(stage,'prepared','paint-'+prepared.asset.id+'.png'),prepared.origin,prepared.anchors);
  });
}
function replaceTextLayer(doc,layer,style,entry,assetField,origin){
  const old=asset(doc,layer[assetField]);
  const prior=Math.max(old.width,old.height),edge=Math.max(entry.width,entry.height);
  const inImage=assetField==='asset',anchored=inImage&&layer.textOrigin!==undefined;
  const paragraph=inImage&&layer.text.box&&style.box;
  const at=(text,asset,offset)=>warpPoint(layer.warp,offset||paragraph?
    (offset??paragraphOrigin(text)).map((value,i)=>value/(i?asset.height:asset.width)):[.5,.5],false,true);
  const before=inImage&&(anchored||paragraph||layer.warp)?
    imagePlacement(layer,doc.paint.assets).toCanvas(at(layer.text,old,layer.textOrigin)):null;
  layer.scale=Math.max(inImage?1/4096:.01,Math.min(4,layer.scale*edge/prior));
  if(layer.name===textLayerName(layer.text))layer.name=textLayerName(style);
  layer[assetField]=entry.id;
  layer.text=style;
  if(anchored)layer.textOrigin=style.box?paragraphOrigin(style):origin;
  if(before){
    const after=imagePlacement(layer,doc.paint.assets).toCanvas(at(style,entry,layer.textOrigin));
    layer.x+=before[0]-after[0];
    layer.y+=before[1]-after[1];
  }
}

export async function previewImageText(doc,request,{signal,materialInput}={}){
  const {revision,documentId,resolution,textDraft,inspectMask,documentView}=fields(request,['revision','documentId','resolution','textDraft','inspectMask','documentView']);
  if(doc.revision!==revision)throw revisionError(doc);
  if(![256,512,1024,4096].includes(resolution)||resolution===4096&&materialInput||inspectMask!=null)throw Error('文字预览参数无效');
  const {layerId,content,box}=fields(textDraft,['layerId','content','box']);
  const documents=doc.paint.imageDocuments??{};
  const layer=Object.hasOwn(documents,documentId)&&documents[documentId].layers.find(item=>item.id===layerId&&item.text);
  if(!layer)throw Error('请选择可编辑的文字层');
  if(typeof content!=='string')throw Error('文字参数无效');
  const inputFor=materialInput??(next=>imageDocumentInput(next,{revision,documentId,resolution,documentView}));
  if(!content.trim()){
    const next=structuredClone(doc);
    next.paint.imageDocuments[documentId].layers.find(item=>item.id===layerId).visible=false;
    return livePaint(inputFor(next),{signal});
  }
  if(content===layer.text.content&&isDeepStrictEqual(box,layer.text.box))return livePaint(inputFor(doc),{signal});
  const style=checkedText({...textDefaults,...layer.text,content,...(box===undefined?{}:{box})},textFontRegistry(doc));
  return withRenderedText(doc,style,(png,file,origin)=>{
    signal?.throwIfAborted();
    const next=structuredClone(doc);
    next.paint.assets[png.entry.id]=png.entry;
    replaceTextLayer(next,next.paint.imageDocuments[documentId].layers.find(item=>item.id===layerId),style,png.entry,'asset',origin);
    const input=inputFor(next);
    if(Object.hasOwn(input.assets,png.entry.id))input.assets[png.entry.id]=file;
    // Once queued, the compositor owns this temporary PNG until it replies.
    return livePaint(input);
  },{signal});
}

export async function savePaintText(doc,request){
  if(request.textureSet!==undefined&&request.documentId!==undefined)throw Error('请选择单个文字目标');
  return withSlotAssets(doc,request,(view,write)=>saveTextInStack(view,request,write));
}
async function saveTextInStack(doc,{revision,text,placement,layerId,documentId,patchStyle},write){
  if(doc.revision!==revision)throw revisionError(doc);
  const inImage=documentId!==undefined,documents=doc.paint.imageDocuments??{};
  if(inImage&&(typeof documentId!=='string'||!Object.hasOwn(documents,documentId)))throw Error('图像文档不存在');
  const layers=inImage?documents[documentId].layers:doc.paint.layers,assetField=inImage?'asset':'image';
  const candidate=layerId===undefined?null:layers.find(item=>item.id===layerId)
  const source=!inImage&&candidate&&!candidate.text&&textSource(doc.paint,candidate)
  if(source&&(placement!==undefined||patchStyle===true))throw Error('文字副本须在原位编辑')
  const target=candidate?.text?candidate:source?{...candidate,text:source}:null;
  if(layerId!==undefined&&!target)throw Error('请选择可编辑的文字层');
  requireUnlocked(layers,target);
  const style=checkedText(patchStyle===true?{...(target?.text??textDefaults),...text}:text,textFontRegistry(doc));
  const place=placement===undefined?null:fields(placement,inImage?['x','y','index','parentId','anchor']:['x','y','parentId','fit']);
  if((target&&place&&(!place.fit||inImage||target.space!=='uv'||target.rotation||place.parentId!==undefined))||
     (!target&&!place)||(place&&(!unit(place.x)||!unit(place.y)||place.anchor!==undefined&&place.anchor!=='start')))throw Error('文字放置位置无效');
  if(place?.fit!==undefined&&(!Array.isArray(place.fit)||place.fit.length!==2||!place.fit.every(n=>unit(n)&&n>0)))throw Error('文字适配宽高须在 (0,1]');
  const [uvScale]=!inImage&&place?await textAxes(doc,[place]):[];
  const unchanged=target&&!place&&isDeepStrictEqual(target.text,style);
  const anchor=patchStyle===true&&target&&!place&&!inImage&&target.space==='uv'&&!target.rotation&&
    target.text.content!==style.content&&target.text.font===style.font&&target.text.weight===style.weight&&
    [style,target.text].every(t=>!t.box&&!t.content.includes('\n'))?target.text:null;
  const previous=unchanged?asset(doc,target[assetField]):null;
  return withRenderedText(doc,style,(png,_file,origin,anchors)=>{
    const current=read(doc.id);
    if(current.revision!==revision)throw revisionError(current);
    if(!png)return {document:current,asset:previous,layerId};
    const name=textLayerName(style),{entry}=png;
    const {width,height}=entry,edge=Math.max(width,height);
    const fitted=fitTextScale(place,entry,uvScale);
    if(unchanged&&target[assetField]===entry.id){
      ensurePaintAsset(current,png);
      return {document:current,asset:entry,layerId};
    }
    let selected=layerId;
    const result=writePaintAsset(current,revision,png,target?'编辑文字层':'添加文字层',next=>write(next,p=>{
      const currentLayers=inImage?p.paint.imageDocuments[documentId].layers:p.paint.layers;
      const existingLayer=target&&currentLayers.find(item=>item.id===layerId);
      if(existingLayer&&source){
        // Keep text in a normal image document. The projection remains a standard decal.
        const key='txt_'+layerId
        const previous=p.paint.imageDocuments?.[key]
        const own=previous?.layers.length===1&&previous.layers[0].text&&previous.layers[0].asset===existingLayer.image&&
          !previous.layers[0].locked&&!p.paint.layers.some(l=>l!==existingLayer&&l.image===existingLayer.image)
        if(own){
          requireUnlocked(previous.layers,previous.layers[0])
          replaceTextLayer(p,previous.layers[0],style,entry,'asset',origin)
        }else{
          const documentId=previous||key.length>60?crypto.randomUUID():key
          const textId=crypto.randomUUID()
          applyOperations(p,[{op:'image',action:'create',documentId,patch:{name:('文字副本 · '+name).slice(0,60),width:4096,height:4096}},
            {op:'image',action:'addLayer',documentId,layerId:textId,kind:'image',patch:{asset:entry.id,name,x:.5,y:.5,scale:Math.max(.01,edge/4096)}}])
          p.paint.imageDocuments[documentId].layers.find(l=>l.id===textId).text=style
        }
        const decal=p.paint.layers.find(l=>l.id===layerId)
        decal.image=entry.id
      }else if(existingLayer){
        const old=asset(p,existingLayer[assetField]);
        const unitBefore=existingLayer.scale/Math.max(old.width,old.height);
        replaceTextLayer(p,existingLayer,style,entry,assetField,origin);
        if(fitted!==undefined){
          Object.assign(existingLayer,{x:place.x,y:place.y,scale:fitted});
          // Resize without flipping deliberately mirrored lettering.
          if(uvScale)existingLayer.uvScale=uvScale.map((axis,i)=>existingLayer.uvScale?.[i]<0?-axis:axis);
        }else if(anchor){
          if(!anchors)throw Error('请更新文字工具后重试');
          const [before,after]=anchors;
          // Keep the original type size for short edits. Shrink longer lines to the old width.
          const scale=unitBefore*edge*Math.min(1,old.width/width);
          if(scale<.01||scale>4)throw Error('请用 --fit 指定更合适的文字框');
          existingLayer.scale=scale;
          const [sx,sy]=existingLayer.uvScale??[1,1];
          existingLayer.x+=sx*(before[0]*unitBefore-after[0]*scale/edge);
          existingLayer.y+=sy*(before[1]*unitBefore-after[1]*scale/edge);
        }
      }else if(inImage){
        selected=crypto.randomUUID();
        const [left,top]=style.box?paragraphOrigin(style):origin??[0,0];
        const x=place.anchor==='start'?place.x+(width/2-left)/4096:place.x;
        const y=place.anchor==='start'?place.y+(height/2-top)/4096:place.y;
        applyOperations(p,[{op:'image',action:'addLayer',documentId,layerId:selected,kind:'image',index:place.index,parentId:place.parentId,
          patch:{asset:entry.id,name,x,y,scale:Math.max(.01,edge/4096)}}]);
        const added=currentLayers.find(item=>item.id===selected);
        added.text=style;
        if(place.anchor==='start'&&!style.box&&origin)added.textOrigin=origin;
      }else{
        const known=new Set(p.paint.layers.map(item=>item.id));
        applyOperations(p,[{op:'add',kind:'decal',parentId:place.parentId,patch:{
          image:entry.id,name,space:'uv',x:place.x,y:place.y,uvScale,scale:fitted??Math.max(.01,edge/4096)
        }}]);
        const layer=p.paint.layers.find(item=>!known.has(item.id));
        layer.text=style;
        selected=layer.id;
      }
      validate(p);
    }));
    return {...result,layerId:selected};
  },{previous,anchor});
}

const documentPaintChecks=doc=>[...registeredChecks(doc),...Object.keys(doc.paint.assets).map(id=>
  ({file:assetPath(doc,id),sha256:id,changed:'涂装素材指纹变化'}))];

export async function verifyPaint(doc,{signal}={}){
  await verifyFileBatch(documentPaintChecks(doc),{signal});
  if(doc.modeling)validateModelState(doc.modeling);
  return paintBinding(doc);
}
async function runPaintToolJson(args,fallback,{input,signal,maxBuffer=256*1024}={}){
  signal?.throwIfAborted();
  const task=renderTextFile(paintToolsExecutable(),args,{windowsHide:true,timeout:120_000,maxBuffer,signal});
  const writing=input===undefined?Promise.resolve():pipeline(Readable.from([JSON.stringify(input)]),task.child.stdin);
  const [result,sent]=await Promise.allSettled([task,writing]);
  signal?.throwIfAborted();
  if(result.status==='rejected'){
    const error=result.reason;
    const reason=error.stderr?.trim().split(/\r?\n/).at(-1);
    throw Error(reason&&/^[\u4e00-\u9fff]/.test(reason)?reason:fallback,{cause:error});
  }
  if(sent.status==='rejected')throw Error(fallback,{cause:sent.reason});
  return result.value.stdout;
}
export async function inspectPaint(archive){
  return JSON.parse(await runPaintToolJson(['inspect-archive',archive],'工程清单无效',{maxBuffer:4*1024**2}));
}
export async function restorePaint(archive,scratch){
  const folder=path.join(scratch,'editable');
  const {manifest,source,hasRegistration}=JSON.parse(await runPaintToolJson(
    ['prepare-archive-restore',archive,folder,path.dirname(projectDir(nativeDemoProjectId))],'无法读取涂装 ZIP',{
      input:{layout:workspacePathLayout(),preferred:[nativeDemoProjectId,demoProjectId]},
      maxBuffer:buffers.MAX_STRING_LENGTH
    }));
  const {geometry}=manifest;
  const paint=restoreArchivedPaint(manifest.paint);
  if(!isDeepStrictEqual(manifest.paint.modelViews,paint.modelViews))throw Error('恢复模型视图失败，请核对工程恢复组件');
  if(manifest.paint.gameTemplate===true&&paint.gameTemplate!==true)throw Error('恢复后游戏模板的 UV 锁丢失，请核对工程恢复组件');
  // Also check the Web/WASM hand-off, including archives made before inventories.
  for(const [key,label] of [['sceneCollections','集合'],['objectNames','物体名称'],['objectShading','物体着色'],['textureSets','纹理集'],
      ['materials','材质'],['sourceMaterials','源材质'],['layers','材质图层'],['materialGraph','材质节点'],['uvTransfers','UV 对应表']]){
    if(manifest.paint[key]!=null&&!isDeepStrictEqual(manifest.paint[key],paint[key]))
      throw Error('工程完整性检查失败：恢复后的'+label+'与工程包不一致');
  }
  const cameraIds=p=>p.renderBookmarks?.map(entry=>entry.id)??[];
  if(!isDeepStrictEqual(cameraIds(manifest.paint),cameraIds(paint))||
      !!manifest.paint.renderCamera!==!!paint.renderCamera||!!manifest.paint.renderLighting!==!!paint.renderLighting)
    throw Error('工程完整性检查失败：摄像机、机位或布光未完整恢复');
  unifyProjectImageColors(paint);
  const {assets,sourceMaterials,textureSets}=paint;
  validate({paint},{unpackBlocks:true,checkRender:false});
  const restore=async source=>{
    const glbSource=source.source.format==='glb'?source.source.reviewSource:undefined;
    const registered=!glbSource&&(textureSets||sourceMaterials)?await renderSceneObjects(source):null;
    const scene=registered&&{
      textureSlots:Object.keys(registered.textureSlots),materials:registered.materials,transmissionMaterials:registered.transmissionMaterials
    };
    const doc=paintTemplate(source,paint);
    if(manifest.modeling)doc.modeling=manifest.modeling;
    return forkProject(source.id,doc,manifest.name,{
      restoredPaintSource:Object.keys(assets).length?folder:undefined,restoreCheck:{geometry,scene,glbSource}
    });
  };
  if(source)return restore(source);
  if(hasRegistration){
    const {folder:installed,value}=JSON.parse(await runPaintToolJson(
      ['install-archive-registration',DATA,path.join(folder,'registration')],'GLB 登记失败',{
        input:geometry,maxBuffer:buffers.MAX_STRING_LENGTH
      }));
    return publishWithRegistration(installed,()=>restore(value));
  }
  throw Error('本机没有与交付包模型和 UV 缓存一致的登记工程');
}
const setBakeDirectory=name=>processMaterialDelivery({action:'directory',name});
export function paintPreviewFolder(doc,j){
  if(j?.type!=='paint-preview'||j.status!=='completed'||j.revision!==doc.revision)throw Error('请先生成当前修订的有效预览');
  if(!j.paintReport||!isDeepStrictEqual(Object.keys(doc.paint.textureSets??{}).sort(),Object.keys(j.textureSetBakes??{}).sort()))
    throw Error('请重新生成包含全部纹理集的 4K 预览');
  return path.join(projectDir(doc.id),'jobs',j.id,'paint');
}
export async function checkPaintPreview(doc,j,options){
  const folder=paintPreviewFolder(doc,j);
  await verifyPaintBake(doc,j.paintReport,folder,options);
  for(const [name,{report}] of Object.entries(j.textureSetBakes??{})){
    const scoped=textureSetDocument(doc,name);
    await verifyPaintBake(scoped,report,path.join(folder,setBakeDirectory(name)),{binding:paintBinding(scoped),signal:options?.signal});
  }
  return folder;
}
export async function verifyPaintBake(doc,report,folder,{draft=false,binding,signal}={}){
  const {expected}=frozenPaintBake(doc,report,folder,binding??await verifyPaint(doc,{signal}),draft);
  await paintBakeFiles({action:'verify',folder,report,...expected},{signal});
}
function frozenPaintBake(doc,report,folder,binding,draft=false){
  return {folder,report,expected:bakeExpectation(doc,draft,binding,
    report?.bakeFingerprint===undefined?undefined:paintBakeFingerprint(doc))};
}
export const bakeExpectation=(doc,draft,bindingFingerprint,bakeFingerprint)=>({
  draft,revision:doc.revision,assetFingerprints:Object.keys(doc.paint.assets),
  materialFingerprint:materialFingerprint(doc),bindingFingerprint,bakeFingerprint,allowLegacyFiles:!extendedPaint(doc)
});
async function copyReusablePaintBake(doc,jobIds,fingerprint,destination,{binding,signal}){
  if(!jobIds.length)return null;
  const staging=path.join(path.dirname(destination),'paint-reuse-'+crypto.randomUUID());
  try{
    return await paintBakeFiles({
      action:'reuse',jobsRoot:path.join(projectDir(doc.id),'jobs'),jobIds,
      textureSet:doc.textureSetName,graph:Boolean(doc.paint.materialGraph),publication:{staging,destination},
      ...bakeExpectation(doc,false,binding??await verifyPaint(doc,{signal}),fingerprint)
    },{signal});
  }catch{
    // The native publisher owns ordinary cleanup. The host also knows the
    // staging path when a cancelled or interrupted worker cannot clean up.
    await fsp.rm(staging,{recursive:true,force:true});
    signal?.throwIfAborted();
    return null;
  }
}

function glbModelOptions(doc,model,out){
  return {model:{file:model.file,sha256:model.sha256,uvSha256:model.uvSha256},out,revision:doc.revision,
    modeling:doc.modeling,sourceMaterials:doc.paint.sourceMaterials,
    assetFiles:{assetRoot:path.join(projectDir(doc.id),'assets'),assets:doc.paint.assets},
    verifyNativeUV:doc.source.format==='glb'};
}

export async function writeModelGlb(doc,request,folder,signal){
  const {revision}=fields(request,['revision']);
  if(revision!==doc.revision)throw revisionError(doc);
  const {registeredViewportModel}=await import('./viewport.mjs');
  signal.throwIfAborted();
  const out=path.join(folder,'model.glb'),config=path.join(folder,'input.json');
  const model=await registeredViewportModel(doc,{signal});
  if(!doc.modeling?.steps?.length){
    if(doc.source.format!=='glb')throw Error('请先完成建模变换');
    return model.file;
  }
  await fsp.writeFile(config,JSON.stringify(glbModelOptions(doc,model,out)),{signal});
  try{await renderTextFile(paintToolsExecutable(),['model-glb',config,'--owned'],{signal,windowsHide:true});}
  catch(error){
    signal.throwIfAborted();
    throw Error(error.stderr?.trim()||error.message);
  }
  return out;
}

async function writePaintGlb(doc,{bake,textureSetBakes,input,model,out,stage,j,run,signal}){
  stage(j,'将已确认的 4K 贴图与建模修改写入 GLB');
  const prefix='ARACHNE_GLB_EXPORT ';
  let result;
  await run('glb-input',{...glbModelOptions(doc,model,out),material:doc.source.material,bake,
    textureSetBakes:textureSetBakes??{},textureRoot:input},paintToolsExecutable(),['export-baked-glb'],
    {onLine:line=>{if(line.startsWith(prefix))result=JSON.parse(line.slice(prefix.length));}});
  signal?.throwIfAborted();
  if(!result)throw Error('GLB 导出未返回文件校验值');
  return result;
}

async function renderPaintFrame(j,doc,{model,report,textureSetBakes,input,out,binding,stage,update,signal}){
  const settings=j.paintSettings,bookmark=j.renderBookmark;
  const timing={requested:settings.device,phases:[],peakHostRss:0};
  const start=performance.now();
  function record(phase,device,extra={}){
    if(signal?.aborted)return;
    if(device){
      Object.assign(timing,device);
      if(device.device==='CPU'&&settings.device!=='cpu'&&!timing.fallback)timing.fallback='WebGL 使用软件设备';
    }
    const ms=Math.round(performance.now()-start);
    timing.peakHostRss=Math.max(timing.peakHostRss,process.memoryUsage().rss);
    if(phase!=='sample'||timing.phases.at(-1)?.phase!=='sample'||extra.sample===settings.samples)
      timing.phases.push({phase,ms,...extra});
    update(j,{renderTiming:structuredClone(timing),progress:{phase,device:timing.device,...extra}});
  }
  record('device');
  const {renderLighting:lighting,renderAppearance:appearance,renderOptics:optics,renderVisibility:visibility,
    renderRegion:region,renderBookmarks:bookmarks}=doc.paint;
  const colExcluded=excludedObjectNames(doc.paint.sceneCollections);
  const colHoldout=[...holdoutObjectNames(doc.paint.sceneCollections)];
  const effectiveVisibility=colExcluded.size?{...(visibility||{}),...Object.fromEntries([...colExcluded].map(n=>[n,false]))}:visibility;
  const {renderer,files,scene,proof}=await preparePathTraceInput({
    settings,bookmark,options:{lighting,appearance,optics,visibility:effectiveVisibility,region,bookmarks},
    material:doc.source.material,sourceMaterials:doc.paint.sourceMaterials,modeling:doc.modeling,
    model:{file:model.file,sha256:model.sha256,uvSha256:model.uvSha256},defaultVisibility:model.metadata.render_visibility,
    bake:report,textureSetBakes:textureSetBakes??{},textureRoot:input,
    assetRoot:path.join(projectDir(doc.id),'assets'),assets:doc.paint.assets
  },{signal});
  if(colHoldout.length)renderer.holdout=colHoldout;
  if(doc.paint.objectShading)renderer.objectShading=doc.paint.objectShading;
  const pending=await fsp.mkdtemp(out+'-'),pngFile=path.join(pending,'render.png');
  let render;
  try{
    stage(j,'路径追踪渲染冻结修订');
    const result=await renderPathTrace(renderer,files,{signal,onPhase:record,pngFile,exrFile:path.join(pending,'render.exr'),
      onDenoise:()=>{stage(j,'OIDN · 正在降噪');record('denoise');},
      onFallback:reason=>{timing.fallback=reason.slice(0,180);stage(j,'显卡不可用，正在用 CPU 重新渲染');record('fallback');},
      onSample:sample=>{
        record('sample',null,{sample,total:settings.samples});
      }
    });
    record('verify');
    const publication={action:'finish',revision:doc.revision,settings,scene,bookmark,
      worker:{camera:result.camera,samples:result.samples,oidn:result.oidn,textureSampling:result.textureSampling,pngSha256:result.stagedPng.sha256,exrSha256:result.exrSha256},
      proof
    };
    if(doc.modeling)validateModelState(doc.modeling);
    const bakes=report?[frozenPaintBake(doc,report,input,binding)]:[];
    for(const [name,{report}] of Object.entries(textureSetBakes??{})){
      const scoped=textureSetDocument(doc,name);
      bakes.push(frozenPaintBake(scoped,report,path.join(input,setBakeDirectory(name)),paintBinding(scoped)));
    }
    render=await publishPathTraceOutput({pending,destination:out,render:publication,bakes,
      inputs:[...documentPaintChecks(doc),{file:model.file,sha256:model.sha256,
        changed:'登记模型在出图过程中变化'}]},{signal});
  }finally{await fsp.rm(pending,{recursive:true,force:true});}
  signal?.throwIfAborted();
  record('complete');
  return render;
}

export async function runPaintJob(j,doc,{stage,update,runProcess,getJob,reusableBakeJobIds,signal,snapshot}){
  stage(j,'核对登记模型、原 UV 与素材');
  const binding=await verifyPaint(doc,{signal}),folder=path.join(projectDir(doc.id),'jobs',j.id);
  const url=name=>`/api/projects/${doc.id}/jobs/${j.id}/files/${name}`;
  const finishOutput=output=>{
    signal?.throwIfAborted();
    const patch=callProjectStorage(projectDir(doc.id),'job-finish-output',{
      projectId:doc.id,jobId:j.id,revision:doc.revision,output
    });
    if(patch.error)throw Error(patch.error);
    return patch;
  };
  const run=async(name,cfg,exe,args,options)=>{
    const file=path.join(folder,name+'.json');atomic(file,cfg);
    try{await runProcess(j,exe,[...args,file],options);}
    finally{
      // Archive paths are local to this invocation, never needed for a later job.
      if(name==='archive-config')await fsp.rm(file,{force:true});
    }
  };
  const archiveTextureInputs=(preview,root)=>({
    root,previewId:preview.id,preset:j.texturePreset,bake:preview.paintReport,textureSetBakes:preview.textureSetBakes
  });
  async function packArchive(out,textures,delivery){
    const progress='ARACHNE_ARCHIVE_STAGE ',summary='ARACHNE_ARCHIVE_RESULT ';
    let result;
    await run('archive-config',{snapshot,assetRoot:path.join(projectDir(doc.id),'assets'),out,textures,delivery},
      paintToolsExecutable(),['pack-workbench-project'],{onLine:line=>{
        if(line.startsWith(progress))stage(j,line.slice(progress.length));
        else if(line.startsWith(summary))result=JSON.parse(line.slice(summary.length));
      }});
    if(!result)throw Error('交付包工具未返回核验结果');
    return result;
  }
  if(j.type==='paint-glb-export'){
    const preview=getJob(doc.id,j.paintPreviewId);
    const input=await checkPaintPreview(doc,preview,{binding,signal});
    const model=await (await import('./viewport.mjs')).registeredViewportModel(doc,{signal});
    const out=path.join(folder,'model.glb'),pending=out+'.tmp';
    try{
      const {sha256}=await writePaintGlb(doc,{bake:preview.paintReport,textureSetBakes:preview.textureSetBakes,input,model,out:pending,stage,j,run,signal});
      update(j,finishOutput({kind:'glb',sha256}));
    }finally{fs.rmSync(pending,{force:true});}
    return;
  }
  if(['paint-backup','paint-texture-export'].includes(j.type)){
    const withTextures=j.type==='paint-texture-export';
    const out=path.join(folder,withTextures?'textures':'backup');
    stage(j,withTextures?'核对 4K 贴图并打包工程':'保存可编辑工程副本');
    let output;
    try{
      let textures;
      if(withTextures){
        const preview=getJob(doc.id,j.paintPreviewId);
        const input=await checkPaintPreview(doc,preview,{binding,signal});
        textures=archiveTextureInputs(preview,input);
      }
      const {portable}=await packArchive(out,textures);
      output=finishOutput({kind:withTextures?'textures':'backup',portable});
    }catch(error){
      fs.rmSync(path.join(out,'project.zip'),{force:true});
      throw error;
    }finally{
      fs.rmSync(path.join(out,'.archive-assets'),{recursive:true,force:true});
    }
    update(j,output);
    return;
  }
  if(j.type==='paint-preview'||j.type==='paint-draft'||j.type==='paint-render'){
    if(modelFingerprint(doc))stage(j,'准备建模后的涂装表面与遮挡');
    const out=path.join(folder,'paint'),draft=j.type==='paint-draft',previous=draft?[]:reusableBakeJobIds(doc.id,doc.revision);
    const prepareStart=performance.now();
    const renderVisibility=doc.source.format==='glb'?doc.paint.renderVisibility??{}:undefined;
    const model=j.type==='paint-render'?await (await import('./viewport.mjs')).registeredViewportModel(doc,{signal,renderVisibility}):null;
    if(model&&doc.modeling?.steps?.length&&doc.modeling.modelSha256!==model.sha256)
      throw Error('工程建模绑定与登记模型不一致');
    const preparation={modelMs:Math.round(performance.now()-prepareStart),materials:[]};
    async function bakeStack(scoped,output,key){
      const materialStart=performance.now();
      signal?.throwIfAborted();
      const name=scoped.source.material,scopeBinding=paintBinding(scoped),fingerprint=paintBakeFingerprint(scoped,scopeBinding);
      const geometry=await preparePaintGeometry(scoped,{signal,frozen:true});
      const compose={...paintInput(scoped,scopeBinding),source:geometry.source,surfaceSources:geometry.surfaceSources,
        out:output,draft,bakeFingerprint:fingerprint};
      const geometryMs=Math.round(performance.now()-materialStart);
      const cached=await copyReusablePaintBake(scoped,previous,fingerprint,output,{binding:scopeBinding,signal});
      if(cached){
        preparation.materials.push({name,geometryMs,ms:Math.round(performance.now()-materialStart),cached:true});
        stage(j,'复用已验证的 4K 涂装贴图 · '+name);
        atomic(path.join(folder,key+'.json'),compose);
        if(scoped===doc)update(j,{reusedPaintBake:{jobId:cached.id,revision:cached.revision}});
        return cached.report;
      }
      Object.assign(compose,await preparePeriodicComposition(scoped,compose,geometry.source,draft?1024:4096,{signal}));
      const bakeStage=(draft?'生成 1K 试算':'合成八通道并写回原 UV')+' · '+name;
      await bakeMaterialStack(compose,path.join(folder,key+'.json'),(exe,args,options)=>runProcess(j,exe,args,options),{
        signal,onRasterize:()=>stage(j,'合成引用的图像文档 · '+name),onBake:()=>stage(j,bakeStage)
      });
      preparation.materials.push({name,geometryMs,ms:Math.round(performance.now()-materialStart),cached:false});
      return paintBakeFiles({action:'produced',folder:output,
        ...bakeExpectation(scoped,draft,scopeBinding,fingerprint)},{signal});
    }
    const hidden=new Set(model?.hiddenMaterials);
    const scope=j.type==='paint-preview'&&j.previewMaterials?new Set(j.previewMaterials):null;
    const requested=name=>!hidden.has(name)&&(!scope||scope.has(name));
    const report=requested(doc.source.material)?await bakeStack(doc,out,'paint-input'):undefined;
    const textureSetBakes=Object.create(null);
    if(!draft){
      for(const name of Object.keys(doc.paint.textureSets??{})){
        if(!requested(name))continue;
        const directory=setBakeDirectory(name);
        const secondary=await bakeStack(textureSetDocument(doc,name),path.join(out,directory),'paint-set-'+path.basename(directory));
        textureSetBakes[name]={directory,report:secondary};
      }
    }
    await verifyPaint(doc,{signal});
    const extra=Object.keys(textureSetBakes).length?{textureSetBakes}:{};
    if(model){
      update(j,{preparation});
      const render=await renderPaintFrame(j,doc,{model,report,textureSetBakes,input:out,out:path.join(folder,'path-tracing'),binding,stage,update,signal});
      update(j,{...(report?{paintReport:report}:{}),...extra,render,renderUrl:url('path-tracing/render.png'),validationUrl:url('path-tracing/validation.json'),
        ...(render.exrSha256?{outputUrl:url('path-tracing/render.exr'),outputSha256:render.exrSha256}:{})});
      return;
    }
    if(!report){
      if(!Object.keys(textureSetBakes).length)throw Error('未找到要预览的贴图组');
      const {directory}=Object.values(textureSetBakes)[0];
      update(j,{...extra,previewUrl:url('paint/'+directory+'/f_16xl_BaseColor.png')});return;
    }
    update(j,{paintReport:report,...extra,colorUrl:url('paint/f_16xl_BaseColor.png'),baseUrl:url('paint/base.png'),
      materialUrls:Object.fromEntries(channels.filter(k=>k!=='color').map(k=>[k,url('paint/'+channelSpecs[k].file)])),
      baseMaterialUrls:Object.fromEntries(channels.filter(k=>k!=='color').map(k=>[k,url('paint/base-'+k+'.png')])),
      coverageUrl:url('paint/coverage.png'),validationUrl:url('paint/report.json')});return;
  }
  if(j.type!=='paint-export')throw Error('不支持的涂装任务');
  const preview=getJob(doc.id,j.paintPreviewId),input=await checkPaintPreview(doc,preview,{binding,signal});
  const pending=await fsp.mkdtemp(path.join(folder,'delivery-'));
  try{
    const bake=preview.paintReport;
    const model=await (await import('./viewport.mjs')).registeredViewportModel(doc,{signal});
    const modelFile=path.join(pending,'model.glb');
    const {sha256:modelSha256,activeChannels}=await writePaintGlb(doc,{bake,textureSetBakes:preview.textureSetBakes,input,model,out:modelFile,stage,j,run,signal});
    const render=await renderPaintFrame(j,doc,{model,report:bake,textureSetBakes:preview.textureSetBakes,input,out:path.join(pending,'frame'),binding,stage,update,signal});
    stage(j,'核对模型、材质、贴图与渲染并打包');
    await packArchive(pending,archiveTextureInputs(preview,input),{
      confirmedAt:j.paintConfirmedAt,material:doc.source.material,modelSha256,sourceGlbSha256:model.sha256,
      uvSha256:model.uvSha256,activeChannels
    });
    update(j,finishOutput({kind:'delivery',staging:path.basename(pending),sha256:modelSha256,render}));
  }finally{await fsp.rm(pending,{recursive:true,force:true});}
}

// A mark on a secondary material uses the same surface projector, then keeps
// its alpha in that material's own UV space. Its mesh and source PNG stay editable.
export async function placeSourceMark(doc,{revision,name,image,projector},{signal}={}){
  if(Object.hasOwn(doc.paint.textureSets??{},name))throw Error('此槽已使用纹理集，请在纹理集中绘制蒙版');
  if(revision!==doc.revision)throw revisionError(doc);
  if(doc.source.format!=='glb'||doc.source.material===name||!(await renderSceneObjects(doc)).materials.includes(name)||!asset(doc,image))
    throw Error('请选择原生 GLB 的附属材质和工程中的 PNG');
  checkProjector(projector);
  return withPaintAssetStage(doc,async scratch=>{
    const input=path.join(scratch,'input.json'),output=path.join(scratch,'mark.png');
    atomic(input,{model:doc.source.reviewSource,steps:doc.modeling?.steps||[],name,projector,image:assetPath(doc,image),output});
    let prepared;
    try{
      const {stdout}=await renderTextFile(paintToolsExecutable(),['prepare-source-mark',input,'--owned'],{signal,windowsHide:true});
      prepared=JSON.parse(stdout);
    }catch(error){signal?.throwIfAborted();throw Error(error.stderr?.trim()||'投影标记计算失败');}
    const png=stagedPaintAsset(doc,scratch,prepared,name+' · 标记覆盖');
    signal?.throwIfAborted();
    return writePaintAsset(doc,revision,png,'投放材质标记',next=>{
      next.paint.sourceMaterials??={};
      next.paint.sourceMaterials[name]={...next.paint.sourceMaterials[name],mark:{image,coverage:png.entry.id,projector}};
      pinSurfaceInputs(next);
      validate(next);
    }).document;
  });
}
