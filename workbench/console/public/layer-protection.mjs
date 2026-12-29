// SPDX-License-Identifier: GPL-3.0-only
import {postImpact,tr} from './surface-impact.mjs';

const node=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text??''});
export const lockTitle=()=>tr('细分锁定…','Layer protection…','個別ロック…');
const names={
  position:['位置与变换','Position and transform','位置と変形'],
  content:['内容与颜色','Content and colour','内容と色'],
  material:['材质通道','Material channels','マテリアル'],
  surface:['表面范围与蒙版','Surface and mask','表面範囲とマスク']
};
export function protectionMessage(error){
  const match=/locked_(position|content|material|surface|target) · (.+)/.exec(error);
  if(!match)return error;
  const key=names[match[1]]??['图层','Layer','レイヤー'];
  return tr('已锁定','Locked','ロック中')+' · '+tr(...key)+' · '+match[2];
}
export function protectionDialog(title){
  const dialog=node('dialog'),head=node('strong',title),body=node('div'),message=node('div'),footer=node('div');
  dialog.style.cssText='background:#232529;border:1px solid #494d55;border-radius:10px;width:min(400px,85vw);color:#f0f2f5;box-shadow:0 12px 48px #0009;font:14px/1.8 system-ui;padding:20px;max-height:85vh;overflow:auto';
  body.style.cssText='display:grid;gap:8px;margin:14px 0';
  message.style.cssText='overflow-wrap:anywhere;color:#efb672';
  footer.style.cssText='display:flex;justify-content:flex-end;gap:8px;margin-top:12px';
  const cancel=node('button',tr('取消','Cancel','キャンセル'));
  cancel.onclick=()=>dialog.close();footer.append(cancel);
  dialog.append(head,body,message,footer);
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);dialog.showModal();
  return {dialog,body,message,footer};
}
export function editProtection(doc,layer,refresh){
  const slot=doc.source.material,layerId=layer.id;
  const {dialog,body,message,footer}=protectionDialog(lockTitle()+'  ·  '+layer.name);
  dialog.id='layer-protection';
  const current=doc.paint.designSystem?.layerLocks?.find(l=>l.slot===slot&&l.layerId===layerId);
  const fields=[];
  for(const [key,labels] of Object.entries(names)){
    const line=node('label'),box=node('input');
    box.type='checkbox';box.value=key;box.checked=!!current?.fields.includes(key);fields.push(box);
    line.append(box,'  '+tr(...labels));body.append(line);
  }
  body.append(node('small',tr('同样约束批量编辑、实例刷新与候选方案。','Also applies to batches, linked instances and trials.','一括編集・インスタンス更新・候補にも適用します。')));
  const save=node('button',tr('保存','Save','保存'));footer.append(save);
  save.onclick=async()=>{
    save.disabled=true;
    try{
      await postImpact(doc.id,{revision:doc.revision,action:'locks',slot,layerId,fields:fields.filter(b=>b.checked).map(b=>b.value)});
      dialog.close();await refresh();
    }catch(e){message.textContent=tr('未更改，请重新打开','Unchanged. Reopen the panel','未変更。開き直してください')+' · '+e.message;save.disabled=false}
  };
}
