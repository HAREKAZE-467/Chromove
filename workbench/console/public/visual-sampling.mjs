// SPDX-License-Identifier: GPL-3.0-only
export const sizes=Object.freeze([512,1024,2048,4096]);
export function textureSampling(requested,exact=false,maps=1){
  if(typeof exact!=='boolean'||(!sizes.includes(requested)&&requested!==8192))
    throw Error('visual_invalid_options');
  if(exact&&!sizes.includes(requested))throw Error('visual_texture_unsupported');
  const fits=n=>maps*n*n*4<=512*1024*1024;
  const textureSize=sizes.findLast(n=>n<=requested&&fits(n));
  if(!textureSize||exact&&textureSize!==requested)throw Error('visual_texture_budget');
  return {textureSize,requestedTextureSize:requested,
    ...(textureSize===requested?{}:{samplingReason:textureSize<Math.min(requested,4096)?'budget':'unsupported'})};
}