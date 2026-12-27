// A resource drag carries its originating project and revision across editor instances.
export const assetDragType='application/x-arachne-asset';
const originType='application/x-arachne-asset-origin';
let current=null,localAsset=null;
export function startAssetDrag(transfer,{id,projectId,revision,asset}){
  localAsset=asset?JSON.stringify(asset):null;
  current={id,projectId,revision};
  transfer.setData(assetDragType,id);
  transfer.setData(originType,JSON.stringify({projectId,revision}));
  transfer.effectAllowed='copy';
}
export const currentAssetDrag=()=>current;
export function endAssetDrag(){current=null;localAsset=null;}
export const hasAssetDrag=transfer=>!!transfer?.types.includes(assetDragType);
export function readAssetDrag(transfer,doc,allowUnchanged=false){
  if(!hasAssetDrag(transfer)||!doc)return null;
  let origin;try{origin=JSON.parse(transfer.getData(originType));}catch{return null;}
  const id=transfer.getData(assetDragType);
  if(!origin||origin.projectId!==doc.id||!Object.hasOwn(doc.paint.assets,id))return null;
  if(origin.revision!==doc.revision){
    // Only for a live internal drag. Never accept a stale external transfer.
    if(!allowUnchanged||!localAsset||current?.id!==id||current.projectId!==doc.id||
       current.revision!==origin.revision||!(doc.revision>origin.revision)||
       JSON.stringify(doc.paint.assets[id])!==localAsset)return null
    return {id,projectId:doc.id,revision:doc.revision}
  }
  return {id,projectId:origin.projectId,revision:origin.revision};
}
