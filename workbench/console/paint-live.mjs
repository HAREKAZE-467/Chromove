import path from 'node:path';
import {tileComposer} from './d322-tiles.mjs';
import {promisify} from 'node:util';
import {inflate} from 'node:zlib';
import {spawn} from 'node:child_process';
import {ROOT,DATA} from './store.mjs';
import {textureDisk} from './texture-disk-cache.mjs';
import {livePaintDetail,stopLivePaintDetails} from './paint-live-detail.mjs';
import {createDetailCache} from './paint-detail-cache.mjs';
import {createPaintLiveQueue,paintAbortError} from './paint-live-queue.mjs';
import {previewReplyLimit,readPreviewReplies} from './paint-live-reply.mjs';
import {paintToolsExecutable} from './paint-tools.mjs';
import {livePreviewRoute} from './project-transaction.mjs';

const expandWindow=promisify(inflate);
import {cacheLocation} from './work-storage.mjs';
const disk=textureDisk(...cacheLocation(DATA));
const detailCache=createDetailCache({disk});
const imageFrames=createDetailCache({maxBytes:64*1024*1024,maxFrames:1});
let expireFrame;
function clearFrames(){clearTimeout(expireFrame);imageFrames.clear();}
export async function textureCacheStats(clear=false){
  if(clear){tiles.clearHistory();clearFrames();detailCache.clear();await disk.clear();}
  return detailCache.stats();
}

function startPreviewWorker(executable,args,handlers){
  const consume=readPreviewReplies((id,kind,bytes)=>{
    if(kind===1){
      const message=bytes.toString('utf8');
      const missing=message.startsWith('ENOENT\0');
      const error=Error((missing?message.slice(7):message)||'实时合成失败');
      if(missing)error.code='ENOENT';
      handlers.result(id,null,error);
    }else handlers.result(id,{bytes,deflated:kind===2},null);
  },{matchRequests:true});
  const child=spawn(executable,args,{
    cwd:ROOT,stdio:['pipe','pipe','inherit'],windowsHide:true,env:{...process.env,OPENBLAS_NUM_THREADS:'1'}
  });
  child.stdout.on('data',chunk=>{
    try{consume(chunk);}
    catch(error){handlers.fail(error);}
  });
  child.on('error',handlers.fail);
  child.stdin.on('error',handlers.fail);
  child.on('close',()=>{consume.close();handlers.fail(Error('实时处理进程已退出'));});
  return {request(id,config){consume.expect(id);child.stdin.write(JSON.stringify({id,checkedConfig:config})+'\n');},
    stop(){consume.close();child.kill();}};
}
const hdQueue=createPaintLiveQueue(handlers=>
  startPreviewWorker(path.join(import.meta.dirname,'chromove-hd-preview.exe'),[],handlers),{limit:3,timeout:30000});
const fastQueue=createPaintLiveQueue(handlers=>
  startPreviewWorker(paintToolsExecutable(),['material-preview-worker'],handlers));
// Canvas hit tests are user input. Keep thumbnail and brush preview bursts
// from dropping a click when the preview queue is full.
const layoutQueue=createPaintLiveQueue(handlers=>
  startPreviewWorker(paintToolsExecutable(),['image-preview-worker'],handlers));
const uvPickQueue=createPaintLiveQueue(handlers=>
  startPreviewWorker(paintToolsExecutable(),['uv-pick'],handlers));
const startInputWorker=handlers=>startPreviewWorker(paintToolsExecutable(),['live-input-worker'],handlers);
const uvGuideQueue=createPaintLiveQueue(startInputWorker);
const detailInputsQueue=createPaintLiveQueue(startInputWorker,{timeout:120000});
const selectionPreviewQueue=createPaintLiveQueue(handlers=>
  startPreviewWorker(paintToolsExecutable(),['image-preview-worker'],handlers));
const drawingPreviewQueue=createPaintLiveQueue(handlers=>
  startPreviewWorker(paintToolsExecutable(),['image-preview-worker'],handlers));
const previewBytes=({bytes,deflated})=>
  deflated?expandWindow(bytes,{maxOutputLength:previewReplyLimit}):bytes;

const tiles=tileComposer(()=>createPaintLiveQueue(handlers=>
  startPreviewWorker(paintToolsExecutable(),['image-preview-worker'],handlers),{limit:1,timeout:15000}),previewBytes,livePaintDetail,disk);

export function liveUvGuide({cacheRun,material,uvSha256,files},options={}){
  return uvGuideQueue.submit({source:{files},uvGuide:{cacheRun,material,uvSha256}},options)
    .then(({bytes})=>bytes);
}

// A checked GLB preview can sample the original triangles directly. The
// compositor alone decides whether the stack needs a mesh or projection.
export async function tryCoveragePreview(doc,input,options){
  // The primary 4K surface also supplies guides and picking. Secondary
  // texture sets can produce their own detail frames without that cache.
  if(!input||input.pickUv||(input.liveResolution===4096&&!doc.textureSetName)||
      doc.source.format!=='glb'||doc.source.preservedSurface||doc.modeling||
      doc.paint.surfaceBindings||input.paint.uvTransfers?.length||input.paint.imageDocuments)return null;
  try{
    return await livePaint({...input,directCoverage:true},options);
  }catch(error){
    if(error.message==='ARACHNE_NEED_SURFACE')return null;
    throw error;
  }
}

export function livePaint(config,options={}){
  if(options.signal?.aborted)return Promise.reject(paintAbortError());
  const route=livePreviewRoute(config);
  if(route==='pick'){
    const {source:{cacheRun,material,uvSha256,files},bindingFingerprint,pickUv:uv}=config;
    return uvPickQueue.submit({source:{cacheRun,material,uvSha256,files,bindingFingerprint},uv},options)
      .then(({bytes})=>bytes);
  }
  if(config.embeddedAssets)config={...config,assets:{...config.embeddedAssets,...config.assets}};
  if(route==='selection')return selectionPreviewQueue.submit({
    command:'image-selection-preview',input:{...config.selectionPreview,assets:config.assets}
  },options).then(({bytes})=>bytes);
  if(route==='edge')return selectionPreviewQueue.submit({command:'image-preview',input:config},options).then(({bytes})=>bytes);
  if(route==='detail'){
    const files=config.imageDocumentId?undefined:config.source?.files,assets=config.assets;
    const hasInputs=Object.keys(files??{}).length||Object.keys(assets??{}).length;
    const verifyInputs=hasInputs?signal=>detailInputsQueue.submit({source:{files},assets},{signal}):undefined;
    const detailOptions={...options,verifyInputs};
    if(options.gzip&&config.liveFormat==='pbr8'&&config.liveResolution===4096&&!config.imageDocumentId&&!options.bypass)
      return detailCache.read(config,detailOptions,livePaintDetail);
    if(options.savedFrame&&options.outputChunks&&config.imageDocumentId&&config.liveResolution===4096){
      clearTimeout(expireFrame);expireFrame=setTimeout(clearFrames,30000).unref();
      return imageFrames.read(config,detailOptions,tiles.render);
    }
    return livePaintDetail(config,detailOptions);
  }
  if(route==='material'&&(config.liveResolution===1024||config.liveResolution===2048)&&config.liveFormat==='pbr8')
    return hdQueue.submit(config,options).then(previewBytes);
  if(route==='material')return fastQueue.submit(config,options).then(previewBytes);
  const command=route==='tiles'||route==='layout-tiles'?'image-move-tiles':'image-preview';
  const queue=route==='layout'||route==='layout-tiles'?layoutQueue:drawingPreviewQueue;
  return queue.submit({command,input:config},options).then(previewBytes);
}

export function stopLivePaint(){
  tiles.clearHistory();tiles.stop();clearFrames();detailCache.clear();
  stopLivePaintDetails();
  hdQueue.stop();
  fastQueue.stop();
  layoutQueue.stop();
  uvGuideQueue.stop();
  detailInputsQueue.stop();
  uvPickQueue.stop();
  selectionPreviewQueue.stop();
  drawingPreviewQueue.stop();
}