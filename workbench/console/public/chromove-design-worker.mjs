// SPDX-License-Identifier: GPL-3.0-only

self.onmessage=async({data:{job,image,args}})=>{
  try{
    const {colorMask,repair}=await import('./chromove-design-pixels.mjs');
    if(job!=='repair'&&job!=='colorMask')throw Error('未知图像操作');
    const result=(job==='repair'?repair:colorMask)(image,...args);
    self.postMessage({result},[(result.data??result).buffer]);
  }catch(e){self.postMessage({error:e.message});}
};
