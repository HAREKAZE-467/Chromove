// SPDX-License-Identifier: GPL-3.0-only
// Keep parent opacity, visibility, masks, ordering and group effects in the
// compositor. A clipped layer's base is sampled separately, without its parents,
// so ancestors do not attenuate the alpha twice.
export function linkedLayers(layers,key){
  const layer=layers.find(l=>'layer/'+l.id===key);
  if(!layer||!layer.visible||layer.kind==='adjustment')return null;
  const byId=new Map(layers.map(l=>[l.id,l])),keep=new Set([layer.id]);
  for(let parent=layer.parentId;parent!=null;){
    const item=byId.get(parent);
    if(!item?.visible||item.kind!=='group'||keep.has(parent)||item.clipped)return null;
    keep.add(parent);parent=item.parentId;
  }
  if(layer.kind==='group'){
    if(layer.clipped)return null;
    const children=new Map();
    for(const l of layers){
      if(!children.has(l.parentId))children.set(l.parentId,[]);
      children.get(l.parentId).push(l.id);
    }
    const queue=[layer.id];
    for(const id of queue)for(const child of children.get(id)??[]){
      if(keep.has(child))return null;
      keep.add(child);queue.push(child);
    }
  }
  let clip;
  if(layer.clipped){
    for(let i=layers.indexOf(layer)-1;i>=0;i--){
      const base=layers[i];
      if((base.parentId??null)!==(layer.parentId??null)||base.clipped)continue;
      if(!base.visible||['adjustment','group'].includes(base.kind))return null;
      clip={...base};delete clip.parentId;break;
    }
    if(!clip)return null;
  }
  return {layers:layers.filter(l=>keep.has(l.id)).map(l=>l===layer&&clip?{...l,clipped:false}:l),clip};
}
