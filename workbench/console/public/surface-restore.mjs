// SPDX-License-Identifier: GPL-3.0-only
import {tr,postImpact} from './surface-impact.mjs';
import {protectionDialog,protectionMessage} from './layer-protection.mjs';

const el=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
export const restoreTitle=()=>tr('从快照局部恢复…','Restore from snapshot…','スナップショットから部分復元…');
const errors={
  missing_layer:['图层缺失','Missing layer','レイヤーがありません'],
  missing_slot:['贴图组缺失','Missing texture set','テクスチャセットがありません'],
  locked_layer:['图层已锁定','Locked layer','レイヤーはロック中です'],
  locked_reference:['引用层已锁定','Locked reference','参照先はロック中です'],
  linked_layer:['需先解除联动','Detach the link first','先にリンクを解除してください'],
  reference_changed:['锚点引用变化','Anchor changed','アンカーが変更されました'],
  scope_changed:['表面范围变化','Coverage changed','範囲が変更されました'],
  unverified_range:['缺少可核实的范围','Unverified coverage','範囲を検証できません'],
  selection_changed:['选区已变','Selection changed','選択範囲が変更されました'],
  uv_changed:['UV 已变','UV changed','UV が変更されました']
};
export function restoreDialog(doc,slot,layerId,refresh){
  const {dialog,body,message,footer}=protectionDialog(restoreTitle());
  dialog.id='surface-restore';
  const snapshots=doc.paint.designSystem?.versions?.items.filter(s=>s.state)??[];
  const select=el('select'),choices=el('div'),preview=el('button',tr('预览影响','Preview impact','影響を確認'));
  const restore=el('button',tr('恢复所选','Restore selected','選択項目を復元'));
  select.dataset.noCustomSelect='';
  for(const s of snapshots)select.append(new Option(s.name+' · r'+s.revision,s.id));
  const recent=snapshots.findLast(s=>s.kind==='snapshot');
  if(recent)select.value=recent.id;
  const keep=el('small',tr('只恢复颜色和勾选的材质值，保留当前变换。','Restore colour and checked material values. Keep current transforms.','色と選択した材質値を復元し、現在の変形を維持します。'));
  body.append(select,keep,choices);footer.append(preview,restore);
  let plan,controller,entries=[];
  function reset(){
    controller?.abort();plan=null;restore.disabled=true;message.replaceChildren();
  }
  function choose(host,title,on=false){
    const row=el('label'),box=el('input');
    row.style.display='block';box.type='checkbox';box.checked=on;
    row.append(box,' '+title);host.append(row);return box;
  }
  function render(){
    reset();entries=[];choices.replaceChildren();
    const s=snapshots.find(s=>s.id===select.value)?.state;
    if(!s){
      preview.disabled=true;message.textContent=tr('请先保存设计快照','Save a design snapshot first','先にスナップショットを保存してください');return;
    }
    const ranges=[...(s.surfaceRanges??[])];
    if(!ranges.some(r=>r.layerId===layerId&&r.slot===slot))ranges.unshift({slot,layerId});
    for(const r of ranges){
      const layers=r.slot===s.material?s.layers:s.textureSets?.[r.slot]?.layers??[];
      const old=layers.find(l=>l.id===r.layerId);
      const selected=choose(choices,r.slot+'  /  '+(old?.name??r.layerId),r.layerId===layerId&&r.slot===slot);
      const options=el('div');options.style.paddingLeft='22px';choices.append(options);
      const mask=choose(options,tr('同时取回旧蒙版','Include previous mask','旧マスクも復元'));
      const refs=layers.filter(l=>l.maskEffects?.some(e=>e.kind==='anchor'&&e.source===r.layerId));
      const effects=refs.map(l=>[l.id,choose(options,'↳ '+l.name)]);
      entries.push(()=>selected.checked?{slot:r.slot,layerId:r.layerId,restoreMask:mask.checked,
        effects:effects.filter(([,box])=>box.checked).map(([id])=>id)}:null);
    }
  }
  select.onchange=render;choices.onchange=reset;render();
  function fail(e){reset();message.textContent=tr('未恢复，请重新检查','No changes. Check again','未復元。再確認してください')+' · '+protectionMessage(e.message)}
  preview.onclick=async()=>{
    reset();const request=controller=new AbortController();
    const q={revision:doc.revision,snapshotId:select.value,targets:entries.map(f=>f()).filter(Boolean)};
    if(!q.targets.length)return;
    try{
      const result=await postImpact(doc.id,{...q,action:'restore-preview'},request.signal);
      if(request.signal.aborted)return;
      for(const r of result.ranges)message.append(el('div',r.slot+' · '+r.writable+' px'));
      for(const item of result.changes)message.append(el('div',item.name+' · '+item.old.join(', ')+' → '+item.restore.join(', ')));
      for(const ref of result.references)message.append(el('div','↳ '+ref.name+' · '+(ref.selected?tr('恢复','Restore','復元'):tr('保持引用','Keep link','参照維持'))));
      for(const problem of result.conflicts)message.append(el('div',tr(...(errors[problem.code]??errors.scope_changed))+' · '+(problem.layerId??protectionMessage(problem.reason??problem.code))));
      restore.disabled=!!result.conflicts.length;
      if(!restore.disabled)plan={...q,token:result.token,requestId:crypto.randomUUID(),action:'restore'};
    }catch(e){if(!request.signal.aborted)fail(e)}
  };
  restore.onclick=async()=>{
    if(!plan)return;
    restore.disabled=true;
    try{await postImpact(doc.id,plan);dialog.close();await refresh()}catch(e){fail(e)}
  };
  dialog.onclose=()=>{reset();dialog.remove()};
}
