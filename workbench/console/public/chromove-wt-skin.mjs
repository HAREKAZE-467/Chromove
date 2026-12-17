// SPDX-License-Identifier: GPL-3.0-only
import {sourceMessage} from './chromove-wt-status.mjs';

export function installSkin(root,desktop,importModel){
  const dialog=root.closest('dialog'),box=document.createElement('div');
  const button=text=>{const b=document.createElement('button');b.type='button';b.textContent=text;return b;};
  const choose=button('打开已有涂装 ZIP / BLK…'),select=document.createElement('select');
  const reportButton=button('保存贴图核对清单…');
  let report;
  reportButton.onclick=()=>{
    if(!report)return;
    const a=document.createElement('a');
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
    a.href=url;a.download='chromove-skin-report.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
  const note=document.createElement('small'),apply=button('创建二维多贴图工程'),cancel=button('取消读取');
  select.setAttribute('aria-label','涂装方案');note.setAttribute('aria-live','polite');
  note.style.whiteSpace='pre-line';box.dataset.wtSkin='';
  box.append(choose,select,cancel,note,reportButton,apply);root.insertBefore(box,root.querySelector('[data-wt-search]'));
  let generation=0,data;
  function clear(){
    generation++;data=report=null;reportButton.hidden=true;choose.disabled=false;
    select.replaceChildren();apply.hidden=select.hidden=cancel.hidden=true;note.textContent='';
  }
  clear();
  cancel.onclick=()=>{clear();void desktop.wtPlugin('skin-cancel',{});};
  dialog.addEventListener('close',cancel.onclick);
  function problem(reply){
    if(reply?.status==='unfocused')return '请先将 Chromove 切换到前台，再打开涂装。';
    return reply?.status==='skin-error'?'无法读取涂装。请核对 BLK、同名文件、引用路径和包大小。':sourceMessage(reply?.status);
  }
  choose.onclick=async()=>{
    clear();choose.disabled=true;
    const ticket=generation;
    try{
      const r=await desktop.wtPlugin('skin-list',{});
      if(ticket!==generation||r?.status==='cancelled')return;
      if(r?.status!=='ok')throw Error(problem(r));
      for(const [i,item] of r.items.entries())select.add(new Option(item.name+' · '+(item.error||item.count+' 条映射'),i));
      select.hidden=false;
      select.onchange=async()=>{
        const step=++generation,index=select.selectedIndex;
        data=report=null;reportButton.hidden=apply.hidden=true;
        if(r.items[index].error){note.textContent=r.items[index].error;return;}
        select.disabled=choose.disabled=true;cancel.hidden=false;
        note.textContent='正在检查引用并解码贴图…';
        try{
          const reply=await desktop.wtPlugin('skin-build',{ticket:r.ticket,index});
          if(step!==generation)return;
          if(reply?.status!=='ok')throw Error(problem(reply));
          const {slots,issues}=reply.report;
          report={scheme:r.items[index].name,gameVerified:false,...reply.report};
          reportButton.hidden=false;
          const size=s=>s.width+'×'+s.height+' · '+s.mips+' 级 · 参考 '+s.preview.join('×');
          note.textContent=[...slots.flatMap(s=>[s.slot+' · '+size(s.colorSource),
            s.normal?s.normal+' · '+size(s.normalSource):'未绑定材质图，仅颜色']),...issues,
            '按原始贴图名建立平面参考，最长边 2048。原件不变，未验证游戏效果。'].join('\n');
          if(slots.length){
            const id=slots[0].slot.replace(/_c$/,'')||'skin';
            data={row:{id,zh:r.items[index].name},reply};apply.hidden=false;
          }
        }catch(e){if(step===generation)note.textContent=e.message;}
        finally{if(step===generation){select.disabled=choose.disabled=false;cancel.hidden=true;}}
      };
      select.disabled=false;
      await select.onchange();
    }catch(e){if(ticket===generation)note.textContent=e.message;}
    finally{if(ticket===generation)choose.disabled=false;}
  };
  apply.onclick=async()=>{
    const step=generation;
    if(!data)return;
    apply.disabled=select.disabled=choose.disabled=true;
    try{
      await importModel(data.row,data.reply,note,'已建立 '+data.reply.report.slots.length+' 组二维贴图',()=>step===generation&&dialog.open);
    }catch(e){if(step===generation)note.textContent=e.message;}
    finally{apply.disabled=select.disabled=choose.disabled=false;}
  };
}
