// Viewport-only acceleration. Preserve primitive order for topology and UV IDs.
import {Mesh} from 'three';
import {MeshBVH,acceleratedRaycast} from 'three-mesh-bvh';

const cache=new WeakMap();
const version=a=>a?.data?.version??a?.version;
function current(g,entry){
  return entry&&g.attributes.position===entry.position&&g.index===entry.index&&
    version(entry.position)===entry.pv&&version(entry.index)===entry.iv&&
    g.drawRange.start===entry.start&&g.drawRange.count===entry.count;
}

export function prepareBrushPicking(root,valid){
  const work=new Set();
  root.traverse(mesh=>{
    const g=mesh.geometry;
    if(mesh.raycast!==Mesh.prototype.raycast||!g?.attributes.position||g.morphAttributes.position||
        g.groups.length||(g.index??g.attributes.position).count<1500||current(g,cache.get(g)))return;
    work.add(g);
  });
  const schedule=globalThis.requestIdleCallback??(fn=>setTimeout(fn,0));
  const next=()=>{
    if(!valid()||!work.size)return;
    const g=work.values().next().value;work.delete(g);
    if(!current(g,cache.get(g))){
      const {attributes:{position},index,drawRange:{start,count}}=g;
      try{
        const tree=new MeshBVH(g,{indirect:true,setBoundingBox:false});
        cache.set(g,{tree,position,index,start,count,pv:version(position),iv:version(index)});
      }catch{ /* Use the standard Three raycaster for unsupported buffers. */ }
    }
    if(work.size)schedule(next);
  };
  if(work.size)schedule(next);
}

export function brushHit(root,ray,visible){
  const hits=[];
  root.traverseVisible(mesh=>{
    if(!mesh.isMesh||!mesh.layers.test(ray.layers)||!visible(mesh,root))return;
    const g=mesh.geometry,entry=cache.get(g);
    if(mesh.raycast!==Mesh.prototype.raycast||!current(g,entry)){
      mesh.raycast(ray,hits);return;
    }
    // Keep the original mesh and geometry independent of the picking index.
    const proxy=Object.create(mesh);
    proxy.geometry=Object.create(g);proxy.geometry.boundsTree=entry.tree;
    const start=hits.length;
    acceleratedRaycast.call(proxy,ray,hits);
    for(let i=start;i<hits.length;i++)hits[i].object=mesh;
  });
  let first;
  for(const hit of hits)if(!first||hit.distance<first.distance)first=hit;
  return first;
}
