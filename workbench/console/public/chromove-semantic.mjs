// SPDX-License-Identifier: GPL-3.0-only
import {raster,audit} from './chromove-design-pixels.mjs';

export function layerNames(input){
  const names=input.split(/[，,、\n]/u).map(s=>s.trim()).filter(Boolean);
  if(!names.length||names.length>15||names.some(n=>n.length>48)||new Set(names).size!==names.length||names.includes('补全底图'))
    throw Error('请填写 1 至 15 个不同的前景名称，每个最多 48 字');
  return ['补全底图',...names];
}
export function layerInstruction(names,index,notes){
  const all=names.slice(1).join('、');
  return ['以附图中整幅成稿为唯一图像来源。保持画布比例、原点、留白、主体比例与精确位置，不放大、不居中、不加标题或边框。',
    '前景由底至顶为 '+all+'。',
    index===0?'只输出底图。移除上述全部前景和残影，根据相邻图案及线条方向重绘所有被遮挡区域，保持底纹自然连续。':
      '只输出「'+names[index]+'」的独立 RGBA 图层。重绘缺失细节与被其他前景遮挡的部分，保留轮廓、发丝和抗锯齿。其他内容全部透明，必须有真实 Alpha，禁止纯色或棋盘格假透明。',
    '输出一张同画幅 PNG。'+(notes?'设计补充要求为 '+notes:'')].join('\n');
}
export function buildRow(anchor,image,name,index,allowed){
  if(allowed&&allowed.length!==anchor.width*anchor.height)throw Error('保护范围与画布不匹配');
  if(image.width!==anchor.width||image.height!==anchor.height)throw Error('返回尺寸未对齐');
  const mask=new Uint8Array(anchor.width*anchor.height);
  let any=false,empty=false;
  for(let i=0;i<mask.length;i++){
    const k=i*4+3,alpha=image.data[k];
    if(!alpha)empty=true;
    if(allowed&&!allowed[i]){
      if(index){image.data[k]=0;continue;}
      image.data.set(anchor.data.subarray(k-3,k+1),k-3);
    }
    // An invisible pixel in a flattened source cannot contain visible layers.
    if(!anchor.data[k]){image.data[k]=0;continue;}
    if(image.data[k]&&(!allowed||allowed[i]))any=true;
    mask[i]=+(image.data[k]>0);
  }
  if(!any)throw Error('返回图层为空，请重做该层');
  if(index&&!empty)throw Error('前景缺少透明背景，已拒绝。请重做此层或更换支持透明 PNG 的模型');
  return {name,image,mask,visible:true};
}
// Composite straight RGBA in document order. Masks from local extraction
// cannot represent overlapping soft edges or a redrawn, continuous background.
export function composite(rows,all=false){
  const {width,height}=rows[0].image;
  const result=raster(width,height),out=result.data;
  for(const row of rows){
    if(!all&&!row.visible)continue;
    const {image}=row;
    if(image.width!==width||image.height!==height)throw Error('图层尺寸不匹配');
    const p=image.data;
    for(let i=0;i<p.length;i+=4){
      const a=p[i+3];
      if(!a)continue;
      const b=out[i+3]*(1-a/255),opacity=a+b;
      for(let c=0;c<3;c++)out[i+c]=(p[i+c]*a+out[i+c]*b)/opacity;
      out[i+3]=opacity;
    }
  }
  return result;
}
export function inspectRedraw(anchor,rows){
  const full=composite(rows,true),qc=audit(anchor,full);
  const holes=new Uint8Array(anchor.width*anchor.height),edges=holes.slice();
  for(const row of rows.slice(1)){
    const d=row.image.data;
    for(let k=0;k<holes.length;k++){
      if(row.mask[k])holes[k]=1;
      if(row.mask[k]&&(k%anchor.width===0||k%anchor.width===anchor.width-1||d[k*4+3]!==255||!row.mask[k-1]||!row.mask[k+1]||
        !row.mask[k-anchor.width]||!row.mask[k+anchor.width]))edges[k]=1;
    }
  }
  return {rows,full,qc,holes,edges,redrawn:true};
}
