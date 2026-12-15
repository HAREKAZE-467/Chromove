// SPDX-License-Identifier: GPL-3.0-only
import {uvTopology,uvBounds} from './uv-topology.mjs';

export const signedArea=([[a,b],[c,d],[e,f]])=>(c-a)*(f-b)-(d-b)*(e-a);

// Singular value ratio of the surface -> UV map. Invariant to scale and rotation.
export function distortion([[u,v],[x,y],[a,b]],[ab,ac,bc,area]){
  const dot=(ab+ac-bc)/2,det=Math.abs((x-u)*(b-v)-(y-v)*(a-u));
  if(!(det*area>1e-18))return Infinity;
  const t=((ab*((a-u)**2+(b-v)**2)+ac*((x-u)**2+(y-v)**2))-2*dot*((x-u)*(a-u)+(y-v)*(b-v)))/(area*det);
  return (t+Math.sqrt(Math.max(0,t*t-4)))/2;
}

export function adjustLayout(layout,{method,selection,mode}){
  const {points,groups,triangles,edges}=uvTopology(layout);
  if(!Array.isArray(selection)||!selection.length||!Number.isInteger(mode)||!groups[mode]||
     selection.some(i=>!Number.isSafeInteger(i)||!groups[mode][i]))throw Error('请重新选择 UV');
  const selected=new Set(selection),ids=new Set(selection.flatMap(i=>groups[mode][i]));
  const edits=new Map();
  if(method==='cut'&&mode===2){
    const outside=new Set();
    for(const t of triangles)if(!selected.has(t.face))for(const i of t.ids)outside.add(i);
    if(![...ids].some(i=>outside.has(i)))throw Error('选中区域已经独立');
    // A tiny inset makes both sides selectable, even along the tile border.
    const centers=new Map();
    for(const t of triangles)if(selected.has(t.face))for(const i of t.ids)if(outside.has(i)){
      if(!centers.has(i))centers.set(i,[0,0,0]);
      const sum=centers.get(i);
      for(const j of t.ids){sum[0]+=points[j][0];sum[1]+=points[j][1];sum[2]++;}
    }
    for(const [i,sum] of centers)edits.set(i,points[i].map((v,j)=>v+(sum[j]/sum[2]-v)*.025));
  }else if(method==='sew'&&mode===1){
    const physical=layout.flatMap((part,i)=>part.physical.map(key=>i+':'+key));
    const pairs=new Map();
    for(const edge of edges)if(edge.boundary){
      const key=edge.ids.map(i=>physical[i]).sort().join('|');
      if(!pairs.has(key))pairs.set(key,[]);
      pairs.get(key).push(edge);
    }
    for(const index of selected){
      const edge=edges[index],key=edge.ids.map(i=>physical[i]).sort().join('|'),pair=pairs.get(key);
      if(!edge.boundary||pair?.length!==2)throw Error('请选择有唯一对应边的接缝');
      const mate=pair.find(e=>e!==edge);
      for(const i of edge.ids){
        const j=mate.ids.find(j=>physical[j]===physical[i]);
        if(j==null||edits.has(i)&&edits.get(i)!==points[j])throw Error('接缝方向冲突，请分次缝合');
        if(!edits.has(j))edits.set(i,points[j]);
      }
    }
  }else if(method==='density'&&mode===3&&selected.size>=2){
    const areas=new Map(selection.map(id=>[id,[0,0]]));
    for(const t of triangles)if(selected.has(t.island)){
      const sum=areas.get(t.island);
      sum[0]+=Math.abs(signedArea(t.ids.map(i=>points[i])));sum[1]+=t.metric[3];
    }
    const densities=new Map();let target=Infinity;
    for(const [id,[uv,world]] of areas){
      const density=Math.sqrt(uv/world);
      if(!Number.isFinite(density)||density<=0)throw Error('存在零面积岛');
      densities.set(id,density);target=Math.min(target,density);
    }
    for(const [id,density] of densities){
      const {center}=uvBounds(points,groups[3][id]);
      for(const i of groups[3][id])edits.set(i,points[i].map((v,j)=>center[j]+(v-center[j])*target/density));
    }
  }else if(['alignU','alignV'].includes(method)&&mode<=1){
    const axis=method==='alignU'?0:1,{center}=uvBounds(points,ids);
    for(const i of ids){const p=points[i].slice();p[axis]=center[axis];edits.set(i,p);}
  }else throw Error('切缝请选面，缝合请选边，对齐请选点或边，统一密度请选多个岛');
  let at=0,changed=false;
  const coords=layout.map(part=>{
    const corners=[];
    for(let k=0;k<part.corners.length;k+=3){
      const {ids,face}=triangles[at++],before=ids.map(i=>points[i]);
      const after=ids.map(i=>(method!=='cut'||selected.has(face))&&edits.has(i)?edits.get(i).map(Math.fround):points[i]);
      const area=signedArea(before);
      if(Math.abs(area)>1e-15&&area*signedArea(after)<=0)throw Error('操作会压扁或翻转三角面，已取消');
      if(after.some((p,j)=>p.some((v,n)=>v!==before[j][n])))changed=true;
      corners.push(...after);
    }
    return corners;
  });
  if(!changed)throw Error('所选 UV 无需调整');
  return coords;
}
