// SPDX-License-Identifier: GPL-3.0-only
export function panels(separate=false,seam=false){
  const arrays=[new Float32Array([-.47,-.5,0,.47,-.5,0,.47,.5,0,-.47,.5,0]),
    new Float32Array([0,0,1,0,0,1,0,0,1,0,0,1]),new Float32Array([0,1,1,1,1,0,0,0]),new Uint16Array([0,1,2,0,2,3])];
  const left=arrays[0],right=left.slice();
  for(let i=0;i<left.length;i+=3){left[i]-=.5;right[i]+=.5;}
  const middle=left.slice();for(let i=0;i<middle.length;i+=3)middle[i]+= .5;
  for(let i=0;i<left.length;i+=3){left[i]-=.5;right[i]+=.5;}
  if(seam)for(let i=0;i<left.length;i+=3){
    left[i]=i===0||i===9?-1:0;
    right[i]=left[i]+1;
    middle[i]=left[i]+2;
  }
  arrays.push(right,middle);
  const bytes=Buffer.concat(arrays.map(a=>Buffer.from(a.buffer)));let offset=0;
  const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],
    nodes:[{name:'Twin panels',mesh:0}],
    meshes:[{primitives:[0,1,2].map(material=>({attributes:{POSITION:material?material+3:0,NORMAL:1,TEXCOORD_0:2},indices:3,material}))}],
    materials:['Shell','Latch','Handle'].map(name=>({name,doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[.24,.24,.24,1],roughnessFactor:.65,metallicFactor:0}})),
    buffers:[{uri:'panels.bin',byteLength:bytes.length}],bufferViews:arrays.map(a=>{const view={buffer:0,byteOffset:offset,byteLength:a.byteLength};offset+=a.byteLength;return view;}),
    accessors:arrays.map((a,i)=>({bufferView:i,componentType:i===3?5123:5126,count:i===3?6:4,type:['VEC3','VEC3','VEC2','SCALAR','VEC3','VEC3'][i],...([0,4,5].includes(i)?{min:[a[0],-.5,0],max:[a[3],.5,0]}:{})}))};
  const form=new FormData();form.append('model',new Blob([JSON.stringify(gltf)]),'panels.gltf');form.append('attachment',new Blob([bytes]),'panels.bin');
  return form;
}
