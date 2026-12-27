// SPDX-License-Identifier: GPL-3.0-only
import {randomUUID} from 'node:crypto';
import {formats,templates,layout,boardSize} from './public/chromove-board-layout.mjs';
import {imageLayerDefaults,imageDocumentOperation,imageDocumentLimit} from './public/image-documents.mjs';
const slot=(obj,id)=>typeof id==='string'&&Object.hasOwn(obj,id);
const label=(s,n)=>typeof s==='string'&&s.trim()&&s.length<=n&&!/[\x00-\x1f]/.test(s);
export function boardPlan(paint,options){
  const {source,second,template,formats:sizes,fit,alignment,independent,transparent,title,subtitle,background,accent}=options;
  const docs=paint.imageDocuments??{};
  if(!slot(docs,source)||!slot(docs,second))throw Error('请先选择存在的画布或摄影棚源稿');
  if(!slot(templates,template)||!Array.isArray(sizes)||!sizes.length||sizes.length>(options.resolution==='custom'?1:3)||
    sizes.some(x=>!slot(formats,x))||new Set(sizes).size!==sizes.length||
    !['contain','cover'].includes(fit)||!['left','center'].includes(alignment)||
    typeof independent!=='boolean'||typeof transparent!=='boolean'||
    !label(title,48)||!label(subtitle,96)||![background,accent].every(x=>typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x)))
    throw Error('请检查版式、配色、标题与说明');
  if(options.artwork&&(template!=='poster'||transparent||fit!=='contain'||typeof options.artwork!=='string'||
    !options.artwork.length||options.artwork.length>32*1024*1024||
    !paint.modelViews?.some(view=>view.documentId===source&&view.settings?.transparent)))
    throw Error('氛围背景需要摄影棚透明主图、完整置入和作品海报版式');
  const copies=new Map();
  function reserve(id){
    if(copies.has(id))return;
    copies.set(id,randomUUID());
    for(const l of docs[id].layers)if(l.embedded)reserve(l.embedded.documentId);
  }
  if(independent){
    reserve(source);
    if(['product','compare'].includes(template))reserve(second);
  }
  if(Object.keys(docs).length+copies.size+sizes.length>imageDocumentLimit)
    throw Error('画布数量将超过 '+imageDocumentLimit+'，请减少版式或使用关联源稿');
  const boards=sizes.map(format=>{
    const [tag,width,height]=boardSize(options,format),id=randomUUID();
    const items=layout(options,format);
    const name=title.slice(0,32)+' · '+tag;
    const captions={title,subtitle,folio:templates[template]+'     /     '+width+' × '+height};
    return {id,name,width,height,items,captions};
  });
  function apply(p,assets,scene){
    for(const [from,to] of copies){
      const copy=structuredClone(p.imageDocuments[from]);
      copy.name=copy.name.slice(0,38)+' · 独立';
      for(const l of copy.layers)if(l.embedded)l.embedded.documentId=copies.get(l.embedded.documentId);
      p.imageDocuments[to]=copy;
    }
    let selected;
    for(const {id,name,width:w,height:h,items,captions} of boards){
      const run=(action,data)=>imageDocumentOperation(p,{op:'image',action,documentId:id,...data});
      run('create',{patch:{name,width:w,height:h,colorSpace:p.workingColorSpace||'srgb'}});
      const layers=p.imageDocuments[id].layers;
      for(const item of items){
        const {name,x,y,width,height,fill,key,index,mode,clip}=item,layerId=randomUUID();
        const point={x:.5+(x-.5)*w/4096,y:.5+(y-.5)*h/4096};
        const W=Math.round(width*w),H=Math.round(height*h);
        if(item.art){
          if(!scene?.id||!p.assets[scene.id])throw Error('缺少氛围图片');
          const scale=Math.max(w/scene.width,h/scene.height)*Math.max(scene.width,scene.height)/4096;
          run('addLayer',{kind:'image',layerId,patch:{name,...point,scale,asset:scene.id}});
        }else if(fill){
          run('addLayer',{kind:'shape',layerId,patch:{name,...point,scale:Math.max(W,H)/4096,...(item.opacity?{opacity:item.opacity}:{}),
            shape:{kind:'rectangle',width:W,height:H,fill,stroke:null,strokeWidth:0,cornerRadius:0}}});
        }else if(key){
          const {entry,style}=assets.get(captions[key]+'|'+item.color+'|'+key);
          const ratio=Math.min(H/entry.height,item.maxWidth*w/entry.width);
          if(item.left)point.x+=entry.width*ratio/8192;
          run('addLayer',{kind:'image',layerId,patch:{name,...point,scale:Math.max(.01,Math.max(entry.width,entry.height)*ratio/4096),asset:entry.id}});
          layers.at(-1).text=structuredClone(style);
        }else{
          const from=index?second:source,documentId=copies.get(from)??from;
          const {width:sw,height:sh}=docs[from];
          const zoom=mode==='contain'?Math.min(W/sw,H/sh):Math.max(W/sw,H/sh)*(mode==='detail'?1.65:mode.startsWith('sample')?2:1);
          if(mode.startsWith('sample'))point.x+=(1-Number(mode.at(-1)))*(sw*zoom-W)*.38/4096;
          layers.push({...imageLayerDefaults,id:layerId,name,kind:'image',...point,scale:Math.max(sw,sh)*zoom/4096,
            stretch:[1,1],rotation:0,...(options.artwork?{locked:true,name:'实拍主体'}:{}),embedded:{documentId,width:sw,height:sh},...(clip?{clipped:true}:{})});
          selected??={documentId:id,layerId};
        }
      }
    }
    return selected;
  }
  return {boards,apply};
}