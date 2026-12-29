// SPDX-License-Identifier: GPL-3.0-only
import {inflateSync} from 'node:zlib';
import {randomUUID} from 'node:crypto';
import {imageDocumentOperation} from './public/image-documents.mjs';
import {requireAction as check,target} from './cli-edits.mjs';
import {imageClipboardInput,imageDocumentInput} from './paint.mjs';
import {livePaint} from './paint-live.mjs';
import {documentFrame} from './public/image-document-size.mjs';
import {validSelectionGeometry,uvBounds,combineUVSelections} from './public/uv-selection-geometry.mjs';
import {currentProjectRevision} from './store.mjs';

const stateKey=Symbol('studio');
// A single private clipboard per live project session. No system clipboard, disk files or shared IDs.
const clips=new Set();
function remember(link,clip){
  if(link.clip){clearTimeout(link.clip.timer);clips.delete(link.clip)}
  link.clip=clip;clips.add(clip);
  clip.timer=setTimeout(()=>{clips.delete(clip);if(link.clip===clip)delete link.clip},10*60*1000).unref();
}
const pair=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const unit=p=>pair(p)&&p.every(v=>v>=0&&v<=1);
export async function studioAction(name,a,ctx){
  const {doc,revision,sessionState:link,signal}=ctx;
  const op=name.slice(7);
  if(op==='mesh'){
    check(doc.source.format==='glb'&&!doc.source.preservedSurface&&!doc.paint.designSystem?.layerLocks?.length&&
      !doc.paint.gameTemplate&&!doc.paint.protectedRegions?.length&&!doc.paint.designSystem?.surfaceRanges?.length&&
      !doc.paint.surfaceDesigns?.length&&![doc.paint,...Object.values(doc.paint.textureSets??{})].some(t=>t.layers?.some(l=>l.locked))&&
      !Object.values(doc.paint.sceneCollections?.transformLocks??{}).some(Boolean),'protected_model',423);
    const response=await ctx.call('/ui/run',{action:'studio',revision,options:{operation:'plan',plan:a}});
    check(response.passed&&response.revision===revision,response.error??'viewport_changed',409);
    const {modelSha256,binding,steps}=response.plan;
    const all=[...doc.modeling?.steps??[],...steps];
    const modeling={version:all.some(s=>s.type==='vertexPositions')?2:1,modelSha256,binding,steps:all};
    const result=await ctx.call('/paint/model',{revision,modeling});
    check(result.revision===revision+1,'check_model_revision',409);
    return {revision:result.revision,steps:steps.length};
  }
  if(op==='viewport'){
    check(a.operation!=='plan','unknown_viewport_operation');
    const result=await ctx.call('/ui/run',{action:'studio',revision,options:a});
    check(result.passed&&result.revision===revision,result.error??'viewport_changed',409);
    return result;
  }
  const state=link?(link[stateKey]??={}):{};
  if(link)link.disposeStudio=()=>{
    state.closed=true;
    if(state.clip){clearTimeout(state.clip.timer);clips.delete(state.clip);delete state.clip}
  };
  if(['select','selection','copy','cut','paste'].includes(op))check(link,'session_required');
  if(op==='asset'){
    check(typeof a.asset==='string'&&Object.hasOwn(doc.paint.assets??{},a.asset),'missing_asset');
    const {width:w,height:h}=doc.paint.assets[a.asset];
    const {scale=[1,1],rect=[0,0,1,1]}=a;
    check(pair(scale)&&scale.every(x=>Math.abs(x)>=.05&&Math.abs(x)<=8)&&w<=4096&&h<=4096,'asset_scale');
    check(Array.isArray(rect)&&rect.length===4&&unit(rect.slice(0,2))&&unit(rect.slice(2))&&rect[2]>rect[0]&&rect[3]>rect[1],'asset_rect');
    const paint={assets:doc.paint.assets},documentId=randomUUID(),layerId=randomUUID();
    const add=fields=>imageDocumentOperation(paint,{op:'image',documentId,...fields});
    add({action:'create',patch:{name:'Asset',width:w,height:h,colorSpace:'srgb'}});
    add({action:'addLayer',layerId,kind:'image',patch:{asset:a.asset,scale:Math.max(w,h)/4096,stretch:scale,x:.5,y:.5}});
    const [l,t,d,e]=documentFrame(paint.imageDocuments[documentId]);
    const region=rect.map((n,i)=>i%2?(t+n*e)/4096:(l+n*d)/4096);
    if(rect.join(',')!=='0,0,1,1')add({action:'createMask',layerId,rect:region,reveal:true});
    const input=imageClipboardInput({...doc,paint},{revision,documentId,merged:true,rect:[l/4096,t/4096,(l+d)/4096,(t+e)/4096]});
    const png=Buffer.from(await livePaint(input,{signal}));
    check(png.length>24&&png.readUInt32BE(0)===0x89504e47,'asset_not_ready');
    const result=await ctx.call('/paint/assets',{revision,name:a.name??'Asset.png',data:png.toString('base64')});
    return {asset:result.asset,revision:result.document.revision};
  }
  if(op==='uv'){
    if(a.polygon!==undefined)check(Array.isArray(a.polygon)&&a.polygon.length>=3&&a.polygon.length<=2048&&a.polygon.every(unit),'invalid_uv_polygon');
    const {operation='select',combine='replace',offset=[0,0],angle=0,scale=[1,1],copy=false}=a;
    const {id,slot}=target(a,ctx);
    let shape=state.uv?.slot===slot?state.uv.shape:null;
    if(operation==='select'){
      check(link,'session_required');
      check(['replace','add','subtract','intersect','invert','clear'].includes(combine),'uv_combine');
      if(combine==='clear')shape=null;
      else if(combine==='invert')shape=shape?combineUVSelections({rect:[0,0,1,1]},shape,'subtract'):{rect:[0,0,1,1]};
      else{
        const region=a.polygon?{polygon:a.polygon,rect:uvBounds(a.polygon)}:{rect:a.rect};
        check(validSelectionGeometry(region,region.rect,true),'invalid_uv_region');
        shape=combineUVSelections(shape,region,combine);
      }
      state.uv={shape,slot};
      return {selection:shape?.rect??null};
    }
    check(shape&&['transform','clear'].includes(operation),'uv_selection_required');
    check(pair(offset)&&pair(scale)&&Number.isFinite(angle)&&typeof copy==='boolean','uv_transform');
    const edit=operation==='clear'?{op:'clearUV',id,...shape}:
      {op:'transformUV',id,transform:{...shape,scale,offset,copy,angle,interpolation:'linear'}};
    return ctx.work({revision,requestId:ctx.requestId,operations:[slot===doc.source.material?edit:{op:'textureSet',name:slot,edit}]});
  }
  const documentId=a.documentId??state.documentId;
  const image=Object.hasOwn(doc.paint.imageDocuments??{},documentId)&&doc.paint.imageDocuments[documentId];
  check(image,'canvas_required',422,{missing:['documentId']});
  const layerId=a.layerId??(state.documentId===documentId?state.layerId:undefined);
  if(layerId!=null)check(image.layers.some(l=>l.id===layerId),'canvas_layer_missing',409);
  const [left,top,w,h]=documentFrame(image);
  const point=xy=>{
    check(unit(xy),'normalized_canvas_point');
    return [(left+xy[0]*w)/4096,(top+xy[1]*h)/4096];
  };
  const rect=([x,y,r,b])=>[...point([x,y]),...point([r,b])];
  const full={rect:rect([0,0,1,1])};
  const frame=JSON.stringify(documentFrame(image));
  const old=state.documentId===documentId&&state.frame===frame?state.shape:null;
  const status=()=>({documentId,layerId,selection:state.documentId===documentId&&state.frame===frame&&state.shape?{rect:state.shape.rect,grid:4096}:null,
    clipboard:state.clip?{width:state.clip.width,height:state.clip.height}:null});
  if(op==='selection')return status();
  let shape;
  if(a.polygon!==undefined){
    check(!a.rect&&Array.isArray(a.polygon)&&a.polygon.length>=3&&a.polygon.length<=2048,'canvas_polygon');
    const polygon=a.polygon.map(point);
    shape={polygon,rect:uvBounds(polygon)};
  }else if(a.rect!==undefined){
    check(Array.isArray(a.rect)&&a.rect.length===4,'canvas_rect');
    shape={rect:rect(a.rect)};
  }
  if(shape)check(validSelectionGeometry(shape,shape.rect,true),'canvas_selection');
  if(op==='select'){
    const mode=a.combine??'replace';
    if(mode==='clear')shape=null;
    else if(mode==='invert')shape=old?combineUVSelections(full,old,'subtract'):full;
    else{
      check(['replace','add','subtract','intersect'].includes(mode),'canvas_combine');
      check(shape||mode==='replace','canvas_region_required');
      shape=combineUVSelections(old,shape??full,mode);
    }
    Object.assign(state,{shape,documentId,layerId,frame});
    return status();
  }
  const commit=operation=>ctx.work({revision,requestId:ctx.requestId,operations:[{op:'image',documentId,...operation}]});
  if(op==='crop'||op==='resize'){
    check(!image.layers.some(l=>l.locked),'canvas_locked',423);
    const {width,height,left,top}=a;
    const r=await commit({action:op==='crop'?'cropCanvas':'resizeImage',patch:op==='crop'?{width,height,left,top}:{width,height}});
    if(state.documentId===documentId)delete state.shape;
    return r;
  }
  if(op==='sample'){
    const [x,y]=point(a.point).map(v=>Math.min(4095,Math.floor(v*4096)));
    const x0=Math.min(x,3840),y0=Math.min(y,3840);
    if(a.merged===false)check(layerId,'canvas_layer_required');
    const input=imageDocumentInput(doc,{revision,documentId,window:[x0,y0,256],windowOnly:true,
      ...(a.merged===false?{isolatedImageLayer:layerId}:{})});
    const pixels=await livePaint(input,{signal});
    let rgba;
    if(pixels[0]===87&&pixels.length===256*256*4+1){
      const index=1+4*((y-y0)*256+x-x0);
      rgba=Array.from(pixels.subarray(index,index+4));
    }else{
      // Some mask composites are unavailable on the window path. Ask the original compositor for one pixel.
      const rect=[x,y,x+1,y+1].map(v=>v/4096);
      const pixel=imageClipboardInput(doc,{revision,documentId,rect,...(a.merged===false?{layerId}:{merged:true})});
      const png=Buffer.from(await livePaint(pixel,{signal}));
      check(png.length>32&&png.readUInt32BE(0)===0x89504e47&&png.readUInt32BE(16)===1&&png.readUInt32BE(20)===1&&png[24]===8&&png[25]===6,'sample_not_ready',409);
      const data=[];
      for(let i=8;i+12<=png.length;){
        const n=png.readUInt32BE(i);
        if(png.toString('ascii',i+4,i+8)==='IDAT')data.push(png.subarray(i+8,i+8+n));
        i+=n+12;
      }
      // All PNG predictors are zero for the first pixel.
      rgba=Array.from(inflateSync(Buffer.concat(data),{maxOutputLength:5}).subarray(1));
      check(rgba.length===4,'sample_not_ready',409);
    }
    check(currentProjectRevision(doc.id)===revision,'revision_conflict',409);
    return {rgba,grid:[x,y]};
  }
  if(op==='paste'){
    const clip=state.clip;check(clip,'empty_clipboard',409);
    const [x,y]=a.center?point(a.center):clip.center,id=randomUUID();
    const r=await ctx.call('/paint/assets',{revision,name:a.name??'Clipboard.png',data:clip.bytes.toString('base64'),
      imageLayer:{documentId,layerId:id,x,y,scale:Math.max(clip.width,clip.height)/4096}});
    return {revision:r.document.revision,asset:r.asset.id,layerId:id};
  }
  if(op!=='copy'||!a.merged)check(layerId,'canvas_layer_required',422,{missing:['layerId']});
  shape??=old;check(shape,'canvas_region_required',422,{missing:['rect or polygon or studio.select']});
  if(op==='copy'||op==='cut'){
    const cut=op==='cut',merged=!!a.merged;
    const input=imageClipboardInput(doc,{revision,documentId,...(!merged?{layerId}:{}),...shape,merged,cut});
    const bytes=Buffer.from(await livePaint(input,{signal}));
    check(bytes.length>24&&bytes.readUInt32BE(0)===0x89504e47,'clipboard_png');
    check(bytes.length<=24*1024*1024&&Array.from(clips).reduce((s,c)=>s+(c===state.clip?0:c.bytes.length),bytes.length)<=96*1024*1024,'clipboard_budget',413);
    check(ctx.allowed()&&currentProjectRevision(doc.id)===revision,'revision_conflict',409);
    const [l,t,r,b]=shape.rect;
    const clip={bytes,width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),center:[(l+r)/2,(t+b)/2]};
    clips.add(clip);
    let result;
    try{result=cut?await commit({action:'cutPixels',layerId,...shape}):{}}
    catch(error){clips.delete(clip);throw error}
    if(state.closed)clips.delete(clip);else remember(state,clip);
    return {...result,clipboard:{width:clip.width,height:clip.height}};
  }
  if(op==='clear')return commit({action:'clear',layerId,...shape});
  if(op==='mask')return commit({action:'createMask',layerId,...shape,reveal:a.reveal??true});
  if(op==='transform'){
    const {offset=[0,0],scale=[1,1],angle=0,copy=false}=a;
    check(pair(offset)&&pair(scale)&&Number.isFinite(angle)&&typeof copy==='boolean','canvas_transform');
    return commit({action:'transform',layerId,transform:{...shape,scale,angle,copy,interpolation:'linear',offset:[offset[0]*w/4096,offset[1]*h/4096]}});
  }
  throw Error('unknown_studio_action');
}
