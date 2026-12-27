import {floatingPanel} from './floating-panel.mjs';
// SPDX-License-Identifier: GPL-3.0-only
// Use the live buttons so disabled state, keyboard commands and editor ownership agree.
function node(tag,css,text=''){
  const el=document.createElement(tag);
  el.className=css;el.textContent=text;return el;
}
let serial=0;
export function dropdown(label,kind,parts,options={}){
  const trigger=node('button','cm-switch',label);
  trigger.type='button';trigger.dataset.popup=kind;
  const panel=node('div','cm-flyout');
  panel.setAttribute('role','group');panel.setAttribute('aria-label',label);
  panel.popover='auto';panel.id='cm-panel-'+ ++serial;panel.dataset.panel=kind;
  trigger.popoverTargetElement=panel;
  trigger.setAttribute('aria-controls',panel.id);
  trigger.setAttribute('aria-expanded','false');
  panel.append(...parts);
  function position(){
    const rect=trigger.getBoundingClientRect();
    const x=options.end?rect.right-panel.offsetWidth:rect.left;
    panel.style.left=Math.max(5,Math.min(x,innerWidth-panel.offsetWidth-6))+'px';
    panel.style.top=(rect.bottom+panel.offsetHeight+6<innerHeight?rect.bottom+5:Math.max(4,rect.top-panel.offsetHeight-5))+'px';
  }
  function close(){if(panel.matches(':popover-open'))panel.hidePopover()}
  panel.addEventListener('beforetoggle',e=>{
    trigger.setAttribute('aria-expanded',String(e.newState==='open'));
    if(e.newState==='open'){
      requestAnimationFrame(()=>{if(panel.matches(':popover-open'))position()});
      window.addEventListener('resize',close);
    }else window.removeEventListener('resize',close);
  });
  panel.addEventListener('toggle',()=>{if(panel.matches(':popover-open'))position()});
  panel.addEventListener('click',e=>{
    if(e.target.closest('button:enabled')&&!e.target.closest('.custom-select'))close();
  },true);
  panel.addEventListener('change',e=>{if(e.target.tagName==='SELECT')close()});
  const choices=()=>[...panel.querySelectorAll('button:enabled,select:enabled')].filter(c=>c.getClientRects().length);
  trigger.addEventListener('keydown',e=>{
    if(!['ArrowDown','ArrowUp'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    if(!panel.matches(':popover-open'))panel.showPopover();
    position();choices().at(e.key==='ArrowUp'?-1:0)?.focus();
  });
  panel.addEventListener('keydown',e=>{
    if(e.target.matches('input,select,summary'))return;
    if(e.key==='Escape'){close();trigger.focus();e.preventDefault();e.stopPropagation();return}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
    const rows=choices(),i=rows.indexOf(e.target);
    if(!rows.length)return;
    e.preventDefault();e.stopPropagation();
    rows[e.key==='Home'?0:e.key==='End'?rows.length-1:(i+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length].focus();
  },true);
  return {trigger,panel};
}
export function mountApplicationBar(){
  const header=document.querySelector('.paint-menubar');
  const area=header.querySelector('.area-switch'),views=header.querySelector('#studio-views');
  const project=header.querySelector('.project-tools'),title=header.querySelector('.window-project-title');
  header.querySelector('#u-work')?.remove();
  const labels={material:'涂装设计',drawing:'素材编辑',modeling:'涂装设计 · 建模'};
  const model=header.querySelector('#u-model');
  const paint=area.querySelector('[data-area-mode=material]'),paintTitle=paint.title;
  for(const b of area.querySelectorAll('[data-area-mode]'))b.textContent=labels[b.dataset.areaMode];
  area.querySelector('#poster-workspace').textContent='摄影与海报';
  const work=dropdown('工作区','workspace',[node('div','cm-label','工作区'),area,node('div','cm-label','画布视图'),views],{end:true});
  work.trigger.id='u-work';
  const drawing=area.querySelector('[data-area-mode=drawing]');
  const quick=node('button','cm-artwork-link'),shortcut=node('kbd','','Esc'),caption=node('span','');
  quick.id='cm-open-artwork';quick.type='button';quick.append(caption,shortcut);
  const resume=node('button','cm-artwork-link','返回摄影棚');
  resume.id='cm-resume-studio';resume.type='button';resume.hidden=true;
  resume.onclick=()=>area.querySelector('#poster-workspace').click();
  const back=()=>document.getElementById('workspace').dataset.drawingFrom==='modeling'?model:paint;
  quick.onclick=()=>{(drawing.getAttribute('aria-pressed')==='true'?back():drawing).click();};
  function sync(){
    const modeling=model.getAttribute('aria-pressed')==='true';
    const shooting=area.querySelector('#poster-workspace').getAttribute('aria-pressed')==='true';
    const current=modeling?model:area.querySelector('[data-area-mode][aria-pressed=true]');
    resume.hidden=shooting||!modeling||!document.body.hasAttribute('data-photo-model');
    resume.disabled=area.querySelector('#poster-workspace').disabled;
    const inside=!shooting&&current===drawing;
    quick.disabled=!current||(inside?back():drawing).disabled;
    shortcut.hidden=!inside;
    caption.textContent=inside?(back()===model?'返回建模':'返回涂装'):'素材编辑';
    quick.title=inside?'退出素材编辑 · Esc':'打开素材画布，可新建或切换文档';
    paint.title=modeling?'退出建模模式，返回涂装设计':paintTitle;
    paint.toggleAttribute('data-model-parent',modeling);
    const label=shooting?'摄影与海报':labels[current?.dataset.areaMode]||'工作区';
    work.trigger.disabled=!current||current.disabled;
    work.trigger.textContent=label;
    work.trigger.title=shooting?'切换工作区':modeling?'建模模式 · 选择涂装设计返回':'切换工作区和画布视图 · Ctrl + PageUp / PageDown';
    work.trigger.setAttribute('aria-label','工作区 · '+label);
    const heading=work.panel.querySelectorAll('.cm-label')[1];if(heading.hidden!==views.hidden)heading.hidden=views.hidden;
  }
  const observer=new MutationObserver(sync);
  observer.observe(document.body,{attributeFilter:['data-photo-model']});
  observer.observe(model,{attributeFilter:['disabled','aria-pressed']});
  observer.observe(work.panel,{subtree:true,attributeFilter:['disabled','aria-pressed','hidden']});
  const options=dropdown('选项','options',[header.querySelector('.project-save-settings'),header.querySelector('#agent-follow')],{end:true});
  options.trigger.setAttribute('aria-label','自动保存与跟随设置');
  options.trigger.title='自动保存与跟随设置';
  options.trigger.innerHTML='<svg class="chrome-icon" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 6h4m4 0h8M2 14h8m4 0h4"/><circle cx="8" cy="6" r="2"/><circle cx="12" cy="14" r="2"/></svg>';
  options.panel.addEventListener('toggle',()=>{if(!options.panel.matches(':popover-open'))options.panel.querySelector('details').open=false});
  const auto=options.panel.querySelector('#project-autosave');
  const syncAuto=()=>{options.trigger.classList.toggle('cm-manual',!auto.checked);options.trigger.title=(auto.checked?'自动保存已开启':'自动保存已关闭')+' · 自动保存与跟随设置'};
  options.trigger.addEventListener('pointerenter',syncAuto);
  auto.addEventListener('change',syncAuto);
  const strip=node('nav','cm-application');
  strip.setAttribute('aria-label','工作区及偏好');
  strip.append(resume,quick,work.trigger,work.panel,options.trigger,options.panel);
  project.before(strip);
  if(!document.documentElement.hasAttribute('data-windows-titlebar')){
    const update=()=>{title.textContent=document.title;title.hidden=false};
    new MutationObserver(update).observe(document.querySelector('title'),{childList:true,characterData:true,subtree:true});update();
  }
  header.classList.add('cm-compact');
  sync();syncAuto();
}
export function mountToolOptions(ctx,toolbar,parts){
  const {toggle,regions,picks,agent,compare,viewButton,bookmarks}=parts;
  const root=ctx.root;
  root.classList.add('cm-design');
  picks.dataset.noCustomSelect='';
  const panel=node('div','cm-drafts');
  parts.stage.append(panel);
  const drafts=floatingPanel({stage:parts.stage,panel,signal:parts.signal,key:'drafts',title:'设计稿',side:'left',
    groups:[['设计稿',picks,regions,compare,agent]]});
  drafts.toggle.dataset.popup='drafts';drafts.toggle.hidden=false;
  drafts.toggle.title='重开设计稿、设计区域、比较展开方案与设计视角接力';
  toggle.after(drafts.toggle);
  for(const el of [regions,compare,agent])el.addEventListener('click',drafts.hide);
  picks.addEventListener('change',drafts.hide);
  parts.signal.addEventListener('abort',()=>panel.remove(),{once:true});
  viewButton.dataset.cmExtra='';bookmarks.dataset.cmExtra='';
  const more=node('button','cm-extras','更多');
  more.type='button';more.title='视图、机位、操纵器、叠加层与透视';
  const set=open=>{
    root.classList.toggle('cm-expanded',open);
    more.textContent=open?'收起':'更多';
    more.setAttribute('aria-expanded',String(open));
  };
  set(false);
  more.onclick=()=>set(!root.classList.contains('cm-expanded'));
  toolbar.append(more);
  parts.signal.addEventListener('abort',()=>root.classList.remove('cm-design','cm-expanded'),{once:true});
}
export function mountShading(group,buttons){
  const choices=[...buttons.values()];
  const menu=dropdown('着色方式','shading',choices,{end:true});
  for(const b of choices)b.append(node('span','cm-shade-name',b.getAttribute('aria-label')||b.title));
  group.prepend(menu.trigger,menu.panel);
  return mode=>{
    const selected=buttons.get(mode);
    if(!selected)return;
    const label=selected.getAttribute('aria-label')||selected.title;
    menu.trigger.textContent=label.split(' · ')[0];
    menu.trigger.title='着色方式 · '+label;
  };
}