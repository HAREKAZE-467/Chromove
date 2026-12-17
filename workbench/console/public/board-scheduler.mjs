// SPDX-License-Identifier: GPL-3.0-only
// Limit board work separately so the active viewport can still make progress.
import {materialScheduler,requestMaterial,requestSavedPreview} from './material-preview-requests.mjs';

export function initialMaps(slots,current,edited,saved,bindings){
  const names=Object.keys(slots);
  const prior=new Set(Array.isArray(saved)?saved:[]);
  const restored=names.filter(n=>prior.has(n));
  if(restored.length)return restored;
  if(bindings?.length){
    const maps=new Set([...bindings.map(([n])=>n),current,...edited]);
    return names.filter(n=>maps.has(n));
  }
  const active=new Set([current,...edited].filter(n=>Object.hasOwn(slots,n)));
  const ranked=names.filter(n=>slots[n].textured)
    .sort((a,b)=>(slots[b].triangleCount??0)-(slots[a].triangleCount??0));
  for(const n of [...ranked,...names]){
    if(active.size>=3)break;
    active.add(n);
  }
  return names.filter(n=>active.has(n));
}

function pause(ms,signal){
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const cancel=()=>{clearTimeout(timer);reject(signal.reason);};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},ms);
    signal.addEventListener('abort',cancel,{once:true});
  });
}

// Only replay the immutable live-preview read. Never replay a paint command.
export function boardScheduler(send=requestMaterial,wait=pause){
  const enqueue=materialScheduler((url,init)=>send(url,init,-1),2);
  return async (url,init)=>{
    for(let attempt=0;;attempt++){
      const response=await enqueue(url,init);
      if(response.status!==503||attempt>=5)return response;
      await response.body?.cancel().catch(()=>{});
      await wait(180*2**attempt,init.signal);
    }
  };
}
export const boardRequest=boardScheduler((url,init,priority)=>{
  const {resolution,operation}=JSON.parse(init.body);
  const send=resolution===512&&!operation?requestSavedPreview:requestMaterial;
  return send(url,init,priority);
});
