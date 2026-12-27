// SPDX-License-Identifier: GPL-3.0-only
export function guardPanel({run,call,current,active,applyDraft,accept}){
  const root=document.createElement('section'),check=document.createElement('button'),apply=document.createElement('button'),preview=document.createElement('img'),note=document.createElement('div');
  root.hidden=true;root.style.margin='10px 0';
  check.type=apply.type='button';check.textContent='检查冲突范围';apply.textContent='跳过冲突区域并应用';
  preview.alt='共享 UV 风险区域';preview.hidden=true;
  preview.style.cssText='max-width:100%;max-height:210px;background:#172331';
  note.style.cssText='font-size:12px;line-height:1.5;margin:6px 0';
  const details=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('div');
  summary.textContent='各贴图的写入范围';details.append(summary,list);details.hidden=true;
  root.append(check,apply,note,details,preview);
  let ticket=null;
  const token=()=>{const a=active(),p=current();return [p.id,p.revision,a.id,a.version].join(':');};
  function reset(){details.hidden=true;details.open=false;list.replaceChildren();ticket=null;preview.hidden=apply.hidden=true;preview.removeAttribute('src');note.textContent='先查看哪些位置会影响其他表面。跳过这些位置只对本次应用生效。';}
  reset();
  check.onclick=()=>run(async signal=>{
    reset();const d=active(),p=current(),key=token();
    const r=await call(p,'preflight-guarded',{revision:p.revision,designId:d.id,baseVersion:d.version},signal);
    signal.throwIfAborted();if(key!==token())throw Error('工程已变化，请重新预检。');
    if(!r.guard)throw Error(r.conflict?.message||'无法生成共享 UV 遮罩。');
    preview.src='data:image/png;base64,'+r.guard.maskPng;preview.hidden=false;
    const touched=r.targets?.reduce((n,t)=>n+(t.touched?.pixels||0),0);
    note.textContent=r.guard.levels+' 层 · 共享原 UV 像素 '+r.guard.riskPixels+' · 整面避让 '+r.guard.omitted+' 面 · 红色为其余避让区域（含 4 px 边距）。'+
      (r.autoBase?'小件底色 '+r.autoBase.color+' · '+r.autoBase.faces+' 面中整面避让 '+r.autoBase.omitted+' 面。':'')+
      (r.applyReady?'本次涉及 '+touched+' 个原图像素。':'预检未通过。'+(r.conflict?.message||r.block?.message||''));
    for(const [index,t] of (r.guard.targets??[]).entries()){
      const row=document.createElement('p');
      const id=typeof t.target==='string'?t.target:JSON.stringify(t.target??index+1);
      row.textContent=id+' · '+t.side+' px · 共享 '+t.riskPixels+' px · 避开 '+t.omitted+' 面 · 瓦片偏移 '+(t.shiftedOwners||0)+' 面 · 周期片 '+(t.periodicPieces||0);
      row.style.overflowWrap='anywhere';list.append(row);
    }
    details.hidden=!list.childElementCount;
    if(!r.applyReady||!touched||!r.candidateFingerprint)return '没有可确认的回贴结果';
    ticket={key,fingerprint:r.candidateFingerprint};apply.hidden=false;return '避让预检通过，请核对后单独确认。';
  });
  apply.onclick=()=>run(async signal=>{
    if(!ticket||token()!==ticket.key)throw Error('请重新预检。');
    const d=active(),result=await applyDraft(d,current(),signal,{guardFingerprint:ticket.fingerprint});
    const updated=result?.document?.paint?.surfaceDesigns?.find(x=>x.id===d.id);
    if(!updated)throw Error('未收到回贴结果，请重开工程核对。');
    reset();accept(result.document,updated);return '已按避让结果回贴，素材画布保持原样。';
  });
  function sync(show,busy){
    root.hidden=!show||!applyDraft;check.disabled=apply.disabled=busy;
    if(ticket)try{if(ticket.key!==token())reset();}catch{reset();}
  }
  return {root,sync,reset};
}