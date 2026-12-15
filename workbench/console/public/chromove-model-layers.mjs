// SPDX-License-Identifier: GPL-3.0-only
export const defaults=Object.freeze({
  yaw:32,pitch:22,roll:0,lens:52,distance:5.5,light:-35,intensity:2.1,rig:'soft',
  finish:'paint',transparent:true,background:'#e1dcd4',shadow:true,size:1024
});
export function viewSettings(input){
  const s={...defaults,...input};
  if(!input||Object.keys(input).some(k=>!Object.hasOwn(defaults,k))||
    !['soft','daylight','edge'].includes(s.rig)||!['paint','source','clay'].includes(s.finish)||
    ![512,1024,2048,4096].includes(s.size)||typeof s.transparent!=='boolean'||typeof s.shadow!=='boolean'||
    typeof s.background!=='string'||!/^#[0-9a-f]{6}$/i.test(s.background))throw Error('模型视图参数无效');
  for(const [k,min,max] of [['yaw',-180,180],['pitch',-89,89],['roll',-180,180],['lens',18,125],
    ['distance',2,15],['light',-180,180],['intensity',0,6]])
    if(!Number.isFinite(s[k])||s[k]<min||s[k]>max)throw Error('镜头或灯光参数超出范围');
  return s;
}
export function viewFor(paint,documentId,id){
  if(!id||!documentId)return;
  return paint.modelViews?.find(v=>v.documentId===documentId&&(v.layerId===id||v.shadowId===id||v.backgroundId===id));
}
export function reconcileViews(paint){
  if(!paint.modelViews)return;
  paint.modelViews=paint.modelViews.filter(v=>{
    const layers=paint.imageDocuments?.[v.documentId]?.layers??[];
    const body=layers.find(l=>l.id===v.layerId);
    if(body?.kind!=='image'||body.asset!==v.asset||body.embedded)return false;
    if(v.shadowId&&!layers.some(l=>l.id===v.shadowId&&l.kind==='image'&&l.asset===v.shadowAsset&&!l.embedded)){
      delete v.shadowId;delete v.shadowAsset;v.settings.shadow=false;
    }
    if(v.backgroundId&&!layers.some(l=>l.id===v.backgroundId&&l.kind==='image'&&l.asset===v.backgroundAsset&&!l.embedded)){
      delete v.backgroundId;delete v.backgroundAsset;v.settings.transparent=true;
    }
    return true;
  });
  if(!paint.modelViews.length)delete paint.modelViews;
}
export function validateViews(paint){
  if(paint.modelViews===undefined)return;
  if(!Array.isArray(paint.modelViews)||paint.modelViews.length>128)throw Error('工程最多支持 128 个模型视图');
  const used=new Set();
  for(const v of paint.modelViews){
    const opts=viewSettings(v.settings);
    if(!/^[0-9a-f]{64}$/.test(v.key)||typeof v.documentId!=='string'||opts.shadow!==!!v.shadowId||opts.transparent===!!v.backgroundId)
      throw Error('模型视图记录无效');
    for(const [id,asset] of [[v.layerId,v.asset],...(opts.shadow?[[v.shadowId,v.shadowAsset]]:[]),...(opts.transparent?[]:[[v.backgroundId,v.backgroundAsset]])]){
      const layer=paint.imageDocuments?.[v.documentId]?.layers?.find(l=>l.id===id);
      const tag=JSON.stringify([v.documentId,id]);
      if(used.has(tag)||!layer||layer.kind!=='image'||layer.asset!==asset||!paint.assets?.[asset])
        throw Error('模型图层绑定已失效');
      used.add(tag);
    }
  }
}
