// SPDX-License-Identifier: GPL-3.0-only
import {createStudio} from './chromove-studio-renderer.mjs';
import {prepareBrushPicking} from './surface-pick.mjs';
import {activePaintChannels} from './paint-channels.mjs';
import {livePaintTextureSpaces} from './viewport-materials.mjs';
import {heading,measure,frameScene,probe,range,check,viewSets} from './visual-capture-camera.mjs';
import {frameReply,pbrBands} from './visual-capture-stream.mjs';
import {channels} from './texture-output.mjs';
import {previewDimensions} from './image-document-size.mjs';
import {needsDisplayRGB,writeDisplayRGB} from './image-display-rgb.mjs';
import {imageCompositionSpace} from './image-color-spaces.mjs';
import {surfaceGuideSvg} from './surface-design-guide.mjs';
import {liveChannelFormat,rasterLiveChannel} from './uv-selection-geometry.mjs';
export {viewSets};

import {sizes,textureSampling} from './visual-sampling.mjs';
const surface=(width,height=width)=>{
  const c=document.createElement('canvas');c.width=width;c.height=height;return c;
};
const release=c=>{if(c)c.width=c.height=1;};
function region(crop=[0,0,1,1]){
  check(Array.isArray(crop)&&crop.length===4&&crop.every(n=>Number.isFinite(n)&&n>=0&&n<=1));
  const [x,y,w,h]=crop;
  check(w>=1/4096&&h>=1/4096&&x+w<=1.00000001&&y+h<=1.00000001);
  return crop;
}

function rig(value={}){
  const l=typeof value==='string'?{rig:value}:value;
  const {rig='soft',light=rig==='edge'?78:42,intensity=2.5,exposure=1.05}=l;
  check(['soft','edge','daylight'].includes(rig));
  return {rig,light:range(light,-360,360),intensity:range(intensity,0,30),exposure:range(exposure,.05,8)};
}

async function encode(c,signal,binary){
  signal.throwIfAborted();
  const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));
  check(blob?.size,'visual_png_failed');
  signal.throwIfAborted();
  if(binary)return blob;
  const url=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return url.slice(url.indexOf(',')+1);
}

function limitedList(values,maxBytes=4096){
  const entries=[];
  for(const name of values){
    if(entries.length>=256||(maxBytes-=JSON.stringify(name).length*3+1)<0)break;
    entries.push(name);
  }
  return entries;
}
function frameCanvas(source,transparent){
  // Check the transparent subject pass, prior to backdrop composition.
  // A fully uniform yet visible material is valid.
  const sample=surface(Math.min(192,source.width),Math.min(192,source.height));
  const ctx=sample.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(source,0,0,sample.width,sample.height);
  const alpha=ctx.getImageData(0,0,sample.width,sample.height).data;
  release(sample);
  check(alpha.some((v,i)=>i%4===3&&v>0),'visual_empty_frame');
  if(transparent)return source;
  const c=surface(source.width,source.height),g=c.getContext('2d');
  g.fillStyle='#242830';g.fillRect(0,0,c.width,c.height);g.drawImage(source,0,0);
  return c;
}

async function imageFrame(doc,{documentId,layerId,size},signal){
  const image=doc.paint.imageDocuments?.[documentId];
  check(image?.layers&&(!layerId||image.layers.some(l=>l.id===layerId)),'visual_unknown_layer');
  const desired=Math.min(size,Math.max(image.width,image.height));
  const resolution=[512,1024,4096].find(n=>Math.max(...previewDimensions(image,n))>=desired)??4096;
  const response=await frameReply(doc,'image-live',{documentId,isolatedImageLayer:layerId,
    resolution,documentView:true},signal);
  const [width,height]=previewDimensions(image,resolution);
  const pixels=new Uint8ClampedArray(await response.arrayBuffer());
  check(pixels.byteLength===width*height*4,'visual_incomplete_frame');
  if(needsDisplayRGB(imageCompositionSpace(image),false,'srgb'))writeDisplayRGB(pixels,pixels,imageCompositionSpace(image));
  const c=surface(width,height);
  c.getContext('2d').putImageData(new ImageData(pixels,width,height),0,0);
  return c;
}

async function documentGuide(doc,documentId,canvas,signal){
  const draft=doc.paint.surfaceDesigns?.find(item=>item.imageDocumentId===documentId);
  const getGuide=async()=>{
    const r=await fetch('/api/projects/'+encodeURIComponent(doc.id)+'/paint/uv-layout',{signal,cache:'no-store'});
    check(r.ok,'visual_uv_unavailable');
    return r.blob();
  };
  const blob=draft?new Blob([surfaceGuideSvg(draft).replace('<svg ','<svg width="'+canvas.width+'" height="'+canvas.height+'" ')],{type:'image/svg+xml'}):await getGuide();
  const image=new Image(),url=URL.createObjectURL(blob);
  try{
    image.src=url;await image.decode();
    signal.throwIfAborted();
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
  }finally{URL.revokeObjectURL(url);}
}

// Retain a single band and one row on either side for the existing WASM
// outline filter. Adjacent bands must not create horizontal seams.
function guideBands(size,ctx){
  const rowBytes=size*15,n=65536*15,window=new Uint8Array(n+2*rowBytes);
  const [offset,components,fill,ink]=liveChannelFormat(null);
  const tile=surface(size,65536/size),g=tile.getContext('2d'),image=g.createImageData(size,tile.height);
  function flush(row,more){
    const start=row?size:0;
    const block=window.subarray(row?0:rowBytes,more?window.length:n+rowBytes);
    rasterLiveChannel(image.data,block,15,start,65536,offset,components,fill,ink?size:0,ink);
    g.putImageData(image,0,0);ctx.drawImage(tile,0,row);
  }
  return (pixels,row,height)=>{
    if(row){
      window.set(pixels.subarray(0,rowBytes),rowBytes+n);
      flush(row-height,true);
      window.copyWithin(0,n,n+rowBytes);
    }
    window.set(pixels,rowBytes);
    if(row+height===size){flush(row,false);release(tile);}
  };
}
async function textureFrame(doc,{textureSet,channel,layerId,size,uvGuide},signal){
  const stack=textureSet===doc.source.material?doc.paint:doc.paint.textureSets?.[textureSet];
  check(stack?.layers&&(!layerId||stack.layers.some(l=>l.id===layerId)),'visual_unknown_layer');
  check(Object.hasOwn(channels,channel),'visual_unknown_channel');
  const [,offset,count]=channels[channel],c=surface(size),ctx=c.getContext('2d');
  const image=ctx.createImageData(size,65536/size),guide=uvGuide?guideBands(size,ctx):null;
  try{
    await pbrBands(doc,{textureSet,isolatedLayer:layerId,resolution:size,uvGuide,studio:!layerId},signal,(band,row,height)=>{
      for(let at=0,k=0;k<band.length;k+=15){
        const p=k+offset;
        image.data[at++]=band[p];
        image.data[at++]=band[count===3?p+1:p];
        image.data[at++]=band[count===3?p+2:p];
        image.data[at++]=channel==='color'?band[k+13]:255;
      }
      ctx.putImageData(image,0,row);guide?.(band,row,height);
    });
    return c;
  }catch(e){release(c);throw e;}
}

async function flatFrame(doc,options,signal,emit){
  const {kind,documentId,layerId,textureSet=doc.source.material,channel='color',size,uvGuide=false}=options;
  check(kind!=='layer'||typeof layerId==='string'&&layerId.length>0,'visual_unknown_layer');
  const crop=region(options.crop);
  const sourceSize=options.textureSize??(options.crop?4096:size);
  if(sourceSize===8192)throw Error('visual_texture_unsupported');
  check(sizes.includes(sourceSize));
  const src=documentId?await imageFrame(doc,{documentId,layerId,size:sourceSize},signal):
    await textureFrame(doc,{textureSet,channel,layerId,size:sourceSize,uvGuide},signal);
  const [x,y,w,h]=crop,sw=src.width*w,sh=src.height*h,ratio=Math.min(1,size/Math.max(sw,sh));
  const dst=surface(Math.max(1,Math.round(sw*ratio)),Math.max(1,Math.round(sh*ratio)));
  try{
    if(uvGuide&&documentId)await documentGuide(doc,documentId,src,signal);
    const ctx=dst.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(src,src.width*x,src.height*y,sw,sh,0,0,dst.width,dst.height);
    await emit(dst,{view:kind,channel,uvGuide,textureSet:documentId?null:textureSet,documentId,layerId,crop,
      modelSha256:doc.source.files?.[doc.source.reviewSource]??null,sourceWidth:src.width,sourceHeight:src.height});
  }finally{release(src);release(dst);}
}

async function viewportFrame(doc,viewport,size,signal,emit){
  check(viewport?.observationFrame,'visual_viewport_unavailable');
  const until=performance.now()+6000;
  for(;;){
    signal.throwIfAborted();
    const frame=viewport.observationFrame();
    if(frame){
      const {canvas,camera,lighting,modelSha256,textureSize}=frame;
      check(doc.id===frame.project&&doc.revision===frame.revision,'visual_revision_changed');
      const f=Math.min(1,size/Math.max(canvas.width,canvas.height));
      const dst=surface(Math.max(1,Math.round(canvas.width*f)),Math.max(1,Math.round(canvas.height*f)));
      try{
        dst.getContext('2d').drawImage(canvas,0,0,dst.width,dst.height);
        await emit(dst,{view:'viewport',camera,lighting,modelSha256,textureSize,
          sourceWidth:canvas.width,sourceHeight:canvas.height});
      }finally{release(dst);}
      return;
    }
    check(performance.now()<until,'visual_viewport_unavailable');
    await new Promise(resolve=>setTimeout(resolve,60));
  }
}
async function run(doc,options,{signal=new AbortController().signal,read,viewport,onFrame,binary,skin,reuse,timing,warnings}){
  const {kind='model',size=1024,vehicle='generic'}=options;
  check(sizes.includes(size)&&Object.hasOwn(viewSets,vehicle));
  check(['model','uv','canvas','channel','layer','viewport','studio'].includes(kind));
  const {id:project,revision}=doc,results=[];
  const verify=async()=>{
    signal.throwIfAborted();
    const r=await fetch('/api/projects/'+encodeURIComponent(project)+'?fields=revision',{cache:'no-store',signal});
    const head=r.ok?await r.json():null,live=read?read():doc;
    check(head?.revision===revision&&live?.id===project&&live?.revision===revision,'visual_revision_changed');
  };
  async function emit(c,detail){
    const meta={project,revision,kind,time:new Date().toISOString(),width:c.width,height:c.height,...detail};
    const start=performance.now();
    const png=await encode(c,signal,binary&&onFrame);
    if(timing)timing.encode+=performance.now()-start;
    await verify();
    if(onFrame){await onFrame({png,meta});results.push(meta);}
    else results.push({png,meta});
  }
  await verify();
  if(kind==='studio'){
    const frame=document.getElementById('photo-workspace')?.visualFrame?.();
    check(frame&&frame.project===project&&frame.revision===revision,'visual_studio_not_ready');
    const {canvas,version,...details}=frame;
    const [x,y,w,h]=region(options.crop),sw=w*canvas.width,sh=h*canvas.height;
    const k=Math.min(1,size/Math.max(sw,sh)),out=surface(Math.max(1,Math.round(sw*k)),Math.max(1,Math.round(sh*k)));
    try{
      out.getContext('2d').drawImage(canvas,x*canvas.width,y*canvas.height,sw,sh,0,0,out.width,out.height);
      await emit(out,{...details,crop:[x,y,w,h],sourceWidth:canvas.width,sourceHeight:canvas.height});
    }finally{release(out)}
    return results;
  }
  if(kind==='viewport'){
    await viewportFrame(doc,viewport,size,signal,emit);
    return results;
  }
  if(kind!=='model'){
    await flatFrame(doc,{...options,kind,size},signal,emit);
    return results;
  }
  const views=options.views??[options.view??'player'];
  check(Array.isArray(views)&&views.length&&views.length<=24);
  check(onFrame||views.length*size*size<=32*1024*1024,'visual_stream_required');
  const current=viewport?.observationCamera?.();
  if(current)check(current.project===project&&current.revision===revision,'visual_revision_changed');
  // Bound the resident CPU copies of the textures. The drawing buffer and
  // original design never change size. Report the actual sampling tier.
  const maps=[doc.paint,...Object.values(doc.paint.textureSets??{})].reduce((count,stack)=>
    count+Object.keys(livePaintTextureSpaces(activePaintChannels(stack))).length,0);
  // The DDS readback path has its own binding and byte checks. Never resample it.
  if(skin)check(skin.textureBytes<=512*1024*1024,'visual_texture_budget');
  const tier=textureSampling(options.textureSize===undefined?size:options.textureSize,
    skin?true:options.exactTexture,skin?0:maps);
  const {textureSize}=tier;
  // One renderer, pose rig and material set in the service-owned page.
  // Interactive tabs and readback from disk always use independent studios.
  const start=performance.now();
  const cache=reuse&&!skin&&reuse.input?reuse:null;
  const sceneKey=cache&&cache.input+'/'+textureSize;
  if(cache&&(cache.key!==sceneKey||options.bypass)){
    cache.studio?.dispose();cache.studio=null;
  }
  const studio=cache?.studio??await createStudio(doc,{finish:'paint',size:textureSize,observe:true,skin,timing,reuse:cache,bypass:options.bypass},signal);
  if(timing){
    timing.scene=Math.round(performance.now()-start);
    timing.sceneHit=!!cache?.studio;
  }
  if(cache){cache.studio=studio;cache.key=sceneKey}
  let alive=true;
  try{
    if(options.points?.length||views.some(v=>v?.points?.length))
      prepareBrushPicking(studio.model,()=>alive&&!signal.aborted);
    const {modelSha256}=studio;
    const axes=heading(doc,modelSha256,current,options);
    let scene,lastPose;
    for(const [index,item] of views.entries()){
      signal.throwIfAborted();
      const config=typeof item==='string'?{view:item}:item;
      const settings={...options,...config,vehicle,size,...axes};
      const {view=config.name??'custom',poses=[],subject,points=[],transparent=false}=settings;
      const crop=region(settings.crop),lighting=rig(settings.lighting);
      const key=JSON.stringify(poses);
      if(lastPose!==key){
        studio.rig.apply(poses);
        scene=measure(studio.model);lastPose=key;
      }
      let camera,record,src,output;
      const begin=performance.now();
      try{
        const frame=frameScene(scene,{...settings,view,crop},current);
        ({camera,record}=frame);
        try{src=studio.render(camera,lighting,frame.width,frame.height)}
        catch(e){if(e.message?.startsWith('visual_')||signal.aborted)throw e;throw Error('visual_render_failed')}
        output=frameCanvas(src,transparent);
      }catch(e){
        if(!warnings||!['visual_empty_frame','visual_edge_on','visual_subject_outside'].includes(e.message))throw e;
        const alternatives=['front-left','front-right','player'].filter(v=>v!==view);
        warnings.push({index,view:config.name??view,reason:e.message,alternatives});
        continue;
      }finally{if(timing)timing.render+=performance.now()-begin}
      try{
        const sampling=skin?{textureMaps:skin.report.rows.map(({slot,role,w,h})=>({slot,role,w,h}))}:tier;
        await emit(output,{viewIndex:index,modelSha256,vehicle,...axes,view:config.name??view,subject,poses,crop,transparent,...sampling,
          lighting,camera:record,points:await probe(scene,camera,points,doc,signal),
          bounds:[scene.world.min.toArray(),scene.world.max.toArray()],
          subjects:limitedList(scene.subjects.keys()),subjectCount:scene.subjects.size,
          poseChoices:limitedList(studio.rig.choices.keys()),poseCount:studio.rig.choices.size});
      }finally{if(output!==src)release(output);}
    }
  }catch(e){
    if(cache)cache.studio=null;
    throw e;
  }finally{alive=false;if(!cache?.studio)studio.dispose();}
  return results;
}

// Serialize WebGL leases. Identical requests from one caller share only the
// in-flight work. Completed frames never become a cache hit on later revisions.
let tail=Promise.resolve();
const pending=new Map();
export function captureVisual(doc,options={},context={}){
  const key=JSON.stringify([doc.id,doc.revision,options]);
  const prior=pending.get(key);
  if(prior&&['signal','viewport','read','onFrame','binary','skin'].every(k=>prior.context[k]===context[k]))return prior.job;
  const job=tail.then(()=>run(doc,options,context));
  const clean=()=>{if(pending.get(key)?.job===job)pending.delete(key);};
  tail=job.then(clean,clean);pending.set(key,{job,context});
  return job;
}
