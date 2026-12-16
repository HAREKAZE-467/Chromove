// SPDX-License-Identifier: GPL-3.0-only
// Deform a fresh UV sphere template. Its topology and UV indices stay intact.
import {BufferGeometry,Float32BufferAttribute} from 'three';
import {rows,writer} from './mesh-glb.mjs';

export function profile(file,shape){
  const {doc,bin}=file,part=doc.meshes[0].primitives[0],a=part.attributes;
  const src=rows(file,a.POSITION,'VEC3');
  const {min,max}=doc.accessors[a.POSITION];
  const points=src.map(v=>{
    let [x,y,z]=v.map((n,i)=>2*(n-min[i])/(max[i]-min[i])-1);
    const t=(1-y)*.5,phi=Math.atan2(z,x);
    let k=1,bend=0;
    if(shape==='bell'||shape==='pleats'){
      const r=Math.hypot(x,z);
      k=(.42+.63*t)*Math.pow(Math.max(1e-12,r),-.76);
      if(shape==='pleats')k*=1+.067*t*Math.cos(12*phi);
      y=Math.tanh(1.42*y);
    }else if(shape==='scallop'){
      const r=Math.hypot(x,z);
      k=Math.pow(Math.max(1e-12,r),-.24)*(1+.064*Math.cos(12*phi));
    }else if(shape==='arch'){
      const u=Math.PI*(1-x)*.5;
      return [Math.cos(u)*(1+.12*y),Math.sin(u)*(1+.12*y),z];
    }else{
      k=.28+1.1*(1-t);
      if(shape.startsWith('curl'))bend=(shape.endsWith('R')?1:-1)*(1.35*t*t+.65*Math.sin(2*Math.PI*t)*t);
      if(shape.startsWith('sweep'))bend=(shape.endsWith('R')?1:-1)*1.45*t*t;
    }
    return [x*k+bend,y,z*k];
  });
  const center=[0,1,2].map(i=>(Math.max(...points.map(v=>v[i]))+Math.min(...points.map(v=>v[i])))*.5);
  const positions=points.flatMap(p=>p.map((n,i)=>n-center[i]));
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(positions,3));
  g.setIndex(rows(file,part.indices,'SCALAR').flat());
  g.computeVertexNormals();
  const out=writer(doc,bin);
  a.POSITION=out.attribute(positions,'VEC3',5126,doc.accessors[a.POSITION].extras);
  a.NORMAL=out.attribute(g.getAttribute('normal').array,'VEC3',5126);
  file.bin=out.binary();
}
