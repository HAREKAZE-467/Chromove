// SPDX-License-Identifier: GPL-3.0-only
// Project operations only. No process launch, caller-supplied routes or filesystem access.
import {nativeActions} from './public/cli-native.mjs';
import {layerLockOwner} from './public/paint-layer-tree.mjs';
import {uvTopology} from './public/uv-topology.mjs';

const definitions=new Map(nativeActions.map(a=>[a.id,a]));
const requireValue=(ok,message,status=400)=>{
  if(!ok)throw Object.assign(Error(message),{status});
};
const index=n=>Number.isSafeInteger(n)&&n>=0;
const name=s=>typeof s==='string'&&s.trim()&&s.length<=512;
const page=({offset=0,limit=64,part=0})=>{
  requireValue(index(offset)&&index(limit)&&limit>=1&&limit<=512&&index(part),'offset、part 须为非负整数，limit 为 1…512');
  return {part,offset,rows:list=>list.slice(offset,offset+limit)};
};
function allowUV(doc) {
  const paint=doc.paint;
  requireValue(doc.source?.format==='glb'&&!doc.source.preservedSurface&&Array.isArray(paint?.layers)
    &&!paint.gameTemplate&&!paint.surfaceSelections?.length&&!paint.surfaceDesigns?.length
    &&!paint.designSystem?.layerLocks?.length&&!paint.protectedRegions?.length
    &&[paint,...Object.values(paint.textureSets??{})].every(t=>!t.layers?.length)
    &&Object.values(paint.sourceMaterials??{}).every(m=>!m.mark),
    '修改原始 UV 仅限无作品、选区、保护或模板的原生 GLB。可用 native.uv.plan 试算。',423);
}
function changesForUV(changes) {
  requireValue(Array.isArray(changes)&&changes.length>0&&changes.length<=1024,'changes 需要 1…1024 个图元');
  let count=0;
  return changes.map(({node,primitive,points}={})=>{
    requireValue(index(node)&&index(primitive)&&Array.isArray(points)&&points.length>0&&
      (count+=points.length)<=65536&&points.every(row=>Array.isArray(row)&&row.length===3&&
        index(row[0])&&row.slice(1).every(v=>Number.isFinite(v)&&v>=0&&v<=1)),
      '图元须指定 node、primitive 和 points [[顶点编号, u, v], …]，范围 0…1，最多 65536 点');
    return {node,primitive,points};
  });
}
function atlasOperation(material,args) {
  const {method='unwrap',angle=60,margin=8,rotate=true,normalize=false,keepSize=false,correct=false,mode,selection}=args;
  const operation={type:'uvAtlas',method,material};
  const indices=ids=>Array.isArray(ids)&&ids.length<=65536&&ids.every(index);
  if(['cut','sew','density','alignU','alignV'].includes(method)) {
    requireValue(index(mode)&&mode<=3&&indices(selection)&&selection.length,'请指定 mode 0…3 及选区序号 selection [i,…]');
    return {...operation,mode,selection};
  }
  requireValue(['pack','unwrap'].includes(method),'method 可选 unwrap、pack、cut、sew、density、alignU、alignV');
  requireValue(Number.isFinite(angle)&&angle>=1&&angle<=85&&index(margin)&&margin>=1&&margin<=128,
    'angle 范围 1…85 度，margin 为 1…128 像素整数');
  requireValue([rotate,normalize,keepSize,correct].every(v=>typeof v==='boolean')&&
    (!keepSize||method==='pack'&&!correct&&!normalize),'keepSize 仅适用于不校正、不归一化的 pack');
  if(selection!==undefined){
    requireValue(Array.isArray(selection)&&selection.every(indices)&&selection.some(ids=>ids.length),
      '请按各图元指定岛编号 selection [[i,…],…]');
    operation.selection=selection;
  }
  return {...operation,margin,rotate,normalize,correct,keepSize,...method==='unwrap'&&{angle}};
}

async function uvAction(id,args,{doc,revision,call}){
  const {material=doc.source?.material}=args;
  requireValue(name(material),'请指定已登记的 material');
  const mesh=input=>call('/paint/mesh-edit',{revision,...input});
  const {part,offset,rows}=page(args);
  if(id==='native.uv.layout'){
    const {inspect=false}=args;
    requireValue(typeof inspect==='boolean','inspect 应为布尔值');
    const result=await mesh({preview:true,uvMaterial:material,uvInspect:inspect});
    if(inspect){
      const {density,stretch,overlap,outside,mirrored,complete,texels}=result;
      return {revision,material,offset,triangles:stretch.length,texels,complete,
        density:rows(density),stretch:rows(stretch),overlap:rows(overlap),outside:rows(outside),
        mirrored:rows(mirrored),counts:{overlap:overlap.length,outside:outside.length,mirrored:mirrored.length}};
    }
    const {layout}=result;
    requireValue(layout[part],'图元序号超出范围');
    const {node,primitive,vertices,corners,islands}=layout[part];
    const topology=uvTopology(layout);
    return {revision,material,part,parts:layout.length,node,primitive,offset,vertices:rows(vertices),
      vertexCount:vertices.length,triangles:islands.length,islands:rows(islands),
      corners:corners.slice(offset*3,(offset+rows(islands).length)*3),
      groups:topology.groups.map(items=>({total:items.length,items:rows(items).map(ids=>({size:ids.length,ids:ids.slice(0,16)}))}))};
  }
  const preview=id==='native.uv.plan';
  if(!preview)allowUV(doc);
  const operation=id==='native.uv.edit'
    ?{type:'uvEdit',material,changes:changesForUV(args.changes),keepPaint:true}
    :atlasOperation(material,args);
  const result=await mesh({operation,preview});
  if(!preview)return {revision:result.revision,material,operation:operation.method??operation.type,undo:true};
  const {count,area,coords,fixed,adjusted}=result;
  requireValue(coords[part],'图元序号超出范围');
  return {revision,material,part,offset,count,area,fixed,adjusted,parts:coords.length,
    cornerCount:coords[part].length,coords:rows(coords[part])};
}
function decals(doc,slot=doc.source.material) {
  const paint=doc.paint;
  requireValue(name(slot)&&(slot===doc.source.material||Object.hasOwn(paint.textureSets??{},slot)),'贴图组不存在',404);
  const stack=(slot===doc.source.material?paint:paint.textureSets[slot]).layers;
  return {revision:doc.revision,slot,layers:stack.filter(l=>l.kind==='decal'&&!l.text&&l.image&&(l.projector||l.space==='uv'))
    .map(l=>({id:l.id,name:l.name,image:l.image,space:l.projector?'projection':'uv',x:l.x,y:l.y,scale:l.scale,rotation:l.rotation,
      lockedBy:layerLockOwner(stack,l)?.id??null,
      lockedFields:paint.designSystem?.layerLocks?.find(k=>k.slot===slot&&k.layerId===l.id)?.fields??[]}))};
}

export async function nativeAction(id,args,ctx){
  const {revision,doc,call}=ctx,definition=definitions.get(id);
  requireValue(definition,'未知工作台动作',404);
  requireValue(doc?.revision===revision,'工程已变化，请同步修订',409);
  requireValue(args&&typeof args==='object'&&!Array.isArray(args)&&Object.keys(args).every(k=>Object.hasOwn(definition.params,k)),
    '仅接受已登记参数');
  for(const key of definition.required)requireValue(args[key]!==undefined,'缺少参数 '+key);
  if(id.startsWith('native.uv.'))return uvAction(id,args,ctx);
  if(id==='native.decal.list')return decals(doc,args.slot);
  if(id==='native.mesh.history'){
    const {offset,rows}=page(args);
    const steps=await call('/paint/mesh-edit',{revision,history:true});
    return {revision,offset,total:steps.length,steps:rows(steps).map(({type,node,primitive},i)=>({index:offset+i,type,node,primitive}))};
  }
  const read=async(route,body)=>{
    const result=await call(route,body);
    requireValue(result.revision===undefined||result.revision===revision,'数据在查询期间发生变化',409);
    return Array.isArray(result)?{revision,items:result}:{...result,revision};
  };
  switch(id){
    case 'native.surface.binding':return read('/surface-design/binding');
    case 'native.surface.regions':return read('/surface-design/regions',{...args,revision});
    case 'native.surface.quality':
    case 'native.surface.visibility':{
      const {designId,...options}=args;
      return read(id.endsWith('.quality')?'/surface-design/quality':'/surface-design/visibility',{...options,draftId:designId,revision});
    }
    case 'native.texture.list':return read('/paint/texture-sets');
    case 'native.history.usage':return read('/paint/history-usage');
    case 'native.scene.index':return read('/paint/design-index');
    case 'native.scene.objects':return read('/paint/render-objects');
    default:throw Error('未登记的工作台动作');
  }
}
