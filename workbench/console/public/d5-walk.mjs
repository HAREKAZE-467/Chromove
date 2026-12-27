// SPDX-License-Identifier: GPL-3.0-only
// Only traverse manifold edges shared in object AND design space. A seam,
// an overlapping shell or the silhouette keeps the most recent tangent.
import * as THREE from 'three';
const tables=new WeakMap();
function adjacency(geometry){
  if(tables.has(geometry))return tables.get(geometry);
  const {position:p,uv:t}=geometry.attributes;
  const graph=new Int32Array(p.count).fill(-1);
  const edges=new Map(),points=new Map();
  const vertex=i=>{
    const k=[p.getX(i),p.getY(i),p.getZ(i),t.getX(i),t.getY(i)].join('/');
    if(!points.has(k))points.set(k,points.size);
    return points.get(k);
  };
  for(let i=0;i<p.count;i+=3){
    const v=[vertex(i),vertex(i+1),vertex(i+2)];
    for(let j=0;j<3;j++){
      const a=v[(j+1)%3],b=v[(j+2)%3];
      if(a===b)continue;
      const k=Math.min(a,b)+':'+Math.max(a,b);
      const old=edges.get(k);
      if(old===undefined)edges.set(k,i+j);
      else if(old>=0){
        if(graph[old]!==-1){
          graph[graph[old]]=-1;graph[old]=-1;edges.set(k,-1);
        }else{graph[old]=i+j;graph[i+j]=old;}
      }
    }
  }
  tables.set(geometry,graph);return graph;
}
export function surfaceWalk(mesh,index){
  const g=mesh.geometry,{position,uv}=g.attributes;
  if(g.index||!uv||position.count>360000)return null;
  const rows=new Map(),plane=new THREE.Plane(),p=new THREE.Vector3(),b=new THREE.Vector3();
  function row(i){
    if(rows.has(i))return rows.get(i);
    const v=[0,1,2].map(j=>new THREE.Vector3().fromBufferAttribute(position,i+j).applyMatrix4(mesh.matrixWorld));
    const tri=new THREE.Triangle(...v),normal=tri.getNormal(new THREE.Vector3());
    const t=[0,1,2].map(j=>new THREE.Vector2().fromBufferAttribute(uv,i+j));
    const sign=Math.sign(t[1].clone().sub(t[0]).cross(t[2].clone().sub(t[0])));
    const entry={tri,normal,t,sign};rows.set(i,entry);return entry;
  }
  return ray=>{
    let idx=index*3,prev=null,facing=0,orientation=0,previousUV;
    const seen=new Set();
    for(let step=0;step<128&&!seen.has(idx);step++){
      seen.add(idx);
      const {tri,normal,t,sign}=row(idx),dot=normal.dot(ray.direction);
      if(!sign||Math.abs(dot)<.025||prev&&(dot*facing<=0||orientation!==sign||prev.dot(normal)<-.05))break;
      if(!ray.intersectPlane(tri.getPlane(plane),p)||!tri.getBarycoord(p,b))break;
      const value=['x','y'].map(k=>t[0][k]*b.x+t[1][k]*b.y+t[2][k]*b.z);
      if(!value.every(Number.isFinite))break;
      previousUV=value;
      const min=Math.min(b.x,b.y,b.z);
      if(min>=-1e-6)break;
      const opposite=min===b.x?0:min===b.y?1:2;
      const next=adjacency(g)[idx+opposite];
      if(next<0)break;
      idx=next-next%3;prev=normal;facing=dot;orientation=sign;
    }
    return previousUV;
  };
}
