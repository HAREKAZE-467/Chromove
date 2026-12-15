// SPDX-License-Identifier: GPL-3.0-only
import {Vector3} from 'three';
import {guardSlice} from './chromove-decal-guards.mjs';

// Clip receiver triangles against the six faces of the projection volume,
// retaining UV coordinates at intersections. Adjacent triangles share an
// edge only within the same chart, so a seam produces two outlines.
function clip(poly,axis,side,limit){
  const result=[];
  let a=poly.at(-1),da=limit-side*a[axis];
  for(const b of poly){
    const db=limit-side*b[axis];
    if((da<0)!==(db<0)){
      const t=da/(da-db);
      result.push(a.map((x,i)=>x+t*(b[i]-x)));
    }
    if(db>=0)result.push(b);
    a=b;da=db;
  }
  return result;
}
const key=p=>Math.round(p[3]*1e7)+','+Math.round(p[4]*1e7);

function boundary(edges,polygon){
  let a=polygon.at(-1),start=key(a);
  for(const b of polygon){
    const end=key(b);
    if(start!==end){
      const id=start<end?start+' '+end:end+' '+start;
      if(edges.has(id))edges.delete(id);
      else edges.set(id,[a.slice(3),b.slice(3)]);
    }
    a=b;start=end;
  }
}

export function* receiverEdges(meshes,{origin,right,up,normal,limits,mask}){
  const edges=new Map();
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),ab=new Vector3(),ac=new Vector3();
  let budget=0;
  for(const {mesh,start,end} of meshes){
    const {index,attributes:{position,uv}}=mesh.geometry;
    const matrix=mesh.matrixWorld,sign=matrix.determinant()<0?-1:1;
    const local=(point,i)=>[point.dot(right),-point.dot(up),point.dot(normal),uv.getX(i),uv.getY(i)];
    for(let i=start;i+2<end;i+=3){
      if(++budget===4096){budget=0;yield;}
      const ia=index?index.getX(i):i,ib=index?index.getX(i+1):i+1,ic=index?index.getX(i+2):i+2;
      a.fromBufferAttribute(position,ia).applyMatrix4(matrix).sub(origin);
      b.fromBufferAttribute(position,ib).applyMatrix4(matrix).sub(origin);
      c.fromBufferAttribute(position,ic).applyMatrix4(matrix).sub(origin);
      const x=a.dot(right),y=b.dot(right),z=c.dot(right);
      if(Math.min(x,y,z)>limits[0]||Math.max(x,y,z)<-limits[0])continue;
      const face=ab.subVectors(b,a).cross(ac.subVectors(c,a));
      if(sign*face.dot(normal)<=.15*face.length())continue;
      let poly=[local(a,ia),local(b,ib),local(c,ic)];
      for(let axis=0;axis<3&&poly.length>=3;axis++){
        poly=clip(poly,axis,1,limits[axis]);
        if(poly.length>=3)poly=clip(poly,axis,-1,limits[axis]);
      }
      if(poly.length<3)continue;
      boundary(edges,poly);
      if(!mask)continue;
      // Projected receiver polygons include original surface coordinates
      // and UVs. Only the translucent overlay is capped on dense meshes.
      if(mask.areas.length<24000)mask.areas.push(poly);
      else mask.truncated=true;
      for(const {center,radius} of mask.zones){
        if([0,1,2].some(j=>poly.every(p=>p[j]<center[j]-radius)||poly.every(p=>p[j]>center[j]+radius)))continue;
        const region=guardSlice(poly,center,radius);
        if(region.length&&mask.blocked.length<24000)mask.blocked.push(region);
      }
    }
  }
  return [...edges.values()];
}

export function projectionOutline(root,target,visible,projector,axes,aspect,mask){
  const meshes=[];
  root.traverseVisible(mesh=>{
    if(!mesh.isMesh||!mesh.geometry.attributes.uv||!mesh.geometry.attributes.position||!visible(mesh))return;
    const {index,attributes,groups}=mesh.geometry,count=index?.count??attributes.position.count;
    const ranges=Array.isArray(mesh.material)?groups:[{start:0,count}];
    for(const range of ranges){
      const material=Array.isArray(mesh.material)?mesh.material[range.materialIndex]:mesh.material;
      if(material&&(material.userData.sourceMaterial||material.name)===target)
        meshes.push({mesh,start:range.start,end:Math.min(count,range.start+range.count)});
    }
  });
  const scene=([x,y,z])=>new Vector3(x,z,-y);
  if(mask){
    const origin=new Vector3(...projector.center);
    mask.zones=(projector.guards||[]).map(([x,y,z,radius])=>{
      const p=new Vector3(x,y,z).sub(origin);
      return {center:[p.dot(axes.right),-p.dot(axes.up),p.dot(axes.normal)],radius};
    });
  }
  return receiverEdges(meshes,{mask,origin:scene(projector.center),normal:scene(axes.normal.toArray()),
    right:scene(axes.right.toArray()),up:scene(axes.up.toArray()),
    limits:[aspect[0]*projector.size/2,aspect[1]*projector.size/2,projector.depth]});
}
