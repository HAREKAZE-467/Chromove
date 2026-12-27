// SPDX-License-Identifier: GPL-3.0-only
// Scene objects live in the same GLB but are not receivers for a design on another slot.
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {unpack} from './mesh-glb.mjs';
import {computeSurfaceDesign} from './native-compute.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const slot=m=>m?.extras?.sourceMaterial??m?.name;
const idKey=id=>id.join(':');
function index(file,targets){
  const {doc,bin}=file,cache=new Map(),bySlot=new Map(),byKey=new Map();
  // Hash attribute contents, not GLB accessor numbers. Registration repacks the buffer.
  function attr(i){
    if(cache.has(i))return cache.get(i);
    const a=doc.accessors[i],v=doc.bufferViews[a?.bufferView];
    const stride=({SCALAR:1,VEC2:2,VEC3:3}[a?.type]??0)*({5121:1,5123:2,5125:4,5126:4}[a?.componentType]??0);
    const start=(v?.byteOffset??0)+(a?.byteOffset??0),step=v?.byteStride??stride;
    if(!v||v.buffer!==0||a.sparse||!stride||a.count<1||step<stride||start<0||
       start+step*(a.count-1)+stride>bin.length)throw Error('Unsupported receiver attributes');
    const h=createHash('sha256').update(JSON.stringify([a.type,a.componentType,a.count,!!a.normalized]));
    if(step===stride)h.update(bin.subarray(start,start+stride*a.count));
    else for(let k=0;k<a.count;k++)h.update(bin.subarray(start+k*step,start+k*step+stride));
    const value=h.digest('hex');cache.set(i,value);return value;
  }
  const parents=new Map(),matrices=new Map();
  doc.nodes.forEach((n,i)=>n.children?.forEach(j=>parents.set(j,i)));
  function transform(i){
    const chain=[];for(let j=i;j!=null;j=parents.get(j)){
      if(chain.length>doc.nodes.length)throw Error('cycle');
      const n=doc.nodes[j];chain.push([n.matrix,n.translation,n.rotation,n.scale]);
    }
    return chain;
  }
  doc.nodes.forEach((n,i)=>{
    if(n.mesh==null)return;
    doc.meshes[n.mesh].primitives.forEach((p,j)=>{
      const m=doc.materials?.[p.material],name=slot(m);
      if(!targets.has(name))return;
      if(n.skin!=null||p.targets||n.extensions?.EXT_mesh_gpu_instancing||(p.mode??4)!==4)throw Error('Dynamic receiver');
      if(!matrices.has(i))matrices.set(i,transform(i));
      const sig=JSON.stringify([matrices.get(i),attr(p.attributes.POSITION),attr(p.attributes.TEXCOORD_0),
        p.indices==null?null:attr(p.indices),m.name,m.extras,m.pbrMetallicRoughness?.baseColorTexture?.texCoord??0]);
      if(!bySlot.has(name))bySlot.set(name,new Map());
      const map=bySlot.get(name),k=i+':'+j;
      if(!map.has(sig))map.set(sig,[]);
      map.get(sig).push(k);byKey.set(k,{name,sig});
    });
  });
  return {bySlot,byKey};
}
export function sceneRemap(oldFile,newFile,designs,selections){
  const targets=new Set(designs.flatMap(d=>d.faces.map(f=>f.target)));
  for(const s of selections)for(const {id:[i,j]} of s.faces){
    const {doc}=oldFile;
    const p=doc.meshes[doc.nodes[i]?.mesh]?.primitives[j];
    const name=slot(doc.materials?.[p?.material]);if(name)targets.add(name);
  }
  const a=index(oldFile,targets),b=index(newFile,targets),safe=new Map();
  for(const [name,group] of a.bySlot){
    // An added/removed owner on a shared slot can invalidate even an untouched face.
    const other=b.bySlot.get(name);
    if(!other||group.size!==other.size||[...group].some(([k,v])=>other.get(k)?.length!==v.length))continue;
    for(const [sig,keys] of group){
      const matches=other.get(sig);
      if(keys.length===1)safe.set(keys[0],matches[0].split(':').map(Number));
    }
  }
  function mapFaces(d){
    const faces=[];
    for(const f of d.faces){
      const [i,j,k]=f.id,key=i+':'+j,dest=safe.get(key);
      if(!dest||f.target&&f.target!==a.byKey.get(key)?.name)return null;
      faces.push({...f,id:[...dest,k]});
    }
    return faces;
  }
  return {drafts:designs.map(d=>[d,mapFaces(d)]).filter(e=>e[1]),
    selections:selections.map(s=>[s,mapFaces(s)]).filter(e=>e[1])};
}
export async function planSceneBindings(doc,registered){
  const old=doc.source,prev=old.files[old.reviewSource],sha=registered.files[registered.reviewSource];
  if(!prev||!sha||prev===sha||!old.uvSha256||!registered.uvSha256)return;
  const current=x=>x.modelSha256===prev&&x.uvSha256===old.uvSha256;
  const designs=(doc.paint.surfaceDesigns??[]).filter(current);
  const selections=(doc.paint.surfaceSelections??[]).filter(current);
  if(!designs.length&&!selections.length)return;
  const [a,b]=await Promise.all([old.reviewSource,registered.reviewSource].map(p=>readFile(p)));
  if(hash(a)!==prev||hash(b)!==sha)throw Error('GLB changed during registration');
  const plan=sceneRemap(unpack(a),unpack(b),designs,selections);
  const ids=new Map();
  for(const [,faces] of plan.drafts)for(const f of faces)ids.set(idKey(f.id),f.id);
  const receivers=new Map();
  if(ids.size){
    const binding=await computeSurfaceDesign({modelPath:registered.reviewSource,modelSha256:sha,
      ids:[...ids.values()],includeOwners:false},'surface-design-binding');
    if(binding.modelSha256!==sha||binding.uvSha256!==registered.uvSha256)return;
    for(const f of binding.faces)if(f.selected)receivers.set(idKey(f.id),f);
  }
  const ok=([,faces])=>faces.every(f=>{
    const v=receivers.get(idKey(f.id));
    return v?.material===f.target&&v.gameUv?.length===3&&v.gameUv.every((p,i)=>p.length===2&&
      p.every((n,j)=>Math.fround(n)===Math.fround(f.gameUv[i][j])));
  });
  const selectionMap=new Map(plan.selections.map(([s,faces])=>[s.id,faces]));
  const draftMap=new Map(plan.drafts.filter(ok).map(([d,faces])=>[d.id,faces]));
  return paint=>{
    for(const [list,map] of [[paint.surfaceDesigns,draftMap],[paint.surfaceSelections,selectionMap]]){
      for(const entry of list??[]){
        const faces=map.get(entry.id);if(!faces||!current(entry))continue;
        entry.faces=faces;entry.modelSha256=sha;entry.uvSha256=registered.uvSha256;
      }
    }
  };
}

// Optional repair of a pre-0.2.1 archive. Only consider registered local
// snapshots with identical UV metadata AND the exact former GLB digest.
export async function recoverSceneDraft(data,previous,registered,signal){
  const {join}=await import('node:path');
  const {opendir,lstat}=await import('node:fs/promises');
  const root=join(data,'model-sources');
  if(!/^[a-f0-9]{64}$/.test(previous.modelSha256)||!(await lstat(root)).isDirectory())return;
  const dirs=await opendir(root);
  for await(const dir of dirs){
    signal?.throwIfAborted();
    if(!dir.isDirectory()||!/^[0-9a-f-]{36}$/i.test(dir.name))continue;
    const src=join(root,dir.name,'model.glb'),meta=join(root,dir.name,'metadata.json');
    try{
      if(!(await lstat(meta)).isFile()||!(await lstat(src)).isFile())continue;
      const info=JSON.parse(await readFile(meta,'utf8'));
      if(info.uv_before!==previous.uvSha256)continue;
      if(hash(await readFile(src,{signal}))!==previous.modelSha256)continue;
      const copy=structuredClone(previous),paint={surfaceDesigns:[copy]};
      const plan=await planSceneBindings({source:{reviewSource:src,files:{[src]:previous.modelSha256},uvSha256:previous.uvSha256},paint},
        {reviewSource:registered.file,files:{[registered.file]:registered.sha256},uvSha256:registered.uvSha256});
      signal?.throwIfAborted();
      plan?.(paint);
      if(copy.modelSha256!==registered.sha256)return;
      delete copy.selectionId;
      return copy;
    }catch(e){signal?.throwIfAborted();if(e.code!=='ENOENT')continue;}
  }
}

