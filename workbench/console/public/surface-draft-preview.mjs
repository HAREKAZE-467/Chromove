// SPDX-License-Identifier: GPL-3.0-only
// One read-only preview pipeline shared by the currently visible 3D workspaces.
// Shape/mapping come from the saved draft; the existing Rust image compositor
// draws pixels. No preview creates an asset, changes HEAD, or runs a bake.
import {wideCanvas,wideParts} from './wide-design.mjs';
import {mountReverse} from './d41-gesture.mjs';
import {captureMove} from './d32-live-gpu.mjs';
import {forDraft} from './d4-base.mjs';
import {previewDimensions} from './image-document-size.mjs';
import {imageCompositionSpace} from './image-color-spaces.mjs';
import {needsDisplayRGB,writeDisplayRGB} from './image-display-rgb.mjs';
import {embeddedDependencies} from './image-documents.mjs';

function sourceStamp(image,images){
  const key=image.id||Object.keys(images).find(id=>images[id]===image)
  const tiles=wideParts(key)
  if(tiles)return JSON.stringify([image,...tiles.map(t=>{
    const part=images[t.id]
    return part?[part,embeddedDependencies(images,part.layers)]:null
  })])
  return JSON.stringify([image,embeddedDependencies(images,image.layers)]);
}
function sameDraft(a,b){
  return !!b&&a.id===b.id&&a.version===b.version&&a.imageDocumentId===b.imageDocumentId&&
    a.modelSha256===b.modelSha256&&a.uvSha256===b.uvSha256;
}
export function createSurfaceDraftPreview(project){
  const targets=new Set();
  let staged=null,localFrame=null,localTick=0;
  function releaseMove(){localTick=0;localFrame=staged=null;}
  let session=null,request=null,timer=0,refine=0,serial=0,queued=null,frame=null;
  function label(target,text,info){
    target.caption.hidden=!session||!target.visible();
    target.reverse?.sync(!target.caption.hidden&&ready(target)&&!wideParts(session?.draft.imageDocumentId)?session:null);
    if(target.caption.textContent!==text)target.caption.textContent=text;
    target.exit.hidden=target.caption.hidden;
    if(info){target.host.dataset.surfacePreviewRevision=String(info.revision);
      target.host.dataset.surfacePreviewSize=String(info.size);target.host.dataset.surfacePreviewTransient=String(!!info.edit);}
    else{delete target.host.dataset.surfacePreviewRevision;delete target.host.dataset.surfacePreviewSize;delete target.host.dataset.surfacePreviewTransient;}
  }
  function drop(target){
    target.sequence++;target.shown=null;target.view.clearArt();label(target,'');
  }
  function ready(target){return target.visible()&&target.view.identityToken()?.modelSha256===session?.draft.modelSha256;}
  function cancelPending(){
    releaseMove();clearTimeout(timer);clearTimeout(refine);timer=refine=0;queued=null;request?.abort();
  }
  function close(){
    serial++;session=null;frame=null;cancelPending();
    for(const target of targets)drop(target);
  }
  let status='';
  function pending(text){
    status=text;
    for(const target of targets)label(target,text,ready(target)?target.shown:null);
  }
  function draw(target,value){
    if(!ready(target)||!value||target.shown===value)return;
    const current=session,ticket=++target.sequence;
    // Timeout/abort an obsolete GPU replacement just like the HTTP requests.
    const signal={throwIfAborted(){if(ticket!==target.sequence||current!==session||frame!==value||!ready(target))
      throw new DOMException('试贴已替换','AbortError');}};
    void target.view.showArt(current.draft,value.canvas,signal,undefined,value.move,!value.move,current.trim).then(()=>{
      if(ticket!==target.sequence||current!==session||frame!==value)return;
      target.shown=value;target.reverse?.refresh(!!value.edit);
      if(value.wide){label(target,'长幅试贴 · 4K 预览 · 原 UV 保护在回贴时生效',value);return}
      label(target,'仅试贴 · '+(value.move?'GPU 联动 ':value.edit?'编辑中 ':value.size===4096?'原尺寸 ':value.size===1024?'已细化 ':'更新至 ')+
        'R'+value.revision+(current.draft.outputs?.length?' · 透明处仍显示旧回贴':'')+' · 不改原贴图',value);
    },error=>{
      if(ticket!==target.sequence||error.name==='AbortError'||current!==session||value!==frame)return;
      if(value.move){
        // A failed transient texture must not suppress the native preview.
        current.moveFailed=true;frame=null;releaseMove();
        schedule(current.edit?256:512,0);
      }
      label(target,'试贴暂不可显示 · 不改原贴图');
    });
  }
  function schedule(size,delay){
    clearTimeout(timer);
    queued={size,session,serial};
    timer=setTimeout(()=>{timer=0;void pump();},delay);
  }
  function paired(){
    return [...targets].find(t=>t.editor&&ready(t)&&project.imageContext?.documentId===session?.draft.imageDocumentId);
  }
  function refined(source){
    const current=session,t=current&&paired(),r=source?.request;
    if(!t||!r||wideParts(current.draft.imageDocumentId)||current.edit||r.id!==current.id||r.documentId!==current.draft.imageDocumentId||
        r.revision!==project.origin()?.revision||r.size!==4096||r.operation||r.inspectMask||source.window||r.window||
        (forDraft(project.document.paint,current.draft)&&!current.trim))return false;
    if(current.saved?.frame.size===4096&&current.saved.frame.revision===r.revision)return true;
    const [width,height]=previewDimensions(current.image,4096);
    if(source.pixels?.length!==width*height*4)return false;
    const space=imageCompositionSpace(current.image)??'srgb';
    const pixels=new Uint8Array(width*height*4);
    if(needsDisplayRGB(space,false,'srgb'))writeDisplayRGB(new Uint8ClampedArray(pixels.buffer),source.pixels,space,false,'srgb');
    else pixels.set(source.pixels);
    serial++;cancelPending();
    const metadata={frameTag:source.frameTag,deltaSource:source.deltaSource,displaySpace:space};
    frame={canvas:{width,height,pixels,precise:true,...metadata},revision:r.revision,size:4096,edit:null};
    current.saved={frame,image:current.image};
    for(const target of targets)draw(target,frame);
    return true;
  }
  async function pump(){
    if(request||!queued||timer||!session||![...targets].some(ready))return;
    const job=queued;queued=null;
    if(job.session!==session||job.serial!==serial)return;
    const at=project.origin(),{draft,edit,image}=session;
    if(!at||at.id!==session.id)return close();
    const work=request=new AbortController(),signal=work.signal;
    const still=()=>!signal.aborted&&job.session===session&&job.serial===serial&&
      project.origin()?.id===at.id;
    try{
      if(wideParts(draft.imageDocumentId)){
        const canvas=await wideCanvas(draft.imageDocumentId,at,4096,signal,true)
        if(!still())return
        if(at.revision!==project.origin()?.revision){schedule(512,100);return}
        frame={canvas,revision:at.revision,size:4096,wide:true}
        for(const target of targets)draw(target,frame)
        return
      }
      const aux=forDraft(project.document.paint,draft);
      if(aux&&session.trim?.color!==aux.color){
        const reply=await fetch('/api/projects/'+encodeURIComponent(at.id)+'/surface-design/preview-base',{
          method:'POST',headers:{'Content-Type':'application/json'},signal,
          body:JSON.stringify({revision:at.revision,designId:draft.id,baseVersion:draft.version})});
        if(!still())return;
        if(!reply.ok)throw Error('小件范围已变化');
        const {faces,mask,info}=await reply.json();
        let ink=null;
        if(mask){ink=new Image();ink.src='data:image/png;base64,'+mask;await ink.decode();}
        if(!still())return;
        session.trim={faces,color:info.color,ink};
      }
      if(!aux)session.trim=null;
      if(!edit&&refined(paired()?.editor()?.surfaceFrame?.()))return;
      const opts=Array.isArray(edit)?{operations:edit}:edit?{operation:edit}:{};
      const response=await fetch('/api/projects/'+encodeURIComponent(at.id)+'/paint/image-live',{
        method:'POST',headers:{'Content-Type':'application/json','X-Chromove-Surface-Preview':'1'},signal,
        body:JSON.stringify({revision:at.revision,documentId:draft.imageDocumentId,
          resolution:job.size,documentView:true,...opts})
      });
      if(!still())return;
      if(response.status===204){
        if(project.origin()?.revision!==at.revision)schedule(job.size,100);
        else pending('等待当前图像修订 · 不改原贴图');
        return;
      }
      if(!response.ok||response.headers.get('X-Paint-Revision')!==String(at.revision)||
          response.headers.get('X-Paint-Resolution')!==String(job.size))throw Error('预览尺寸或修订无效');
      const [width,height]=previewDimensions(image,job.size);
      const bytes=new Uint8ClampedArray(await response.arrayBuffer());
      if(!still())return;
      if(bytes.length!==width*height*4)throw Error('预览数据尺寸无效');
      if(job.size===4096&&!edit){
        refined({pixels:bytes,frameTag:response.headers.get('X-Chromove-Frame'),request:{id:at.id,revision:at.revision,documentId:draft.imageDocumentId,size:4096}});
        return;
      }
      const canvas=document.createElement('canvas');
      canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d'),color=imageCompositionSpace(image)??'srgb';
      if(needsDisplayRGB(color,false,'srgb')){
        const dest=ctx.createImageData(width,height);
        writeDisplayRGB(dest.data,bytes,color,false,'srgb');ctx.putImageData(dest,0,0);
      }else ctx.putImageData(new ImageData(bytes,width,height),0,0);
      frame={canvas,revision:at.revision,size:job.size,edit};
      if(!edit&&job.size===1024&&at.revision===project.origin()?.revision)
        session.saved={frame,image:session.image};
      for(const target of targets)draw(target,frame);
      clearTimeout(refine);
      if(!edit&&job.size===512)refine=setTimeout(()=>{if(still())schedule(1024,0);},500);
      else if(!edit&&job.size===1024&&paired())refine=setTimeout(()=>{if(still()&&paired())schedule(4096,0);},950);
    }catch(error){if(still())pending('试贴暂不可用 · 退出后可重试 · 未改原贴图');}
    finally{if(request===work){request=null;if(queued&&!timer)void pump();}}
  }
  function start(draft,origin){
    const doc=project.document,images=doc?.paint.imageDocuments,image=images?.[draft.imageDocumentId];
    if(!image||doc.id!==origin.id||doc.revision!==origin.revision||
        !sameDraft(draft,doc.paint.surfaceDesigns?.find(row=>row.id===draft.id)))throw Error('原稿已变化，请重开');
    close();
    session={id:doc.id,draft,image,stamp:sourceStamp(image,images),edit:null};
    pending('正在试贴 · 不改原贴图');schedule(512,0);
  }
  function move(state,operation,canvas,regions){
    if(!session||session.moveFailed||!operation||session.id!==state.id||session.draft.imageDocumentId!==state.documentId||
       project.origin()?.revision!==state.revision||![...targets].some(ready))return;
    try{
      const snap=captureMove(localFrame,canvas,regions);
      if(!snap)return;
      staged={operation,snap};
      // Only a matching draft in this input turn can consume these pixels.
      const turn=staged;queueMicrotask(()=>{if(staged===turn)staged=null;});
    }catch{staged=null;localFrame=null;}
  }
  function edit(op){
    if(!session)return;
    const ops=Array.isArray(op)?op:op?[op]:[];
    if(ops.length&&(ops.length>32||ops.some(row=>row?.op!=='image'||row.documentId!==session.draft.imageDocumentId)))return;
    if(!ops.length&&!session.edit)return;
    if(ops.length&&JSON.stringify(op).length>384*1024)return;
    session.edit=ops.length?op:null;
    if(!session.edit)session.moveFailed=false;
    serial++;clearTimeout(refine);
    if(staged&&staged.operation===op&&session.edit){
      localFrame=staged.snap;staged=null;clearTimeout(timer);timer=0;queued=null;
      if(request&&!request.signal.aborted)request.abort();
      // The gesture already arrived on the animation frame. Submit uniforms
      // in the same turn so that the renderer can use its next frame.
      if(!localTick){
        const token=localTick={};
        queueMicrotask(()=>{
        if(localTick!==token)return;
        localTick=0;
        if(!session||!localFrame)return;
        frame={canvas:localFrame.base,revision:project.origin().revision,edit:session.edit,size:1024,move:localFrame};
        for(const t of targets)draw(t,frame);
        });
      }
      return;
    }
    releaseMove();
    // Dropping a temporary overlay on the same saved document needs no
    // recomposition. A project event invalidates the saved preview below.
    const saved=session.saved,at=project.origin();
    if(!session.edit&&saved&&at?.id===session.id&&at.revision===saved.frame.revision&&
       project.document?.paint.imageDocuments?.[session.draft.imageDocumentId]===saved.image&&
       session.stamp===sourceStamp(saved.image,project.document.paint.imageDocuments)){
      cancelPending();frame=saved.frame;
      for(const t of targets)draw(t,frame);
      return;
    }
    // Coalesce pointer edits; a single bounded Rust request, no 4K work.
    if(!timer)schedule(session.edit?256:512,110);
    else queued={size:session.edit?256:512,session,serial};
  }
  project.subscribe(event=>{
    if(event.kind!=='project'||!session)return;
    const doc=project.document,draft=doc?.paint.surfaceDesigns?.find(row=>row.id===session.draft.id);
    const images=doc?.paint.imageDocuments,image=images?.[session.draft.imageDocumentId];
    if(doc?.id!==session.id||!sameDraft(session.draft,draft)||!image)return close();
    session.saved=null;
    const stamp=sourceStamp(image,images);
    if(stamp===session.stamp&&!session.edit)return;
    const changed=image!==session.image||stamp!==session.stamp;
    session.image=image;session.stamp=stamp;session.edit=null;session.moveFailed=false;
    serial++;frame=null;cancelPending();
    // Keep the previous GPU buffer until a complete replacement is available.
    for(const target of targets){target.sequence++;if(!ready(target))drop(target);}
    pending('正在更新试贴 · 不改原贴图');schedule(changed?1024:512,110);
  });
  function attach(target,signal){
    if(target.editor)target.reverse=mountReverse({...target,project,session:()=>session,signal});
    target.sequence=0;targets.add(target);label(target,'');
    const changed=()=>{
      if(!session)return;
      if(!ready(target)){drop(target);return;}
      const root=target.view.identityToken()?.root;
      if(root!==target.root){target.root=root;target.shown=null;}
      if(frame){draw(target,frame);return;}
      label(target,status);
      if(!timer&&!request)schedule(512,0);
    };
    signal.addEventListener('abort',()=>{
      targets.delete(target);drop(target);
      if(![...targets].some(ready))cancelPending();
    },{once:true});
    changed();return changed;
  }
  return {start,close,attach,edit,move,refined,activeFor:(id,documentId)=>session?.id===id&&session.draft.imageDocumentId===documentId};
}