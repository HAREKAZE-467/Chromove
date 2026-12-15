// SPDX-License-Identifier: GPL-3.0-only
import {buildSkinPlan} from './chromove-wt-plan.mjs';
// Byte planes in this module are unassociated. The alpha of _n is normal Y.
const byte=v=>Math.max(0,Math.min(255,Math.round(v)));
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

export function packMaterial(w,h,{roughness,metallic,normal,height,base,strength=0,flipY=false}){
  const n=pixels(w,h);
  for(const [map,stride] of [[roughness,1],[metallic,1],[normal,4],[height,1],[base,4]])
    if(map!=null&&map.length!==n*stride)throw Error('材质通道尺寸不一致');
  if(!base&&(!roughness||!metallic||!normal))throw Error('保留通道需要同尺寸的原始 _n.dds');
  if(!Number.isFinite(strength)||Math.abs(strength)>16||strength&&!height)throw Error('高度参数无效');
  const dst=base?new Uint8Array(base):new Uint8Array(n*4);
  for(let i=0,j=0;i<n;i++,j+=4){
    if(roughness)dst[j]=255-roughness[i];
    if(metallic)dst[j+2]=metallic[i];
    if(normal){
      dst[j+1]=normal[j];
      dst[j+3]=flipY?255-normal[j+1]:normal[j+1];
    }
    if(!strength)continue;
    const x=i%w,dx=height[i+Number(x<w-1)]-height[i-Number(x>0)];
    const dy=height[i+(i<n-w?w:0)]-height[i-(i>=w?w:0)];
    if(!dx&&!dy)continue;
    const nx=(dst[j+1]-128)/127,ny=(dst[j+3]-128)/127;
    const nz=Math.sqrt(Math.max(0,1-nx*nx-ny*ny));
    const a=nx-strength*dx/510,b=ny+(flipY?-1:1)*strength*dy/510;
    const scale=127/(Math.hypot(a,b,nz)||1);
    dst[j+1]=byte(128+a*scale);dst[j+3]=byte(128+b*scale);
  }
  return dst;
}

export function skinNames(raw,includeMaterial=true){
  const {name,files,blk}=buildSkinPlan([{name:raw,material:includeMaterial}]);
  return {name,files,blk};
}
