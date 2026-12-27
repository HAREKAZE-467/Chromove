// SPDX-License-Identifier: GPL-3.0-only
export const linkedId=(type,id)=>'d4-trim-'+type+'-'+id;
export const reserved=id=>/^d4-trim-[sd]-/.test(id);
export const validInk=s=>typeof s==='string'&&/^#[0-9a-f]{6}$/i.test(s);
export const key=id=>id.join(':');
export function companion(paint,type,item){
  if(!item?.id)return null;
  const s=paint.surfaceSelections?.find(row=>row.id===linkedId(type,item.id));
  if(!s||s.modelSha256!==item.modelSha256||item.uvSha256&&s.uvSha256!==item.uvSha256)return null;
  const art=new Set(item.faces.map(f=>key(f.id)));
  const faces=s.faces.filter(f=>!art.has(key(f.id)));
  if(!faces.length)return null;
  return {faces,color:s.name.match(/#[a-f0-9]{6}$/i)?.[0]??'#30353b'};
}
export function resolvedInk(image,fallback){
  // Document layers are ordered bottom to top. Ignore ornamental rectangles.
  for(const l of image?.layers??[]){
    if(l.visible===false||l.opacity!==1||l.blend!=='normal'||l.maskEnabled||l.shape?.kind!=='rectangle'||!validInk(l.shape.fill))continue;
    const s=l.shape,k=(l.scale??1)/Math.max(s.width,s.height);
    if(!Number.isFinite(k)||Math.abs(l.rotation??0)>1e-6||s.cornerRadius>0)continue;
    const side=Math.max(image.width,image.height);
    if(s.width*k*(l.stretch?.[0]??1)+1e-6>=image.width/side+2*Math.abs(l.x-.5)&&
       s.height*k*(l.stretch?.[1]??1)+1e-6>=image.height/side+2*Math.abs(l.y-.5))return s.fill;
  }
  return fallback;
}
export function forDraft(paint,draft){
  const aux=companion(paint,'d',draft);
  if(!aux)return null;
  return {...aux,color:resolvedInk(paint.imageDocuments?.[draft.imageDocumentId],aux.color)};
}
export function dominant(data){
  const bins=new Map();
  let best;
  for(let i=0;i<data.length;i+=4){
    if(data[i+3]<220)continue;
    const code=(data[i]>>4)*256+(data[i+1]>>4)*16+(data[i+2]>>4);
    let bin=bins.get(code);
    if(!bin){bin={rgb:[0,0,0],n:0};bins.set(code,bin);}
    for(let j=0;j<3;j++)bin.rgb[j]+=data[i+j];
    if(++bin.n>(best?.n??0))best=bin;
  }
  return best?'#'+best.rgb.map(x=>Math.round(x/best.n).toString(16).padStart(2,'0')).join(''):null;
}
export async function authoredInk(doc,target,signal){
  const stack=doc.source.material===target?doc.paint.layers:doc.paint.textureSets?.[target]?.layers;
  const layers=(stack??[]).filter(l=>l.visible!==false&&l.opacity>0&&l.kind==='fill'&&l.channels?.color&&
    !l.id.startsWith('surface-')&&!l.mask&&!/底图参考|原车|原厂|参考图|reference|^WT\s/i.test(l.name??''));
  const solid=layers.find(l=>!l.maps?.color&&validInk(l.values?.color));
  if(solid)return solid.values.color;
  const map=layers.find(l=>/^[a-f0-9]{64}$/i.test(l.maps?.color))?.maps.color;
  if(map){
    try{
      const res=await fetch('/api/projects/'+encodeURIComponent(doc.id)+'/paint/assets/'+map,{signal});
      if(res.ok){
        const bitmap=await createImageBitmap(await res.blob(),{resizeWidth:160,resizeHeight:160,resizeQuality:'pixelated'});
        try{
          const ctx=new OffscreenCanvas(160,160).getContext('2d');
          ctx.drawImage(bitmap,0,0);
          const ink=dominant(ctx.getImageData(0,0,160,160).data);
          if(ink)return ink;
        }finally{bitmap.close();}
      }
    }catch(err){if(signal.aborted)throw err;}
  }
  return '#30353b';
}
