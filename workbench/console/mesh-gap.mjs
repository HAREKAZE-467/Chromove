// SPDX-License-Identifier: GPL-3.0-only
import {BufferGeometry,Float32BufferAttribute,Matrix4} from 'three';
import {MeshBVH} from 'three-mesh-bvh';
import {rows,worldMatrix} from './mesh-glb.mjs';

// Evaluate only requested nodes in the worker. Do not return raw positions.
// Distances are unsigned, so a positive result alone cannot rule out nesting.
export function surfaceGaps(file,pairs){
  const {doc}=file,cache=new Map(),identity=new Matrix4();
  function surfaces(id){
    if(cache.has(id))return cache.get(id);
    const node=doc.nodes[id],mesh=doc.meshes[node?.mesh];
    if(!mesh?.primitives.length||node.skin!=null||node.extensions?.EXT_mesh_gpu_instancing)
      throw Error('间距检查需要静态三角网格');
    const matrix=worldMatrix(doc,id);
    const parts=mesh.primitives.map(p=>{
      if((p.mode??4)!==4||p.targets?.length)throw Error('不支持变形目标或非三角面');
      const g=new BufferGeometry();
      const pos=rows(file,p.attributes.POSITION,'VEC3');
      if(!pos.every(r=>r.every(Number.isFinite)))throw Error('网格坐标无效');
      g.setAttribute('position',new Float32BufferAttribute(pos.flat(),3));
      if(p.indices!=null){
        const ids=rows(file,p.indices,'SCALAR').flat();
        if(ids.some(i=>!Number.isInteger(i)||i<0||i>=pos.length))throw Error('三角面编号无效');
        g.setIndex(ids);
      }
      if((g.index?.count??pos.length)%3)throw Error('三角面不完整');
      g.applyMatrix4(matrix);
      g.boundsTree=new MeshBVH(g);
      return g;
    });
    cache.set(id,parts);
    return parts;
  }
  return pairs.map(([i,j])=>{
    let best;
    for(const a of surfaces(i))for(const b of surfaces(j)){
      const start={},end={};
      const hit=a.boundsTree.closestPointToGeometry(b,identity,start,end);
      if(!hit||!Number.isFinite(hit.distance))throw Error('无法测量表面间距');
      if(!best||hit.distance<best.distance)best={distance:hit.distance,delta:end.point.clone().sub(start.point)};
    }
    const {distance,delta:{x,y,z}}=best;
    return [i,j,...[distance,x,-z,y].map(n=>Number(n.toFixed(8)))];
  });
}
