// SPDX-License-Identifier: GPL-3.0-only
import * as THREE from 'three';
import {prepareBrushPicking} from './surface-pick.mjs';

// Visibility belongs to this selection session only. Keep all original triangle slots.
export function createCleanup({read,request,identity,visible}){
  let items=new Map(),owner=null,inspect=false,count=0,pieces=0;
  function restoreGeometry(p){
    if(!p.preview)return;
    if(p.mesh.geometry===p.preview)p.mesh.geometry=p.source;
    p.preview.dispose();p.preview=null;
  }
  function reset(){
    const dirty=count||inspect;
    for(const p of items.values())restoreGeometry(p);
    items.clear();count=pieces=0;inspect=false;owner=null;
    if(dirty)request();
  }
  function collect(){
    const view=read();
    if(!view?.originalPose)return [];
    const rows=[];
    view.root.updateMatrixWorld(true);
    view.root.traverseVisible(mesh=>{
      if(!visible(mesh,view))return;
      const id=identity(mesh);
      if(!id||mesh.isSkinnedMesh||mesh.isInstancedMesh)return;
      const last=items.get(id.join(':'));
      const g=last?.preview===mesh.geometry?last.source:mesh.geometry;
      const a=g.attributes.position;
      if(!a||a.itemSize!==3||!a.isBufferAttribute||a.normalized||a.isFloat16BufferAttribute||g.morphAttributes.position?.length)return;
      const start=g.drawRange.start,n=(g.index||a).count;
      const length=Math.min(n-start,g.drawRange.count);
      if(start<0||start%3||length<=0||length%3)return;
      rows.push({mesh,id,source:g,start,count:length,position:a,version:a.version,index:g.index,iv:g.index?.version});
    });
    return rows;
  }
  function matches(rows,old){
    return rows.length===old.length&&rows.every((r,i)=>['mesh','source','position','version','index','iv','start','count'].every(k=>r[k]===old[i][k]));
  }
  async function prepare(signal){
    const view=read(),rows=collect();
    if(!rows.length||new Set(rows.map(p=>p.id.join(':'))).size!==rows.length)throw Error('unsupported');
    if(owner===view.root&&matches(rows,[...items.values()]))return;
    // Slot and region visibility may change without replacing the registered mesh.
    const previous=items;
    const packets=rows.map(p=>({id:p.id,matrix:p.mesh.matrixWorld.elements.slice(),start:p.start,count:p.count,
      positions:p.position.array.slice(),index:p.index?.array.slice()}));
    signal.throwIfAborted();
    const worker=new Worker(new URL('./surface-cleanup-worker.mjs',import.meta.url),{type:'module'});
    let result;
    try{
      result=await new Promise((resolve,reject)=>{
        const abort=()=>reject(signal.reason);
        signal.addEventListener('abort',abort,{once:true});
        worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.parts);
        worker.onerror=e=>reject(Error(e.message));
        worker.postMessage(packets,packets.flatMap(p=>p.index?[p.positions.buffer,p.index.buffer]:[p.positions.buffer]));
      });
    }finally{worker.terminate();}
    signal.throwIfAborted();
    if(view.root!==read()?.root||!matches(rows,collect()))throw Error('stale');
    const next=new Map();
    if(owner===view.root)for(const [key,item] of previous){
      if(item.mesh.geometry===(item.preview||item.source))next.set(key,item);
    }
    for(const [i,p] of rows.entries()){
      const key=p.id.join(':'),prior=next.get(key);
      if(prior&&matches([p],[prior]))continue;
      if(prior)restoreGeometry(prior);
      next.set(key,{...p,...result[i],mask:new Uint8Array(p.count/3),kept:new Set()});
    }
    owner=view.root;items=next;
  }
  function apply(inverse=false){
    count=pieces=0;
    for(const p of items.values()){
      const groups=new Set();
      for(let i=0;i<p.mask.length;i++)if(p.mask[i]){count++;groups.add(p.labels[i]);}
      pieces+=groups.size;
    }
    const was=inspect;
    inspect=inverse&&count>0;
    for(const p of items.values()){
      if(was===inspect&&!p.dirty&&!inspect)continue;
      p.dirty=false;
      if(p.preview&&p.mesh.geometry!==p.preview){restoreGeometry(p);continue;}
      if(!inspect&&!p.mask.includes(1))restoreGeometry(p);
      if(!inspect&&!p.mask.includes(1))continue;
      if(!p.preview&&p.mesh.geometry!==p.source)continue;
      // Independent disposable geometry. Collapse only the hidden vertices in
      // the view index. Position, normal, UV and material groups stay aligned.
      const g=p.preview||p.source.clone();
      if(!g.index)g.setIndex(new THREE.BufferAttribute(Uint32Array.from({length:p.position.count},(_,i)=>i),1));
      const a=g.index.array;
      if(p.preview){
        if(p.source.index)a.set(p.source.index.array);
        else for(let i=0;i<a.length;i++)a[i]=i;
      }
      for(let i=0;i<p.mask.length;i++)if(Boolean(p.mask[i])!==inspect){
        const k=i*3+p.start;a[k+1]=a[k+2]=a[k];
      }
      g.index.needsUpdate=true;p.preview=g;p.mesh.geometry=g;
    }
    if(owner)prepareBrushPicking(owner,()=>owner===read()?.root&&count>0);
    request();
  }
  const find=id=>items.get(id[0]+':'+id[1]);
  function hidden(id){
    const p=find(id);
    return !!p?.mask[id[2]-p.base];
  }
  function group(id){
    if(!id)return [];
    const p=find(id);if(!p)return [];
    const tag=p.labels[id[2]-p.base],ids=[];
    for(let i=0;i<p.labels.length;i++)if(p.labels[i]===tag&&!!p.mask[i]===inspect)ids.push([...p.id,i+p.base]);
    return ids;
  }
  function change(ids,value){
    for(const id of ids){
      const p=find(id);if(!p)continue;
      const i=id[2]-p.base;
      if(i<0||i>=p.mask.length)continue;
      p.mask[i]=value?1:0;p.dirty=true;
      if(!value)p.kept.add(p.labels[i]);
    }
    apply(inspect);
  }
  function auto(){
    const v=read();
    for(const p of items.values()){
      if(!visible(p.mesh,v))continue;
      for(let i=0;i<p.labels.length;i++){
        if(p.auto[p.labels[i]]&&!p.kept.has(p.labels[i])&&!p.mask[i]){p.mask[i]=1;p.dirty=true;}
      }
    }
    apply();
  }
  return {mask:id=>find(id)?.mask,prepare,auto,change,group,reset,hidden,apply,get count(){return count},get pieces(){return pieces},get inspecting(){return inspect}};
}
