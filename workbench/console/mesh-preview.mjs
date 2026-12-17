import {polygonNormal,triangles} from './mesh-glb.mjs';

export function previewGeometry(mesh,indexed){
  if(indexed==='binary32')return binaryGeometry(mesh);
  const positions=[],normals=[],uvs=[],indices=[],affected=[];
  for(const face of mesh.faces.values()){
    const base=positions.length/3,normal=polygonNormal(face);
    const append=c=>{
      positions.push(c.p.x,c.p.y,c.p.z);
      normals.push(...(c.n??normal).toArray());
      uvs.push(c.uv.x,c.uv.y);
    };
    if(indexed)face.forEach(append);
    for(const tri of triangles(face)){
      if(mesh.affected?.has(face))affected.push(indexed?indices.length/3:positions.length/9);
      for(const i of tri){
        if(indexed)indices.push(base+i);
        else append(face[i]);
      }
    }
  }
  if(!indexed)return {positions,normals,uvs,affected};
  const pack=(values,Type)=>Buffer.from(Type.from(values).buffer).toString('base64');
  return {encoding:'indexed32',positions:pack(positions,Float32Array),normals:pack(normals,Float32Array),
    uvs:pack(uvs,Float32Array),indices:pack(indices,Uint32Array),affected:pack(affected,Uint32Array)};
}

// Fill final typed buffers directly. Each polygon owns its UV seam corners.
function binaryGeometry(mesh){
  let vertices=0,count=0,marked=0;
  for(const face of mesh.faces.values()){
    const n=face.sourceTriangles?.length??face.length-2;
    vertices+=face.length;count+=n;
    if(mesh.affected?.has(face))marked+=n;
  }
  const positions=new Float32Array(vertices*3),normals=new Float32Array(vertices*3);
  const uvs=new Float32Array(vertices*2),indices=new Uint32Array(count*3),affected=new Uint32Array(marked);
  let v=0,index=0,mark=0;
  for(const face of mesh.faces.values()){
    const base=v,normal=polygonNormal(face);
    for(const corner of face){
      corner.p.toArray(positions,v*3);
      (corner.n??normal).toArray(normals,v*3);
      corner.uv.toArray(uvs,v*2);
      v++;
    }
    for(const tri of triangles(face)){
      if(mesh.affected?.has(face))affected[mark++]=index/3;
      for(const i of tri)indices[index++]=base+i;
    }
  }
  if(index!==indices.length||mark!==affected.length)throw Error('预览三角面数量不符');
  return {encoding:'binary32',positions,normals,uvs,indices,affected};
}
