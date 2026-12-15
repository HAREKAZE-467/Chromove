// SPDX-License-Identifier: GPL-3.0-only
// A cylindrical sheet with continuous UVs and a known half angle.
export function panels(){
  const positions=[],uv=[],indices=[];
  for(let j=0;j<=32;j++){
    const u=j/32,a=(2*u-1)*Math.PI/3;
    for(const v of [0,1]){
      positions.push(Math.sin(a),Math.cos(a)-1,v-.5);
      uv.push(u,v);
    }
    if(j){const i=2*j-2;indices.push(i,i+3,i+2,i,i+1,i+3);}
  }
  const arrays=[new Float32Array(positions),new Float32Array(uv),new Uint16Array(indices)];
  const bytes=Buffer.concat(arrays.map(a=>Buffer.from(a.buffer)));let offset=0;
  const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'Panels',mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},indices:2,material:0}]}],
    materials:[{name:'Paper',doubleSided:true}],
    buffers:[{uri:'panels.bin',byteLength:bytes.length}],
    bufferViews:arrays.map(a=>{const v={buffer:0,byteOffset:offset,byteLength:a.byteLength};offset+=a.byteLength;return v;}),
    accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:66,min:[-.866026,-.5,-.5],max:[.866026,0,.5]},
      {bufferView:1,componentType:5126,type:'VEC2',count:66},{bufferView:2,componentType:5123,type:'SCALAR',count:192}]};
  const form=new FormData();form.append('model',new Blob([JSON.stringify(gltf)]),'panels.gltf');
  form.append('attachment',new Blob([bytes]),'panels.bin');return form;
}
