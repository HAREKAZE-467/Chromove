// SPDX-License-Identifier: GPL-3.0-only
// A placement always references the master by content id. Proxies are disposable.
export function checkMaster(previous,next){
  if(!previous?.width||!previous.height||!next?.width||!next.height)throw Error('无法读取原件尺寸');
  if(next.width*previous.height!==previous.width*next.height)
    throw Error('宽高比不同，请先对齐原画布，避免改变投影范围');
  if(next.width<previous.width)throw Error('新文件的分辨率较低，请选择同尺寸或更清晰的原件');
}
// Only retry the fixed target and revision approved in this foreground dialog.
export async function submitArtwork(send,request,ask=message=>window.confirm(message)){
  try{return await send(request);}
  catch(error){
    const target=request.decalTarget;
    if(!target||target.copy||target.confirmDowngrade||!error.message?.includes('禁止降低原稿分辨率'))throw error;
    if(!ask(error.message+'。继续会降低当前贴花清晰度，高清原稿仍保留在工程素材中。确认继续？'))throw error;
    return send({...request,decalTarget:{...target,confirmDowngrade:true}});
  }
}
export function sourceWarnings(doc,slots){
  const result=new Map();
  for(const slot of slots){
    const stack=slot===doc?.source?.material?doc.paint:doc?.paint?.textureSets?.[slot];
    const byId=new Map((stack?.layers||[]).map(l=>[l.id,l]));
    for(const layer of byId.values()){
      if(layer.kind!=='decal'||layer.text||!layer.projector)continue;
      let node=layer,hidden=false;
      for(let i=0;node&&i<byId.size;i++,node=byId.get(node.parentId)){
        if(node.visible===false||node.opacity===0){hidden=true;break;}
      }
      const a=doc.paint.assets?.[layer.image];
      if(!hidden&&a?.width&&Math.max(a.width,a.height)<=1024)
        result.set(layer.image,layer.name+' · '+a.width+' × '+a.height);
    }
  }
  return [...result.values()];
}

// Only direct, foreground replacements are eligible for resolution approval.
// Bind the decision to the exact source, destination and receiver in this revision.
export function confirmReplacements(doc,request,ask=message=>window.confirm(message)){
  if(!doc||request?.revision!==doc.revision||!Array.isArray(request.operations))return request;
  const approved=[],sizes=new Set();
  for(const action of request.operations){
    const scoped=action.op==='textureSet',edit=scoped?action.edit:action;
    if(edit?.op!=='update'||!edit.patch?.image)continue;
    const slot=scoped?action.name:doc.source.material;
    const stack=slot===doc.source.material?doc.paint:doc.paint.textureSets?.[slot];
    const layer=stack?.layers.find(l=>l.id===edit.id);
    const source=doc.paint.assets[layer?.image],target=doc.paint.assets[edit.patch.image];
    if(!source||!target||!(source.width>target.width||source.height>target.height))continue;
    approved.push({slot,id:layer.id,from:layer.image,to:edit.patch.image});
    sizes.add(target.width+'×'+target.height);
  }
  if(!approved.length)return request;
  if(!ask('所选图层中有 '+approved.length+' 层会降低原稿分辨率，新图为 '+[...sizes].join('、')+
      '。高清原稿将保留在工程中。确认替换？'))throw Error('已取消替换，原稿未改变');
  return {...request,confirmedReplacements:approved};
}
