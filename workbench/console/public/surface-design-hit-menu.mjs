// SPDX-License-Identifier: GPL-3.0-only
import {materialLayerRows} from './paint-layer-tree.mjs';

export function orderedDraftHits(doc,hits){
  const rows=new Map();
  return hits.map(({draft,target,uv,faceId})=>{
    if(!rows.has(target)){
      const stack=target===doc?.source?.material?doc.paint:doc?.paint?.textureSets?.[target];
      const ordered=materialLayerRows(stack?.layers??[]);
      rows.set(target,new Map(ordered.map(({layer,visible,lockOwner},i)=>[layer.id,{index:i,visible,layer,lockOwner}])));
    }
    const output=draft.outputs?.find(item=>item.target===target), layer=rows.get(target).get(output?.layerId);
    return {draft,target,uv,faceId,rank:layer?.index??Infinity,visible:layer?.visible??false,
      layerId:layer?.layer.id??null,layerName:layer?.layer.name??null,locked:Boolean(layer?.lockOwner)};
  }).sort((a,b)=>a.rank-b.rank||a.draft.name.localeCompare(b.draft.name,'zh-CN')||a.draft.id.localeCompare(b.draft.id));
}

// Outline thumb, not saved artwork, and no additional export/load/writes.
// Keep it bounded and choose pieces over the entire saved outline.
export function chartThumb(draft){
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('viewBox','0 0 '+draft.width+' '+draft.height);
  let count=0;
  for(const f of draft.faces)count+=f.coverage.length;
  const stride=Math.max(1,Math.ceil(count/64));
  let i=0,path='';
  for(const {coverage,designUv} of draft.faces)for(const tri of coverage){
    if(i++%stride)continue;
    const coords=tri.map(q=>[0,1].map(axis=>q.reduce((sum,x,j)=>sum+x*designUv[j][axis],0)*[draft.width,draft.height][axis]));
    if(coords.flat().every(Number.isFinite))path+='M'+coords.map(p=>p.map(x=>x.toFixed(2)).join(',')).join('L')+'Z';
  }
  const shape=document.createElementNS(ns,'path');shape.setAttribute('d',path);shape.setAttribute('fill','currentColor');
  svg.append(shape);
  return svg;
}
