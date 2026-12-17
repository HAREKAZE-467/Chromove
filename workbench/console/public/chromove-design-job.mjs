// SPDX-License-Identifier: GPL-3.0-only
import {colorMask,repair} from './chromove-design-pixels.mjs';

// Short-lived workers release the high-water mark of the WASM heap after a large edit.
export async function designJob(job,image,args,signal){
  signal?.throwIfAborted();
  if(job!=='repair'&&job!=='colorMask')throw Error('未知图像操作');
  if(image.width*image.height<1024*1024)return (job==='repair'?repair:colorMask)(image,...args);
  const worker=new Worker(new URL('./chromove-design-worker.mjs',import.meta.url),{type:'module'});
  let timer,cancel;
  try{
    return await new Promise((resolve,reject)=>{
      cancel=()=>reject(Error('已取消图像处理'));
      signal?.addEventListener('abort',cancel,{once:true});
      timer=setTimeout(()=>reject(Error('图像处理超时')),60000);
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.result);
      worker.onerror=worker.onmessageerror=()=>reject(Error('图像处理线程异常'));
      // The editor retains its original image and mask for undo and comparison.
      worker.postMessage({job,image,args});
    });
  }finally{
    signal?.removeEventListener('abort',cancel);
    clearTimeout(timer);
    worker.terminate();
  }
}
