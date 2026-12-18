import {uiChannel,replayActive} from './ui-channel.mjs';
import {makeMigration,openMigration} from './project-migration.mjs';
import {currentLinks,updateLinks,attachLinks} from './artwork-links.mjs';
import {projectBrief} from './project-brief.mjs';
import {createUsage} from './automation-usage.mjs';
import {createCredentials} from './automation-credentials.mjs';
import {creativeService} from './creative-service.mjs';
import {assetReferences,designIndex} from './design-objects.mjs';
import {copyCandidateLayer} from './paint.mjs';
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
import {stopCompute} from './native-compute.mjs';
import {editProjectMesh,stopMeshWorker,checkImport,inspectReplacement} from './mesh-edit.mjs';
import {activityJournal} from './chromove-activity.mjs';
import {cliActivity} from './cli-activity.mjs';
import {imageReferences} from './library-references.mjs';
import {createPersonalLibrary} from './personal-library-store.mjs';
import {APP_VERSION,PACKAGE_VERSION} from './public/app-version.mjs';
import {modelUploadLimit,planFileUpload} from './public/uv-selection-geometry.mjs';
import {stageMultipartUpload,stageRawUpload} from './file-upload.mjs';
import {saveProjectModel,preparePaintGeometry,prepareModelGeometry,modelGeometryStatus,modelGeometryLog,stopModelGeometry} from './project-model.mjs';
import {inspectPaint,runPaintCommands,previewDrawing,withSlotAssets,textureSetDocument,tileBasePreview,placeSourceMark,PAINT,createPaint,initializeTemplate,savePaintCopy,rebindMeshMasks,createBoards,modelViewOperation,designTheme,importDesign,importPaint,importBinaryPaint,openDocumentPhoto,importDocumentPhoto,importPaintMaps,meshMapOperation,livePaintInput,savePaintText,previewImageText,importPaintFont,paintFontFile,restorePaint,imageDocumentInput,imageMoveTilesInput,imageEdgeViewInput,imageClipboardInput,imageExportInput,imageLayoutProbeInput,bakeImageLayers,captureImageCloneSource,sampleImageSelection,checkPaintPreview,validateProjectPaint,writeModelGlb,measurePanels} from './paint.mjs';
import {livePaint,liveUvGuide,stopLivePaint,tryCoveragePreview,textureCacheStats} from './paint-live.mjs';
import {assetPreview} from './asset-preview.mjs';
import {resolvePaintRenderSettings} from './render-options.mjs';
import {renderSceneObjects,textureSetInventory} from './render-scene-objects.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {desktop as desktopFolder,scratch as makeScratch} from './work-storage.mjs';
import {pipeline} from 'node:stream/promises';
import crypto from 'node:crypto';
import {sha256File} from './file-fingerprint.mjs';
import {StringDecoder} from 'node:string_decoder';
const deferredPaintReplies=new Set(['image-export','image-clipboard']);
import {ROOT,DATA,list,read,readPreviewProject,readProjectBytes,readProjectSnapshot,currentProjectHead,currentProjectRevision,commit,travel,upgradeProjectImageColors,readProjectCheckpoint,saveProjectCheckpoint,projectHistory,projectDir,projectFileVersion,flushProject,flushAllProjects} from './store.mjs';
import {setBaseUrl,getJob,listJobs,snapshotWithJobs,hasPendingJobs,submit,submitRenderBatch,retryJob,cancel,jobDir,mime,recover,stop,paintExportTypes,readJobLog} from './jobs.mjs';
import {spawn as spawnMaterialCommand} from 'node:child_process';
import {paintToolsExecutable as materialTool,checkWorkbenchRuntime} from './paint-tools.mjs';
import {workspaceRoot} from './workspace-paths.mjs';
import {nativeDemoProjectId} from './demo-source.mjs';
import {viewportManifest,startViewport,viewportFile,viewportTopology,viewportTopologyFile,stopViewport} from './viewport.mjs';
import {callProjectStorage,projectSnapshot,stopProjectStorage} from "./project-transaction.mjs";
import {acquireServiceProfile} from './service-owner.mjs';
import {exportChannel} from './texture-export.mjs';
import {historySnapshotUsage} from './store.mjs';

const meshMapQueue=createGeometryQueue(),meshMapShutdown=new AbortController();
let cliMaterialQueue=Promise.resolve();
const pendingMaterialWrites=new Map();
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
const personalLibrary=createPersonalLibrary({root:path.join(DATA,'personal-library'),readProject:read,projectFolder:projectDir,commitProject:commit,validatePaint:validateProjectPaint});
const portArg=process.argv.indexOf('--port');const PORT=portArg<0?8766:Number(process.argv[portArg+1]);
if(!Number.isInteger(PORT)||PORT<1024||PORT>65535)throw Error('端口无效');
const local=`http://127.0.0.1:${PORT}`;setBaseUrl(local);
const releaseProfile=await acquireServiceProfile(DATA,local,()=>{
  console.error('数据目录锁意外退出，停止工作台');
  void shutdown(1);
});
process.once('exit',releaseProfile);
const send=(res,status,data,headers={})=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});res.end(JSON.stringify(data));};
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
    const restored=await restorePaint(pack?.file??archive,scratch);
    if(!pack)return restored;
    const migration=attachLinks(projectDir(restored.id),restored,pack.links);
    return {...restored,migration};
  }finally{
    try{if(scratch)await fs.promises.rm(scratch,{recursive:true,force:true});}
    finally{importingPaintArchive=false;}
  }
}
let importingFiles=false;
const maxModel=modelUploadLimit();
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
const server=http.createServer(async(req,res)=>{
  try{
    if(![`127.0.0.1:${PORT}`,`localhost:${PORT}`].includes(req.headers.host)){send(res,403,{error:'仅限本地访问'});return;}
    if(req.headers.origin&&![local,`http://localhost:${PORT}`].includes(req.headers.origin)){send(res,403,{error:'拒绝跨来源访问'});return;}
    const url=new URL(req.url,local);
    const incoming=/^\/api\/projects\/([\w-]{1,100})\/(paint|part-edit)(?:\/([^/]+))?/.exec(url.pathname);
    const controlled=['chromove-assistant','arachne-cli'].includes(req.headers['x-arachne-client']);
    if(req.method==='POST'&&incoming&&controlled&&
      !['preview','live','material-preview','image-export'].includes(incoming[3])&&journal.held(incoming[1])){
      send(res,409,{code:'conflict',error:'人工接管中，外部写入已暂停'});return;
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
    const canvasModel=url.pathname.match(/^\/api\/projects\/([\w-]{1,100})\/paint\/canvas-model$/);
    if(req.method==='POST'&&canvasModel){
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
      const options=planFileUpload({operation:'options',format:modelFormat,contentType:req.headers['content-type'],
        name:params.get('name'),material:params.get('material'),textures:params.get('textures'),upAxis:params.get('up')});
      const workingColorSpace=params.get('workingColorSpace')??undefined;
      const template=params.get('projectTemplate');
      if(template!==null&&!['texture','product'].includes(template))throw Error('请选择纹理绘制或产品渲染');
      const initialize=template?doc=>initializeTemplate(doc,template):undefined;
      const project=modelFormat==='glb'
        ?await receiveGlb(req,(input,scratch)=>{
          const {name,material,preserveTextures}=options;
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
    const pngUpload=req.method==='POST'&&req.headers['content-type']==='image/png'&&
      /^\/api\/projects\/([\w-]{1,100})\/paint\/assets$/.exec(url.pathname);
    if(pngUpload){
      const id=pngUpload[1],options=JSON.parse(url.searchParams.get('options')??'{}');
      if(!Number.isSafeInteger(options?.revision))throw Error('请提供工程修订号');
      if(!currentProjectHead(id).paint)throw Error('请选择涂装工程');
      const result=await withFileImport(req,24*1024*1024,'PNG 文件不能超过 24 MiB',
        (stage,chunks)=>importBinaryPaint(id,options,stage,chunks),projectDir(id));
      notifyCli(req,id,'asset',options,result,result.document.source.material);
      send(res,201,url.searchParams.get('receipt')==='1'
        ?{revision:result.document.revision,asset:result.asset}:result);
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
    if(['POST','PUT','PATCH','DELETE'].includes(req.method)&&!String(req.headers['content-type']).startsWith('application/json')){send(res,415,{error:'写操作需要JSON'});return;}
    const parts=url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    if(parts.some(p=>p==='..'||p==='.'||p.includes('/')||p.includes('\\')||p.includes('\0')))throw Error('路径无效');
    if(parts[0]!=='api'){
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
    if(parts[1]==='health'){send(res,200,{ok:true,version:APP_VERSION,packageVersion:PACKAGE_VERSION,nativeRuntime,product:'Arachne',localOnly:true,...(process.env.ARACHNE_BUILD_ID?{buildId:process.env.ARACHNE_BUILD_ID}:{})});return;}
    if(url.pathname==='/api/automation/capabilities'&&req.method==='GET'){
      res.setHeader('Cache-Control','no-store');
      send(res,200,{imageModels:imageFixtureEnabled});return;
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
      if(typeof input?.data!=='string'||path.toNamespacedPath(input.data)!==path.toNamespacedPath(fs.realpathSync(DATA))||input.version!==APP_VERSION||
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
      const listener={project:id,res};cliListeners.add(listener);
      res.on('close',()=>cliListeners.delete(listener));
      const last=lastCliEdit.get(id),seen=Number(req.headers['last-event-id']??url.searchParams.get('since'));
      if(last&&last.revision>seen)res.write(last.event);
      return;
    }
    if(req.method==='GET'&&action==='paint'&&parts.length===4){sendPaintSnapshot(req,res,id,url);return;}
    // A POST may wait for its body while another request edits this project.
    // Read the revision once the body is available.
    const paintWrite=action==='paint'&&req.method==='POST';
    const paintInput=paintWrite?await body(req,operation==='model-view'?130*1024*1024:operation==='artboards'?34*1024*1024:['design-layers','theme'].includes(operation)?112*1024*1024:operation==='assets'?64*1024*1024+65536:undefined):undefined;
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
        const pixels=textDraft?await previewImageText(doc,b,{signal}):
          await livePaint(input,{signal,outputChunks:input.liveResolution===4096&&!input.imageWindow});
        if(res.destroyed)return;
        if(!paintRevisionMatches(doc,version)){res.writeHead(204,{'Cache-Control':'no-store'});res.end();return;}
        const extent=input?.imageWindow;
        const window=extent&&pixels.length===extent[2]*(extent[3]??extent[2])*4+1&&pixels[0]===87?extent:null;
        const {chunks}=pixels;
        res.writeHead(200,{'Content-Type':input?.imageHueSample?'application/json':'application/octet-stream','Cache-Control':'no-store',
          'X-Paint-Resolution':String(input?.liveResolution??b.resolution),'X-Paint-Revision':String(b.revision),
          ...(input?.imageBrushTile?{'X-Paint-Brush-Tile':'1'}:{}),
          ...((input?.imageBrushTile||input?.imageMoveTiles)&&pixels.length?{'Content-Encoding':'gzip'}:{}),
          ...(window?{'X-Paint-Window':window.join(',')}:{}),...(chunks?{'Content-Length':pixels.length}:{})});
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
          const options={signal:controller.signal,gzip,onCache:value=>{cache=value;}};
          const started=process.env.CHROMOVE_PREVIEW_TIMING==='1'?performance.now():undefined;
          let renderStarted;
          let pixels=b.artwork||copy?null:await tryCoveragePreview(scoped,input,options);
          if(pixels===null){
            if(res.destroyed||controller.signal.aborted)return;
            const prepare=input?.pickUv?prepareModelGeometry:preparePaintGeometry;
            const geometry=await prepare(scoped,{signal:controller.signal});
            if(res.destroyed||controller.signal.aborted)return;
            if(!paintRevisionMatches(doc,version)){res.writeHead(204);res.end();return;}
            const geometryInput={source:geometry.source,surfaceSources:geometry.surfaceSources};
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
          if(gzip)headers['Content-Encoding']='gzip';
          res.writeHead(200,headers);res.end(pixels);return;
        }finally{
          res.off('close',disconnect);
          if(artworkScratch)await fs.promises.rm(artworkScratch,{recursive:true,force:true});
        }
      }
      if(b.revision!==doc.revision){send(res,409,{error:'工程修订已变化',currentRevision:doc.revision});return;}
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
      else if(operation==='assets')send(res,201,b.openWorkingSpace!==undefined?await openDocumentPhoto(doc,b):b.inputFormat?await importDocumentPhoto(doc,b):await importPaint(doc,b));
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
        const {revision}=await body(req,512);
        const current=read(id);
        if(j.type!=='paint-backup'||j.status!=='completed'||!j.archiveUrl)throw Error('请先生成工程文件');
        if(j.revision!==revision||current.revision!==revision)throw Object.assign(Error('工程已更改，请重新生成迁移包'),{status:409});
        if(!j.portable)throw Error('此工程依赖本机登记模型，无法独立迁移。请先补齐模型');
        const {links}=currentLinks(projectDir(id),current);
        const name=await makeMigration(jobDir(id,jid),links);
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
    send(res,e.status||((e.code==='ENOENT')?404:400),{error:e.message,...detail});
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
  stopLivePaint();stopViewport();stopModelGeometry();stopMeshWorker();stopCompute();
  try{flushAllProjects();}
  catch(error){console.error('退出前写入工程恢复草稿失败',error);code=1;}
  try{await stop();}
  catch(error){console.error('无法清理工作台后台任务',error);code=1;}
  finally{stopProjectStorage();await releaseProfile();process.exit(code);}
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
