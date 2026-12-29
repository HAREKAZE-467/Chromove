// SPDX-License-Identifier: GPL-3.0-only
// A non-modal, per-viewport panel. Hiding the panel never changes the active tool.
function node(tag,cls='',text=''){
  const n=document.createElement(tag);
  n.className=cls;n.textContent=text;
  if(tag==='button')n.type='button';
  return n;
}
export function floatingPanel({stage,panel,signal,key,title,groups,side='right'}){
  const store='chromove.float.v1.'+key;
  const handle=node('div','cm-drag d40-keep');
  const heading=node('strong','',title),fold=node('button','','−'),dismiss=node('button','','×');
  dismiss.title='关闭面板，保留当前工具';dismiss.setAttribute('aria-label','关闭'+title);
  handle.append(heading,fold,dismiss);
  handle.title='拖动标题栏，靠边吸附，双击折叠';
  const tabs=node('nav','cm-tabs');tabs.setAttribute('aria-label',title);
  let page=0,open=false,min=false,pos,drag;
  const pages=groups.map(([name,...children],i)=>{
    const tab=node('button','',name),content=node('div','cm-page');
    tab.onclick=()=>show(i);
    tabs.append(tab);content.append(...children);
    return {tab,content};
  });
  panel.classList.add('cm-float');
  panel.setAttribute('role','region');panel.setAttribute('aria-label',title);
  panel.prepend(handle,...(groups.length>1?[tabs]:[]),...pages.map(p=>p.content));
  try{
    const p=JSON.parse(localStorage.getItem(store));
    if(Number.isFinite(p?.x)&&Number.isFinite(p?.y))pos=p;
  }catch{}
  function raise(){for(const p of stage.querySelectorAll(':scope > .cm-float'))p.style.zIndex=p===panel?'10':'9'}
  panel.addEventListener('pointerdown',raise,{capture:true});
  function fit(){
    if(!open||!panel.offsetWidth)return;
    const maxX=Math.max(4,stage.clientWidth-panel.offsetWidth-8);
    const maxY=Math.max(4,stage.clientHeight-panel.offsetHeight-8);
    const x=Math.max(4,Math.min(maxX,pos?.edge==='right'?maxX:pos?.x??(side==='left'?12:maxX))),y=Math.max(4,Math.min(maxY,pos?.y??12));
    panel.style.left=x+'px';panel.style.top=y+'px';
  }
  function remember(){
    pos={x:panel.offsetLeft,y:panel.offsetTop};
    if(pos.x<=18)pos.x=8;
    if(pos.x+panel.offsetWidth>=stage.clientWidth-18)pos.edge='right';
    fit();
    try{localStorage.setItem(store,JSON.stringify(pos))}catch{}
  }
  const toggle=node('button','cm-show-panel',title);
  toggle.hidden=true;
  toggle.setAttribute('aria-label',title);
  function display(){
    panel.style.display=open?'flex':'none';
    toggle.setAttribute('aria-expanded',String(open));
    panel.classList.toggle('cm-folded',min);
    fold.textContent=min?'+':'−';
    fold.title=min?'展开面板':'折叠面板';fold.setAttribute('aria-label',fold.title);
    pages.forEach(({tab,content},i)=>{
      tab.setAttribute('aria-pressed',String(page===i));content.hidden=page!==i;
    });
    fit();
  }
  function show(index=page){page=index;min=false;open=true;raise();display()}
  function hide(){open=false;display()}
  toggle.onclick=()=>open&&!min?hide():show();
  dismiss.onclick=()=>{hide();toggle.focus({preventScroll:true})};
  fold.onclick=()=>{min=!min;display()};
  handle.ondblclick=e=>{if(!e.target.closest('button'))fold.click()};
  handle.onpointerdown=e=>{
    if(e.button!==0||e.target.closest('button'))return;
    e.preventDefault();handle.setPointerCapture(e.pointerId);
    drag={x:e.clientX-panel.offsetLeft,y:e.clientY-panel.offsetTop};
  };
  handle.onpointermove=e=>{
    if(!drag||!handle.hasPointerCapture(e.pointerId))return;
    pos={x:e.clientX-drag.x,y:e.clientY-drag.y};fit();
  };
  handle.onlostpointercapture=()=>{if(drag){drag=null;remember()}};
  panel.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!e.target.closest('select,input,textarea')){
      e.stopPropagation();e.preventDefault();dismiss.click();
    }
  },true);
  const size=new ResizeObserver(fit);
  size.observe(stage);size.observe(panel);
  signal.addEventListener('abort',()=>{size.disconnect();toggle.remove()},{once:true});
  display();
  return {toggle,show,hide,get visible(){return open&&!min}};
}

export function surfacePalette({stage,panel,signal,controls:c}){
  const row=(label,...parts)=>{
    const r=node('div','cm-setting');
    if(label)r.append(node('span','',label));
    r.append(...parts);return r;
  };
  // One scrollable tool, keeping the original controls and their event handlers.
  const advanced=node('details','cm-fine');
  advanced.append(node('summary','','精细控制'),row('几何',c.feature),row('吸附',c.snapping),row('深度',c.through),
    row('折角',c.angle),row('距离',c.distance),row('',c.clearFeatures,c.editOutline));
  const combo=node('div','cm-selection-combo');
  const load=node('div','cm-load-selection');
  const hint=node('span','','载入');
  hint.setAttribute('aria-hidden','true');
  load.append(hint,c.saved);
  combo.append(c.name,load);
  const memory=row('',combo,c.save);
  memory.classList.add('cm-selection-save');
  const actions=row('',c.master);
  actions.classList.add('cm-main-actions');
  const purpose=node('p','cm-selection-hint');
  const selection=node('div','cm-selected-actions');
  selection.append(actions,row('',c.impact,c.continuous),row('',c.primary,c.secondary,c.clear));
  const extras=node('details','cm-selection-extra');
  extras.append(node('summary','','填色、蒙版与已有设计稿'),row('',c.fill,c.mask),row('',c.shrink,c.expand));
  const range=row('范围',c.scope,c.precision,c.smart);
  const finish=row('',c.finish);
  finish.classList.add('cm-close-outline');
  const body=node('div','cm-selection-body');
  body.append(row('方式',c.tool,c.operation),range,c.spatial,c.cleanup,advanced,purpose,finish,selection,memory,extras,c.regions);
  const palette=floatingPanel({stage,panel,signal,key:'surface',title:'选择绘制区域',
    groups:[['选择',body]]});
  function revealControls(){
    const page=body.parentElement;
    const top=c.regions.getBoundingClientRect().top;
    const bottom=c.regions.querySelector('.cm-region-controls').getBoundingClientRect().bottom;
    const box=page.getBoundingClientRect();
    if(top<box.top||bottom>box.bottom)page.scrollTop+=top-box.top-6;
  }
  c.regions.addEventListener('toggle',()=>{if(c.regions.open)revealControls();},{signal});
  const revealRegions=()=>{
    palette.show();
    if(c.regions.open)revealControls();else c.regions.open=true;
  };
  c.close.remove();
  const pending=node('div','cm-pending d40-keep');
  pending.append(c.boardConfirm,c.boardCancel,c.cancelCompute);
  panel.append(c.status,c.smartHost,pending);
  const shortcut=node('button','cm-pending-action');
  shortcut.hidden=true;
  shortcut.onclick=()=>{if(!c.cancelCompute.hidden)c.cancelCompute.click();else palette.show(0)};
  const sync=(active,count,waiting)=>{
    palette.toggle.hidden=!active;
    shortcut.hidden=!active||(!waiting&&c.cancelCompute.hidden)||palette.visible;
    const label=!c.cancelCompute.hidden?'取消计算':'查看候选';
    if(shortcut.textContent!==label)shortcut.textContent=label;
    const title=count?'选区 · '+count+' 面':'选面设置';
    if(palette.toggle.textContent!==title)palette.toggle.textContent=title;
    body.hidden=waiting;
    const spatial=['spatial','curveBox'].includes(c.tool.value);
    range.hidden=advanced.hidden=purpose.hidden=spatial;
    const hasSaved=c.saved.options.length>1;
    memory.hidden=!count&&!hasSaved;
    memory.classList.toggle('cm-has-selection',!!count);
    c.name.hidden=c.save.hidden=!count;
    load.hidden=!hasSaved;
    const drawing=!c.finish.hidden;
    selection.hidden=extras.hidden=!count||drawing;
    if(drawing)memory.hidden=true;
    const help=drawing?(c.finish.disabled?'至少标出三个点。按退格键撤回上一点。':'点击起点或按 Enter 闭合，确认绘制范围。'):
      count?'把选中的表面拼成一张画布。可直接预览，无需先保存选区。':
      c.tool.value==='polygon'?'圈选模型表面，闭合后可预览 UV 再展开。':
      c.tool.value==='rectangle'?'在模型上拖出一个矩形，框住想画图的部分。':'点击模型表面，按所选范围扩展选区。';
    if(purpose.dataset.message!==help){purpose.dataset.message=help;purpose.textContent=help;}
  };
  const state=()=>sync(c.toggle.getAttribute('aria-pressed')==='true',Number(panel.dataset.confirmedFaces)||0,panel.dataset.boardPreview==='ready');
  const obs=new MutationObserver(state);
  obs.observe(palette.toggle,{attributeFilter:['aria-expanded']});
  obs.observe(panel,{attributeFilter:['class']});
  signal.addEventListener('abort',()=>obs.disconnect(),{once:true});
  return {toggle:palette.toggle,shortcut,sync,show(){palette.show();body.parentElement.scrollTop=0;},showRegions:revealRegions,stop(){palette.hide();palette.toggle.hidden=shortcut.hidden=true}};
}
