// Install the Rust generator's original accessor data once per shape during replay.
import {Euler,Quaternion,Color} from 'three';
import {profile} from './mesh-profiles.mjs';
import {profiles} from './public/chromove-workbench-tools.mjs';
import {primitiveGlb} from './primitive-model.mjs';
import {unpack,writer,encodeMesh} from './mesh-glb.mjs';
import {loftMesh} from './mesh-loft.mjs';
import {validAction} from './public/chromove-workbench-tools.mjs';

// Keep section coordinates in Chromove units in the replay stack. Arachne's
// generator accepts millimetres. Translation belongs to the glTF node only.
function loftTemplate(design){
  if(!validAction('chromove_loft',{replaceStarter:false,parts:[design]}))throw Error('放样记录无效');
  const sections=design.sections.map(({center,radii})=>[...center,...radii].map(x=>x*1000));
  const mesh=loftMesh({sections,position:[0,0,0],segments:design.segments??24,count:design.subdivisions??6,twist:design.twist,cap:true});
  const doc={buffers:[{}],bufferViews:[],accessors:[],materials:[{}]};
  const out=writer(doc,Buffer.alloc(0));
  doc.meshes=[{primitives:[encodeMesh(mesh,out)]}];
  return {doc,bin:out.binary()};
}
import {modelTemplates} from './public/model-templates.mjs';

export const primitiveKey=op=>op.shape==='loft'?'loft:'+JSON.stringify([op.design.sections,op.design.twist,op.design.segments??24,op.design.subdivisions??6]):op.shape+(op.uvLayout===3?':metric':'');

export async function prepareScenePrimitives(file,steps){
  const shapes=new Map(steps.filter(step=>step.type==='addPrimitive').map(step=>[primitiveKey(step),step]));
  const templates=new Map(),chunks=[file.bin];
  let length=file.bin.length;
  for(const [key,step] of shapes){
    const profiled=Object.hasOwn(profiles,step.shape);
    const template=step.shape==='loft'?loftTemplate(step.design):unpack(await primitiveGlb(profiled?'sphere':step.shape,step.uvLayout===3));
    if(profiled)profile(template,step.shape);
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
    if(op.shape!=='loft'){
      const a=doc.accessors[template.primitive.attributes.POSITION];
      node.scale=[size[0],size[2],size[1]].map((v,i)=>{
        const extent=a.max[i]-a.min[i];
        return extent>1e-7?v/extent:1;
      });
      const [rx,ry,rz]=rotation.map(v=>v*Math.PI/180);
      const basis=new Quaternion().setFromEuler(new Euler(-Math.PI/2,0,0));
      node.rotation=basis.clone().multiply(new Quaternion().setFromEuler(new Euler(rx,ry,rz,'XYZ'))).multiply(basis.invert()).toArray();
    }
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
