// SPDX-License-Identifier: GPL-3.0-only
import {validPoses} from './studio-poses.mjs';
export const defaults=Object.freeze({
  yaw:32,pitch:22,roll:0,lens:52,shiftX:0,shiftY:0,distance:5.5,light:-35,intensity:2.1,rig:'soft',
  finish:'paint',transparent:true,background:'#e1dcd4',shadow:true,size:1024
});
export function viewSettings(input){
  const s={...defaults,...input};
  if(!input||Object.keys(input).some(k=>!Object.hasOwn(defaults,k)&&!['subject','sea','tide','wave','seaFrame','poses','bow','foam','wake','reverseWake'].includes(k))||
    !['soft','daylight','edge'].includes(s.rig)||!['paint','source','clay'].includes(s.finish)||
    ![512,1024,2048,4096].includes(s.size)||typeof s.transparent!=='boolean'||typeof s.shadow!=='boolean'||
    typeof s.background!=='string'||!/^#[0-9a-f]{6}$/i.test(s.background))throw Error('模型视图参数无效');
  for(const [k,min,max] of [['yaw',-180,180],['pitch',-89,89],['roll',-180,180],['lens',10,600],['shiftX',-100,100],['shiftY',-100,100],
    ['distance',2,60],['light',-180,180],['intensity',0,6]])
    if(!Number.isFinite(s[k])||s[k]<min||s[k]>max)throw Error('镜头或灯光参数超出范围');
  if('subject' in s&&(typeof s.subject!=='string'||!s.subject.length||s.subject.length>512))throw Error('取景物体无效');
  if(['sea','tide','wave'].some(k=>k in s)&&
    (s.sea!==true||![s.tide,s.wave].every(n=>Number.isInteger(n)&&n>=0&&n<=100)))throw Error('海面设置无效');
  if('seaFrame' in s){
    const a=s.seaFrame;
    if(!s.sea||!Array.isArray(a)||a.length!==5||!a.every(Number.isFinite)||a[1]<0||a[4]<=0)throw Error('海面基准无效');
  }
  if(['bow','foam','wake'].some(k=>k in s&&(!s.sea||!Number.isInteger(s[k])||s[k]<0||s[k]>100))||
     ('reverseWake'in s&&(!s.sea||typeof s.reverseWake!=='boolean')))throw Error('航迹设置无效');
  if('poses' in s&&!validPoses(s.poses))throw Error('部件姿态无效');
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
