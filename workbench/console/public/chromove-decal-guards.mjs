// SPDX-License-Identifier: GPL-3.0-only
import {Vector3} from 'three';
import {basis} from './chromove-decal-group.mjs';
import {footprint} from './chromove-decal-geometry.mjs';

export function guarded(p,point){
  return p.guards?.some(([x,y,z,r])=>Math.hypot(x-point[0],y-point[1],z-point[2])<=r)??false;
}
export function insideFrame(p,hit,aspect){
  const {normal,right,up}=basis(p);
  const delta=new Vector3(...hit.point).sub(new Vector3(...p.center));
  const [w,h]=footprint(p,aspect);
  return Math.abs(delta.dot(normal))<=p.depth&&normal.dot(new Vector3(...hit.normal))>.15&&
    Math.abs(delta.dot(right))<=p.size*w/2&&Math.abs(delta.dot(up))<=p.size*h/2;
}

// Slice a world-space sphere on a receiving triangle. Clip the receiver by
// a regular polygon in its plane, carrying the exact UVs along every edge.
export function guardSlice(poly,center,radius){
  const origin=new Vector3(...poly[0].slice(0,3));
  const offset=new Vector3(...center).sub(origin);
  const x=new Vector3(...poly[1].slice(0,3)).sub(origin).normalize();
  const normal=new Vector3();
  for(const p of poly.slice(2)){
    normal.crossVectors(x,new Vector3(...p.slice(0,3)).sub(origin));
    if(normal.lengthSq()>1e-18)break;
  }
  if(!normal.lengthSq())return [];
  normal.normalize();
  const height=offset.dot(normal);
  if(Math.abs(height)>=radius)return [];
  const y=normal.cross(x);
  const r=Math.sqrt(radius*radius-height*height)*Math.cos(Math.PI/32);
  for(let i=0;i<32&&poly.length>=3;i++){
    const t=i*Math.PI/16,c=Math.cos(t),s=Math.sin(t);
    const dx=x.x*c+y.x*s,dy=x.y*c+y.y*s,dz=x.z*c+y.z*s;
    const side=p=>r-(p[0]-center[0])*dx-(p[1]-center[1])*dy-(p[2]-center[2])*dz;
    let a=poly.at(-1),da=side(a);
    const out=[];
    for(const b of poly){
      const db=side(b);
      if((da<0)!==(db<0))out.push(a.map((v,j)=>v+da/(da-db)*(b[j]-v)));
      if(db>=0)out.push(b);
      a=b;da=db;
    }
    poly=out;
  }
  return poly.length>=3?poly:[];
}

export function createCoverage(svg){
  function make(color){
    const node=document.createElementNS(svg.namespaceURI,'path');
    node.setAttribute('fill',color);node.setAttribute('pointer-events','none');
    svg.prepend(node);return node;
  }
  const protectedArea=make('#ff4e5699'),receivers=make('#22d3b833');
  return (result,map)=>{
    for(const [node,items] of [[receivers,result?.areas],[protectedArea,result?.blocked]]){
      let d='';
      for(const poly of items||[]){
        const points=poly.map(map);
        if(points.every(Boolean))d+='M'+points.map(p=>p.map(v=>v.toFixed(2)).join(' ')).join('L')+'Z';
      }
      node.setAttribute('d',d);
    }
  };
}
