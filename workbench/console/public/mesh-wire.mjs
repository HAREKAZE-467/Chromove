// SPDX-License-Identifier: GPL-3.0-only
// A padded UTF-8 header followed by contiguous little-endian 32-bit arrays.
export const previewType='application/vnd.chromove.mesh-v1';
const fields=['positions','normals','uvs','indices','affected'];
const types=[Float32Array,Float32Array,Float32Array,Uint32Array,Uint32Array];

export function meshChunks(result){
  const chunks=[];
  const parts=result.parts.map(part=>{
    const meta={...part,lengths:[]};
    for(const [i,key] of fields.entries()){
      const a=part[key];
      if(!(a instanceof types[i]))throw Error('预览数组类型无效');
      meta.lengths.push(a.length);
      chunks.push(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));
      delete meta[key];
    }
    return meta;
  });
  const head=new TextEncoder().encode(JSON.stringify({...result,parts}));
  const frame=new Uint8Array(4+Math.ceil(head.length/4)*4);
  new DataView(frame.buffer).setUint32(0,head.length,true);
  frame.set(head,4);
  return [frame,...chunks];
}

export function readMesh(buffer){
  const invalid=()=>{throw Error('网格预览数据不完整');};
  if(buffer.byteLength<4)invalid();
  const bytes=new DataView(buffer).getUint32(0,true);
  let offset=4+Math.ceil(bytes/4)*4;
  if(offset>buffer.byteLength)invalid();
  const result=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,bytes)));
  if(!Array.isArray(result?.parts))invalid();
  for(const part of result.parts){
    if(part.encoding!=='binary32'||part.lengths?.length!==fields.length)invalid();
    for(const [i,key] of fields.entries()){
      const n=part.lengths[i];
      if(!Number.isSafeInteger(n)||n<0||n>(buffer.byteLength-offset)/4)invalid();
      part[key]=new types[i](buffer,offset,n);
      offset+=n*4;
    }
    delete part.lengths;
    const vertices=part.positions.length/3;
    if(!Number.isInteger(vertices)||part.normals.length!==vertices*3||part.uvs.length!==vertices*2||part.indices.length%3)invalid();
    for(const i of part.indices)if(i>=vertices)invalid();
    for(const i of part.affected)if(i>=part.indices.length/3)invalid();
  }
  if(offset!==buffer.byteLength)invalid();
  return result;
}