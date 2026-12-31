import {brief as paintBrief,batch as paintBatch} from './paint-batch.mjs';
import {desktopAction,finishDesktopInstall} from './desktop-upgrade.mjs';
import {previewBaseParts,designDecalBinding} from './surface-design-service.mjs';
import {linkedId,validInk,reserved} from './public/d4-base.mjs';
import {imageTransfer} from './d322-tiles.mjs';
import {createSurfaceAgentSessions,nativeFrozenCamera} from './surface-design-agent.mjs';
import {uiChannel,replayActive} from './ui-channel.mjs';
import {inventory,portable,rebind,verifyEvidence,restoreEvidence} from './project-dependencies.mjs';
import {makeMigration,openMigration} from './project-migration.mjs';
import {currentLinks,updateLinks,attachLinks} from './artwork-links.mjs';
import {projectBrief} from './project-brief.mjs';
import {createUsage} from './automation-usage.mjs';
import {createCredentials} from './automation-credentials.mjs';
import {creativeService} from './creative-service.mjs';
import {assetReferences,designIndex} from './design-objects.mjs';
import {handleElements,copyCandidateLayer,hasPeriodicComposition,preparePeriodicComposition,commitSurfaceReferenceLayer} from './paint.mjs';
import {createImageServices,png as previewPng} from './model-services.mjs';
import {createAgentManager} from './agent-connections.mjs';
import {createTaskCenter} from './task-center.mjs';
import {createRegistry} from './skill-registry.mjs';
import {createDecalCommands} from './cli-decal.mjs';
import {editRegisteredParts} from './cli-part-edit.mjs';
import {installedProfileCatalog} from './installed-color-profiles.mjs';
import {createGeometryQueue} from './geometry-queue.mjs';
import {importModelProject,updateProjectGlb} from './model-registration.mjs';
import {agentPlan} from './agent-plan.mjs';
import {meshChunks,previewType} from './public/mesh-wire.mjs';
import {computeSurfaceDesign,stopCompute} from './native-compute.mjs';
import {regionRequest,analyzeRegions} from './surface-design-regions.mjs';
import {buildSurfaceMaterialCandidate,materialGroove,surfaceMaterialIdentity,surfaceMaterialRequest} from './d2-surface-material.mjs';
import {surfaceCreateRequest,createdSurfaceIdentity,stageSurfaceCreation,verifySurfaceCreation} from './surface-design-create.mjs';
import {catalog as surfaceCatalog,surfaceCatalogQuery,thumbnailPng as surfaceThumbnailPng} from './surface-design-catalog.mjs';
import {chartQuality as surfaceChartQuality} from './surface-design-quality.mjs';
import {sharedGuideRequest,stageSharedGuides} from './surface-design-guide-links.mjs';
import {oppositeRequest,stageOpposite,oppositeIdentity} from './surface-design-opposite.mjs';
import {visibilityRequest,chartVisibility} from './surface-design-visibility.mjs';
import {referenceRestoreLimit,referenceRestoreRequest,verifyReferenceRestore,issueReferenceVerification,requireReferenceVerification} from './surface-design-reference-restore.mjs';
import {surfaceLayoutRequest,stageSurfaceLayout,verifySurfaceLayoutFork,surfaceLayoutForkIdentity} from './surface-design-layout.mjs';
import {preflightSurfaceEdit,applySurfaceDesign,surfaceApplyId,surfaceApplyRequest,surfaceApplySignature,surfaceDesignBinding,surfaceShrinkRequest,shrinkAppliedSurfaceDesign,applySurfaceSelectionLayerMask,intersectSurfaceSelectionScopes,surfaceExpansionRequest,stageSurfaceExpansion,expandAppliedSurfaceDesign,growExpandedSurfaceDesign,surfaceEquivalentRebindRequest,inspectStaleSurfaceDraft,stageEquivalentSurfaceRebind,surfaceTeardownRequest,teardownAppliedSurfaceDesign,surfaceCanvasGrowthRequest,growSurfaceDesignCanvas} from './surface-design-service.mjs';
import {editProjectMesh,stopMeshWorker,checkImport,inspectReplacement} from './mesh-edit.mjs';
import {activityJournal} from './chromove-activity.mjs';
import {cliActivity} from './cli-activity.mjs';
import {imageReferences} from './library-references.mjs';
import {createPersonalLibrary} from './personal-library-store.mjs';
import {APP_VERSION,PACKAGE_VERSION,NATIVE_VERSION} from './public/app-version.mjs';
import {modelUploadLimit,planFileUpload} from './public/uv-selection-geometry.mjs';
import {stageMultipartUpload,stageRawUpload} from './file-upload.mjs';
import {saveProjectModel,preparePaintGeometry,prepareModelGeometry,modelGeometry,modelGeometryStatus,modelGeometryLog,stopModelGeometry} from './project-model.mjs';
import {commitSurfaceCreation,commitSurfaceLayoutFork,commitSurfaceOppositeFork,commitSurfaceGuideLinks,inspectPaint,runPaintCommands,previewDrawing,withSlotAssets,textureSetDocument,tileBasePreview,placeSourceMark,PAINT,createPaint,initializeTemplate,savePaintCopy,rebindMeshMasks,createBoards,modelViewOperation,designTheme,importDesign,importPaint,importBinaryPaint,openDocumentPhoto,importDocumentPhoto,importPaintMaps,meshMapOperation,livePaintInput,savePaintText,previewImageText,importPaintFont,paintFontFile,restorePaint,imageDocumentInput,imageMoveTilesInput,imageEdgeViewInput,imageClipboardInput,imageExportInput,imageLayoutProbeInput,bakeImageLayers,captureImageCloneSource,sampleImageSelection,checkPaintPreview,validateProjectPaint,writeModelGlb,measurePanels} from './paint.mjs';
import {livePaint,liveUvGuide,stopLivePaint,tryCoveragePreview,textureCacheStats} from './paint-live.mjs';
import {assetPreview} from './asset-preview.mjs';
import {resolvePaintRenderSettings} from './render-options.mjs';
import {renderSceneObjects,textureSetInventory} from './render-scene-objects.mjs';
import http from 'node:http';
import fs from 'node:fs';
import {validate as validateReading} from './public/d4-axes.mjs';
import path from 'node:path';
import {desktop as desktopFolder,scratch as makeScratch} from './work-storage.mjs';
import {pipeline} from 'node:stream/promises';
import crypto from 'node:crypto';
import {sha256File} from './file-fingerprint.mjs';
import {StringDecoder} from 'node:string_decoder';
const deferredPaintReplies=new Set(['image-export','image-clipboard']);
import {ROOT,DATA,list,read,readPreviewProject,readProjectBytes,readProjectSnapshot,currentProjectHead,currentProjectRevision,commit,commitCurrent,travel,upgradeProjectImageColors,readProjectCheckpoint,saveProjectCheckpoint,projectHistory,projectDir,projectFileVersion,flushProject,flushAllProjects} from './store.mjs';
import {setBaseUrl,getJob,listJobs,snapshotWithJobs,hasPendingJobs,submit,submitRenderBatch,retryJob,cancel,jobDir,mime,recover,stop,paintExportTypes,readJobLog} from './jobs.mjs';
import {spawn as spawnMaterialCommand} from 'node:child_process';
import {paintToolsExecutable as materialTool,checkWorkbenchRuntime} from './paint-tools.mjs';
import {workspaceRoot} from './workspace-paths.mjs';
import {nativeDemoProjectId} from './demo-source.mjs';
import {viewportManifest,startViewport,viewportFile,viewportTopology,viewportTopologyFile,stopViewport,registeredViewportModel} from './viewport.mjs';
import {callProjectStorage,projectSnapshot,stopProjectStorage} from "./project-transaction.mjs";
import {acquireServiceProfile} from './service-owner.mjs';
import {exportChannel} from './texture-export.mjs';
import {historySnapshotUsage} from './store.mjs';

const meshMapQueue=createGeometryQueue(),meshMapShutdown=new AbortController();
let cliMaterialQueue=Promise.resolve();
const pendingMaterialWrites=new Map();
const surfaceApplyInFlight=new Set();
const surfaceReferenceInFlight=new Set();
const surfaceReferenceRestoreInFlight=new Set();
// D2 integrated builds carry the same B0 capacity contract as Catalog.
const d2SurfaceCapacityPath=new URL('./public/surface-design-capacity.json',import.meta.url);
const d2SurfaceCapacity=fs.existsSync(d2SurfaceCapacityPath)?JSON.parse(fs.readFileSync(d2SurfaceCapacityPath,'utf8')):undefined;
const surfaceAgent=createSurfaceAgentSessions({appVersion:APP_VERSION,capacity:d2SurfaceCapacity});
let surfaceMaterialInFlight=false;
// One opt-in 4K source, never project output. Expire on inactivity.
// Both the opaque receipt and full source identity must match.
let lastMaterial=null,expiresMaterial;
function rememberMaterial(id,checked,bytes){
  if(!bytes||bytes.length>64*1024*1024)return;
  const token=crypto.randomUUID();
  lastMaterial={id,hash:checked.sourceHash,target:checked.target,bytes,token};
  clearTimeout(expiresMaterial);
  expiresMaterial=setTimeout(()=>{lastMaterial=null;},60000);
  expiresMaterial.unref?.();return token;
}
function reserveMaterialWrite(project){
  pendingMaterialWrites.set(project,(pendingMaterialWrites.get(project)??0)+1);
  return ()=>{
    const next=pendingMaterialWrites.get(project)-1;
    if(next)pendingMaterialWrites.set(project,next);
    else pendingMaterialWrites.delete(project);
  };
}
function runMaterialCommandAsync(args,input){
  const task=cliMaterialQueue.then(()=>{
    flushAllProjects();
    return new Promise((resolve,reject)=>{
    const child=spawnMaterialCommand(materialTool(),args,{stdio:['pipe','pipe','pipe'],windowsHide:true});
    const chunks=[],errChunks=[];
    let bytes=0;
    child.stdout.on('data',chunk=>{
      bytes+=chunk.length;
      if(bytes>64*1024*1024){child.kill();reject(Error('材质命令回执超出大小限制'));return;}
      chunks.push(chunk);
    });
    child.stderr.on('data',chunk=>errChunks.push(chunk));
    child.on('error',reject);
    child.on('close',code=>{
      if(code!==0)reject(Error(Buffer.concat(errChunks).toString('utf8').trim()||`材质命令退出异常 (${code})`));
      else resolve(Buffer.concat(chunks).toString('utf8'));
    });
    child.stdin.end(input);
  });
  });
  cliMaterialQueue=task.catch(()=>{});
  return task;
}

const nativeRuntime=checkWorkbenchRuntime();
const colorProfiles=installedProfileCatalog();
import {elementStore} from './element-store.mjs';
const personalElements=elementStore(path.join(DATA,'personal-elements'),read,projectDir);
const personalLibrary=createPersonalLibrary({root:path.join(DATA,'personal-library'),readProject:read,projectFolder:projectDir,commitProject:commit,validatePaint:validateProjectPaint});
const portArg=process.argv.indexOf('--port');const PORT=portArg<0?8766:Number(process.argv[portArg+1]);
if(!Number.isInteger(PORT)||PORT<1024||PORT>65535)throw Error('端口无效');
const local=`http://127.0.0.1:${PORT}`;setBaseUrl(local);
const releaseProfile=await acquireServiceProfile(DATA,local,()=>{
  console.error('数据目录锁意外退出，停止工作台');
  void shutdown(1);
});
process.once('exit',releaseProfile);
import {usage as localUsage} from './local-usage.mjs';
const activity=localUsage(path.join(DATA,'.chromove-usage.json'));
const send=(res,status,data,headers={})=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});const body=JSON.stringify(data);res.end(body);return body;};
function paintRevisionMatches({id,revision},version){
  // A file replacement can preserve the authored revision (for example a save).
  return (version!==null&&projectFileVersion(id)===version)||currentProjectRevision(id)===revision;
}
function sendDesktopProfile(res,action,input){
  const {status=200,...profile}=callProjectStorage(DATA,action,input);
  send(res,profile.error&&status===200?400:status,profile);
}
// Share the material event stream. Reconnects only need the newest target.
const cliListeners=new Set(),lastCliEdit=new Map();
function actionContext(id,control=journal.get(id).controlId){
  return {origin:local,control,allowed:()=>!stopping&&control===journal.get(id).controlId&&!journal.held(id)&&
    !surfaceApplyInFlight.has(id)&&!replayActive(id)&&!taskCenter.reserved(id)&&!pendingMaterialWrites.has(id),
    onCommit:r=>publishCli({project:id,revision:r.revision,label:'Batch'},'activity')};
}
function publishCli(data,type=''){
  const {project,revision}=data;
  if(lastCliEdit.get(project)?.revision>=revision)return;
  const event=(type?'event: '+type+'\n':'')+'id: '+revision+'\ndata: '+JSON.stringify(data)+'\n\n';
  if(type==='activity'||!internalEdit)journal.record(project,{...data,phase:'commit',source:'外部 Agent',
    label:data.label||(data.action==='undo'?'撤销调整':'调整图层')});
  lastCliEdit.delete(project);
  lastCliEdit.set(project,{revision,event});
  if(lastCliEdit.size>128)lastCliEdit.delete(lastCliEdit.keys().next().value);
  for(const {project:id,res} of cliListeners)if(id===project&&!res.destroyed)res.write(event);
}
function assetReply(req,res,url,id,options,result){
  const {document,asset,reused}=result,revision=document.revision;
  const receipt={project:id,revision,asset,reused,changed:revision!==options.revision};
  notifyCli(req,id,'asset',options,result,document.source.material);
  send(res,201,url.searchParams.get('receipt')==='1'?receipt:{...result,...receipt});
}
function notifyCli(req,project,kind,input,result,primary){
  if(req.headers['x-arachne-client']!=='arachne-cli')return;
  const target=cliActivity(kind,input,result,primary);
  if(target)publishCli({project,...target},'activity');
}
let internalEdit=false;
const runDecal=createDecalCommands(announceMaterialEdit,event=>{
  if(!internalEdit&&['select','plan'].includes(event.phase))
    journal.record(event.project,{...event,source:'外部 Agent',label:event.phase==='select'?'选中贴花':'预览变换'});
  const frame='event: decal-step\ndata: '+JSON.stringify(event)+'\n\n';
  for(const connection of cliListeners){
    if(connection.project===event.project)connection.res.write(frame);
  }
});
const automationFolder=path.join(DATA,'automation');
const journal=activityJournal(automationFolder,(project,event)=>{
  const frame='event: journal\ndata: '+JSON.stringify({project,...event})+'\n\n';
  for(const c of cliListeners)if(c.project===project&&!c.res.destroyed)c.res.write(frame);
});
const registry=createRegistry(automationFolder);
const usage=createUsage(automationFolder);
// Only the isolated HTTP fixture exercises image provider transports in W19.
const imageFixtureEnabled=!process.env.ARACHNE_BUILD_ID&&process.env.CHROMOVE_TEST_IMAGE_FIXTURE==='1'&&
  /^http:\/\/127\.0\.0\.1:\d+\/v1$/.test(process.env.CHROMOVE_LOCAL_URL??'');
const agents=createAgentManager(automationFolder,{usage,enableACP:false});
const creative=creativeService({read,usage,agents,folder:imageFixtureEnabled?null:desktopFolder});
const imageServices=createImageServices({read,usage,vault:createCredentials(automationFolder)});
// Keep image provider secrets out of subsequently launched local helpers.
for(const prefix of ['LOCAL','COMPAT','OPENAI'])delete process.env['CHROMOVE_'+prefix+'_KEY'];
const taskCenter=createTaskCenter({
  folder:automationFolder,read,decal(...args){
    internalEdit=true;
    try{return runDecal(...args);}finally{internalEdit=false;}
  },library:personalLibrary,
  catalog:()=>registry.catalog({capabilities:['decal.inspect','decal.transform']}),
  notify(event){
    journal.record(event.project,{source:event.proposed?'外部提案':'工作台',label:event.event,phase:'task',task:event.task,
      revision:event.revision,step:event.step,slot:event.slot,layerId:event.layerId});
    const frame='event: task-step\ndata: '+JSON.stringify(event)+'\n\n';
    for(const listener of cliListeners)if(listener.project===event.project)listener.res.write(frame);
  }
});
function announceMaterialEdit(receipt){
  const {project,revision,slot,layerId,layer,changes,verification}=receipt;
  publishCli({project,revision,slot,layerId,layer,...(receipt.requestId?{action:receipt.action,requestId:receipt.requestId,layerIds:receipt.layerIds}:{}),changes:changes.map(({id,field,before,after})=>({id,field,before,after})),
    maskUnchanged:verification.maskUnchanged,otherSlotsUnchanged:verification.otherSlotsUnchanged});
}
function sendPaintSnapshot(req,res,id,url){
  const known=url.searchParams.get("knownRevision");
  const request={id,known,version:known===null?null:projectFileVersion(id),
    clientTag:req.headers["if-none-match"],progressDelta:url.searchParams.get("jobProgress")==="1"};
  let response=projectSnapshot(request);
  if(response.readDocument!==undefined){
    response=snapshotWithJobs(request,response.readDocument?readProjectSnapshot(id):undefined);
  }
  const headers={"Cache-Control":"no-store"};
  if(response.etag)headers.ETag=response.etag;
  const {body}=response;
  if(body)headers["Content-Type"]="application/json; charset=utf-8";
  if(Array.isArray(body))headers["Content-Length"]=body.reduce((total,part)=>total+part.length,0);
  res.writeHead(response.status,headers);
  if(Array.isArray(body)){
    for(const part of body)res.write(part);
    res.end();
  }else res.end(body);
}
async function body(req,limit=50*1024*1024){
  const decoder=new StringDecoder('utf8');
  let text='',bytes=0;
  for await(const part of req){
    bytes+=part.length;
    if(bytes>limit)throw Object.assign(Error('请求过大'),{status:413});
    text+=decoder.write(part);
  }
  text+=decoder.end();
  return text?JSON.parse(text):{};
}
const maxPaintArchive=1024*1024*1024;
const paintArchiveSizeError='涂装交付包不能超过 1 GiB';
let importingPaintArchive=false;
async function receivePaintArchive(req,inspect=false){
  if(Number(req.headers['content-length'])>maxPaintArchive)
    throw Object.assign(Error(paintArchiveSizeError),{status:413});
  if(importingPaintArchive)throw Object.assign(Error('已有涂装交付包正在导入'),{status:429});
  importingPaintArchive=true;
  let scratch;
  try{
    scratch=await fs.promises.mkdtemp(path.join(DATA,'.paint-import-'));
    const archive=path.join(scratch,'delivery.zip');
    await stageRawUpload(req.iterator({destroyOnReturn:false}),archive,maxPaintArchive,paintArchiveSizeError);
    const pack=await openMigration(archive,scratch);
    if(inspect)return await inspectPaint(pack?.file??archive);
    verifyEvidence(pack?.evidence);
    const restored=await restorePaint(pack?.file??archive,scratch);
    if(!pack)return restored;
    await restoreEvidence(restored,pack.evidence);
    const migration=attachLinks(projectDir(restored.id),restored,pack.links);
    return {...restored,migration};
  }finally{
    try{if(scratch)await fs.promises.rm(scratch,{recursive:true,force:true});}
    finally{importingPaintArchive=false;}
  }
}
let importingFiles=false;
const maxModel=modelUploadLimit();
async function namedGlbMaterial(file,label){
  const handle=await fs.promises.open(file,'r');
  try{
    const h=Buffer.alloc(20);
    if((await handle.read(h,0,20,0)).bytesRead!==20||h.toString('ascii',0,4)!=='glTF'||h.toString('ascii',16,20)!=='JSON')throw Error('GLB 头信息无效');
    const length=h.readUInt32LE(12);
    if(length>64*1024*1024||length+20>(await handle.stat()).size)throw Error('请按编号选择材质');
    const data=Buffer.alloc(length);
    if((await handle.read(data,0,length,20)).bytesRead!==length)throw Error('GLB 材质信息不完整');
    const list=JSON.parse(data.toString('utf8')).materials??[];
    const ids=list.flatMap((m,i)=>m.name===label?[i]:[]);
    if(ids.length!==1)throw Error(ids.length?'材质名重复，请使用编号 '+ids.join(', '):'找不到材质 '+label.slice(0,80)+'，请检查名称或使用从 0 开始的编号');
    return ids[0];
  }finally{await handle.close()}
}
const modelImportRoutes={'/api/projects/model-import':'glb','/api/projects/gltf-import':'gltf','/api/projects/obj-import':'obj'};
async function withFileImport(req,limit,message,receive,parent=DATA){
  if(Number(req.headers['content-length'])>limit)throw Object.assign(Error(message+'（请求 '+req.headers['content-length']+' 字节，上限 '+limit+' 字节）'),{status:413});
  if(importingFiles)throw Object.assign(Error('已有模型或贴图正在导入'),{status:429});
  importingFiles=true;
  let scratch;
  try{
    scratch=await fs.promises.mkdtemp(path.join(parent,'.file-import-'));
    return await receive(scratch,req.iterator({destroyOnReturn:false}));
  }finally{
    try{if(scratch)await fs.promises.rm(scratch,{recursive:true,force:true});}
    finally{importingFiles=false;}
  }
}
function receiveGlb(req,register,{maxBytes=maxModel,sizeError='GLB 输入超出 32 位格式长度'}={}){
  return withFileImport(req,maxBytes,sizeError,async(scratch,parts)=>{
    const input=path.join(scratch,'incoming.glb');
    await stageRawUpload(parts,input,maxBytes,sizeError);
    return register(input,scratch);
  });
}
function receiveModelFiles(req,format,options){
  const {maxBytes,sizeError,formatError,attachmentLimit,...settings}=options;
  return withFileImport(req,maxBytes,sizeError,async(scratch,parts)=>{
    const {model:models,attachment:files}=await stageMultipartUpload(parts,scratch,
      req.headers['content-type'],format,attachmentLimit,formatError,maxBytes,sizeError);
    const plan=planFileUpload({operation:'files',format,models,attachments:files});
    const input=path.join(scratch,plan.input),attachments=plan.attachments.map(({name,file})=>({name,path:path.join(scratch,file)}));
    return importModelProject(input,scratch,format,{...settings,attachments});
  });
}
function receiveMaterialFiles(req,id,{revision,maxBytes,sizeError,formatError,fileLimit},pattern=false,stroke,ddsSlot,replacement){
  return withFileImport(req,maxBytes,sizeError,async(scratch,parts)=>{
    const doc=read(id);
    if(doc.workflowType!==PAINT)throw Error('请选择涂装工程');
    if(doc.revision!==revision)throw Object.assign(Error('工程修订已变化'),{status:409,currentRevision:doc.revision});
    const {image:images}=await stageMultipartUpload(parts,scratch,
      req.headers['content-type'],'material',fileLimit,formatError,maxBytes,sizeError);
    const files=planFileUpload({operation:'materialFiles',images});
    return importPaintMaps(id,revision,files,scratch,pattern,stroke,ddsSlot,replacement);
  },projectDir(id));
}
function file(res,p){
  const info=fs.statSync(p,{throwIfNoEntry:false});
  if(!info?.isFile()){send(res,404,{error:'文件不存在'});return;}
  res.writeHead(200,{'Content-Type':mime(p),'Content-Length':info.size,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
  // A disappearing preview or a cancelled reader must not take down the service.
  void pipeline(fs.createReadStream(p),res).catch(error=>{
    if(error.code!=='ERR_STREAM_PREMATURE_CLOSE'&&error.code!=='ECONNRESET')
      console.warn('工作台文件读取中断',path.basename(p),error.code);
  });
}
async function verifyExportPreview(res,doc,previewId){
  if(!previewId)throw Error('缺少已确认的 4K 预览');
  if(res.destroyed)return false;
  const controller=new AbortController(),disconnect=()=>controller.abort();
  res.once('close',disconnect);
  try{
    await checkPaintPreview(doc,getJob(doc.id,previewId),{signal:controller.signal});
    return !res.destroyed;
  }finally{res.off('close',disconnect);}
}
async function commitSurfaceCollections(doc,command,{receipt=false,beforeCommit,signal}={}){
  signal?.throwIfAborted();
  const manifest=await viewportManifest(doc),modelSha256=manifest.modelSha256;
  if(manifest.status!=='ready'||!modelSha256)
    throw Object.assign(Error('模型预览尚未准备'),{status:409});
  const requested=command.draft??command.selection;
  const type=command.draft?'d':'s';
  const ownerId=requested?.id??command.id;
  const {autoBase,...plain}=command;
  if(reserved(ownerId))throw Error('自动底色随主稿保存');
  command=plain;
  let uvSha256,selectionReceipt;
  if(requested?.faces?.length){
    if(!Array.isArray(requested.faces)||
       requested.faces.some(face=>!Array.isArray(face?.id)||face.id.length!==3||
         face.id.some(value=>!Number.isSafeInteger(value)||value<0||value>0xffffffff)))
      throw Object.assign(Error('选择的模型三角面无效'),{status:400});
    const bind=surfaceDesignBinding;
    const binding=await bind(doc,requested.faces.map(face=>face.id),{validateSampler:false,signal});
    if(binding.modelSha256!==modelSha256||binding.faces.length!==requested.faces.length)
      throw Object.assign(Error('面对应已变化，请重新选择'),{status:409});
    uvSha256=binding.uvSha256;
    if(command.op==='saveSurfaceSelection'&&command.selection){
      if(command.selection.uvSha256!=null&&command.selection.uvSha256!==uvSha256)
        throw Object.assign(Error('已登记原 UV 已变化，请重新选择'),{status:409});
      command={...command,selection:{...command.selection,uvSha256}};
    }
    if(command.op==='saveSurfaceSelection'&&receipt){
      const valid=binding.faces.filter(face=>face.selected&&face.gameUv&&typeof face.material==='string');
      selectionReceipt={id:requested.id,targets:[...new Set(valid.map(face=>face.material))].sort(),
        targetsState:valid.length===requested.faces.length?'verified':'faces-without-confirmed-original-uv',
        anomalyCount:valid.length===requested.faces.length?0:1};
    }
    if(command.draft){
      const rows=new Map(binding.faces.map(face=>[face.id.join(':'),face]));
      for(const face of requested.faces){
        const original=rows.get(face.id.join(':'));
        if(!original?.gameUv||original.material!==face.target||
           original.gameUv.some((pair,i)=>pair.some((v,j)=>Math.abs(v-(face.gameUv?.[i]?.[j]??Infinity))>1e-6)))
          throw Object.assign(Error('设计稿的原 UV 与模型不一致'),{status:409});
      }
    }
  }
  if(command.op==='rebindSurfaceDesign'){
    const previous=doc.paint.surfaceDesigns?.find(item=>item.id===command.draft?.id);
    if(previous?.outputs?.length){
      const scene=await renderSceneObjects(doc);
      if(previous.outputs.some(row=>!Object.hasOwn(scene.textureSlots,row.target)))
        throw Object.assign(Error('旧回贴材质已不在已登记模型中，请先处理失效输出'),{status:409});
    }
  }
  let collections=await computeSurfaceDesign({modelSha256,uvSha256,
    surfaceSelections:doc.paint.surfaceSelections??[],surfaceDesigns:doc.paint.surfaceDesigns??[],command},'surface-design-project',{signal});
  // Main and companion must be validated by the native kernel and written in one revision.
  const partner=linkedId(type,ownerId);
  if(command.op==='saveSurfaceSelection'||['deleteSurfaceSelection','deleteSurfaceDesign'].includes(command.op)){
    collections.surfaceSelections=collections.surfaceSelections.filter(row=>row.id!==partner);
  }
  if(autoBase){
    const {ids,color}=autoBase;
    if(!['saveSurfaceSelection','saveSurfaceDesign'].includes(command.op)||!requested?.faces?.length||
       !Array.isArray(ids)||!ids.length||!validInk(color)||
       ids.some(id=>!Array.isArray(id)||id.length!==3||id.some(i=>!Number.isSafeInteger(i)||i<0||i>0xffffffff)))
      throw Error('小件底色数据无效');
    const mainIds=new Set(requested.faces.map(f=>f.id.join(':')));
    const binding=await surfaceDesignBinding(doc,[...requested.faces.map(f=>f.id),...ids],{signal});
    const targets=new Set(binding.faces.filter(f=>mainIds.has(f.id.join(':'))).map(f=>f.material));
    if(uvSha256!==binding.uvSha256||binding.modelSha256!==modelSha256||binding.faces.length!==ids.length+mainIds.size||
       binding.faces.some(f=>!f.gameUv||!targets.has(f.material)))throw Error('小件与主板的材质或模型不匹配');
    const selection={id:partner,name:'自动小件底色 '+color,modelSha256,uvSha256,
      faces:ids.map(id=>({id,coverage:[[[1,0,0],[0,1,0],[0,0,1]]]}))};
    collections=await computeSurfaceDesign({modelSha256,uvSha256,surfaceSelections:collections.surfaceSelections,
      surfaceDesigns:collections.surfaceDesigns,command:{op:'saveSurfaceSelection',selection}},'surface-design-project',{signal});
  }
  signal?.throwIfAborted();
  beforeCommit?.();
  const saved=commitCurrent(read(doc.id),doc.revision,next=>{
    next.paint.surfaceSelections=collections.surfaceSelections;
    next.paint.surfaceDesigns=collections.surfaceDesigns;
    return next;
  },[{op:command.op}]);
  return {saved,selectionReceipt};
}
function normalizedSurfaceReceipt(req,url){
  return req.headers['x-arachne-client']==='arachne-cli'||url.searchParams.get('receipt')==='1';
}
// PNG/4K encoders can occupy a CLI event loop past Node's default 5s
// idle deadline. Advertise a bounded reuse window with a server-side grace
// period. Active request and application shutdown timeouts are unchanged.
const server=http.createServer({keepAliveTimeout:20000,keepAliveTimeoutBuffer:5000},async(req,res)=>{
  try{
    if(![`127.0.0.1:${PORT}`,`localhost:${PORT}`].includes(req.headers.host)){send(res,403,{error:'仅限本地访问'});return;}
    if(req.headers.origin&&![local,`http://localhost:${PORT}`].includes(req.headers.origin)){send(res,403,{error:'拒绝跨来源访问'});return;}
    const url=new URL(req.url,local);
    if(url.pathname.startsWith('/api/desktop-upgrade/')){
      if(req.method!=='POST'||req.headers.origin!==local||req.headers['x-chromove-workspace']!=='updates'||req.headers['sec-fetch-site']!=='same-origin'||req.headers['x-arachne-client']){
        send(res,403,{error:'Desktop updates only'});return;
      }
      send(res,200,await desktopAction(url.pathname.slice('/api/desktop-upgrade/'.length)));return;
    }
    const aiOff=process.env.CHROMOVE_AI_OFF==='1';
    if(url.pathname==='/api/ai'||url.pathname==='/api/ai/context'){
      const reply=url.pathname.endsWith('/context');
      if(req.method!=='POST'||aiOff||(reply?req.headers.origin!==local:
        req.headers.origin||req.headers['x-arachne-client']!=='arachne-cli')){
        send(res,403,{error:aiOff?'ai_disabled':'work_permission'});return;
      }
      const {aiRequest,answerContext}=await import('./ai-bridge.mjs');
      if(reply){answerContext(await body(req,2048));send(res,200,{});return}
      const q=await body(req,65*1024*1024);
      const abort=new AbortController();
      res.once('close',()=>{if(!res.writableFinished)abort.abort()});
      const meter=await activity.open(q,req.headers).catch(()=>null);
      let answer,failed,wire;
      try{
        await cliMaterialQueue;meter?.ready();
        answer=await aiRequest(q,{peers:cliListeners,options:actionContext,signal:abort.signal,meter,activity});
        wire=send(res,200,answer);
      }catch(e){
        failed=e.message;
        if(!res.destroyed)wire=send(res,e.status??422,{error:e.message,currentRevision:e.currentRevision,...e.details});
      }finally{
        if(meter)try{meter.finish(answer,failed,wire?Buffer.byteLength(wire):0)}catch{}
      }
      return;
    }
    if(aiOff&&(/^\/api\/automation\/(creative|images|agents|dialog)$/.test(url.pathname)||
      url.pathname.endsWith('/paint/agent-plan'))){
      send(res,403,{code:'ai_disabled'});return;
    }
    const incoming=/^\/api\/projects\/([\w-]{1,100})\/(paint|part-edit)(?:\/([^/]+))?/.exec(url.pathname);
    const controlled=['chromove-assistant','arachne-cli'].includes(req.headers['x-arachne-client']);
    if(req.method==='POST'&&incoming&&controlled&&
      !['preview','live','material-preview','image-export'].includes(incoming[3])&&journal.held(incoming[1])){
      send(res,409,{code:'conflict',error:'人工接管中，外部写入已暂停'});return;
    }
    let checkUpload;
    if(controlled&&req.method==='POST'&&incoming?.[2]==='paint'&&incoming[3]==='assets'){
      const id=incoming[1],scope=process.env.CHROMOVE_DECAL_PROJECT;
      if(aiOff||process.env.CHROMOVE_AI_READ_ONLY==='1'||scope&&scope!==id){
        send(res,403,{error:aiOff?'ai_disabled':scope&&scope!==id?'wrong_project':'read_only'});return;
      }
      const {allowed}=actionContext(id);
      checkUpload=()=>{
        if(!allowed())throw Object.assign(Error('control_changed'),{status:409});
      };
      checkUpload();
    }
    const handoff=/^\/api\/projects\/([\w-]{1,100})\/delivery-game$/.exec(url.pathname);
    if(handoff){
      if(controlled||req.method!=='POST'||req.headers.origin!==local||req.headers['x-chromove-workspace']!=='game-export'){
        send(res,403,{error:'manual_export_only'});return;
      }
      if(aiOff){send(res,200,{ticket:null});return}
      const data=await body(req,32768),id=handoff[1];
      send(res,200,(await import('./cli-delivery.mjs')).deliveryEvent(id,read(id).revision,data));return;
    }
    const normalBake=url.pathname.match(/^\/api\/projects\/([\w-]{1,100})\/paint\/mesh-normal$/);
    if(req.method==='POST'&&normalBake){
      if(req.headers['content-type']!=='model/gltf-binary'){send(res,415,{error:'请选择 GLB 高模'});return;}
      const params=url.searchParams,doc=read(normalBake[1]);
      if(params.get('revision')!==String(doc.revision)){send(res,409,{error:'工程修订已变化',currentRevision:doc.revision});return;}
      const request={revision:doc.revision,createLayer:params.get('createLayer')==='true',textureSet:params.get('textureSet')??undefined};
      for(const key of ['resolution','front','rear'])request[key]=params.get(key)?.trim()?Number(params.get(key)):NaN;
      const client=new AbortController(),disconnect=()=>client.abort();
      res.once('close',disconnect);
      const signal=AbortSignal.any([client.signal,meshMapShutdown.signal]);
      try{
        const result=await receiveGlb(req,input=>meshMapQueue.submit(()=>meshMapOperation(read(doc.id),request,'mesh-normal',signal,input),signal));
        if(!res.destroyed)send(res,200,result);
      }finally{res.off('close',disconnect);}
      return;
    }
    if(controlled&&req.method==='POST'&&['/api/projects/model-import','/api/projects/obj-import','/api/projects/gltf-import','/api/projects/model-check','/api/projects/paint-import'].includes(url.pathname)&&
        (aiOff||process.env.CHROMOVE_DECAL_PROJECT||req.headers.origin||
          process.env.CHROMOVE_AI_READ_ONLY==='1'&&url.pathname!=='/api/projects/model-check')){
      send(res,403,{error:'local_import_permission'});return;
    }
    const canvasModel=url.pathname.match(/^\/api\/projects\/([\w-]{1,100})\/paint\/canvas-model$/);
    if(req.method==='POST'&&canvasModel){
      const id=canvasModel[1],scope=process.env.CHROMOVE_DECAL_PROJECT;
      if(controlled&&(aiOff||process.env.CHROMOVE_AI_READ_ONLY==='1'||req.headers.origin||scope&&scope!==id||replayActive(id)||taskCenter.reserved(id)||
        pendingMaterialWrites.has(id)||surfaceApplyInFlight.has(id)||journal.held(id))){
        send(res,403,{error:'model_binding_permission'});return;
      }
      if(req.headers['content-type']!=='model/gltf-binary')throw Error('请选择 GLB 模型');
      const revision=url.searchParams.get('revision');
      flushProject(canvasModel[1]);
      const current=read(canvasModel[1]);
      if(current.workflowType!==PAINT||String(current.revision)!==revision)throw Object.assign(Error('工程已变化'),{status:409});
      send(res,200,await receiveGlb(req,(input,scratch)=>importModelProject(input,scratch,'glb',{
        canvas:{id:current.id,revision:current.revision},preserveTextures:false
      })));return;
    }
    if(req.method==='POST'&&url.pathname==='/api/projects/model-check'){
      if(req.headers['content-type']!=='model/gltf-binary')throw Error('请选择 GLB 模型');
      const repair=url.searchParams.get('copy')==='unwrap';
      const data=await receiveGlb(req,(input,scratch)=>checkImport(input,scratch,repair));
      if(repair){res.writeHead(200,{'Content-Type':'model/gltf-binary','Cache-Control':'no-store'});res.end(data);}
      else send(res,200,data);
      return;
    }
    const modelUpdate=url.pathname.match(/^\/api\/projects\/([\w-]{1,100})\/paint\/(update-glb|review-glb)$/);
    if(req.method==='POST'&&modelUpdate){
      if(req.headers['content-type']!=='model/gltf-binary'){send(res,415,{error:'请选择 GLB 模型'});return;}
      const revision=url.searchParams.get('revision');
      if(!/^(0|[1-9]\d*)$/.test(revision)||!Number.isSafeInteger(Number(revision)))throw Error('工程修订无效');
      flushProject(modelUpdate[1]);
      const doc=read(modelUpdate[1]);
      const apply=url.searchParams.get('apply');
      send(res,200,await receiveGlb(req,(input,scratch)=>modelUpdate[2]==='review-glb'
        ?inspectReplacement(doc,Number(revision),input,scratch,apply)
        :updateProjectGlb(doc,Number(revision),input,scratch)));return;
    }
    const modelFormat=modelImportRoutes[url.pathname];
    if(req.method==='POST'&&modelFormat){
      const params=url.searchParams;
      const selector=params.get('material');
      const byName=modelFormat==='glb'&&selector&&!/^[0-9]+$/.test(selector);
      const options=planFileUpload({operation:'options',format:modelFormat,contentType:req.headers['content-type'],
        name:params.get('name'),material:byName?'0':selector,textures:params.get('textures'),upAxis:params.get('up')});
      const workingColorSpace=params.get('workingColorSpace')??undefined;
      const template=params.get('projectTemplate');
      if(template!==null&&!['texture','product'].includes(template))throw Error('请选择纹理绘制或产品渲染');
      const initialize=template?doc=>initializeTemplate(doc,template):undefined;
      const project=modelFormat==='glb'
        ?await receiveGlb(req,async(input,scratch)=>{
          const {name,preserveTextures}=options;
          const material=byName?await namedGlbMaterial(input,selector):options.material;
          return importModelProject(input,scratch,modelFormat,{name,material,preserveTextures,workingColorSpace,initialize,wt:params.get('wt'),gameTemplate:params.get('template')==='game'});
        },options)
        :await receiveModelFiles(req,modelFormat,{...options,workingColorSpace,initialize});
      send(res,201,project);return;
    }
    if(req.method==='POST'&&['/api/projects/paint-import','/api/archive-inspect'].includes(url.pathname)){
      if(req.headers['content-type']!=='application/zip'){send(res,415,{error:'请选择涂装交付 ZIP'});return;}
      const inspect=url.pathname==='/api/archive-inspect';
      send(res,inspect?200:201,await receivePaintArchive(req,inspect));return;
    }
    const experimentalMaterial=req.method==='POST'&&/^\/api\/projects\/([\w-]{1,100})\/surface-design\/material-candidate$/.exec(url.pathname);
    if(experimentalMaterial){
      if(req.headers['content-type']!=='application/octet-stream'){
        send(res,415,{error:'须提供已验证的原 DDS RGBA 字节'});return;
      }
      if(surfaceMaterialInFlight){send(res,429,{error:'已有材质候选在计算，请稍后重试'});return;}
      const id=experimentalMaterial[1],options=url.searchParams.get('options');
      if(!options||options.length>12000||url.searchParams.size!==1){
        send(res,400,{error:'材质试验参数为空或超过上限'});return;
      }
      const doc=read(id),checked=surfaceMaterialRequest(doc,JSON.parse(options)),limit=checked.side**2*4;
      const reuse=req.headers['x-chromove-source-token'],want=req.headers['x-chromove-source-cache']==='1';
      const cached=reuse&&lastMaterial;
      if(reuse&&(!cached||!want||cached.id!==id||cached.target!==checked.target||cached.hash!==checked.sourceHash||
          cached.bytes.length!==limit||cached.token!==reuse)){
        send(res,412,{error:'原材质缓存已过期'});return;
      }
      if(req.headers['content-length']&&Number(req.headers['content-length'])!==(cached?0:limit)){
        send(res,413,{error:'原材质尺寸与当前贴图组不符'});return;
      }
      const controller=new AbortController(),close=()=>{if(!res.writableEnded)controller.abort();};
      res.on('close',close);surfaceMaterialInFlight=true;
      let folder;
      try{
        folder=await makeScratch('chromove-d2-material-');
        const base=path.join(folder,'original-packed.rgba');
        if(cached){
          for await(const chunk of req)if(chunk.length)throw Object.assign(Error('缓存请求不应包含图像'),{status:400});
          await fs.promises.writeFile(base,cached.bytes,{flag:'wx'});
        }else await stageRawUpload(req.iterator({destroyOnReturn:false}),base,limit,'原材质字节超出当前贴图尺寸');
        const checkRevision=()=>{
          if(currentProjectRevision(id)!==doc.revision)throw Object.assign(Error('工程修订已变化，材质候选未生成'),{status:409});
        };
        const {bytes,stats}=await buildSurfaceMaterialCandidate(doc,checked,{signal:controller.signal,checkRevision,folder,base});
        if(want&&!res.destroyed&&limit<=64*1024*1024){
          const source=cached?cached.bytes:await fs.promises.readFile(base);
          checkRevision();
          if(source.length===limit&&crypto.createHash('sha256').update(source).digest('hex')===checked.sourceHash)
            stats.sourceToken=rememberMaterial(id,checked,source);
        }
        if(!res.destroyed){
          res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':bytes.length,'Cache-Control':'no-store',
            'X-Chromove-Material-Report':Buffer.from(JSON.stringify(stats)).toString('base64url')});
          res.end(bytes);
        }
      }catch(e){
        if(!res.destroyed&&e.materialConflict)send(res,409,{error:e.message,conflict:e.materialConflict});
        else if(!res.destroyed)throw e;
      }finally{
        res.off('close',close);
        try{if(folder)await fs.promises.rm(folder,{recursive:true,force:true});}
        finally{surfaceMaterialInFlight=false;}
      }
      return;
    }
    const pngUpload=req.method==='POST'&&req.headers['content-type']==='image/png'&&
      /^\/api\/projects\/([\w-]{1,100})\/paint\/assets$/.exec(url.pathname);
    if(pngUpload){
      const id=pngUpload[1],options=JSON.parse(url.searchParams.get('options')??'{}');
      if(!Number.isSafeInteger(options?.revision))throw Error('请提供工程修订号');
      if(!currentProjectHead(id).paint)throw Error('请选择涂装工程');
      const result=await withFileImport(req,96*1024*1024,'PNG 文件不能超过 96 MiB',
        async(stage,chunks)=>{
          if(Number(req.headers['content-length'])<=24*1024*1024)return importBinaryPaint(id,options,stage,chunks,null,checkUpload);
          const boundary='Chromove'+crypto.randomUUID();
          async function* stream(){
            yield Buffer.from('--'+boundary+'\r\nContent-Disposition: form-data; name="image"; filename="asset.png"\r\nContent-Type: image/png\r\n\r\n');
            yield* chunks;
            yield Buffer.from('\r\n--'+boundary+'--\r\n');
          }
          const {image:images}=await stageMultipartUpload(stream(),stage,'multipart/form-data; boundary='+boundary,'material',1,'请使用有效的 PNG 图片',96*1024*1024+1024,'PNG 文件不能超过 96 MiB');
          return importBinaryPaint(id,options,stage,null,planFileUpload({operation:'materialFiles',images}),checkUpload);
        },projectDir(id));
      assetReply(req,res,url,id,options,result);
      return;
    }
    const materialUpload=req.method==='POST'&&/^\/api\/projects\/([\w-]{1,100})\/paint\/material-maps$/.exec(url.pathname);
    if(materialUpload){
      const options=planFileUpload({operation:'materialOptions',contentType:req.headers['content-type'],
        revision:url.searchParams.get('revision')});
      flushProject(materialUpload[1]);
      const params=url.searchParams;
      const stroke=params.has('udimSlot')||params.has('udimChannel')?
        {slot:params.get('udimSlot'),channel:params.get('udimChannel')}:null;
      const replacement=params.has('replaceLayer')?{
        id:params.get('replaceLayer'),slot:params.get('replaceSlot'),channel:params.get('replaceChannel')}:null;
      send(res,201,await receiveMaterialFiles(req,materialUpload[1],options,params.get('pattern')==='1',stroke,params.get('ddsSlot'),replacement));return;
    }
    if(['POST','PUT','PATCH','DELETE'].includes(req.method)&&
      !(req.method==='POST'&&/^\/api\/projects\/[\w-]{1,100}\/dependencies\/[a-f0-9]{64}$/.test(url.pathname)&&req.headers['content-type']==='image/png')&&
      !(req.method==='POST'&&/^\/api\/projects\/[\w-]{1,100}\/visual$/.test(url.pathname)&&req.headers['content-type']==='application/octet-stream')&&!String(req.headers['content-type']).startsWith('application/json')){send(res,415,{error:'写操作需要JSON'});return;}
    const parts=url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    if(parts.some(p=>p==='..'||p==='.'||p.includes('/')||p.includes('\\')||p.includes('\0')))throw Error('路径无效');
    if(parts[0]!=='api'){
      if(['GET','HEAD'].includes(req.method)&&parts.length===3&&parts[0]==='fonts'&&parts[1]==='ibm-plex-mono'&&['IBMPlexMono-Bold.ttf','IBMPlexMono-Regular.ttf'].includes(parts[2])){
        file(res,path.join(ROOT,'public',...parts));return;
      }
      if(url.pathname==='/license'&&req.method==='GET'){
        res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','X-Content-Type-Options':'nosniff'});
        res.end(fs.readFileSync(path.join(workspaceRoot,'LICENSE')));return;
      }
      if(['GET','HEAD'].includes(req.method)&&parts[0]==='color-profiles'&&parts.length===2&&/^[\w-]+\.icc$/.test(parts[1])){
        file(res,path.join(ROOT,'public',...parts));return;
      }
      if(['GET','HEAD'].includes(req.method)&&parts[0]==='fonts'&&parts.length===3&&
         parts.slice(1).every(p=>/^[\w.-]+$/.test(p))&&/\.(woff2?|txt|json)$/.test(parts[2])){
        file(res,path.join(ROOT,'public',...parts));return;
      }
      if(url.pathname==='/vendor/oidn-webgpu/dist/oidn.js'){
        file(res,path.join(ROOT,'node_modules','oidn-webgpu','dist','oidn.js'));return;
      }
      if(parts[0]==='vendor'&&parts[1]==='three'){
        const relative=parts.slice(2).join('/');
        if(!/^(build|examples\/jsm)\/[\w./-]+\.js$/.test(relative)){send(res,404,{error:'模块不存在'});return;}
        file(res,path.join(ROOT,'node_modules','three',relative));return;
      }
      if(parts[0]==='vendor'&&['three-gpu-pathtracer','three-mesh-bvh'].includes(parts[1])&&
         parts.slice(2).join('/')==='build/index.module.js'){
        file(res,path.join(ROOT,'node_modules',parts[1],'build','index.module.js'));return;
      }
      if(url.pathname==='/'){
        const page='/paint.html';
        if(!url.searchParams.has('project')){
          const seed=fs.existsSync(path.join(projectDir(nativeDemoProjectId),'project.json'))?nativeDemoProjectId:null;
          if(seed)url.searchParams.set('starter',seed);
        }
        res.writeHead(302,{Location:page+url.search});res.end();return;
      }
      const name=url.pathname==='/'?'index.html':url.pathname.slice(1);
      if(!/^[\w.-]+$/.test(name)){send(res,404,{error:'页面不存在'});return;}
      file(res,path.join(ROOT,'public',name));return;
    }
    // Project sharing does not grant access to the personal shelf.
    const shelf=['personal-library','personal-elements'].includes(parts[1])||
      (parts[1]==='projects'&&parts[3]==='paint'&&parts[4]==='library-import');
    if(shelf&&(req.headers['x-arachne-client']||
      (req.headers['sec-fetch-site']!=='same-origin'&&!req.headers.origin))){
      send(res,403,{code:'personal_library_private',error:'personal_library_private'});return;
    }
    if(parts[1]==='color-profiles'&&req.method==='GET'){
      if(parts.length===2){send(res,200,await colorProfiles.list());return;}
      if(parts.length===3){
        const bytes=await colorProfiles.read(parts[2]);
        res.writeHead(200,{'Content-Type':'application/vnd.iccprofile','Cache-Control':'no-store'});
        res.end(bytes);return;
      }
    }
    if(parts[1]==='texture-cache'&&parts.length===2&&['GET','POST'].includes(req.method)){
      if(req.method==='POST'&&![local,`http://localhost:${PORT}`].includes(req.headers.origin)){
        send(res,403,{error:'请从当前工作台清理缓存'});return;
      }
      if(req.method==='POST')req.resume();
      send(res,200,await textureCacheStats(req.method==='POST'));return;
    }
    if(parts[1]==='desktop-activity'&&parts.length===2&&req.method==='GET'){
      const state=importingFiles||importingPaintArchive?'saving':hasPendingJobs()?'jobs':'ready';
      send(res,200,{state});return;
    }
    if(parts[1]==='desktop-settings'&&parts.length===2){
      if(req.method==='GET'){sendDesktopProfile(res,'load-settings',null);return;}
      if(req.method==='POST'){
        if(![local,`http://localhost:${PORT}`].includes(req.headers.origin)){
          send(res,403,{error:'请在本机工作台保存设置'});return;
        }
        sendDesktopProfile(res,'save-settings',await body(req,32768));return;
      }
      send(res,405,{error:'方法不支持'});return;
    }
    if(parts[1]==='desktop-layout'&&parts.length===2){
      if(req.method==='GET'){sendDesktopProfile(res,'load-layout',null);return;}
      if(req.method==='POST'){sendDesktopProfile(res,'save-layout',await body(req,12*1024*1024));return;}
      send(res,405,{error:'方法不支持'});return;
    }
    if(parts[1]==='personal-elements'&&parts.length===2){
      if(req.method==='GET'){send(res,200,await personalElements.list());return;}
      if(req.method==='POST'){send(res,200,await personalElements.execute(await body(req,32*1024*1024)));return;}
      send(res,405,{error:'方法不支持'});return;
    }
    if(parts[1]==='personal-library'){
      if(req.method==='GET'&&parts.length===2){send(res,200,personalLibrary.read());return;}
      if(req.method==='GET'&&parts.length===4&&parts[3]==='references'){
        const {items}=personalLibrary.read(),item=Object.hasOwn(items,parts[2])&&items[parts[2]];
        if(item?.kind!=='images')throw Error('请选择个人库图片');
        send(res,200,await imageReferences(item.image,list(),read));return;
      }
      if(req.method==='GET'&&parts.length===5&&parts[3]==='assets'){file(res,personalLibrary.assetFile(parts[2],parts[4]));return;}
      if(req.method==='POST'&&parts.length===3&&['save','rename','update','remove','saveImages','updateImages'].includes(parts[2])){send(res,200,personalLibrary[parts[2]](await body(req)));return;}
      send(res,404,{error:'个人库操作不存在'});return;
    }
    if(parts[1]==='health'){
      if(/^[a-f0-9-]{36}$/.test(process.env.CHROMOVE_STARTUP_ID??''))
        res.setHeader('X-Chromove-Instance',process.env.CHROMOVE_STARTUP_ID);
      send(res,200,{ok:true,version:NATIVE_VERSION,productVersion:APP_VERSION,packageVersion:PACKAGE_VERSION,nativeRuntime,product:'Arachne',localOnly:true,...(process.env.ARACHNE_BUILD_ID?{buildId:process.env.ARACHNE_BUILD_ID}:{})});return;}
    if(url.pathname==='/api/automation/capabilities'&&req.method==='GET'){
      res.setHeader('Cache-Control','no-store');
      send(res,200,{imageModels:!aiOff&&imageFixtureEnabled,aiDisabled:aiOff});return;
    }
    if(['/api/automation/usage','/api/automation/credentials'].includes(url.pathname)&&req.method==='POST'){
      if(req.headers.origin!=='http://'+req.headers.host||
         req.headers['content-type']?.split(';')[0]!=='application/json'||
         req.headers['x-chromove-workspace']!=='settings'){
        send(res,403,{code:'forbidden'});return;
      }
      try{
        const q=await body(req,8192);
        if(url.pathname.endsWith('/credentials')&&!imageFixtureEnabled&&q?.action!=='forget'){
          send(res,403,{code:'capability_unavailable'});return;
        }
        const result=url.pathname.endsWith('/usage')?usage.handle(q):await imageServices.credentials(q);
        send(res,200,result);
      }catch(error){send(res,error.status??422,{code:error.taskCode??'invalid_request'});}
      return;
    }
    if(url.pathname==='/api/automation/creative'&&req.method==='POST'){
      res.setHeader('Cache-Control','no-store');
      if(imageFixtureEnabled||req.headers.origin!=='http://'+req.headers.host||
        req.headers['content-type']?.split(';')[0]!=='application/json'||
        req.headers['x-chromove-workspace']!=='images'){
        send(res,403,{code:'forbidden'});return;
      }
      const controller=new AbortController();
      res.once('close',()=>{if(!res.writableFinished)controller.abort();});
      try{
        const owner=req.headers['x-creative-owner'],session=req.headers['x-creative-session'];
        const ok=creative.api||agents.owns(owner,session);
        const q=await body(req,ok?23*1024*1024:4096);
        if(!ok&&q?.action!=='catalog'){send(res,403,{code:'capability_unavailable'});return;}
        const result=await creative.handle(q,controller.signal);
        if(!res.destroyed)send(res,200,result);
      }catch(error){if(!res.destroyed)send(res,error.status??422,{code:error.taskCode??'invalid_request'});}
      return;
    }
    if(url.pathname==='/api/automation/images'&&req.method==='POST'){
      res.setHeader('Cache-Control','no-store');
      if(req.headers.origin!=='http://'+req.headers.host||
         req.headers['content-type']?.split(';')[0]!=='application/json'||
         req.headers['x-chromove-workspace']!=='images'){
        send(res,403,{code:'forbidden'});return;
      }
      const controller=new AbortController();
      res.once('close',()=>{if(!res.writableFinished)controller.abort();});
      try{
        const request=await body(req,imageFixtureEnabled?23*1024*1024:4096);
        if(!imageFixtureEnabled){
          if(request?.action==='catalog'){
            const {services}=await imageServices.handle(request,controller.signal);
            // Old credentials remain removable even when provider access is off.
            send(res,200,{services:services.filter(s=>['saved','session','unavailable'].includes(s.credential))
              .map(({id,base,credential})=>({id,base,credential,state:'unverified',models:{},verified:[]}))});
          }
          else send(res,403,{code:'capability_unavailable'});
          return;
        }
        if(['preview','probe'].includes(request?.action)&&request.provider!=='local'){
          send(res,403,{code:'capability_unavailable'});return;
        }
        const result=await imageServices.handle(request,controller.signal);
        if(!res.destroyed)send(res,200,result);
      }catch(error){
        if(!res.destroyed)send(res,error.status??422,{code:error.taskCode??'invalid_request'});
      }
      return;
    }
    if(['/api/automation/agents','/api/automation/dialog'].includes(url.pathname)&&req.method==='POST'){
      if(req.headers.origin!=='http://'+req.headers.host||
         req.headers['content-type']?.split(';')[0]!=='application/json'||
         req.headers['x-chromove-workspace']!=='agents'){
        send(res,403,{code:'forbidden'});return;
      }
      const dialog=url.pathname==='/api/automation/dialog';
      res.setHeader('Cache-Control','no-store');
      const request=await body(req,dialog?(req.headers['x-chromove-picture']==='png'?32*1024*1024+4096:640000):1024);
      try{send(res,200,dialog?agents.dialog(request):{agents:await agents.handle(request)});}
      catch(error){send(res,error.status??422,{code:error.taskCode??'agent_unavailable'});}
      return;
    }
    if(url.pathname==='/api/automation/skills'&&req.method==='POST'){
      if(req.headers.origin!=='http://'+req.headers.host||
         req.headers['content-type']?.split(';')[0]!=='application/json'||
         req.headers['x-chromove-workspace']!=='skills'){
        send(res,403,{code:'forbidden'});return;
      }
      const q=await body(req,8192);
      try{
        if(q.action==='add'){
          if(typeof q.root!=='string'||!path.isAbsolute(q.root)||/^[\\/]{2}/.test(q.root)||
             (process.platform==='win32'&&!/^[a-zA-Z]:[\\/]/.test(q.root))){
            send(res,422,{code:'invalid_root'});return;
          }
          registry.add({root:q.root,source:q.source,license:q.license});
        }else if(q.action!=='list')registry.change(q.key,q.action);
        const {issues,registrations}=registry.catalog({details:true,capabilities:['decal.inspect','decal.transform']});
        send(res,200,{issues,registrations});
      }catch(e){send(res,e.status??422,{code:e.taskCode??'registry_unavailable'});}
      return;
    }
    const visual=url.pathname.match(/^\/api\/projects\/([\w-]{1,100})\/visual(?:\/(round|observe|release|[a-f0-9-]{36}))?$/);
    if(visual){
      const [,id,key]=visual,scope=process.env.CHROMOVE_DECAL_PROJECT;
      const gui=req.headers.origin==='http://'+req.headers.host;
      const cli=!req.headers.origin&&req.headers['x-arachne-client']==='arachne-cli';
      if((scope&&scope!==id)||(!gui&&!cli&&req.headers['sec-fetch-site']!=='same-origin')){
        send(res,403,{error:'Local project only'});return;
      }
      if(key==='observe'||key==='release'){
        if(req.method!=='POST'||(!cli&&!(gui&&req.headers['x-chromove-workspace']==='visual'))){
          send(res,403,{error:'Local workbench only'});return;
        }
        const {observeProject,releaseRenderer}=await import('./visual-session.mjs');
        if(key==='release'){
          req.resume();await releaseRenderer(id);send(res,200,{released:true});return;
        }
        const abort=new AbortController();
        res.once('close',()=>{if(!res.writableFinished)abort.abort()});
        const controlId=journal.get(id).controlId;
        const result=await observeProject(id,await body(req,98304),{origin:local,signal:abort.signal,
          allowed:()=>!journal.held(id)&&journal.get(id).controlId===controlId&&process.env.CHROMOVE_AI_OFF!=='1'});
        if(cli&&req.headers['x-chromove-paths']==='managed'){send(res,200,await (await import('./visual-evidence.mjs')).managedObservation(id,result));return}
        send(res,200,result);return;
      }
      if(key!=='round'){
        const {evidence}=await import('./visual-evidence.mjs');
        await evidence({id,key,req,res,url,send});return;
      }
      if(req.method!=='POST'||(!cli&&!(gui&&req.headers['x-chromove-workspace']==='visual'))){
        send(res,403,{error:'Local workbench only'});return;
      }
      const q=await body(req,98304);
      if(q.action!=='status'){
        if(aiOff&&(cli||['apply','begin'].includes(q.action))){send(res,403,{error:'ai_disabled'});return}
        await cliMaterialQueue;
        if((journal.held(id)&&(cli||['apply','start','begin'].includes(q.action)))||replayActive(id)||taskCenter.reserved(id)||pendingMaterialWrites.has(id)){
          send(res,409,{error:'Project reserved'});return;
        }
      }
      const roundControl=journal.get(id).controlId;
      const {visualRound}=await import('./visual-round.mjs');
      const abort=new AbortController();
      res.once('close',()=>{if(!res.writableFinished)abort.abort()});
      const result=await visualRound(id,q,{signal:abort.signal,canCommit:()=>roundControl===journal.get(id).controlId&&
        !replayActive(id)&&!taskCenter.reserved(id)&&!pendingMaterialWrites.has(id)&&
        !(journal.held(id)&&(cli||['apply','start','begin'].includes(q.action)))});
      if(q.action!=='status')journal.record(id,{source:cli?'外部 Agent':'Chromove',revision:result.revision,phase:'commit',label:'Visual · '+q.action});
      send(res,200,result);return;
    }
    if(parts[1]==='projects'&&parts.length===4&&['work','action','assistant-action'].includes(parts[3])&&req.method==='POST'){
      const id=parts[2],scope=process.env.CHROMOVE_DECAL_PROJECT;
      const assistant=parts[3]==='assistant-action';
      const authorized=assistant?req.headers.origin===local&&req.headers['x-arachne-client']==='chromove-assistant':
        !req.headers.origin&&req.headers['x-arachne-client']==='arachne-cli';
      if(!/^[\w-]{1,100}$/.test(id)||aiOff||!authorized||scope&&scope!==id){
        send(res,403,{error:'work_permission'});return;
      }
      const abort=new AbortController();
      res.once('close',()=>{if(!res.writableFinished)abort.abort()});
      const control=journal.get(id).controlId;
      const unified=assistant||parts[3]==='action';
      const q=await body(req,assistant?1024:unified?65*1024*1024:1024*1024);
      await cliMaterialQueue;
      const {work}=await import('./creative-work.mjs');
      const {allowed}=actionContext(id,control);
      const execute=assistant?(await import('./agent-approved.mjs')).executeApproved:unified?(await import('./cli-dispatch.mjs')).dispatch:work;
      const result=await execute(id,q,{origin:local,signal:abort.signal,allowed,control,onCommit:r=>{
        publishCli({project:id,revision:r.revision,label:q.round?'Visual · '+q.round.action:'Batch'},'activity');
      }}).catch(e=>{
        if(!unified)throw e;
        send(res,e.status??422,{error:e.message,currentRevision:e.currentRevision,...e.details});
      });
      if(res.headersSent)return;
      if(!req.headers.origin&&req.headers['x-arachne-client']==='arachne-cli'&&req.headers['x-chromove-paths']==='managed'){
        for(const row of [result,...(Array.isArray(result.results)?result.results:[])]){
          if(!row?.observation?.frames?.length||row.observation.error)continue;
          try{row.observation=await (await import('./visual-evidence.mjs')).managedObservation(id,row.observation)}
          catch(e){row.observation={error:e.message,retry:'observe_only'}}
        }
      }
      send(res,200,result);return;
    }
    const briefRoute=url.pathname.match(/^\/api\/projects\/([\w-]{1,100})\/brief$/);
    if(briefRoute&&req.method==='POST'){
      const id=briefRoute[1];
      if(req.headers.origin!=='http://'+req.headers.host||req.headers['x-chromove-workspace']!=='brief'||
         req.headers['content-type']?.split(';')[0]!=='application/json'||
         (process.env.CHROMOVE_DECAL_PROJECT&&process.env.CHROMOVE_DECAL_PROJECT!==id)){
        send(res,403,{code:'forbidden'});return;
      }
      const q=await body(req,8192);
      try{send(res,200,projectBrief(automationFolder,read(id),q));}
      catch(e){send(res,e.status??422,{code:e.taskCode??'brief_unavailable'});}
      return;
    }
    const taskRoute=url.pathname.match(/^\/api\/projects\/([\w-]{1,100})\/tasks$/);
    if(taskRoute&&req.method==='POST'){
      const project=taskRoute[1];
      if(req.headers.origin!=='http://'+req.headers.host||
         req.headers['content-type']?.split(';')[0]!=='application/json'||
         (process.env.CHROMOVE_DECAL_PROJECT&&process.env.CHROMOVE_DECAL_PROJECT!==project)){
        send(res,403,{code:'forbidden'});return;
      }
      const request=await body(req,98304);
      if(request?.action==='external-hold'){
        await cliMaterialQueue;
        if(currentProjectRevision(project)!==request.revision||typeof request.hold!=='boolean'){
          send(res,409,{code:'conflict'});return;
        }
        const result=journal.control(project,request.revision,request.hold);
        if(request.hold)await import('./visual-session.mjs').then(m=>m.releaseRenderer(project));
        send(res,200,{hold:result.hold});return;
      }
      if(['create','resume','once','approve','adopt','undo'].includes(request?.action)){
        await cliMaterialQueue;
        if(replayActive(project)){send(res,409,{code:'conflict'});return;}
      }
      try{send(res,200,{task:taskCenter.command(project,request)});}
      catch(e){send(res,e.status??422,{code:e.taskCode??e.decalCode??'task_unavailable'});}
      return;
    }
    const decalRoute=url.pathname==='/api/cli/decal';
    if((decalRoute||url.pathname==='/api/cli/material')&&req.method==='POST'){
      const input=await body(req,decalRoute?65536:16384);
      if(typeof input?.data!=='string'||path.toNamespacedPath(input.data)!==path.toNamespacedPath(fs.realpathSync(DATA))||input.version!==NATIVE_VERSION||
          (input.buildId??null)!==(process.env.ARACHNE_BUILD_ID??null)){
        send(res,409,{code:'conflict',message:'工程目录或工作台构建不匹配'});return;
      }
      if(decalRoute){
        if(req.headers.origin||typeof input.project!=='string'||!/^[-\w]{1,100}$/.test(input.project)){
          send(res,403,{code:'usage',message:'仅支持本机命令行与明确的工程 ID'});return;
        }
        const scope=process.env.CHROMOVE_DECAL_PROJECT;
        if(scope&&scope!==input.project){
          send(res,403,{code:'forbidden',message:'当前服务未授权该工程的贴花命令'});return;
        }
        if(input.request?.action==='brief'){
          try{send(res,200,projectBrief(automationFolder,read(input.project),{action:'external'}));}
          catch{send(res,404,{code:'not_found',message:'无法读取工程要求'});}
          return;
        }
        if(['propose','progress'].includes(input.request?.action)){
          await cliMaterialQueue;
          if(input.request.action==='propose'&&replayActive(input.project)){
            send(res,409,{code:'conflict',message:'请先完成当前回放'});return;
          }
          try{send(res,200,taskCenter.proposal(input.project,input.request));}
          catch(e){
            const code=e.taskCode??e.decalCode??'invalid_edit';
            const reason={task_exists:'请先处理已有任务',conflict:'工程修订已变化',proposal_missing:'当前工程没有该提案',
              request_conflict:'提案编号已用于其他内容',invalid_plan:'请提交 1 至 16 个不同图层的调整'};
            send(res,e.status??422,{code,message:reason[code]??(e.decalCode?e.message:'请检查提案字段')});
          }
          return;
        }
        if(['undo','transform'].includes(input.request?.action))await cliMaterialQueue;
        if(['undo','transform'].includes(input.request?.action)&&(journal.held(input.project)||taskCenter.reserved(input.project)||replayActive(input.project))){
          send(res,409,{code:'conflict',message:'该工程有活动任务，请先接管或停止'});return;
        }
        if(input.request?.action==='undo'&&read(input.project).paint?.designSystem?.layerLocks?.length){
          send(res,423,{code:'locked',message:'locked_history_manual_only'});return;
        }
        try{send(res,200,runDecal(input.project,input.request));}
        catch(e){
          const status=e.status??(e.code==='ENOENT'?404:422);
          send(res,status,{code:e.decalCode??({404:'not_found',409:'conflict',423:'locked'}[status]??'invalid_edit'),message:e.message});
        }
        return;
      }
      const catalogQuery=input.request?.action==='projects'||(['inspect','set'].includes(input.request?.action)&&typeof input.request.name==='string'&&input.project==='');
      if(typeof input.project!=='string'||(!catalogQuery&&!/^[\w-]{1,100}$/.test(input.project))){
        send(res,400,{code:'usage',message:'工程 ID 无效'});return;
      }
      if(input.request?.action==='set'){
        // Pin name-based writes to the same project that owns the reservation.
        if(input.project===''&&typeof input.request.name==='string'){
          const matches=list().filter(p=>p.name===input.request.name);
          if(matches.length!==1){
            send(res,matches.length?422:404,{code:matches.length?'ambiguous':'not_found',
              message:'请核对工程名称或指定工程 ID',projects:matches});return;
          }
          input.project=matches[0].id;
          delete input.request.name;
        }
        if(read(input.project).paint?.designSystem?.layerLocks?.length){
          send(res,423,{code:'locked',message:'Use paint/commands for protected layers'});return;
        }
        if((journal.held(input.project)||taskCenter.reserved(input.project)||replayActive(input.project))){
          send(res,409,{code:'conflict',message:'该工程有活动任务，请先接管或停止'});return;
        }
      }
      // Serialized async execution preserves ordering without stalling the HTTP event loop.
      const release=input.request?.action==='set'?reserveMaterialWrite(input.project):null;
      let result;
      try{
        result=JSON.parse(await runMaterialCommandAsync(['material-command',DATA,workspaceRoot,input.project],
          JSON.stringify([input.request,new Date().toISOString()])));
      }finally{release?.();}
      if(result.Err){const e=result.Err;send(res,e.code==='not_found'?404:['conflict','unsaved_draft'].includes(e.code)?409:422,e);}
      else{
        if(result.Ok.changed)announceMaterialEdit(result.Ok);
        send(res,200,result.Ok);
      }
      return;
    }
    if(parts[1]!=='projects'){send(res,404,{error:'接口不存在'});return;}
    if(parts.length===2){
      if(req.method==='GET')send(res,200,list());
      else if(req.method==='POST'){const b=await body(req);if(b.workflowType!==PAINT)throw Error('请选择涂装工程');const doc=await createPaint(b);send(res,201,doc);}
      else send(res,405,{error:'方法不支持'});return;
    }
    const id=parts[2],action=parts[3],operation=parts[4];
    if(action==='dependencies'){
      if(process.env.CHROMOVE_DECAL_PROJECT&&process.env.CHROMOVE_DECAL_PROJECT!==id){send(res,403,{error:'permission'});return}
      const doc=read(id);
      if(parts.length===4&&req.method==='GET'){send(res,200,await inventory(doc,listJobs(id)));return}
      if(req.method==='POST'&&parts.length===5){
        const allowed=()=>!journal.held(id)&&!taskCenter.reserved(id)&&!pendingMaterialWrites.has(id)&&!replayActive(id)&&
          !surfaceApplyInFlight.has(id)&&(controlled?!aiOff:req.headers.origin===local);
        if(!allowed()||url.searchParams.get('revision')!==String(doc.revision)){send(res,409,{error:'conflict'});return}
        send(res,200,await rebind(doc,operation,req,allowed));return;
      }
    }
    if(action==='surface-design'&&operation==='impact'&&parts.length===5&&req.method==='POST'){
      const {surfaceImpact}=await import('./surface-impact.mjs');
      const controller=new AbortController();
      res.once('close',()=>{if(!res.writableFinished)controller.abort()});
      const q=await body(req,8*1024*1024);
      const manual=!controlled&&req.headers.origin==='http://'+req.headers.host&&req.headers['x-chromove-workspace']==='impact';
      if(process.env.CHROMOVE_DECAL_PROJECT&&process.env.CHROMOVE_DECAL_PROJECT!==id){
        send(res,403,{error:'impact_permission'});return;
      }
      const controlId=journal.get(id).controlId;
      const canCommit=()=>!surfaceApplyInFlight.has(id)&&!replayActive(id)&&!taskCenter.reserved(id)&&
        !pendingMaterialWrites.has(id)&&(manual||!journal.held(id)&&controlId===journal.get(id).controlId);
      const modifying=!['preview','restore-preview','canvas-preview','material-preview'].includes(q.action);
      if(modifying){
        if(!manual&&(!controlled||aiOff)){send(res,403,{error:'impact_permission'});return}
        await cliMaterialQueue;
        if(!canCommit()){send(res,409,{error:'takeover'});return}
      }
      const result=await surfaceImpact(id,{...q,controlId},{signal:controller.signal,canCommit,manual});
      if(modifying&&!result.replayed&&result.revision!==q.revision)
        notifyCli(req,id,'commands',q,result,read(id).source.material);
      if(!res.destroyed)send(res,200,result);
      return;
    }
    if(action==='surface-design'&&operation==='region-labels'&&parts.length===5&&req.method==='POST'){
      const input=await body(req,2*1024*1024),doc=read(id),manifest=await viewportManifest(doc);
      if(!manifest.modelSha256||input?.modelSha256!==manifest.modelSha256){
        send(res,409,{error:'模型已变化，请重新打开区域定位'});return;
      }
      const folder=path.join(DATA,'region-labels');
      const hash=crypto.createHash('sha256').update(JSON.stringify([doc.id,manifest.modelSha256])).digest('hex');
      const file=path.join(folder,hash+'.json');
      const validKey=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
      const validName=v=>typeof v==='string'&&v.length<=48&&!/[\x00-\x1f\x7f]/.test(v);
      const labels=Object.create(null);
      // Synchronous read/modify/rename prevents concurrent edits losing other labels.
      if(fs.existsSync(file)){
        for(const [k,v] of Object.entries(JSON.parse(fs.readFileSync(file,'utf8'))))
          if(validKey(k)&&validName(v))labels[k]=v;
      }
      const merge=Object.hasOwn(input,'mergeLabels');
      let added=0;
      if(merge||Object.hasOwn(input,'key')||Object.hasOwn(input,'name')){
        if(merge){
          const patch=input.mergeLabels;
          if(Object.hasOwn(input,'key')||Object.hasOwn(input,'name')||!patch||typeof patch!=='object'||Array.isArray(patch)||Object.keys(patch).length>4096){
            send(res,400,{error:'请核对区域名称文件'});return;
          }
          for(const [k,v] of Object.entries(patch)){
            if(!validKey(k)||!validName(v)||!v.trim()){send(res,400,{error:'预设中有无效区域名称'});return;}
            if(!Object.hasOwn(labels,k)){labels[k]=v.trim();added++;}
          }
        }else{
        const {key,name}=input;
        if(!validKey(key)||!validName(name)){send(res,400,{error:'区域标识或名称无效'});return;}
        if(name.trim())labels[key]=name.trim();else delete labels[key];
        }
        if(Object.keys(labels).length>4096){send(res,400,{error:'本机区域命名数量已达上限'});return;}
        fs.mkdirSync(folder,{recursive:true});
        const tmp=file+'.'+crypto.randomUUID()+'.tmp';
        fs.writeFileSync(tmp,JSON.stringify(labels),{flag:'wx'});
        try{fs.renameSync(tmp,file);}catch(e){try{fs.unlinkSync(tmp);}catch{}throw e;}
      }
      send(res,200,merge?{added,labels}:{labels});return;
    }
    if(action==='surface-design'&&operation==='reading-view'&&parts.length===5&&req.method==='POST'){
      const input=await body(req,4096),doc=read(id),manifest=await viewportManifest(doc);
      if(!manifest.modelSha256||input?.modelSha256!==manifest.modelSha256){
        send(res,409,{error:'模型已变化，请重新打开方向设置'});return;
      }
      const folder=path.join(DATA,'reading-views');
      const hash=crypto.createHash('sha256').update(JSON.stringify([doc.id,manifest.modelSha256])).digest('hex');
      const file=path.join(folder,hash+'.json');
      let profile=null;
      if(Object.hasOwn(input,'profile')){
        try{profile=validateReading(input.profile);}catch(e){send(res,400,{error:e.message});return;}
        await fs.promises.mkdir(folder,{recursive:true});
        const tmp=file+'.'+crypto.randomUUID()+'.tmp';
        await fs.promises.writeFile(tmp,JSON.stringify(profile),{flag:'wx'});
        try{await fs.promises.rename(tmp,file);}
        catch(e){await fs.promises.unlink(tmp).catch(()=>{});throw e;}
      }else{
        try{profile=validateReading(JSON.parse(await fs.promises.readFile(file,'utf8')));}
        catch(e){if(e.code!=='ENOENT')throw e;}
      }
      send(res,200,{profile});return;
    }
    if(action==='surface-design'&&['agent-image','agent-view-image'].includes(operation)&&parts.length===6&&req.method==='GET'){
      const jpg=operation==='agent-view-image',doc=read(id);
      const bytes=surfaceAgent[jpg?'getViewImage':'image'](doc,parts[5],()=>currentProjectRevision(id));
      res.writeHead(200,{'Content-Type':jpg?'image/jpeg':'image/png','Content-Length':bytes.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.end(bytes);return;
    }
    if(action==='surface-design'&&operation==='agent'&&parts.length===5&&req.method==='POST'){
      const input=await body(req,2*1024*1024),doc=read(id);
      if(input?.op==='freeze-view'&&!req.headers.origin){
        send(res,403,{error:'请由人在工作台选择冻结当前视角'});return;
      }
      const controller=new AbortController(),disconnect=()=>{if(!res.writableEnded)controller.abort();};
      const current=()=>currentProjectRevision(id);
      const check=()=>{
        if(current()!==input?.revision)throw Object.assign(Error('工程修订已变化'),{status:409});
      };
      const available=({ownsSurfaceLock=false}={})=>{
        check();
        if((!ownsSurfaceLock&&surfaceApplyInFlight.has(id))||journal.held(id)||taskCenter.reserved(id))
          throw Object.assign(Error('工程正在另行编辑或由人接管，未写入'),{status:409});
      };
      res.on('close',disconnect);
      try{
        const result=await surfaceAgent.run(doc,input,{current,signal:controller.signal,
          observation:{
            profile:async modelSha256=>{
              const hash=crypto.createHash('sha256').update(JSON.stringify([doc.id,modelSha256])).digest('hex');
              try{return validateReading(JSON.parse(await fs.promises.readFile(path.join(DATA,'reading-views',hash+'.json'),'utf8')));}
              catch(e){if(e.code!=='ENOENT')throw e;return null;}
            },
            raster:async (draft,{kind,views},source)=>{
              const {signal}=controller;
              if(doc.source?.format!=='glb'||doc.modeling?.steps?.length)
                throw Object.assign(Error('请使用已登记的原 GLB'),{status:409});
              const model=await registeredViewportModel(doc,{signal});
              if(model.sha256!==draft.modelSha256||model.uvSha256!==draft.uvSha256)
                throw Object.assign(Error('模型或 UV 与稿件不一致'),{status:409});
              signal.throwIfAborted();check();
              if(kind==='valid')return {};
              const payload=imageDocumentInput(source,{revision:doc.revision,documentId:draft.imageDocumentId,
                resolution:4096,documentView:true});
              const data=await livePaint(payload,{signal});
              signal.throwIfAborted();check();
              // livePaint may retain its buffer; never transfer or detach the cached frame.
              const pixels=new Uint8Array(new SharedArrayBuffer(data.length));pixels.set(data);
              return {pixels,sourceSize:payload.imageViewSize??[4096,4096],...(views?{modelPath:model.file}:{})};
            }
          },
          registered:async doc=>{
            if(doc.source?.format!=='glb'||doc.modeling?.steps?.length)
              throw Object.assign(Error('冻结视角只保证已登记原 GLB；请退出临时模型编辑'),{status:409});
            return registeredViewportModel(doc,{signal:controller.signal});
          },
          regions:async ({options,offset,selectIds},signal)=>{
            const {analyzeRegions,regionRequest}=await import('./surface-design-regions.mjs').catch(error=>{
              if(error.code==='ERR_MODULE_NOT_FOUND')throw Object.assign(Error('当前构建没有可用的智能区域引擎'),{status:503});
              throw error;
            });
            const request=regionRequest({revision:input.revision,...options&&{options},...offset!==undefined&&{offset},
              ...selectIds&&{selectIds}});
            const model=await registeredViewportModel(doc,{signal});
            return analyzeRegions(request,model,signal);
          },
          projectFrozen:({model,view,point,excludeNodes,signal})=>
            computeSurfaceDesign({revision:input.revision,modelPath:model.file,modelSha256:model.sha256,
              operation:{op:'point',point,mode:'triangle'},excludedNodes:excludeNodes,frozen:nativeFrozenCamera(view)},'surface-design-project-selection',{signal}),
          createPreview:async (request,signal)=>{
            const geometry=surfaceCreateRequest(request);
            return (await stageSurfaceCreation(doc,geometry,{signal,checkRevision:check})).summary;
          },
          preflight:async (staged,request,signal)=>{
            available();surfaceApplyInFlight.add(id);
            try{
              return await preflightSurfaceEdit(staged,request,{signal,checkRevision:check,guard:input.op==='stage-transform'});
            }finally{surfaceApplyInFlight.delete(id);}
          },
          commit:async (selected,op,signal)=>{
            available();signal.throwIfAborted();surfaceApplyInFlight.add(id);
            try{
              const payload={revision:input.revision,operations:[op]};
              // Named regions are owned by the same native surface collection
              // transaction as manually selected faces, not the image layer route.
              const saved=op.op==='saveSurfaceSelection'?
                (await commitSurfaceCollections(selected,op,{signal,beforeCommit:()=>available({ownsSurfaceLock:true})})).saved:
                await runPaintCommands(selected,payload,{receipt:true});
              notifyCli(req,id,'commands',payload,saved,doc.source.material);
              return saved;
            }finally{surfaceApplyInFlight.delete(id);}
          }});
        if(!res.destroyed)send(res,200,result);
      }catch(e){
        if(!res.destroyed&&(e.status===423||e.status===409||e.status===404)){
          send(res,e.status,{error:e.message,code:e.status===423?'locked':e.status===404?'not_found':'conflict',
            ...(e.status===409?{currentRevision:current()}: {})});
        }else throw e;
      }finally{res.off('close',disconnect);}
      return;
    }
    if(action==='surface-design'&&operation==='material-height'&&parts.length===5&&req.method==='POST'){
      const input=await body(req,16*1024),doc=read(id),draft=surfaceMaterialIdentity(doc,input);
      const controller=new AbortController(),close=()=>{if(!res.writableEnded)controller.abort();};
      res.on('close',close);
      try{
        const reply=await computeSurfaceDesign({canvas:[draft.width,draft.height],groove:materialGroove(input.groove)},
          'surface-design-material-height',{signal:controller.signal});
        if(!res.destroyed&&currentProjectRevision(id)!==doc.revision)send(res,409,{error:'工程修订已变化'});
        else if(!res.destroyed)send(res,200,reply);
      }finally{res.off('close',close);}
      return;
    }
    if(action==='surface-design'&&operation==='binding'&&parts.length===5&&req.method==='GET'){
      const doc=read(id),manifest=await viewportManifest(doc);
      if(manifest.status!=='ready'||!manifest.modelSha256){send(res,409,{error:'模型预览尚未准备'});return;}
      const registered=await registeredViewportModel(doc),current=currentProjectRevision(id);
      if(doc.revision!==current||registered.sha256!==manifest.modelSha256){
        send(res,409,{error:'工程修订或模型绑定已变化',currentRevision:current});return;
      }
      if(!/^[a-f0-9]{64}$/.test(registered.uvSha256)){
        send(res,409,{error:'原游戏 UV 尚未登记，请重新准备模型'});return;
      }
      send(res,200,{revision:current,modelSha256:registered.sha256,uvSha256:registered.uvSha256});return;
    }
    if(action==='surface-design'&&['catalog','thumbnail'].includes(operation)&&parts.length===5&&req.method==='GET'){
      const thumbnail=operation==='thumbnail',query=surfaceCatalogQuery(url.searchParams,{thumbnail}),doc=read(id);
      const controller=new AbortController(),closed=()=>{if(!res.writableEnded)controller.abort();};
      res.on('close',closed);
      const checkRevision=()=>{
        if(currentProjectRevision(id)!==doc.revision||query.revision!==null&&doc.revision!==query.revision)
          throw Object.assign(Error('工程修订已变化'),{status:409});
      };
      try{
        const result=await (thumbnail?surfaceThumbnailPng:surfaceCatalog)(doc,query,{signal:controller.signal,checkRevision});
        if(!res.destroyed){
          if(thumbnail){
            res.writeHead(200,{'Content-Type':'image/png','Content-Length':result.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
            res.end(result);
          }else send(res,200,result);
        }
      }finally{res.off('close',closed);}
      return;
    }
    if(action==='surface-design'&&operation==='visibility'&&parts.length===5&&req.method==='POST'){
      const input=visibilityRequest(await body(req,2*1024*1024)),doc=read(id);
      const controller=new AbortController(),closed=()=>{if(!res.writableEnded)controller.abort();};
      res.on('close',closed);
      try{
        const output=await chartVisibility(doc,input,{signal:controller.signal,checkRevision(){
          if(currentProjectRevision(id)!==doc.revision)throw Object.assign(Error('工程修订已变化'),{status:409});
        }});
        if(!res.destroyed)send(res,200,output);
      }finally{res.off('close',closed);}
      return;
    }
    if(action==='surface-design'&&operation==='quality'&&parts.length===5&&req.method==='POST'){
      const input=await body(req,8192),doc=read(id);
      const controller=new AbortController(),closed=()=>{if(!res.writableEnded)controller.abort();};
      res.on('close',closed);
      try{
        const output=await surfaceChartQuality(doc,input,{signal:controller.signal,checkRevision(){
          if(currentProjectRevision(id)!==doc.revision)throw Object.assign(Error('工程修订已变化'),{status:409});
        }});
        if(!res.destroyed)send(res,200,output);
      }finally{res.off('close',closed);}
      return;
    }
    if(action==='surface-design'&&['reference-verify','reference-restore'].includes(operation)&&parts.length===5&&req.method==='POST'){
      const commit=operation==='reference-restore';
      if(req.headers.origin!==local&&req.headers.origin!==`http://localhost:${PORT}`||
         controlled||req.headers['x-chromove-reference']!==(commit?'confirm-layer':'verify-preview')){
        send(res,403,{error:'请在本地工作台预览并明确确认新增图层'});return;
      }
      const canCommit=()=>{
        if(journal.held(id)||taskCenter.reserved(id)||replayActive(id))
          throw Object.assign(Error('当前工程已有操作或正在人工接管'),{status:409});
      };
      if(commit)canCommit();
      if(surfaceReferenceRestoreInFlight.size||surfaceApplyInFlight.has(id)){
        send(res,409,{error:'已有表面稿件操作正在处理，请稍后重新确认'});return;
      }
      const controller=new AbortController(),signal=AbortSignal.any([controller.signal,AbortSignal.timeout(60000)]);
      const closed=()=>{if(!res.writableEnded)controller.abort();};
      res.on('close',closed);surfaceReferenceRestoreInFlight.add(id);if(commit)surfaceApplyInFlight.add(id);
      try{
        const input=referenceRestoreRequest(await body(req,referenceRestoreLimit),{commit}),doc=read(id);
        if(commit)requireReferenceVerification(doc.id,input);
        const proof=await verifyReferenceRestore(doc,input);
        const model=await registeredViewportModel(doc,{signal});
        signal.throwIfAborted();
        if(proof.draft.modelSha256!==model.sha256||proof.draft.uvSha256!==model.uvSha256)
          throw Object.assign(Error('原模型或 UV 登记已变化'),{status:409});
        if(currentProjectRevision(id)!==doc.revision)throw Object.assign(Error('工程修订已变化'),{status:409});
        if(!res.destroyed&&!commit){
          res.writeHead(200,{'Content-Type':'image/png','Content-Length':input.bytes.length,'Cache-Control':'no-store',
            'X-Chromove-Reference-Verification':issueReferenceVerification(id,input),
            'X-Restored-Sha256':input.restoredSha256,'X-Paint-Revision':String(doc.revision),
            'X-Restored-Visible-Pixels':String(proof.visible)});
          res.end(input.bytes);
        }else if(commit){
          const result=await commitSurfaceReferenceLayer(doc,input,proof,{signal,beforeCommit:canCommit});
          if(!res.destroyed)send(res,201,result);
        }
      }finally{
        if(commit)surfaceApplyInFlight.delete(id);surfaceReferenceRestoreInFlight.delete(id);res.off('close',closed);
      }
      return;
    }
    if(action==='surface-design'&&operation==='reference-guide'&&parts.length===5&&req.method==='GET'){
      const fields=['revision','draftId','target'],params=url.searchParams;
      if([...params.keys()].length!==fields.length||fields.some(name=>params.getAll(name).length!==1)||
        !/^\d{1,15}$/.test(params.get('revision'))||
        ['draftId','target'].some(name=>!params.get(name).trim()||params.get(name).length>160||/[\x00-\x1f]/.test(params.get(name)))){
        send(res,400,{error:'须指定工程修订、已保存稿件和其中一个原贴图组'});return;
      }
      const wanted=Number(params.get('revision')),target=params.get('target'),doc=read(id);
      if(doc.revision!==wanted){send(res,409,{error:'工程修订已变化',currentRevision:doc.revision});return;}
      const draft=doc.paint?.surfaceDesigns?.find(value=>value.id===params.get('draftId'));
      // Only a material previously validated and saved on this draft. Never
      // accept atlas paths, pixel masks, model data, or scope settings here.
      if(doc.source.format!=='glb'||!draft?.faces?.some(face=>face.target===target)){
        send(res,404,{error:'稿件没有已登记的这个贴图组'});return;
      }
      if(surfaceReferenceInFlight.has(id)){send(res,429,{error:'当前工程正在读取原 UV 参考'});return;}
      const controller=new AbortController(),signal=AbortSignal.any([controller.signal,AbortSignal.timeout(15000)]);
      const disconnect=()=>{if(!res.writableEnded)controller.abort();};
      res.on('close',disconnect);surfaceReferenceInFlight.add(id);
      try{
        const registered=await registeredViewportModel(doc,{signal});
        if(registered.sha256!==draft.modelSha256||registered.uvSha256!==draft.uvSha256){
          send(res,409,{error:'原模型或 UV 登记已变化'});return;
        }
        const scoped={...doc,modeling:undefined,
          ...(target===doc.source.material?{}:{textureSetName:target,source:{...doc.source,material:target}})};
        // Use a ready, verified snapshot. A reference lookup must not start a
        // full geometry registration or recompute an uncached material.
        const cache=await modelGeometry(scoped,{checkBuiltCache:true});
        signal.throwIfAborted();
        if(cache.status!=='ready'||!cache.source?.cacheRun||cache.source.material!==target){
          send(res,409,{error:'该贴图组的原 UV 保护参考尚未准备'});return;
        }
        const png=await liveUvGuide({...cache.source,uvSha256:registered.uvSha256},{signal});
        signal.throwIfAborted();
        if(currentProjectRevision(id)!==wanted){send(res,409,{error:'工程修订已变化'});return;}
        if(png.length>8*1024*1024)throw Error('原 UV 参考输出超出限制');
        if(!res.destroyed){
          res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store',
            'X-Paint-Revision':String(wanted),'X-Model-Sha256':registered.sha256,'X-UV-Sha256':registered.uvSha256});
          res.end(png);
        }
      }catch(error){
        if(!res.destroyed)send(res,signal.aborted?504:409,{error:'无法核实该贴图组的保护参考'});
      }finally{res.off('close',disconnect);surfaceReferenceInFlight.delete(id);}
      return;
    }
    if(action==='surface-design'&&['apply-fill-mask','apply-decal-mask','intersect-selection-scope'].includes(operation)&&parts.length===5&&req.method==='POST'){
      const input=await body(req,operation==='intersect-selection-scope'?32*1024*1024:8192);
      if(surfaceApplyInFlight.has(id)||journal.held(id)||taskCenter.reserved(id)){
        send(res,409,{error:'当前工程已有操作或正在人工接管'});return;
      }
      surfaceApplyInFlight.add(id);
      const controller=new AbortController(),disconnect=()=>{if(!res.writableEnded)controller.abort();};
      res.on('close',disconnect);
      try{
        const applyScope=operation==='intersect-selection-scope'?intersectSurfaceSelectionScopes:applySurfaceSelectionLayerMask;
        const result=await applyScope(read(id),input,{kind:operation==='apply-decal-mask'?'decal':'fill',signal:controller.signal,checkRevision(){
          if(currentProjectRevision(id)!==input.revision)throw Object.assign(Error('工程修订已变化'),{status:409});
        }});
        if(!res.destroyed)send(res,200,result);
      }catch(error){
        if(!res.destroyed&&error.surfaceConflict)send(res,409,{error:error.message,conflict:error.surfaceConflict});
        else if(!res.destroyed)throw error;
      }finally{res.off('close',disconnect);surfaceApplyInFlight.delete(id);}
      return;
    }
    if(action==='surface-design'&&operation==='stale-report'&&parts.length===5&&req.method==='POST'){
      const input=await body(req,8192),doc=read(id);
      const controller=new AbortController(),close=()=>{if(!res.writableEnded)controller.abort();};
      res.on('close',close);
      try{
        const checkRevision=()=>{
          if(currentProjectRevision(id)!==input.revision)throw Object.assign(Error('工程修订已变化'),{status:409});
        };
        const {report}=await inspectStaleSurfaceDraft(doc,input,{signal:controller.signal,checkRevision});
        checkRevision();
        if(!res.destroyed)send(res,200,{...report,saved:false});
      }finally{res.off('close',close);}
      return;
    }
    if(action==='surface-design'&&operation==='create-trial'&&parts.length===5&&req.method==='POST'){
      const input=await body(req,8192);
      const {candidateFingerprint,...args}=input??{};
      if(typeof candidateFingerprint!=='string'||!/^[a-f0-9]{64}$/.test(candidateFingerprint)){
        send(res,400,{error:'三维试贴需要实际候选指纹'});return;
      }
      const geometry=surfaceCreateRequest(args),doc=read(id);
      if(res.destroyed)return;
      const controller=new AbortController(),disconnect=()=>{if(!res.writableEnded)controller.abort();};
      res.once('close',disconnect);
      try{
        const checkRevision=()=>{
          if(currentProjectRevision(id)!==geometry.revision)
            throw Object.assign(Error('工程已变化，请重新比较'),{status:409});
        };
        checkRevision();
        const record=doc.paint?.surfaceSelections?.find(s=>s.id===geometry.selectionId);

        const staged=await stageSurfaceCreation(doc,geometry,{signal:controller.signal,checkRevision});
        if(staged.summary.status!=='preview'||staged.summary.candidateFingerprint!==candidateFingerprint){
          send(res,409,{error:'试贴候选已失效或存在约束冲突，请重新比较'});return;
        }
        if(!res.destroyed)send(res,200,{status:'trial',revision:doc.revision,candidateFingerprint,
          draft:{modelSha256:staged.mapping.modelSha256,width:staged.mapping.width,height:staged.mapping.height,
            faces:staged.mapping.faces.map(({id,coverage,designUv})=>({id,coverage,designUv}))}});
      }catch(error){
        if(!controller.signal.aborted&&!res.destroyed)throw error;
      }finally{res.off('close',disconnect);}
      return;
    }
    if(action==='surface-design'&&['create-preview','create-draft'].includes(operation)&&parts.length===5&&req.method==='POST'){
      const input=await body(req,8192),persist=operation==='create-draft';
      const request=surfaceCreateRequest(input,persist),geometry=persist?request.geometry:request,doc=read(id);
      const identity=persist?createdSurfaceIdentity(id,request.requestId):null;
      const candidateData=persist?{...identity,version:1,requestId:request.requestId}:null;
      const signature=persist?surfaceApplySignature(['surface-create/v1',geometry,request.name,request.candidateFingerprint]):null;
      if(persist){
        const prior=doc.surfaceApplyReceipts?.find(r=>r.requestId===request.requestId);
        if(prior){
          if(prior.signature!==signature||prior.drafts?.[0]?.designId!==identity.designId){
            send(res,409,{error:'回贴请求编号已被其他操作使用',currentRevision:doc.revision});return;
          }
          const live=doc.paint.surfaceDesigns?.find(row=>row.id===identity.designId);
          send(res,200,{status:'created',revision:doc.revision,appliedRevision:prior.appliedRevision,
            ...candidateData,replay:true,exists:Boolean(live),...(live?{width:live.width,height:live.height}:{}),
            selectionId:geometry.selectionId,view:geometry.view,mode:geometry.mode});return;
        }
      }
      if(surfaceApplyInFlight.has(id)||persist&&(journal.held(id)||taskCenter.reserved(id))){
        send(res,409,{error:'当前工程已有操作或正在人工接管'});return;
      }
      surfaceApplyInFlight.add(id);
      const controller=new AbortController(),disconnect=()=>{if(!res.writableEnded)controller.abort();};
      res.on('close',disconnect);
      try{
        const options={signal:controller.signal,checkRevision(){
          if(currentProjectRevision(id)!==geometry.revision)
            throw Object.assign(Error('工程修订已变化'),{status:409});
          if(persist&&(journal.held(id)||taskCenter.reserved(id)))
            throw Object.assign(Error('当前工程已有操作或正在人工接管'),{status:409});
        }};
        const staged=await stageSurfaceCreation(doc,geometry,options);
        if(res.destroyed)return;
        if(!persist){send(res,200,staged.summary);return;}
        const draft=await verifySurfaceCreation(doc,request,staged,identity,options);
        if(res.destroyed)return;
        const saved=commitSurfaceCreation(doc,geometry.revision,draft,identity,{requestId:request.requestId,signature});
        send(res,200,{...staged.summary,status:'created',...candidateData,exists:true,replay:false,
          revision:saved.revision,appliedRevision:saved.revision});
      }finally{res.off('close',disconnect);surfaceApplyInFlight.delete(id);}
      return;
    }
    if(action==='surface-design'&&operation==='preview-base'&&parts.length===5&&req.method==='POST'){
      const input=await body(req,8192),doc=read(id);
      const ctl=new AbortController(),cancel=()=>{if(!res.writableEnded)ctl.abort();};
      res.once('close',cancel);
      try{
        const result=await previewBaseParts(doc,input,ctl.signal);
        if(currentProjectRevision(id)!==doc.revision)throw Object.assign(Error('工程已更新'),{status:409});
        if(!res.destroyed)send(res,200,result);
      }finally{res.off('close',cancel);}
      return;
    }
    if(action==='surface-design'&&['preflight','preflight-guarded'].includes(operation)&&parts.length===5&&req.method==='POST'){
      const input=await body(req,8192);
      if(surfaceApplyInFlight.has(id)||journal.held(id)||taskCenter.reserved(id)){
        send(res,409,{error:'当前工程已有操作或正在人工接管'});return;
      }
      const controller=new AbortController(),disconnect=()=>{if(!res.writableEnded)controller.abort();};
      surfaceApplyInFlight.add(id);res.on('close',disconnect);
      try{
        const result=await preflightSurfaceEdit(read(id),input,{guard:operation==='preflight-guarded',signal:controller.signal,checkRevision(){
          const current=currentProjectRevision(id);
          if(current!==input?.revision)
            throw Object.assign(Error('工程修订已变化'),{status:409,currentRevision:current});
          if(journal.held(id)||taskCenter.reserved(id))
            throw Object.assign(Error('当前工程已有操作或正在人工接管'),{status:409});
        }});
        if(!res.destroyed)send(res,200,result);
      }finally{res.off('close',disconnect);surfaceApplyInFlight.delete(id);}
      return;
    }
    if(action==='surface-design'&&['layout-inspect','layout-preview','layout-commit'].includes(operation)&&parts.length===5&&req.method==='POST'){
      const kind=operation.slice('layout-'.length),input=surfaceLayoutRequest(await body(req,128*1024),kind),doc=read(id);
      const persist=kind==='commit',signature=persist?surfaceApplySignature(['surface-layout-commit/v1',input]):null;
      if(persist){
        const seen=doc.surfaceApplyReceipts?.find(r=>r.requestId===input.requestId);
        if(seen){
          if(seen.signature!==signature)throw Object.assign(Error('排版请求编号已被其他操作使用'),{status:409});
          send(res,200,{document:doc,appliedRevision:seen.appliedRevision,replay:true,
            ...(input.saveAsName?{forkedDesignId:surfaceLayoutForkIdentity(doc.id,input.requestId).id}:{})});return;
        }
        if(surfaceApplyInFlight.has(id)||journal.held(id)||taskCenter.reserved(id))
          throw Object.assign(Error('当前工程已有操作或正在人工接管'),{status:409});
        surfaceApplyInFlight.add(id);
      }
      const controller=new AbortController(),disconnect=()=>{if(!res.writableEnded)controller.abort();};
      res.on('close',disconnect);
      const checkRevision=()=>{
        if(currentProjectRevision(id)!==input.revision||persist&&(journal.held(id)||taskCenter.reserved(id)))
          throw Object.assign(Error('当前工程已变化或有人正在编辑'),{status:409});
      };
      try{
        const result=await stageSurfaceLayout(doc,input,{signal:controller.signal,checkRevision,inspect:kind==='inspect'});
        if(res.destroyed)return;
        checkRevision();controller.signal.throwIfAborted();
        if(!persist){
          send(res,200,kind==='inspect'?result:{fingerprint:result.fingerprint,changed:result.changed,willApply:result.willApply,
            revision:input.revision,version:input.baseVersion,saved:false});
          return;
        }
        const {replacement}=result;
        const receipt={requestId:input.requestId,signature,batch:false};
        if(input.saveAsName){
          const fork=await verifySurfaceLayoutFork(doc,input,replacement,{signal:controller.signal,checkRevision});
          controller.signal.throwIfAborted();checkRevision();
          const document=commitSurfaceLayoutFork(doc,input.revision,input.designId,fork,receipt);
          if(!res.destroyed)send(res,200,{document,appliedRevision:document.revision,replay:false,forkedDesignId:fork.id});
          return;
        }
        if(result.willApply){
          const applied=await applySurfaceDesign(doc,{revision:input.revision,designId:input.designId,
            baseVersion:input.baseVersion,requestId:input.requestId},{replacement,receipt,signal:controller.signal,checkRevision});
          if(!res.destroyed)send(res,200,applied);return;
        }
        const document=commitCurrent(read(id),input.revision,next=>{
          next.paint.surfaceDesigns=next.paint.surfaceDesigns.map(d=>d.id===replacement.id?replacement:d);
          next.surfaceApplyReceipts=[...(next.surfaceApplyReceipts??[]).slice(-63),
            {...receipt,expectedRevision:input.revision,appliedRevision:input.revision+1,
              drafts:[{designId:replacement.id,outputs:replacement.outputs??[]}]}];
          return next;
        },[{op:'rebindSurfaceDesign'}]);
        if(!res.destroyed)send(res,200,{document,appliedRevision:document.revision,replay:false});
      }catch(error){
        if(!res.destroyed&&(error.layoutConflict||error.surfaceConflict))
          send(res,error.status??409,{error:error.message,conflict:error.layoutConflict??error.surfaceConflict});
        else if(!res.destroyed)throw error;
      }finally{
        res.off('close',disconnect);
        if(persist)surfaceApplyInFlight.delete(id);
      }
      return;
    }
    if(action==='surface-design'&&['opposite-inspect','opposite-preview','opposite-commit'].includes(operation)&&parts.length===5&&req.method==='POST'){
      const mode=operation.slice('opposite-'.length),input=oppositeRequest(await body(req,128*1024),mode),doc=read(id);
      const persist=mode==='commit',signature=persist?surfaceApplySignature(['surface-opposite-commit/v1',input]):null;
      if(persist){
        const previous=doc.surfaceApplyReceipts?.find(r=>r.requestId===input.requestId);
        if(previous){
          if(previous.signature!==signature)throw Object.assign(Error('复制编号已被其他操作使用'),{status:409});
          send(res,200,{document:doc,appliedRevision:previous.appliedRevision,
            forkedDesignId:oppositeIdentity(doc.id,input.requestId).id,replay:true});return;
        }
        if(surfaceApplyInFlight.has(id)||journal.held(id)||taskCenter.reserved(id))
          throw Object.assign(Error('当前工程已有操作或正在人工接管'),{status:409});
        surfaceApplyInFlight.add(id);
      }
      const controller=new AbortController(),disconnect=()=>{if(!res.writableEnded)controller.abort();};
      res.on('close',disconnect);
      const checkRevision=()=>{
        if(currentProjectRevision(id)!==input.revision||persist&&(journal.held(id)||taskCenter.reserved(id)))
          throw Object.assign(Error('当前工程已变化或有人正在编辑'),{status:409});
      };
      try{
        const result=await stageOpposite(doc,input,{signal:controller.signal,checkRevision,inspect:mode==='inspect'});
        if(res.destroyed)return;
        checkRevision();controller.signal.throwIfAborted();
        if(!persist){send(res,200,mode==='inspect'?result:result.summary);return;}
        const document=commitSurfaceOppositeFork(doc,input.revision,result.draft,result.image,
          {requestId:input.requestId,signature,batch:false});
        if(!res.destroyed)send(res,200,{document,appliedRevision:document.revision,replay:false,forkedDesignId:result.draft.id});
      }catch(error){
        if(!res.destroyed&&error.surfaceOpposite)send(res,error.status??409,{error:error.message,details:error.surfaceOpposite});
        else if(!res.destroyed)throw error;
      }finally{
        res.off('close',disconnect);
        if(persist)surfaceApplyInFlight.delete(id);
      }
      return;
    }
    if(action==='surface-design'&&['guide-link-inspect','guide-link-preview','guide-link-commit'].includes(operation)&&parts.length===5&&req.method==='POST'){
      const mode=operation.slice('guide-link-'.length),input=sharedGuideRequest(await body(req,8192),mode),doc=read(id);
      const persist=mode==='commit',signature=persist?surfaceApplySignature(['surface-guide-link-commit/v1',input]):null;
      if(persist){
        const previous=doc.surfaceApplyReceipts?.find(r=>r.requestId===input.requestId);
        if(previous){
          if(previous.signature!==signature)throw Object.assign(Error('对位请求编号已被其他操作使用'),{status:409});
          send(res,200,{document:doc,appliedRevision:previous.appliedRevision,replay:true});return;
        }
        if(surfaceApplyInFlight.has(id)||journal.held(id)||taskCenter.reserved(id))
          throw Object.assign(Error('当前工程已有操作或正在人工接管'),{status:409});
        surfaceApplyInFlight.add(id);
      }
      const controller=new AbortController(),disconnect=()=>{if(!res.writableEnded)controller.abort();};
      res.on('close',disconnect);
      try{
        const checkRevision=()=>{
          if(currentProjectRevision(id)!==input.revision||persist&&(journal.held(id)||taskCenter.reserved(id)))
            throw Object.assign(Error('当前工程已变化或有人正在编辑'),{status:409});
        };
        const result=await stageSharedGuides(doc,input,{signal:controller.signal,checkRevision,inspect:mode==='inspect'});
        if(res.destroyed)return;
        checkRevision();controller.signal.throwIfAborted();
        if(!persist){send(res,200,mode==='inspect'?result:result.summary);return;}
        const document=commitSurfaceGuideLinks(doc,input.revision,result,{requestId:input.requestId,signature});
        if(!res.destroyed)send(res,200,{document,appliedRevision:document.revision,guideLinkId:result.record.id,replay:false});
      }finally{
        res.off('close',disconnect);
        if(persist)surfaceApplyInFlight.delete(id);
      }
      return;
    }
    if(action==='surface-design'&&operation==='expand-preview'&&parts.length===5&&req.method==='POST'){
      const input=await body(req,8192),doc=read(id);
      const controller=new AbortController(),close=()=>{if(!res.writableEnded)controller.abort();};
      res.on('close',close);
      try{
        const checkRevision=()=>{
          if(currentProjectRevision(id)!==input.revision)throw Object.assign(Error('工程修订已变化'),{status:409});
        };
        const {growth,...result}=await stageSurfaceExpansion(doc,input,{signal:controller.signal,checkRevision});
        checkRevision();
        if(!res.destroyed)send(res,200,{...result,revision:doc.revision,saved:false});
      }finally{res.off('close',close);}
      return;
    }
    if(action==='surface-design'&&['apply','apply-layer','apply-verified','apply-guarded','shrink-apply','expand-apply','expand-bind','expand-grow','teardown-apply','grow-canvas','rebind-equivalent'].includes(operation)&&parts.length===5&&req.method==='POST'){
      const input=await body(req,8192),requestId=input?.requestId;
      if(!surfaceApplyId(requestId)){
        send(res,400,{error:'回贴请求编号无效'});return;
      }
      const shrinking=operation==='shrink-apply',expanding=operation==='expand-apply'||operation==='expand-bind'||operation==='expand-grow',teardown=operation==='teardown-apply',growing=operation==='grow-canvas',equivalent=operation==='rebind-equivalent';
      const validated=equivalent?surfaceEquivalentRebindRequest(input):growing?surfaceCanvasGrowthRequest(input):teardown?surfaceTeardownRequest(input):shrinking?surfaceShrinkRequest(input):expanding?{...surfaceExpansionRequest(input),operation}:surfaceApplyRequest(input);
      const guard=operation==='apply-guarded';
      if(guard&&validated.batch){send(res,400,{error:'避让回贴只支持单张稿件'});return;}
      if((guard||operation==='apply-verified')&&validated.drafts.some(d=>!d.candidateFingerprint)){
        send(res,400,{error:'每张待确认稿件都需提供已导出的候选指纹'});return;
      }
      const independent=operation==='apply-layer';
      if(independent&&(validated.batch||validated.drafts[0].candidateFingerprint)){
        send(res,400,{error:'独立贴花只接受单张设计稿'});return;
      }
      const signature=surfaceApplySignature(independent?['decal',validated]:guard?['d3-guarded',validated]:validated),doc=read(id);
      // The established Rust CLI's apply family only consumes document.revision.
      // Preserve that contract (including replays) without transferring the
      // entire high-density project. Browser consumers keep their full document.
      const compact=normalizedSurfaceReceipt(req,url);
      const receiptDocument=document=>compact?{revision:document.revision}:document;
      const seen=doc.surfaceApplyReceipts?.find(receipt=>receipt.requestId===requestId);
      if(seen){
        if(seen.signature!==signature){
          send(res,409,{error:'回贴请求编号已被其他操作使用',currentRevision:doc.revision});return;
        }
        const result=seen.batch?{drafts:seen.drafts}:{outputs:seen.drafts[0].outputs};
        send(res,200,{document:receiptDocument(doc),...result,appliedRevision:seen.appliedRevision,replay:true});return;
      }
      if(surfaceApplyInFlight.has(id)||journal.held(id)||taskCenter.reserved(id)){
        send(res,409,{error:'当前工程已有操作或正在人工接管'});return;
      }
      surfaceApplyInFlight.add(id);
      const controller=new AbortController(),disconnect=()=>{if(!res.writableEnded)controller.abort();};
      res.on('close',disconnect);
      try{
        const options={signal:controller.signal,receipt:{requestId,signature,batch:validated.batch},checkRevision(){
          if(currentProjectRevision(id)!==input.revision)throw Object.assign(Error('工程修订已变化'),{status:409});
        }};
        let saved;
        if(equivalent){
          const replacement=await stageEquivalentSurfaceRebind(doc,input,options);
          controller.signal.throwIfAborted();options.checkRevision();
          const outputs=replacement.outputs??[];
          const document=commitCurrent(read(id),input.revision,next=>{
            next.paint.surfaceDesigns=next.paint.surfaceDesigns.map(d=>d.id===replacement.id?replacement:d);
            next.surfaceApplyReceipts=[...(next.surfaceApplyReceipts??[]).slice(-63),
              {...options.receipt,expectedRevision:input.revision,appliedRevision:input.revision+1,
               drafts:[{designId:replacement.id,outputs}]}];
            return next;
          },[{op:'rebindSurfaceDesign'}]);
          saved={document,outputs};
        }else if(operation==='expand-bind'){
          const prior=doc.paint.surfaceDesigns?.find(d=>d.id===input.designId);
          if(prior?.outputs?.length)throw Object.assign(Error('已回贴稿须明确扩大并同步回贴'),{status:409});
          const {replacement,growth}=await stageSurfaceExpansion(doc,input,options);
          if(growth)throw Object.assign(Error('此范围需要同时扩展画幅，请先确认扩画并绑定'),{status:409});
          controller.signal.throwIfAborted();options.checkRevision();
          const document=commitCurrent(read(id),input.revision,next=>{
            next.paint.surfaceDesigns=next.paint.surfaceDesigns.map(d=>d.id===replacement.id?replacement:d);
            next.surfaceApplyReceipts=[...(next.surfaceApplyReceipts??[]).slice(-63),
              {...options.receipt,expectedRevision:input.revision,appliedRevision:input.revision+1,
               drafts:[{designId:replacement.id,outputs:[]}]}];
            return next;
          },[{op:'rebindSurfaceDesign'}]);
          saved={document,outputs:[]};
        }else{
          const apply=growing?growSurfaceDesignCanvas:operation==='expand-grow'?growExpandedSurfaceDesign:teardown?teardownAppliedSurfaceDesign:shrinking?shrinkAppliedSurfaceDesign:expanding?expandAppliedSurfaceDesign:applySurfaceDesign;
          saved=await apply(doc,input,independent?{...options,independent}:guard?{...options,guard}:options);
        }
        if(!res.destroyed)send(res,200,{...saved,document:receiptDocument(saved.document),appliedRevision:saved.document.revision});
      }catch(error){
        if(!res.destroyed&&error.copyRequired)send(res,409,{error:error.message,copyRequired:true});
        else if(!res.destroyed&&error.surfaceConflict)send(res,409,{error:error.message,conflict:error.surfaceConflict});
        else if(!res.destroyed)throw error;
      }finally{res.off('close',disconnect);surfaceApplyInFlight.delete(id);}
      return;
    }
    // Prototype: normalized selection in a named, registered orthographic view.
    // The request never supplies mesh bytes, a path, materials or visibility masks.
    // Optional exclusions disable receivers, never occlusion. Earlier coverage
    // is resolved from a trusted saved row rather than round-tripped by clients.
    if(action==='surface-design'&&operation==='project-selection'&&parts.length===5&&req.method==='POST'){
      const input=await body(req,64*1024),head=currentProjectHead(id);
      if(!head.paint){send(res,404,{error:'接口不存在'});return;}
      if(!input||typeof input!=='object'||Array.isArray(input)||
        Object.keys(input).some(key=>!['revision','view','operation','combine','selectionId','excludeNodes','hiddenNodes'].includes(key))||
        !input.view||typeof input.view!=='object'||Array.isArray(input.view)||
        !input.operation||typeof input.operation!=='object'||Array.isArray(input.operation)||
        !['point','polygon'].includes(input.operation.op)){
        send(res,400,{error:'须提供命名视角和归一化选区坐标，不能携带模型'});return;
      }
      const mode=input.combine===undefined?'replace':input.combine;
      const exclude=input.excludeNodes===undefined?[]:input.excludeNodes;
      const hidden=input.hiddenNodes??[];
      if(!Array.isArray(hidden)||hidden.some(i=>!Number.isSafeInteger(i)||i<0||i>0xffffffff)){
        send(res,400,{error:'隐藏节点无效'});return;
      }
      const priorId=input.selectionId;
      if(!['replace','add','subtract','intersect'].includes(mode)||
        !Array.isArray(exclude)||
        exclude.some(node=>!Number.isSafeInteger(node)||node<0||node>0xffffffff)||
        (mode==='replace'?priorId!==undefined:
          typeof priorId!=='string'||!/^[-a-zA-Z0-9_]{1,100}$/.test(priorId)||['__proto__','constructor','prototype'].includes(priorId))){
        send(res,400,{error:'加选、减选或交集需要已保存选区 ID；排除项必须为登记节点'});return;
      }
      if(!Number.isSafeInteger(input.revision)||input.revision!==head.value){
        send(res,409,{error:'工程修订已变化',currentRevision:head.value});return;
      }
      const doc=read(id);
      if(doc.source?.format!=='glb'){send(res,400,{error:'选区原型需要登记后的 GLB 模型'});return;}
      const manifest=await viewportManifest(doc);
      if(manifest.status!=='ready'||!manifest.modelSha256){send(res,409,{error:'原模型尚未登记'});return;}
      const registered=await registeredViewportModel(doc);
      if(registered.sha256!==manifest.modelSha256||!/^[a-f0-9]{64}$/.test(registered.uvSha256)){
        send(res,409,{error:'原模型或游戏 UV 绑定已变化'});return;
      }
      let previous;
      if(mode!=='replace'){
        const saved=doc.paint?.surfaceSelections?.find(row=>row.id===priorId);
        if(!saved){send(res,404,{error:'当前工程未找到该已保存选区'});return;}
        if(saved.modelSha256!==registered.sha256||saved.uvSha256!==registered.uvSha256){
          send(res,409,{error:'已保存选区的原模型或 UV 不匹配，请重新绑定并保存'});return;
        }
        if(!Array.isArray(saved.faces)||!saved.faces.length){
          send(res,413,{error:'已保存选区超出组合处理上限，请分区后重试'});return;
        }
        previous=saved.faces.map(({id,coverage})=>({id,triangles:coverage}));
        if(Buffer.byteLength(JSON.stringify(previous))>20*1024*1024){
          send(res,413,{error:'已保存选区覆盖数据超出组合处理上限，请分区后重试'});return;
        }
      }
      const result=await computeSurfaceDesign({modelPath:registered.file,modelSha256:registered.sha256,
        revision:input.revision,view:input.view,operation:input.operation,
        ...(hidden.length?{hiddenNodes:[...new Set(hidden)]}:{}),...(exclude.length?{excludedNodes:[...new Set(exclude)]}:{}),
        ...(previous?{combine:mode,priorCoverage:previous}:{})},'surface-design-project-selection');
      const current=currentProjectRevision(id);
      if(current!==head.value){send(res,409,{error:'工程修订已变化',currentRevision:current});return;}
      if(result.error){send(res,400,result);return;}
      if(result.modelSha256!==registered.sha256||result.revision!==current||!Array.isArray(result.coverage)){
        throw Error('未收到原模型对应的选区计算回执');
      }
      send(res,200,{...result,revision:current,uvSha256:registered.uvSha256});return;
    }
    if(action==='surface-design'&&operation==='regions'&&parts.length===5&&req.method==='POST'){
      const input=regionRequest(await body(req,2*1024*1024)),head=currentProjectHead(id);
      if(!head.paint){send(res,404,{error:'接口不存在'});return;}
      if(input.revision!==head.value){send(res,409,{error:'工程修订已变化',currentRevision:head.value});return;}
      const doc=read(id);
      if(doc.source?.format!=='glb'){send(res,400,{error:'设计区域分析需要已登记 GLB 模型'});return;}
      const controller=new AbortController(),disconnect=()=>{if(!res.writableEnded)controller.abort();};
      res.on('close',disconnect);
      try{
        const registered=await registeredViewportModel(doc);
        if(res.destroyed)return;
        const result=await analyzeRegions(input,registered,controller.signal),current=currentProjectRevision(id);
        if(res.destroyed)return;
        if(current!==input.revision){send(res,409,{error:'工程修订已变化',currentRevision:current});return;}
        send(res,200,result);
      }catch(error){
        if(!res.destroyed){
          if(error.status)throw error;
          send(res,400,{error:error.message||'区域分析失败'});
        }
      }finally{res.off('close',disconnect);}
      return;
    }
    if(action==='surface-design'&&operation==='geometry'&&parts.length===5&&req.method==='POST'){
      const received=performance.now();
      const request=await body(req,24*1024*1024),head=currentProjectHead(id);
      if(!head.paint){send(res,404,{error:'接口不存在'});return;}
      if(!Number.isSafeInteger(request?.revision)||request.revision!==head.value){
        send(res,409,{error:'工程修订已变化',currentRevision:head.value});return;
      }
      if(!request.operation||typeof request.operation!=='object'||Array.isArray(request.operation)){
        send(res,400,{error:'表面选区操作无效'});return;
      }
      if(res.destroyed)return;
      const controller=new AbortController(),disconnect=()=>controller.abort();
      res.once('close',disconnect);
      try{
        const options=request.operation;
        let pointJob;
        if(Object.hasOwn(request,'pointParts')||Object.hasOwn(request,'pointToken')){
          const has=Object.hasOwn(request,'pointParts');
          if(has===Object.hasOwn(request,'pointToken')||options.op!=='point'||
             !['plane','triangle','part','curved'].includes(options.mode)||
             !Array.isArray(options.seed)||options.seed.length!==3||!options.seed.every(n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff)||
             Object.keys(options).some(k=>!['op','seed','mode','localAngle','seedAngle','maxDistance'].includes(k))||
             ['localAngle','seedAngle','maxDistance'].some(k=>k in options&&!Number.isFinite(options[k]))||
             (!has&&(typeof request.pointToken!=='string'||!/^[a-f0-9]{32}$/.test(request.pointToken)))){
            send(res,400,{error:'点选参数无效'});return;
          }
          const scope=JSON.stringify([id,head.value,projectFileVersion(id)]);
          pointJob={d321:true,scope,options,allowRanges:req.headers['x-chromove-part']==='ranges-1',parts:request.pointParts,token:has?crypto.randomBytes(16).toString('hex'):request.pointToken};
        }
        const start=performance.now();
        const result=await computeSurfaceDesign(options,'surface-design-geometry',{signal:controller.signal,pointJob});
        if(controller.signal.aborted||res.destroyed)return;
        const current=currentProjectRevision(id);
        if(current!==head.value){send(res,409,{error:'工程修订已变化',currentRevision:current});return;}
        if(pointJob&&pointJob.scope!==JSON.stringify([id,current,projectFileVersion(id)])){
          send(res,409,{error:'工程版本已变化'});return;
        }
        send(res,200,result,{'Server-Timing':'read;dur='+(start-received).toFixed(1)+', worker;dur='+(performance.now()-start).toFixed(1),
          ...(pointJob?{'X-Chromove-Point':pointJob.token,'X-Chromove-Cache':pointJob.parts?'register':'reuse'}:{})});
      }catch(error){
        if(!controller.signal.aborted&&!res.destroyed){
          if(error.code==='point-expired'){send(res,410,{code:error.code,error:error.message});return;}
          throw error;
        }
      }finally{res.off('close',disconnect);}
      return;
    }
    if(action==='ui'&&parts.length===5){
      await uiChannel({req,res,id,operation,body,send,reserved:project=>journal.held(project)||pendingMaterialWrites.has(project)||taskCenter.reserved(project),
        observe:(phase,label)=>journal.record(id,{source:'外部 Agent',revision:currentProjectRevision(id),phase,label})});return;
    }
    if(req.method==='POST'&&action==='part-edit'&&parts.length===4){
      const request=await body(req);
      const doc=read(id);
      send(res,200,await editRegisteredParts(doc,request,result=>
        notifyCli(req,id,'part',{...request,revision:doc.revision},result)));return;
    }
    if(req.method==='GET'&&parts.length===3){
      if(url.searchParams.get('fields')==='revision'){
        send(res,200,{revision:currentProjectRevision(id)});return;
      }
      if(url.searchParams.get('fields')==='previewSlots'){
        const {document:doc}=readPreviewProject(id);
        send(res,200,{revision:doc.revision,material:doc.source?.material,
          textureSets:Object.keys(doc.paint?.textureSets??{})});return;
      }
      const document=readProjectBytes(id);
      res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
      res.end(document);return;
    }
    if(req.method==='GET'&&action==='paint'&&parts.length===5&&parts[4]==='material-events'){
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});
      res.write(': connected\n\n');
      try{
        const snapshot=journal.get(id);
        res.write('event: journal\ndata: '+JSON.stringify({project:id,...snapshot})+'\n\n');
      }catch{
        res.write('event: journal\ndata: '+JSON.stringify({project:id,warning:'无法读取本地操作记录，请检查工程状态'})+'\n\n');
      }
      const listener={project:id,res,context:url.searchParams.get('context')==='1'};cliListeners.add(listener);
      res.on('close',()=>cliListeners.delete(listener));
      const last=lastCliEdit.get(id),seen=Number(req.headers['last-event-id']??url.searchParams.get('since'));
      if(last&&last.revision>seen)res.write(last.event);
      return;
    }
    if(req.method==='GET'&&action==='paint'&&parts.length===4){sendPaintSnapshot(req,res,id,url);return;}
    // A POST may wait for its body while another request edits this project.
    // Read the revision once the body is available.
    const paintWrite=action==='paint'&&req.method==='POST';
    const paintInput=paintWrite?await body(req,operation==='elements'?16384:operation==='model-view'?130*1024*1024:operation==='artboards'?34*1024*1024:['design-layers','theme'].includes(operation)?112*1024*1024:operation==='assets'?64*1024*1024+65536:undefined):undefined;
    if(action==='paint'&&parts.length===5&&(operation==='brief'&&req.method==='GET'||
      operation==='commands'&&paintWrite&&url.searchParams.get('receipt')==='batch')){
      if(!controlled||aiOff||process.env.CHROMOVE_DECAL_PROJECT&&process.env.CHROMOVE_DECAL_PROJECT!==id){
        send(res,403,{error:'batch_permission'});return;
      }
      const start=performance.now(),doc=read(id),loaded=performance.now();
      const respond=data=>send(res,200,data,{'Server-Timing':'read;dur='+(loaded-start).toFixed(1)+
        ', work;dur='+(performance.now()-loaded).toFixed(1)});
      if(operation==='brief'){
        const since=url.searchParams.get('since');
        respond({...paintBrief(doc,{requestId:url.searchParams.get('requestId'),since:since===null?undefined:Number(since)}),
          held:journal.held(id)});return;
      }
      const controlId=journal.get(id).controlId;
      const result=await paintBatch(doc,paintInput,()=>!journal.held(id)&&controlId===journal.get(id).controlId&&
        !taskCenter.reserved(id)&&!replayActive(id)&&!pendingMaterialWrites.has(id)&&!surfaceApplyInFlight.has(id));
      if(!result.replayed){
        notifyCli(req,id,'commands',paintInput,result,doc.source.material);
        if(req.headers['x-arachne-client']==='chromove-assistant'){
          const event=cliActivity('commands',paintInput,result,doc.source.material);
          if(event)journal.record(id,{...event,phase:'commit',source:'工作台助手'});
        }
      }
      respond(result);return;
    }
    if(action==='paint'&&operation==='save-checkpoint'&&parts.length===5){
      if(req.method==='GET')send(res,200,readProjectCheckpoint(id));
      else if(paintWrite)send(res,200,saveProjectCheckpoint(id,paintInput?.revision,paintInput?.name));
      else send(res,405,{error:'方法不支持'});
      return;
    }
    // Indexed history and CLI receipts never need to clone the working document.
    if(action==='paint'&&parts.length===5&&(
        req.method==='GET'&&operation==='history'||
        paintWrite&&(operation==='undo'||operation==='redo'))){
      const head=currentProjectHead(id);
      if(!head.paint){send(res,404,{error:'接口不存在'});return;}
      if(operation==='history'){send(res,200,projectHistory(id,head.value));return;}
      if(!Number.isSafeInteger(paintInput?.revision)||paintInput.revision!==head.value){
        send(res,409,{error:'工程修订已变化',currentRevision:head.value});return;
      }
      if(controlled&&read(id).paint?.designSystem?.layerLocks?.length){
        send(res,423,{error:'locked_history_manual_only'});return;
      }
      const result=travel(id,head.value,operation,paintInput.steps,url.searchParams.get('receipt')==='1');
      notifyCli(req,id,operation,paintInput,result);
      send(res,200,result);return;
    }
    const livePreview=paintWrite&&(operation==='texture-export'||operation==='image-live'||operation==='live'||operation==='draw-preview'||operation==='uv-panels');
    const passiveView=req.method==='GET'&&(action==='viewport'||action==='jobs');
    const view=livePreview||passiveView?readPreviewProject(id):null;
    const version=livePreview?view.version:paintWrite&&deferredPaintReplies.has(operation)?projectFileVersion(id):null;
    const doc=view?.document??read(id);
    if(action==='paint'&&doc.workflowType===PAINT){
      if(req.method==='GET'&&operation==='design-index'&&parts.length===5){
        send(res,200,designIndex(doc));return;
      }
      if(paintWrite&&operation==='agent-plan'&&parts.length===5){
        if(req.headers.origin!==local&&req.headers.origin!=='http://localhost:'+PORT)throw Error('请从工作台检查操作');
        send(res,200,await agentPlan(doc,paintInput));return;
      }
      if(operation==='artwork-links'&&parts.length===5){
        if(req.method==='GET')send(res,200,currentLinks(projectDir(id),doc));
        else if(paintWrite)send(res,200,updateLinks(projectDir(id),doc,paintInput));
        else send(res,405,{error:'方法不支持'});
        return;
      }
      if(req.method==='GET'&&operation==='guide'&&parts.length===6&&['silhouette','receiver','protected'].includes(parts[5])){
        const source=doc.source.format==='glb'?(await prepareModelGeometry({...doc,modeling:undefined},{frozen:true})).source:doc.source;
        file(res,path.join(source.bundle,'top',parts[5]+'.png'));return;
      }
      if(req.method==='GET'&&operation==='fonts'&&parts.length===6){
        file(res,await paintFontFile(doc,parts[5]));return;
      }
      if(req.method==='GET'&&operation==='assets'&&parts.length===6){
        const a=doc.paint.assets[parts[5]];if(!a)throw Error('涂装素材不存在');
        file(res,path.join(projectDir(id),'assets',a.file));return;
      }
      if(req.method==='GET'&&operation==='assets'&&parts.length===7&&parts[6]==='references'){
        const report=await assetReferences(doc,parts[5]);
        if(currentProjectHead(id).value!==report.revision){send(res,409,{error:'工程已变化，请重新查询素材'});return;}
        send(res,200,report);return;
      }
      if(req.method==='GET'&&operation==='assets'&&parts.length===7&&parts[6]==='preview'){
        const assetId=parts[5],a=Object.hasOwn(doc.paint.assets,assetId)?doc.paint.assets[assetId]:null;
        if(!/^[a-f0-9]{64}$/.test(assetId)||a?.file!=='paint-'+assetId+'.png'){
          send(res,404,{error:'涂装素材不存在'});return;
        }
        const preview=await assetPreview(assetId,path.join(projectDir(id),'assets',a.file));
        res.writeHead(200,{'Content-Type':'image/png','Content-Length':preview.length,'Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff'});
        res.end(preview);return;
      }
      if(req.method==='GET'&&operation==='history-usage'){send(res,200,await historySnapshotUsage(id));return;}
      if(req.method==='GET'&&operation==='texture-sets'&&parts.length===5){send(res,200,await textureSetInventory(doc));return;}
      if(req.method==='GET'&&operation==='render-objects'){send(res,200,await renderSceneObjects(doc));return;}
      if(req.method==='GET'&&operation==='model-state'){send(res,200,await modelGeometryStatus(doc));return;}
      if(req.method==='GET'&&operation==='model-log'){file(res,modelGeometryLog(doc,url.searchParams.get('binding')));return;}
      if(req.method==='GET'&&operation==='uv-layout'){
        const controller=new AbortController();
        const disconnect=()=>{if(!res.writableEnded)controller.abort();};
        res.on('close',disconnect);
        try{
          const geometry=await prepareModelGeometry(doc,{signal:controller.signal});
          if(res.destroyed||controller.signal.aborted)return;
          const png=await liveUvGuide(geometry.source,{signal:controller.signal});
          if(res.destroyed||controller.signal.aborted)return;
          res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store','X-UV-Sha256':doc.source.uvSha256||''});
          res.end(png);return;
        }finally{res.off('close',disconnect);}
      }
      if(req.method!=='POST'){send(res,405,{error:'方法不支持'});return;}
      const b=paintInput;
      if(operation==='elements'&&parts.length===5){send(res,200,await handleElements(doc,b,personalElements,controlled));return;}
      if(operation==='theme'&&parts.length===5){
        send(res,200,await designTheme(doc,b));return;
      }
      if(operation==='texture-export'&&parts.length===5){
        await exportChannel(doc,b,res,()=>paintRevisionMatches(doc,version));return;
      }
      if(operation==='working-color-space'&&parts.length===5){
        send(res,200,upgradeProjectImageColors(id));return;
      }
      if(operation==='source-mark'){
        const controller=new AbortController();
        res.on('close',()=>{if(!res.writableEnded)controller.abort();});
        const result=await placeSourceMark(doc,b,{signal:controller.signal});
        if(!res.destroyed)send(res,200,result);return;
      }
      if(operation==='uv-panels'&&parts.length===5){
        const result=await measurePanels(doc,b);
        if(res.destroyed)return;
        if(!paintRevisionMatches(doc,version)){send(res,409,{error:'测量期间工程修订已变化'});return;}
        send(res,200,result);return;
      }
      if(operation==='draw-preview'){
        const pixels=await previewDrawing(doc,b);
        if(res.destroyed)return;
        if(!paintRevisionMatches(doc,version)){send(res,409,{error:'试绘期间工程修订已变化'});return;}
        res.writeHead(200,{'Content-Type':'application/octet-stream','Cache-Control':'no-store'});
        res.end(pixels);return;
      }
      if(operation==='commands'){
        if(controlled&&journal.held(id)){send(res,409,{code:'conflict',error:'人工接管中'});return;}
        if(controlled&&b.operations?.some?.(o=>(o?.edit??o)?.patch?.locked===false)){
          send(res,423,{error:'locked_manual_only'});return;
        }
        const surfaceCommands=['saveSurfaceSelection','deleteSurfaceSelection','saveSurfaceDesign','rebindSurfaceDesign','deleteSurfaceDesign'];
        if(Array.isArray(b.operations)&&b.operations.some(command=>surfaceCommands.includes(command?.op))){
          if(b.operations.length!==1||b.strokeRequestId!==undefined){send(res,400,{error:'表面设计资产须单独提交'});return;}
          if(b.revision!==doc.revision){send(res,409,{error:'工程修订已变化',currentRevision:doc.revision});return;}
          const {saved,selectionReceipt}=await commitSurfaceCollections(doc,b.operations[0],{
            receipt:url.searchParams.get('receipt')==='surface-selection'});
          notifyCli(req,id,'commands',b,saved,doc.source.material);
          send(res,200,selectionReceipt?{...saved,selectionReceipt}:saved);return;
        }
        const receipt=url.searchParams.get('receipt');
        const result=await runPaintCommands(doc,b,{deferred:true,receipt:receipt==='design'?'design':receipt==='1'});
        notifyCli(req,id,'commands',b,result,doc.source.material);
        if(req.headers['x-arachne-client']!=='arachne-cli'&&
          (controlled||b.operations?.some(o=>['component','version','globalStyle'].includes(o?.op)))){
          const event=cliActivity('commands',b,result,doc.source.material);
          if(event)journal.record(id,{...event,phase:'commit',source:controlled?'工作台助手':'人工'});
        }
        send(res,200,result);
        return;
      }
      if(operation==='image-layer-bake'||operation==='image-clone-source'){
        const controller=new AbortController();
        res.on('close',()=>{if(!res.writableEnded)controller.abort();});
        const action=operation==='image-layer-bake'?bakeImageLayers:captureImageCloneSource;
        const result=await action(doc,b,{signal:controller.signal});
        if(!res.destroyed)send(res,200,result);
        return;
      }
      if(operation==='image-layout-probe'){
        const controller=new AbortController();
        res.on('close',()=>{if(!res.writableEnded)controller.abort();});
        const probe=await livePaint(imageLayoutProbeInput(doc,b),{signal:controller.signal});
        if(!res.destroyed)send(res,200,JSON.parse(probe.toString('utf8')));
        return;
      }
      if(operation==='image-edge-view'){
        const controller=new AbortController();
        res.on('close',()=>{if(!res.writableEnded)controller.abort();});
        const pixels=await livePaint(imageEdgeViewInput(doc,b),{signal:controller.signal});
        if(!res.destroyed){
          res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store'});res.end(pixels);
        }
        return;
      }
      if(operation==='image-select'){
        const controller=new AbortController();
        res.on('close',()=>{if(!res.writableEnded)controller.abort();});
        const selection=await sampleImageSelection(doc,b,{signal:controller.signal});
        if(!res.destroyed)send(res,200,{selection});
        return;
      }
      if(operation==='image-export'||operation==='image-clipboard'){
        if(b.revision!==doc.revision){res.writeHead(204,{'Cache-Control':'no-store'});res.end();return;}
        const controller=new AbortController(),signal=controller.signal;
        const disconnect=()=>{if(!res.writableEnded)controller.abort();};
        res.on('close',disconnect);
        const scratch=await makeScratch('arachne-image-output-');
        try{
          const input=operation==='image-export'?await imageExportInput(doc,b,{scratch,signal}):imageClipboardInput(doc,b);
          const target=path.join(scratch,'output');
          let size;
          if(input.exportExr){
            await livePaint({...input,exportExrFile:target},{signal});
            size=(await fs.promises.stat(target)).size;
          }else size=await livePaint(input,{signal,outputFile:target});
          if(res.destroyed)return;
          if(!paintRevisionMatches(doc,version)){res.writeHead(204,{'Cache-Control':'no-store'});res.end();return;}
          const type=input.exportExr?'image/x-exr':input.imageProof?.point?'application/octet-stream':
            input.imageTiff?'image/tiff':'image/png';
          res.writeHead(200,{'Content-Type':type,'Content-Length':size,'Cache-Control':'no-store',
            'X-Paint-Resolution':String(input.liveResolution),'X-Paint-Revision':String(b.revision)});
          await pipeline(fs.createReadStream(target),res,{signal});
        }finally{
          res.off('close',disconnect);
          await fs.promises.rm(scratch,{recursive:true,force:true});
        }
        return;
      }
      if(operation==='image-live'){
        const inputFor=b.moveTiles===undefined?imageDocumentInput:imageMoveTilesInput;
        if(b.revision!==doc.revision){res.writeHead(204,{'Cache-Control':'no-store'});res.end();return;}
        const textDraft=b.textDraft!==undefined;
        const input=textDraft?null:inputFor(doc,b);
        const controller=new AbortController();
        res.on('close',()=>{if(!res.writableEnded)controller.abort();});
        const signal=controller.signal;
        const started=performance.now();
        let cache='bypass',tiles=0,updated=null;
        const savedFrame=!textDraft&&b.resolution===4096&&!b.inspectMask&&Object.keys(b).every(k=>
          ['revision','documentId','resolution','documentView','inspectMask'].includes(k)||k==='operation'&&b.operation===null);
        const pixels=textDraft?await previewImageText(doc,b,{signal}):
          await livePaint(input,{signal,outputChunks:input.liveResolution===4096&&!input.imageWindow,
            savedFrame,savedProject:id,onCache:state=>{cache=state;},onTiles:(n,changed)=>{tiles=n;updated=changed;}});
        if(res.destroyed)return;
        if(!paintRevisionMatches(doc,version)){res.writeHead(204,{'Cache-Control':'no-store'});res.end();return;}
        const extent=input?.imageWindow;
        const window=extent&&pixels.length===extent[2]*(extent[3]??extent[2])*4+1&&pixels[0]===87?extent:null;
        const receipt=imageTransfer(pixels,req.headers['x-chromove-base']);
        const {chunks}=receipt.frame;
        res.writeHead(200,{...receipt.headers,'Content-Type':input?.imageHueSample?'application/json':'application/octet-stream','Cache-Control':'no-store',
          'X-Paint-Resolution':String(input?.liveResolution??b.resolution),'X-Paint-Revision':String(b.revision),
          'X-Chromove-Cache':cache,'X-Chromove-Tiles':String(tiles),'X-Chromove-Updated':String(updated??(cache==='hit'?0:'full')),'Server-Timing':'image;dur='+(performance.now()-started).toFixed(1),
          ...(input?.imageBrushTile?{'X-Paint-Brush-Tile':'1'}:{}),
          ...((input?.imageBrushTile||input?.imageMoveTiles)&&pixels.length?{'Content-Encoding':'gzip'}:{}),
          ...(window?{'X-Paint-Window':window.join(',')}:{}),...(chunks?{'Content-Length':receipt.frame.length}:{})});
        if(chunks){
          // Rust already produced the frame. Validate its length and revision
          // before sending the pipe buffers as a single HTTP response.
          res.cork();
          for(const chunk of chunks)res.write(chunk);
          res.end();
        }else res.end(window?pixels.subarray(1):pixels);
        return;
      }
      if(operation==='live'){
        if(b.revision!==doc.revision){res.writeHead(204,{'Cache-Control':'no-store'});res.end();return;}
        // The first projected decal needs a UV hit test before the first
        // layer exists. A hit test never needs the material maps or a commit.
        let scoped;
        if(b.pickUv&&typeof b.textureSet==='string'&&doc.source.format==='glb'&&b.textureSet!==doc.source.material&&
           !Object.hasOwn(doc.paint.textureSets??{},b.textureSet)&&Object.hasOwn((await renderSceneObjects(doc)).textureSlots,b.textureSet)){
          // An untouched secondary slot still needs its own geometry cache.
          // Without the slot key the UV picker opens the primary registration.
          scoped={...doc,textureSetName:b.textureSet,source:{...doc.source,material:b.textureSet}};
        }
        await using base=b.tileBase===true&&!b.pickUv?await tileBasePreview(doc,b):null;
        scoped??=base?.view??textureSetDocument(doc,b.textureSet);
        if(b.studio)scoped={...scoped,paint:{...scoped.paint,layers:scoped.paint.layers.filter(l=>!l.reference)}};
        const textDraft=b.textDraft!==undefined;
        if(textDraft&&(b.operation||b.operations||b.pickUv||b.rawLayer||![256,512].includes(b.resolution)))throw Error('文字材质草稿参数无效');
        let copy;
        if(b.candidate){
          if(textDraft||b.artwork||b.operation||b.operations||b.pickUv||b.inspectMask||b.isolatedLayer||b.tileBase||b.resolution!==512)
            throw Error('候选预览参数无效');
          scoped=structuredClone(scoped);
          copy=copyCandidateLayer(scoped,b.candidate.id,b.candidate.image);
        }
        const input=textDraft?null:livePaintInput(scoped,b);
        let artworkScratch;
        if(base&&input)Object.assign(input.assets,base.assets);
        const controller=new AbortController();
        const disconnect=()=>{if(!res.writableEnded)controller.abort();};
        res.on('close',disconnect);
        try{
          if(res.destroyed)return;
          const resolution=textDraft?b.resolution:input.liveResolution;
          const gzip=resolution===4096&&/\bgzip\b/.test(req.headers['accept-encoding']||'');
          // Compose into a private temporary asset. Only this preview request sees the swap.
          if(b.artwork!==undefined){
            const {documentId,id:layerId,image}=b.artwork??{};
            const layer=scoped.paint.layers.find(l=>l.id===layerId);
            const drawings=scoped.paint.imageDocuments??{};
            if(textDraft||b.operation||b.operations||b.inspectMask||b.isolatedLayer!==undefined||
              b.pickUv!==undefined||b.rawLayer||![256,512,4096].includes(b.resolution)||typeof documentId!=='string'||
              !Object.hasOwn(drawings,documentId)||layer?.kind!=='decal'||(!layer.projector&&layer.space!=='uv')||layer.text||
              typeof image!=='string'||layer.image!==image)throw Error('分层预览目标已变化');
            const drawing=drawings[documentId],signal=controller.signal;
            artworkScratch=await makeScratch('chromove-linked-');
            const outputFile=path.join(artworkScratch,'preview.png');
            const composed=await imageExportInput(scoped,{revision:b.revision,documentId,outputSpace:drawing.colorSpace==='linear'?'linear':'srgb'},{scratch:artworkScratch,signal});
            await livePaint(composed,{signal,outputFile});
            signal.throwIfAborted();
            const key=await sha256File(outputFile,{signal});
            input.assets={...input.assets,[key]:outputFile};
            input.paint.assets={...input.paint.assets,[key]:{...input.paint.assets[image],id:key,sha256:key,file:'preview.png',width:drawing.width,height:drawing.height}};
            input.paint.layers=input.paint.layers.map(l=>l.id===layerId?{...l,image:key}:l);
          }
          let cache;
          if(copy){
            const {width,height,b:bytes}=previewPng(b.candidate.data,4096,24*1024*1024);
            artworkScratch=await makeScratch('chromove-candidate-');
            const filename=path.join(artworkScratch,'preview.png');
            await fs.promises.writeFile(filename,bytes,{flag:'wx'});
            const key=crypto.createHash('sha256').update(bytes).digest('hex');
            input.assets={...input.assets,[key]:filename};
            input.paint.assets={...input.paint.assets,[key]:{...input.paint.assets[copy.image],id:key,sha256:key,file:'preview.png',width,height}};
            input.paint.layers=input.paint.layers.map(l=>l.id===copy.id?{...l,image:key}:l);
          }
          const observation=gzip&&b.studio===true&&input?.liveFormat==='pbr8'&&
            !b.artwork&&!copy&&!b.operation&&!b.operations&&!b.pickUv&&!base;
          const options={signal:controller.signal,gzip,onCache:value=>{cache=value;},
            observationProject:observation?id:undefined,bypass:observation&&b.bypass===true};
          const started=process.env.CHROMOVE_PREVIEW_TIMING==='1'?performance.now():undefined;
          let renderStarted;
          // A trusted installed output needs its normal surface registration and
          // must not reuse the legacy quick/visibility-only atlas path.
          const periodicProbe=!textDraft&&!b.operation&&!b.operations&&!b.artwork&&!copy&&!base&&
            !b.inspectMask&&b.isolatedLayer===undefined&&!b.pickUv&&!b.rawLayer&&
            hasPeriodicComposition(scoped);
          let pixels=b.artwork||copy||periodicProbe?null:await tryCoveragePreview(scoped,input,options);
          if(pixels===null){
            if(res.destroyed||controller.signal.aborted)return;
            const prepare=input?.pickUv?prepareModelGeometry:preparePaintGeometry;
            const geometry=await prepare(scoped,{signal:controller.signal});
            if(res.destroyed||controller.signal.aborted)return;
            if(!paintRevisionMatches(doc,version)){res.writeHead(204);res.end();return;}
            const geometryInput={source:geometry.source,surfaceSources:geometry.surfaceSources,
              ...(periodicProbe?await preparePeriodicComposition(scoped,input,geometry.source,resolution,{signal:controller.signal}):{})};
            if(started!==undefined)renderStarted=performance.now();
            pixels=textDraft?await previewImageText(scoped,{revision:b.revision,documentId:b.documentId,resolution,textDraft:b.textDraft},{
              signal:controller.signal,materialInput:next=>({...livePaintInput(next,b),...geometryInput})
            }):await livePaint({...input,...geometryInput},options);
          }
          if(res.destroyed)return;
          if(!paintRevisionMatches(doc,version)){res.writeHead(204,{'Cache-Control':'no-store'});res.end();return;}
          const headers={'Content-Type':'application/octet-stream','Cache-Control':'no-store',
            'X-Paint-Resolution':String(resolution),'X-Paint-Revision':String(b.revision)};
          if(renderStarted!==undefined)headers['Server-Timing']='prepare;dur='+(renderStarted-started).toFixed(2)+
            ', preview;dur='+(performance.now()-renderStarted).toFixed(2);
          if(resolution===4096)headers.Vary='Accept-Encoding';
          if(cache){
            headers['X-Paint-Cache']=cache;
            headers['X-Paint-Frame-Bytes']=String(pixels.readUInt32LE(pixels.length-4));
          }
          if(observation&&b.packedPreview===true){
            // Compare the actual verified compositor bytes. Never trust a
            // client-supplied revision or tag as proof of current content.
            const tag=crypto.createHash('sha256').update(pixels).digest('hex');
            headers['X-Paint-Content']=tag;
            if(!options.bypass&&tag===b.priorContent){
              headers['X-Paint-Reuse']='1';
              res.writeHead(200,headers);res.end();return;
            }
          }
          if(gzip)headers['Content-Encoding']='gzip';
          res.writeHead(200,headers);res.end(pixels);return;
        }finally{
          res.off('close',disconnect);
          if(artworkScratch)await fs.promises.rm(artworkScratch,{recursive:true,force:true});
        }
      }
      if(b.revision!==doc.revision){
        send(res,409,{error:'工程修订已变化',currentRevision:doc.revision,
          ...(operation==='assets'?{code:'revision_conflict',retry:'project.status'}:{})});return;
      }
      flushProject(id);
      if(operation==='library-import'&&Object.hasOwn(b,'ids')){
        if(b.placement!==undefined||b.id!==undefined)throw Object.assign(Error('批量导入图片不能指定图层位置或单项编号'),{status:400});
        send(res,200,personalLibrary.importImages({projectId:id,projectRevision:b.revision,revision:b.libraryRevision,ids:b.ids}));return;
      }
      if(operation==='library-import'){
        const client=new AbortController(),signal=AbortSignal.any([client.signal,meshMapShutdown.signal]);
        res.once('close',()=>{if(!res.writableEnded)client.abort();});
        const imported=await withSlotAssets(doc,b,(_,write)=>personalLibrary.importResource({write,maskTarget:b.maskTarget,projectId:id,projectRevision:b.revision,revision:b.libraryRevision,id:b.id,placement:b.placement},
          (source,preset,finish)=>meshMapQueue.submit(()=>rebindMeshMasks(source,preset,signal,finish),signal)));
        if(!res.destroyed)send(res,200,imported);
        return;
      }
      if(operation==='mesh-bake'||operation==='mesh-mask'){
        const client=new AbortController();
        res.once('close',()=>{if(!res.writableEnded)client.abort();});
        const signal=AbortSignal.any([client.signal,meshMapShutdown.signal]);
        const result=await meshMapQueue.submit(()=>meshMapOperation(doc,b,operation,signal),signal);
        if(!res.destroyed)send(res,200,result);
        return;
      }
      if(operation==='model-glb'&&parts.length===5){
        const client=new AbortController(),disconnect=()=>{if(!res.writableEnded)client.abort();};
        res.once('close',disconnect);
        const signal=AbortSignal.any([client.signal,meshMapShutdown.signal]);
        const folder=await makeScratch('arachne-model-glb-');
        try{
          const target=await meshMapQueue.submit(()=>writeModelGlb(doc,b,folder,signal),signal);
          if(res.destroyed)return;
          const {size}=await fs.promises.stat(target);
          signal.throwIfAborted();
          res.writeHead(200,{'Content-Type':'model/gltf-binary','Content-Length':size,'Cache-Control':'no-store','X-Paint-Revision':String(doc.revision)});
          await pipeline(fs.createReadStream(target),res,{signal});
        }finally{
          res.off('close',disconnect);
          await fs.promises.rm(folder,{recursive:true,force:true});
        }
        return;
      }
      if(operation==='model-prepare'){void preparePaintGeometry(doc).catch(()=>{});send(res,202,await modelGeometryStatus(doc));return;}
      if(operation==='model'){send(res,200,await saveProjectModel(doc,b));return;}
      if(operation==='mesh-edit'&&parts.length===5){
        const result=await editProjectMesh(doc,b);
        if(b.preview&&b.previewEncoding==='binary32'&&result.parts?.[0]?.encoding==='binary32'){
          const chunks=meshChunks(result);
          res.writeHead(200,{'Content-Type':previewType,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
            'Content-Length':chunks.reduce((sum,chunk)=>sum+chunk.byteLength,0)});
          for(const chunk of chunks)res.write(chunk);
          res.end();return;
        }
        notifyCli(req,id,'mesh',b,result);
        send(res,200,result);return;
      }
      if(operation==='artboards'&&parts.length===5){send(res,200,await createBoards(doc,b));return;}
      if(operation==='model-view'&&parts.length===5){send(res,200,await modelViewOperation(doc,b));return;}
      if(operation==='design-layers')send(res,201,await importDesign(doc,b));
      else if(operation==='assets'){
        if(b.openWorkingSpace!==undefined||b.inputFormat)
          send(res,201,b.openWorkingSpace!==undefined?await openDocumentPhoto(doc,b):await importDocumentPhoto(doc,b));
        else assetReply(req,res,url,id,b,await importPaint(doc,b,checkUpload));
      }
      else if(operation==='fonts'&&parts.length===5)send(res,201,await importPaintFont(doc,b));
      else if(operation==='text'){
        const result=await savePaintText(doc,b);
        notifyCli(req,id,'text',b,result,doc.source.material);
        send(res,201,url.searchParams.get('receipt')==='1'
          ?{revision:result.document.revision,layerId:result.layerId}:result);
      }
      else if(operation==='preview'||operation==='draft')send(res,202,submit(id,operation==='draft'?'paint-draft':'paint-preview',b.revision,b.requestId,
        null,null,operation==='preview'?{previewMaterials:b.previewMaterials}:null));
      else if(operation==='save-copy'){
        const {links}=currentLinks(projectDir(id),doc);
        const copy=await savePaintCopy(doc,b);
        attachLinks(projectDir(copy.id),copy,links);
        send(res,201,copy);
      }
      else if(operation==='backup')send(res,202,submit(id,'paint-backup',b.revision,b.requestId));
      else if(operation==='render'){
        const settings=resolvePaintRenderSettings(doc.paint,b);
        send(res,202,submit(id,'paint-render',b.revision,b.requestId,null,null,{settings}));
      }
      else if(operation==='render-batch')send(res,202,{jobs:submitRenderBatch(doc,b)});
      else if(operation==='render-cancel'){
        if(getJob(id,b.jobId).type!=='paint-render')throw Error('只能取消出图任务');
        send(res,200,await cancel(id,b.jobId));
      }
      else if(operation==='render-retry')send(res,202,retryJob(id,b.jobId,b.requestId,null,'paint-render'));
      else if(operation==='cancel')send(res,200,await cancel(id,b.jobId));
      else if(operation==='export-retry'){
        if(req.headers.origin!==local&&req.headers.origin!==`http://localhost:${PORT}`)throw Error('请在工作台重试交付');
        const previous=getJob(id,b.jobId);
        if(!paintExportTypes.includes(previous.type))throw Error('只能重试涂装导出任务');
        if(previous.revision!==doc.revision)throw Object.assign(Error('工程修订已变化，请重新确认当前预览'),{status:409,currentRevision:doc.revision});
        if(await verifyExportPreview(res,doc,previous.paintPreviewId))send(res,202,retryJob(id,previous.id,b.requestId));
      }
      else if(['export','export-textures','export-glb'].includes(operation)){
        if(req.headers.origin!==local&&req.headers.origin!==`http://localhost:${PORT}`)throw Error('请在工作台确认交付');
        if(b.confirmed!==true)throw Error('请确认当前修订');
        if(await verifyExportPreview(res,doc,b.previewId)){
          const type={'export':'paint-export','export-textures':'paint-texture-export','export-glb':'paint-glb-export'}[operation];
          send(res,202,submit(id,type,b.revision,b.requestId,null,null,b));
        }
      }else send(res,404,{error:'制作操作不存在'});
      return;
    }
    if(action==='viewport'){
      if(parts.length===4&&req.method==='GET'){send(res,200,await viewportManifest(doc));return;}
      if(parts.length===4&&req.method==='POST'){await body(req);send(res,202,await startViewport(doc));return;}
      if(parts[4]==='topology'&&doc.workflowType===PAINT){
        if(parts.length===5&&req.method==='GET'){send(res,200,await viewportTopology(doc));return;}
        if(parts.length===5&&req.method==='POST'){await body(req);send(res,202,await viewportTopology(doc,true));return;}
        if(parts.length===6&&parts[5]==='file'&&req.method==='GET'){file(res,await viewportTopologyFile(doc));return;}
      }
      if(parts.length===5&&parts[4]==='base'&&req.method==='GET'){file(res,doc.source.baseImage);return;}
      if(parts.length===6&&parts[4]==='files'&&req.method==='GET'){file(res,await viewportFile(doc,parts[5],url.searchParams.get('key')));return;}
      send(res,404,{error:'三维接口不存在'});return;
    }
    if(action==='jobs'){
      if(parts.length===4&&req.method==='GET'){send(res,200,listJobs(id));return;}
      const jid=parts[4];const j=getJob(id,jid);
      if(parts.length===5&&req.method==='GET'){send(res,200,j);return;}
      if(parts.length===6&&parts[5]==='log'&&req.method==='GET'){send(res,200,readJobLog(id,jid));return;}
      if(j.status==='corrupt'){send(res,422,{error:j.error});return;}
      if(parts.length===6&&parts[5]==='migration'&&req.method==='POST'){
        const {revision,evidenceIds}=await body(req,2048);
        const current=read(id);
        if(j.type!=='paint-backup'||j.status!=='completed'||!j.archiveUrl)throw Error('请先生成工程文件');
        if(j.revision!==revision||current.revision!==revision)throw Object.assign(Error('工程已更改，请重新生成迁移包'),{status:409});
        if(!j.portable)throw Error('此工程依赖本机登记模型，无法独立迁移。请先补齐模型');
        const {links}=currentLinks(projectDir(id),current);
        const dependencies=await portable(current,listJobs(id),evidenceIds);
        if(currentProjectRevision(id)!==revision)throw Object.assign(Error('revision_changed'),{status:409});
        const name=await makeMigration(jobDir(id,jid),links,dependencies);
        send(res,200,{url:'/api/projects/'+id+'/jobs/'+jid+'/files/'+name,count:links.length});return;
      }
      if(parts[5]==='cancel'&&req.method==='POST'){await body(req);send(res,200,await cancel(id,jid));return;}
      if(parts[5]==='snapshot'&&req.method==='GET'){file(res,path.join(jobDir(id,jid),'snapshot.json'));return;}
      if(parts[5]==='files'&&req.method==='GET'){
        const rest=parts.slice(6);if(!rest.length||rest.some(s=>!/^[-\w.]+$/.test(s)))throw Error('产物路径无效');
        file(res,path.join(jobDir(id,jid),...rest));return;
      }
    }
    send(res,404,{error:'接口不存在'});
  }catch(e){
    if(res.destroyed||res.writableEnded)return;
    const detail=e.status===409&&Number.isInteger(e.currentRevision)?{currentRevision:e.currentRevision}:{};
    const status=e.status||((e.code==='ENOENT')?404:400);
    if(req.method==='POST'&&/^\/api\/projects\/[\w-]+\/paint\/assets(?:\?|$)/.test(req.url)){
      if(detail.currentRevision!==undefined)Object.assign(detail,{code:'revision_conflict',retry:'project.status'});
      else if(status===404)Object.assign(detail,{code:'target_not_found',retry:'ai connect --project ID'});
    }
    send(res,status,{error:e.message,...detail});
  }
});

recover();
server.on('error',e=>{
  console.error(e.code==='EADDRINUSE'?'端口被占用，请使用 --port 更换；未终止其他服务':e);
  void shutdown(1);
});
server.listen(PORT,'127.0.0.1',()=>{
  console.log(`Chromove Web 控制台 ${local}\n仅本机 · 数据保存在 ${DATA}`);
  if(process.env.CHROMOVE_SOURCE_HOST==='1'&&process.connected)process.send({chromovePort:PORT});
});
let stopping=false;
async function shutdown(code=0){
  if(stopping)return;
  stopping=true;
  agents.dispose();imageServices.dispose();creative.dispose();
  server.close();meshMapQueue.close();meshMapShutdown.abort();
  await import('./visual-session.mjs').then(m=>m.releaseRenderer()).catch(()=>{code=1});
  stopLivePaint();stopViewport();stopModelGeometry();stopMeshWorker();stopCompute();
  try{flushAllProjects();}
  catch(error){console.error('退出前写入工程恢复草稿失败',error);code=1;}
  await activity.flush().catch(()=>{});
  try{await stop();}
  catch(error){console.error('无法清理工作台后台任务',error);code=1;}
  finally{stopProjectStorage();await releaseProfile();if(!code)await finishDesktopInstall();process.exit(code);}
}
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>void shutdown());
if(process.send){
  process.once('disconnect',()=>void shutdown());
  if(!process.connected)void shutdown();
}
if(process.env.ARACHNE_SERVICE_STDIN==='1'){
  process.stdin.once('end',()=>void shutdown());
  process.stdin.resume();
}
