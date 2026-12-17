// SPDX-License-Identifier: GPL-3.0-only
import {rasterJob} from './uv-selection-geometry.mjs';
import {buildSkinPlan} from './chromove-wt-plan.mjs';
// Byte planes in this module are unassociated. WT imports store normal X in alpha. Older manual projects retain their layout.
export function pixels(w,h){
  if(![w,h].every(n=>Number.isInteger(n)&&n>0&&n<=4096&&!(n&(n-1))))
    throw Error('贴图宽高须为不超过 4096 的 2 次幂');
  return w*h;
}
export function designColor(w,h,rgb,alpha){
  const count=pixels(w,h);
  if(rgb?.length!==count*4||alpha?.length!==count)throw Error('设计颜色或透明度尺寸不一致');
  // Keep RGB even for fully transparent pixels. No source, AO or lighting input.
  for(let i=0;i<count;i++)rgb[i*4+3]=alpha[i];
  return rgb;
}

export function packMaterial(w,h,{roughness,metallic,normal,height,base,strength=0,flipY=false,wtLayout=false}){
  const n=pixels(w,h);
  for(const [map,stride] of [[roughness,1],[metallic,1],[normal,4],[height,1],[base,4]])
    if(map!=null&&map.length!==n*stride)throw Error('材质通道尺寸不一致');
  if(!base&&(!roughness||!metallic||!normal))throw Error('保留通道需要同尺寸的原始 _n.dds');
  if(!Number.isFinite(strength)||Math.abs(strength)>16||strength&&!height)throw Error('高度参数无效');
  const flags=Number(!!roughness)+2*Number(!!metallic)+4*Number(!!normal)+8*Number(!!height);
  const dst=rasterJob(wtLayout?4:2,w,h,[base,roughness,metallic,normal,height],4*n,flags,strength,flipY);
  if(!dst)throw Error('材质通道尺寸不一致');
  return dst;
}

export function skinNames(raw,includeMaterial=true){
  const {name,files,blk}=buildSkinPlan([{name:raw,material:includeMaterial}]);
  return {name,files,blk};
}
