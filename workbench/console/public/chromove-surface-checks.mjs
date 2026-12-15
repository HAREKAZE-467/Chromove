// SPDX-License-Identifier: GPL-3.0-only
// Compare actual neighbouring edges, not adjacent pixels on unrelated UV islands.
import {Vector3} from 'three';

const tag=p=>p.map(v=>Math.round(v*1e5)).join(',');
const midpoint=(a,b)=>a.map((v,i)=>(v+b[i])/2);
function sample(bytes,uv,inside,size){
  const x=uv[0]*size,y=uv[1]*size;
  const dx=inside[0]*size-x,dy=inside[1]*size-y;
  const step=Math.min(.4,1.25/Math.max(.01,Math.hypot(dx,dy)));
  const col=Math.floor(x+dx*step),row=Math.floor(y+dy*step);
  if(col<0||col>=size||row<0||row>=size)return null;
  const index=(row*size+col)*15;
  if(!(bytes[index+5]&3))return null;
  return bytes.subarray(index,index+5);
}
// An interior sample can look fine while bilinear filtering at the seam
// still picks up a contrasting, uncovered neighbour.
function gutterRisk(bytes,center,inside,size){
  const x=center[0]*size-.5,y=center[1]*size-.5;
  const u=Math.floor(x),v=Math.floor(y);
  let exposure=0;
  for(const i of [u,u+1])for(const j of [v,v+1]){
    if(i<0||j<0||i>=size||j>=size)continue;
    const p=(j*size+i)*15;
    if(bytes[p+5]&3)continue;
    const contrast=Math.max(...[0,1,2].map(c=>Math.abs(bytes[p+c]-inside[c])));
    exposure+=contrast*(1-Math.abs(i-x))*(1-Math.abs(j-y));
  }
  return exposure>24;
}
export function surfaceIssues(root,name,visible,layers,bytes,add,size=256){
  if(!root)return;
  const edges=new Map(),decals=layers.filter(l=>l.projector&&l.visible&&!l.reference).map(l=>l.projector);
  let count=0,truncated=false;
  root.updateMatrixWorld(true);
  root.traverse(mesh=>{
    if(!mesh.isMesh||!visible(mesh)||truncated)return;
    const geo=mesh.geometry,{position,uv}=geo.attributes;
    if(!uv||!position)return;
    const slots=Array.isArray(mesh.material)?mesh.material:[mesh.material];
    if(!slots.some(m=>(m.userData.sourceMaterial||m.name)===name))return;
    const indices=geo.index,total=indices?.count??position.count;
    for(let i=0;i+2<total;i+=3){
      if(slots.length>1){
        const group=geo.groups.find(g=>g.start<=i&&i<g.start+g.count);
        const mat=slots[group?.materialIndex??0];
        if((mat?.userData.sourceMaterial||mat?.name)!==name)continue;
      }
      if(++count>60000){truncated=true;break;}
      const ids=[i,i+1,i+2].map(j=>indices?indices.getX(j):j);
      const points=ids.map(j=>{
        const p=new Vector3().fromBufferAttribute(position,j).applyMatrix4(mesh.matrixWorld);
        return [p.x,-p.z,p.y];
      });
      const coords=ids.map(j=>[uv.getX(j),uv.getY(j)]);
      const keys=points.map(tag);
      for(let j=0;j<3;j++){
        const k=(j+1)%3,inside=coords[(j+2)%3],a=keys[j],b=keys[k],key=a<b?a+'|'+b:b+'|'+a;
        const center=midpoint(coords[j],coords[k]),other=edges.get(key);
        if(!other){edges.set(key,{center,inside});continue;}
        edges.delete(key);
        if(Math.hypot(center[0]-other.center[0],center[1]-other.center[1])<1/size)continue;
        const left=sample(bytes,center,inside,size),right=sample(bytes,other.center,other.inside,size);
        if(!left||!right)continue;
        const delta=(start,end)=>left.slice(start,end).some((v,index)=>Math.abs(v-right[index+start])>64);
        if(delta(0,3))add(...center,'接缝色差风险');
        else if(gutterRisk(bytes,center,left,size)||gutterRisk(bytes,other.center,right,size))
          add(...center,'UV 边缘漏色风险 · 请检查补边');
        if(delta(3,5))add(...center,'接缝金属度或粗糙度差异');
      }
      if(!decals.length)continue;
      const [a,b,c]=points.map(p=>new Vector3(...p)),normal=b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      const center=a.add(b).add(c).divideScalar(3);
      for(const p of decals){
        const n=new Vector3(...p.normal);
        if(normal.dot(n)>=0)continue;
        const diff=center.clone().sub(new Vector3(...p.center)),d=diff.dot(n);
        if(Math.abs(d)<=p.depth&&diff.addScaledVector(n,-d).length()<=p.size*.5){
          add((coords[0][0]+coords[1][0]+coords[2][0])/3,(coords[0][1]+coords[1][1]+coords[2][1])/3,'投射深度覆盖背面 · 请核对');
          break;
        }
      }
    }
  });
  return {count,truncated};
}
