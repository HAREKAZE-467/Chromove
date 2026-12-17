// SPDX-License-Identifier: GPL-3.0-only
import {pathLayout} from './uv-selection-geometry.mjs';
// Sample a cubic path by cumulative distance rather than by control-point index.
export function surfacePattern(path,image,count,scale,rotate=true){
  const a=path?.anchors;
  if(!a||a.length<2||!Number.isInteger(count)||count<2||count>48||!(scale>=.01&&scale<=1))
    throw Error('请选择有效路径，数量 2–48，尺寸 1–100%');
  return pathLayout({kind:'array',path,count}).map(([x,y,angle],i)=>({
    op:'add',kind:'decal',patch:{name:'图案 · '+(i+1),space:'uv',image,x,y,scale,rotation:rotate?angle:0}
  }));
}

// Reflow the existing editable text layer. Its font, tracking, content and
// immutable text bitmap remain owned by the normal typography editor.
export function textPathOperation(documentId,layer,asset,path,{start=0,end=100,offset=0,mirror=false}={}){
  if(!layer?.text||layer.locked||!asset)throw Error('请选择可编辑的文字层');
  if(layer.warp?.pins?.length)throw Error('请先解锁文字的变形控制点');
  const patch=pathLayout({kind:'text',path,size:[asset.width,asset.height],
    range:[start/100,end/100],offset,mirror});
  return {op:'image',action:'updateLayer',documentId,layerId:layer.id,patch};
}
export function finishOps(layer,finish,amount,slot){
  if(!layer||layer.kind==='group'||!Number.isFinite(amount)||amount<0||amount>1)throw Error('请选择图层并输入 0–1 的强度');
  const options={gold:{metallic:1,roughness:.24},gloss:{roughness:.08},relief:{height:.8},roughness:{roughness:amount},height:{height:amount}};
  if(!Object.hasOwn(options,finish))throw Error('未知效果');
  const changes=options[finish];
  if(Object.keys(changes).some(key=>layer.maps?.[key]||layer.documentMaps?.[key])||layer.materialId)
    throw Error('该通道由贴图或材质驱动，请先编辑来源');
  const op={op:'update',id:layer.id,patch:{channels:{...layer.channels,...Object.fromEntries(Object.keys(changes).map(k=>[k,true]))},
    values:{...layer.values,...changes}}};
  return [slot?{op:'textureSet',name:slot,edit:op}:op];
}
export function styleOps(layer,asset,documentId,options){
  if(layer.kind!=='decal'||layer.text||!asset||Math.max(asset.width,asset.height)>4096)throw Error('请选择不超过 4K 的图片贴花');
  const base={op:'image',documentId},name=layer.name.slice(0,60),{width,height}=asset;
  const styles={};
  if(options.outline)styles.outline={enabled:true,color:options.color,width:options.width,position:'outside'};
  if(options.overlay)styles.overlay={enabled:true,color:options.color};
  if(options.gradient)styles.gradient={enabled:true,start:options.color,end:options.end,angle:options.angle};
  const shape={x:.5,y:.5,scale:Math.max(width,height)/4096};
  const ops=[{...base,action:'create',patch:{width,height,name:name+' · 效果'}},
    {...base,action:'addLayer',layerId:crypto.randomUUID(),kind:'image',patch:{asset:layer.image,name,...shape,styles}}];
  if(options.pattern)ops.push({...base,action:'addLayer',layerId:crypto.randomUUID(),kind:'image',
    patch:{name:'图案叠加',asset:options.pattern,clipped:true,opacity:options.opacity,...shape}});
  return ops;
}
