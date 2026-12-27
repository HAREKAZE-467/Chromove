// SPDX-License-Identifier: GPL-3.0-only
import {compositionKey} from './text-input.mjs';

const byId=id=>document.getElementById(id);
const panels=[
  ['library','素材库','F6'],['layers','图层','F7'],['properties','属性','F8'],
  ['textureSets','贴图组',''],['scene','模型结构','F9']
];
const drawing={layers:'imageLayers',properties:'imageProperties'};
const tools=[
  ['view','移动工具 · 选择与移动贴花','M4 3l5 16 3-6 6-3z M14 18h7m-3-3v6'],
  ['adjust-decal','自由变换 · Ctrl+T','M5 8v8m3 3h8m3-3V8M8 5h8 M3 3h4v4H3z M17 3h4v4h-4z M3 17h4v4H3z M17 17h4v4h-4z'],
  ['place','放置贴花','M3 5h18v14H3z M4 17l6-6 4 4 3-3 4 4 M15 8h1v1h-1z'],
  ['select','多边形套索 · Shift+L','M4 8V4h4m3 0h2m3 0h4v4m0 3v2m0 3v4h-4m-3 0h-2m-3 0H4v-4m0-3v-2'],
  ['paint','画笔 · B','M10 14C9 11 18 3 21 3c0 4-7 12-9 13z M10 14c-6-2-3 6-7 6 7 2 11-2 7-6z'],
  ['eraser','橡皮擦 · E','M3 14l10-11 8 7-10 11H9z M7 10l8 7 M9 21h12'],
  ['pen','钢笔 · 编辑路径','M4 20l3-12 7-2 4 4-2 7z M4 20l7-7 M13 4l2-2 7 7-2 2z M11 11h2v2h-2z'],
  ['mask','蒙版画笔','M3 5h18v14H3z M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0'],
  ['fillLayer','新建填充图层','M11 3l9 9-8 8-9-9z M7 3l5 5M4 12h15m1 5q-4 5 0 5t0-5'],
  ['new','新建素材画布','M4 3h11l5 5v13H4z M15 3v6h5M8 14h8m-4-4v8']
];
function button(label,title,action){
  const b=document.createElement('button');
  b.type='button';b.title=title;b.textContent=label;b.onclick=action;return b;
}
export function installStudio(host,hooks,bridge,getAreas){
  const abort=new AbortController(),{signal}=abort,views=byId('studio-views'),docks=byId('studio-docks');
  const rail=document.createElement('nav');
  rail.id='studio-tools';rail.setAttribute('aria-label','表面创作工具');host.append(rail);
  const menu=byId('window-menu').querySelector('.paint-menu-content');
  const delivery=byId('studio-export'),source=byId('open-delivery');
  const panelButtons=[],menuButtons=[];
  let layout={name:'',visible:[]};
  const typeFor=key=>layout.name==='drawing'?(drawing[key]||key):key;
  function toggle(key){
    const areas=getAreas(),type=typeFor(key);
    const opening=!layout.visible.includes(type);
    if(!areas.togglePanel(type))areas.openEditor(type,{placement:key==='library'?undefined:'sidebar'});
    if(key==='library'&&opening&&layout.name!=='modeling'&&layout.visible.includes(type))hooks.showAssetLibrary();
    byId('window-menu').open=false;
  }
  for(const [key,label,shortcut] of panels){
    const action=()=>toggle(key),title=label+(shortcut?' · '+shortcut:'');
    const b=button(label,title,action);b.dataset.dock=key;docks.append(b);panelButtons.push(b);
    const m=key==='textureSets'?byId('open-texture-sets'):button(label,title,action);
    if(shortcut){const k=document.createElement('kbd');k.textContent=shortcut;m.append(k);}
    m.dataset.dock=key;menu.insertBefore(m,byId('open-workspace-layouts'));menuButtons.push(m);
  }
  const focus=button('专注模式','专注模式 · Tab',()=>getAreas().toggleFocus());
  focus.innerHTML+=' <kbd>Tab</kbd>';menu.insertBefore(focus,byId('reset-docks'));
  function render(event){
    layout=event.detail;
    const {visible,name,focusMode}=layout;
    rail.querySelector('[data-tool=eraser]').hidden=!visible.includes('uv')&&!visible.includes('viewport');
    const mode=visible.includes('uv')?visible.includes('viewport')?'both':'uv':'viewport';
    views.hidden=name!=='material'||focusMode;
    rail.hidden=views.hidden;
    for(const b of views.children)b.setAttribute('aria-pressed',String(b.dataset.canvas===mode));
    for(const b of [...panelButtons,...menuButtons]){
      b.hidden=name==='drawing'&&['textureSets','scene'].includes(b.dataset.dock);
      b.setAttribute('aria-pressed',String(visible.includes(typeFor(b.dataset.dock))));
    }
    focus.setAttribute('aria-pressed',String(focusMode));
    syncTools();
  }
  const area=kind=>host.querySelector('.area-layout > :not([inert]) .editor-area[data-editor="'+kind+'"],.area-layout > .editor-area[data-editor="'+kind+'"]');
  function syncTools(){
    const view=area('viewport'),uv=area('uv');
    const selected=uv?.querySelector('[data-studio-uv][aria-pressed=true]')?.dataset.studioUv;
    const tool=selected&&selected!=='view'?selected:view?.dataset.studioMode||'view';
    const mode=tool==='surface-design'||tool==='polygon'?'select':tool;
    for(const b of rail.children)if(b.dataset.tool)b.setAttribute('aria-pressed',String(mode===b.dataset.tool));
  }
  host.addEventListener('studio-layout',render,{signal});
  host.addEventListener('studio-tool',syncTools,{signal});
  host.addEventListener('click',e=>{if(e.target.closest('[data-studio-uv]'))queueMicrotask(syncTools);},{signal});
  for(const b of views.children)b.onclick=()=>getAreas().designView(b.dataset.canvas);
  async function choose(key){
    const areas=getAreas();
    if(hooks.busy()||!hooks.read())return;
    if(key==='new')return bridge.newArtwork();
    if(key==='fillLayer'){byId('fill').click();return;}
    if(key==='pen'&&!area('uv'))areas.designView('both');
    if(key==='select')key='polygon';
    if(key==='adjust-decal'&&area('uv')&&areas.editors().some(e=>e.transformImage?.()))return;
    if(['adjust-decal','place'].includes(key)&&!area('viewport'))areas.designView('both');
    const uv=area('uv')?.querySelector('[data-studio-uv="'+key+'"]');
    if(uv&&(!['eraser','polygon'].includes(key)||areas.active?.kind!=='viewport'||!area('viewport'))){uv.click();return;}
    if(key==='paint')return bridge.pairedBrush('paint');
    const view=areas.editors().find(e=>e.kind==='viewport'&&e.isReady?.());
    await view?.chooseMode?.(key);
  }
  const captions={eraser:'橡皮',select:'选区',pen:'钢笔',mask:'蒙版',new:'新建',view:'移动','adjust-decal':'变换',place:'贴花',paint:'画笔',fillLayer:'填充'};
  for(const [key,label,path] of tools){
    const b=button('',label,()=>void choose(key).catch(e=>hooks.error(e.message)));
    b.dataset.tool=key;b.setAttribute('aria-label',label);
    b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';
    if(captions[key]){
      const caption=document.createElement('span');
      caption.textContent=captions[key];b.append(caption);
    }
    rail.append(b);
  }
  // In simple mode reveal secondary tools in place. Keep the selected tool visible.
  const more=button('', '选区、钢笔、蒙版和新建画布',()=>{
    const expanded=more.getAttribute('aria-expanded')!=='true';
    more.setAttribute('aria-expanded',String(expanded));
    more.lastElementChild.textContent=expanded?'收起':'更多';
    if(expanded)more.scrollIntoView({block:'nearest'});
    else rail.scrollTop=0;
  });
  more.className='studio-tool-more';
  more.setAttribute('aria-expanded','false');
  more.setAttribute('aria-label','更多创作工具');
  more.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h1m5 0h1m5 0h1"/></svg><span>更多</span>';
  rail.append(more);
  document.addEventListener('chromove-open-uv',()=>{
    const areas=getAreas();
    if(!areas||hooks.busy()||!hooks.read())return;
    if(areas.name==='modeling'){
      const existing=area('uv');
      if(existing)existing.querySelector('canvas')?.focus();
      else areas.openEditor('uv');
    }else if(areas.name==='material'){
      areas.designView('both');
      area('uv')?.querySelector('[data-uv-layout]')?.click();
    }
  },{signal});
  delivery.onclick=()=>source.click();
  const monitor=new MutationObserver(()=>delivery.disabled=source.disabled);
  delivery.disabled=source.disabled;monitor.observe(source,{attributeFilter:['disabled']});
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||compositionKey(e)||!hooks.read()||host.hidden||e.altKey||
       e.target.closest('input,textarea,select,[contenteditable],.custom-select,.paint-menu')||
       document.querySelector('dialog[open],:popover-open:not(.paint-tooltip)'))return;
    const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase();
    let action;
    if(!mod&&key==='l'&&e.shiftKey&&layout.name==='material')action=()=>void choose('polygon').catch(error=>hooks.error(error.message));
    else if(mod&&key==='e'&&e.shiftKey)action=()=>source.click();
    else if(mod&&key==='e'&&layout.name==='material')action=()=>hooks.exportStudio(true);
    else if(!mod&&!e.shiftKey){
      if(key==='e'&&layout.name==='material')
        action=()=>void choose('eraser').catch(error=>hooks.error(error.message));
      const panel=panels.find(p=>p[2]===e.key);
      if(panel&&!menuButtons[panels.indexOf(panel)].hidden)action=()=>toggle(panel[0]);
      if(key==='tab'&&layout.name!=='modeling'&&(e.target.matches('canvas,body')||e.target.closest('.editor-viewport,.editor-image-stage,.area-content[tabindex]')))action=()=>getAreas().toggleFocus();
    }
    if(action){e.preventDefault();e.stopPropagation();if(!e.repeat)action();}
  },{capture:true,signal});
  return {dispose(){abort.abort();rail.remove();monitor.disconnect();}};
}
