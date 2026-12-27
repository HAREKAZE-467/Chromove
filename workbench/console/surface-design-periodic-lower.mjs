// SPDX-License-Identifier: GPL-3.0-only
// Closed allowlist: any opaque future channel/graph/mask is unsupported.
const mainKeys=new Set(['id','name','kind','visible','opacity','blend','channels','values','x','y','scale','rotation','mask']);
const additional={fill:new Set(['maps']),decal:new Set(['image','space','uvScale']),paint:new Set(['strokes'])};
const valueKeys=new Set(['color','metallic','roughness','height','emission','ao','alpha','normal']);
function record(record,predicate){
  return record===undefined||(record&&typeof record==='object'&&!Array.isArray(record)&&Object.entries(record).every(([k,v])=>valueKeys.has(k)&&predicate(v,k)));
}
function uvValues(value,key){
  return (typeof value==='number'&&Number.isFinite(value))||
    (['color','emission'].includes(key)&&typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value))||
    (key==='normal'&&Array.isArray(value)&&value.length===3&&value.every(Number.isFinite));
}
function imageAsset(v){return typeof v==='string'&&v.length>0&&v.length<256;}
function allowed(layer){
  if(!layer||!Object.hasOwn(additional,layer.kind)||
     !Object.keys(layer).every(k=>mainKeys.has(k)||additional[layer.kind].has(k))||
     layer.mask!=null||(layer.x??.5)!==.5||(layer.y??.5)!==.5||(layer.scale??1)!==1||
     (layer.rotation??0)!==0||(layer.blend??'normal')!=='normal'||
     !record(layer.channels,value=>typeof value==='boolean')||!record(layer.values,uvValues))return false;
  if(layer.kind==='paint')return layer.strokes===undefined||Array.isArray(layer.strokes)&&!layer.strokes.length;
  if(layer.kind==='fill')return record(layer.maps,imageAsset);
  return layer.space==='uv'&&imageAsset(layer.image)&&
    (layer.uvScale===undefined||Array.isArray(layer.uvScale)&&layer.uvScale.length===2&&layer.uvScale.every(v=>v===1));
}
export function verifyPeriodicLower(doc,view,composition){
  if(doc.source?.format!=='glb'||doc.source.preservedSurface||doc.modeling?.steps?.length||
     doc.paint.uvTransfers?.length||view.paint.uvTransfers?.length||composition.paint?.uvTransfers?.length||
     view.paint.materialGraph!=null||composition.paint?.materialGraph!=null||composition.materialPlan!=null||
     (composition.fillMaterialPlans!=null&&(typeof composition.fillMaterialPlans!=='object'||
       Object.keys(composition.fillMaterialPlans).length>0))||
     !record(view.paint.base,uvValues)||!record(view.paint.baseChannels,v=>typeof v==='boolean')||
     !Array.isArray(view.paint.layers)||!view.paint.layers.every(allowed)||
     !Array.isArray(composition.paint?.layers)||!composition.paint.layers.every(allowed))return false;
  return true;
}
