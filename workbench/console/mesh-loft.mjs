import {meshCapacity} from './mesh-capacity.mjs';
import {Vector2,Vector3} from 'three';
import {loftBuffer} from './public/uv-selection-geometry.mjs';

// Sections are Z-up centre coordinates and two semi-axes, in millimetres.
// Parallel transport avoids flips when the guide passes through an inflection.
export function loftMesh({sections,segments,count,position,twist,cap}){
  if(!Array.isArray(sections)||sections.length<2||
    !Number.isInteger(segments)||segments<3||!Number.isInteger(count)||count<1||
    !Number.isFinite(twist)||Math.abs(twist)>3600||
    !Array.isArray(position)||position.length!==3||!position.every(Number.isFinite))throw Error('曲线放样参数无效');
  meshCapacity('曲线放样',(count*(sections.length-1)+1)*segments,3072);
  if(!sections.every(row=>Array.isArray(row)&&row.length===5&&row.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e7)&&row[3]>0&&row[4]>0))
    throw Error('每个截面需要 XYZ 和两个正半径');
  const steps=count*(sections.length-1),faces=new Map();
  const data=loftBuffer(sections,segments,count,position,twist);
  const vertices=Array.from({length:data.length/6},(_,i)=>({
    p:new Vector3().fromArray(data,i*6),n:new Vector3().fromArray(data,i*6+3)
  }));
  // Retain the editable corner IDs, split UV seam and flat cap normals.
  const corner=(i,j)=>{
    const id=i*segments+j%segments;
    return {id,p:vertices[id].p,n:vertices[id].n.clone(),
      uv:new Vector2(.01+.98*j/segments,.01+(cap?.72:.98)*i/steps)};
  };
  for(let i=0;i<steps;i++)for(let j=0;j<segments;j++)
    faces.set(faces.size,[corner(i,j),corner(i,j+1),corner(i+1,j+1),corner(i+1,j)]);
  if(cap)for(const i of [0,steps]){
    const face=Array.from({length:segments},(_,j)=>{
      const a=2*Math.PI*j/segments,id=i*segments+j;
      return {id,p:vertices[id].p,uv:new Vector2((i?.42:.15)+.115*Math.cos(a),.865+.115*Math.sin(a))};
    });
    faces.set(faces.size,i?face:face.reverse());
  }
  return {faces,nextVertex:vertices.length,nextFace:faces.size};
}
