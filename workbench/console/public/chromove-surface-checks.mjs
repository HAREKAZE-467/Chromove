// SPDX-License-Identifier: GPL-3.0-only
import {startSurfaceScan} from './uv-selection-geometry.mjs';

// Only the requested visible material is sampled. Coordinates use the project's
// Z-up frame. No transfer takes place on hover or camera movement.
export function* surfaceChunks(root,name,visible,layers,bytes,size=256){
  const decals=layers.filter(l=>l.projector&&l.visible&&!l.reference).map(l=>l.projector);
  const header=new Uint8Array(8+64*decals.length+bytes.length);
  const meta=new DataView(header.buffer);
  meta.setUint32(0,size,true);meta.setUint32(4,decals.length,true);
  const params=new Float64Array(header.buffer,8,8*decals.length);
  decals.forEach((p,i)=>params.set([...p.center,...p.normal,p.size,p.depth],8*i));
  header.set(bytes,8+64*decals.length);
  yield header;
  const meshes=[];
  root.updateMatrixWorld(true);
  root.traverse(mesh=>{if(mesh.isMesh&&visible(mesh))meshes.push(mesh);});
  const allocate=()=>new Float64Array(4096*15);
  let chunk=allocate(),n=0;
  const matches=m=>m&&(m.userData.sourceMaterial||m.name)===name;
  for(const mesh of meshes){
    const geo=mesh.geometry,{position,uv}=geo.attributes;
    if(!uv||!position)continue;
    const slots=Array.isArray(mesh.material)?mesh.material:[mesh.material];
    if(!slots.some(matches))continue;
    const indices=geo.index,total=indices?.count??position.count,p=mesh.position.clone();
    const groups=slots.length>1&&geo.groups.length?geo.groups:[{start:0,count:total,materialIndex:0}];
    for(const g of groups){
      if(!matches(slots[g.materialIndex??0]))continue;
      const end=Math.min(total,g.start+g.count);
      for(let i=g.start;i+2<end;i+=3){
        for(let j=i;j<i+3;j++){
          const k=indices?indices.getX(j):j;
          p.fromBufferAttribute(position,k).applyMatrix4(mesh.matrixWorld);
          chunk[n++]=p.x;chunk[n++]=-p.z;chunk[n++]=p.y;
          chunk[n++]=uv.getX(k);chunk[n++]=uv.getY(k);
        }
        if(n===chunk.length){yield new Uint8Array(chunk.buffer);chunk=allocate();n=0;}
      }
    }
  }
  if(n)yield new Uint8Array(chunk.buffer,0,n*8);
}
function present(report,add){
  for(const row of report.issues)add(...row);
  return {count:report.count,truncated:false};
}
export function surfaceIssues(root,name,visible,layers,bytes,add,size=256,signal){
  if(!root)return;
  const chunks=surfaceChunks(root,name,visible,layers,bytes,size);
  if(typeof window!=='undefined')return scanWorker(chunks,add,signal);
  const scan=startSurfaceScan(chunks.next().value);
  try{
    for(const part of chunks)scan.push(part);
    return present(scan.report(),add);
  }finally{scan.dispose();}
}
function scanWorker(chunks,add,signal){
  const worker=new Worker(new URL('./chromove-surface-worker.mjs',import.meta.url),{type:'module'});
  let abort;
  return new Promise((resolve,reject)=>{
    abort=()=>reject(Error('接缝检查已取消'));
    if(signal?.aborted)return abort();
    signal?.addEventListener('abort',abort,{once:true});
    worker.onerror=e=>reject(Error(e.message||'接缝检查中断'));
    const advance=()=>{
      const {value,done}=chunks.next();
      if(done)worker.postMessage(null);
      else worker.postMessage(value,[value.buffer]);
    };
    worker.onmessage=({data})=>{
      try{
        if(data?.error)throw Error(data.error);
        if(data)resolve(present(data,add));
        else advance();
      }catch(error){reject(error);}
    };
    // Worker acknowledges WASM initialization before the first transfer.
  }).finally(()=>{signal?.removeEventListener('abort',abort);worker.terminate();});
}
