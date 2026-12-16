// Install the Rust generator's original accessor data once per shape during replay.
import {Euler,Quaternion,Color} from 'three';
import {primitiveGlb} from './primitive-model.mjs';
import {unpack} from './mesh-glb.mjs';
import {modelTemplates} from './public/model-templates.mjs';

export const primitiveKey=op=>op.shape+(op.uvLayout===3?':metric':'');

export async function prepareScenePrimitives(file,steps){
  const shapes=new Map(steps.filter(step=>step.type==='addPrimitive').map(step=>[primitiveKey(step),step]));
  const templates=new Map(),chunks=[file.bin];
  let length=file.bin.length;
  for(const [key,step] of shapes){
    const template=unpack(await primitiveGlb(step.shape,step.uvLayout===3));
    const {doc,bin}=template,viewOffset=file.doc.bufferViews.length,accessorOffset=file.doc.accessors.length;
    const padding=(4-length%4)%4;
    length+=padding;
    for(const view of doc.bufferViews)file.doc.bufferViews.push({...view,byteOffset:length+(view.byteOffset??0)});
    for(const accessor of doc.accessors)file.doc.accessors.push({...accessor,bufferView:accessor.bufferView+viewOffset});
    chunks.push(Buffer.alloc(padding),bin);length+=bin.length;
    const primitive=doc.meshes[0].primitives[0];
    for(const key of Object.keys(primitive.attributes))primitive.attributes[key]+=accessorOffset;
    primitive.indices+=accessorOffset;
    templates.set(key,{primitive,material:doc.materials[0]});
  }
  if(shapes.size)file.bin=Buffer.concat(chunks,length);
  return templates;
}

function unusedName(items,base){
  const names=new Set(items.map(item=>item.name));
  let name=base;
  for(let n=1;names.has(name);n++)name=base+'.'+String(n).padStart(3,'0');
  return name;
}

export function appendScenePrimitive(doc,templates,op){
  if(op.starter&&(op.node!==0||doc.nodes.length!==1||doc.nodes[0].mesh==null||doc.materials?.length!==1))
    throw Error('初始立方体已改变');
  if(!op.starter&&op.node!==doc.nodes.length)throw Error('新增物体与建模记录的节点编号不一致');
  const template=templates.get(primitiveKey(op)),name=unusedName(doc.nodes,op.design?.name??modelTemplates[op.shape]);
  const materials=doc.materials??=[];
  let material;
  if(op.starter||!doc.nodes.length&&doc.asset.extras?.arachneEmptyScene&&materials.length===1){
    // The first mesh takes the new project's unused primary material.
    material=0;
    delete doc.asset.extras?.arachneEmptyScene;
  }else{
    const materialName=unusedName(materials,name+'材质');
    material=materials.push({...template.material,name:materialName,extras:{sourceMaterial:materialName}})-1;
  }
  const mesh=doc.meshes.push({name,primitives:[{...structuredClone(template.primitive),material}]})-1;
  const [x,y,z]=op.position;
  const node={name,mesh,translation:[x,z,-y]};
  if(op.design){
    const {size,rotation,color}=op.design;
    const a=doc.accessors[template.primitive.attributes.POSITION];
    node.scale=[size[0],size[2],size[1]].map((v,i)=>{
      const extent=a.max[i]-a.min[i];
      return extent>1e-7?v/extent:1;
    });
    const [rx,ry,rz]=rotation.map(v=>v*Math.PI/180);
    const basis=new Quaternion().setFromEuler(new Euler(-Math.PI/2,0,0));
    node.rotation=basis.clone().multiply(new Quaternion().setFromEuler(new Euler(rx,ry,rz,'XYZ'))).multiply(basis.invert()).toArray();
    const mat=materials[material];
    mat.pbrMetallicRoughness={...mat.pbrMetallicRoughness,baseColorFactor:[...new Color(color).toArray(),1],metallicFactor:0,roughnessFactor:.55};
  }
  if(op.starter)doc.nodes[0]=node;
  else{
    doc.nodes.push(node);
    (doc.scenes[doc.scene??0].nodes??=[]).push(op.node);
  }
  return name;
}
