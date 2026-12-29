import {editorNames,workspacePreset,validateLayout,leaves,findNode,replaceNode,area,split,splitArea,changeEditor,closeArea,joinAreas,areaRelations,swapAreas,migrateLayerEditors,workspaceNames,workspaceLayoutFile,parseWorkspaceLayoutFile,adoptWorkspaceLayouts} from './workspace-state.mjs';
import {dragWorkspaceCorner,dragWorkspaceDivider,stepWorkspaceDivider,workspaceDividerBorder} from './uv-selection-geometry.mjs';
import {areaIcons,areaCaptions,panelSummary,chromeMenu,openChromeMenu} from './area-chrome.mjs';
import {enhanceSelectMenu,syncSelectMenu} from './paint-select.mjs';
import {compositionKey} from './text-input.mjs';
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e;};
const directions={left:'左侧',right:'右侧',top:'上方',bottom:'下方'};
const splitExtent=(element,axis)=>axis==='x'?element.clientWidth:element.clientHeight;
const showDividerRatio=(element,handle,ratio)=>{
  element.style.setProperty('--area-ratio',ratio);
  handle.setAttribute('aria-valuenow',String(Math.round(ratio*100)));
};
function panelPeers(panel){
  return [...panel.parentElement.children].filter(item=>
    item.matches('details')&&item.firstElementChild?.matches(panelSummary)&&item.getClientRects().length);
}

// Record the title positions before opening a disclosure moves its neighbours.
// A normal press/release remains a native summary click, including keyboard use.
function enablePanelSweep(host,signal){
  let sweep=null;
  host.addEventListener('pointerdown',event=>{
    if(sweep||event.button!==0||event.altKey||event.metaKey||event.ctrlKey||event.shiftKey||
       event.target.closest('button,input,select,a,label'))return;
    const title=event.target.closest(panelSummary);
    if(!title)return;
    const panel=title.parentElement,open=!panel.open;
    const rows=panelPeers(panel).map(item=>({
      item,initial:item.open,rect:item.firstElementChild.getBoundingClientRect()
    }));
    if(rows.length<2)return;
    const events=new AbortController(),options={capture:true,signal:events.signal};
    const start=event.clientY;
    let dragging=false;
    sweep=events;
    function end(cancel){
      events.abort();sweep=null;
      if(cancel&&dragging)for(const row of rows)row.item.open=row.initial;
      if(title.hasPointerCapture(event.pointerId))title.releasePointerCapture(event.pointerId);
    }
    title.addEventListener('pointermove',move=>{
      if(move.pointerId!==event.pointerId||Math.abs(move.clientY-start)<5)return;
      const low=Math.min(start,move.clientY),high=Math.max(start,move.clientY);
      if(!dragging&&!rows.some(r=>r.item!==panel&&r.rect.top<=high&&r.rect.bottom>=low))return;
      dragging=true;
      for(const {item,rect} of rows)if(rect.top<=high&&rect.bottom>=low)item.open=open;
    },options);
    title.addEventListener('pointerup',up=>{
      if(up.pointerId!==event.pointerId)return;
      if(dragging){
        const suppress=click=>click.preventDefault();
        title.addEventListener('click',suppress,{once:true});
        setTimeout(()=>title.removeEventListener('click',suppress),0);
      }
      end(false);
    },options);
    title.addEventListener('pointercancel',()=>end(true),options);
    title.addEventListener('lostpointercapture',()=>end(true),options);
    window.addEventListener('blur',()=>end(true),options);
    window.addEventListener('keydown',key=>{
      if(key.key==='Escape'){key.preventDefault();key.stopPropagation();end(true);}
    },options);
    title.setPointerCapture(event.pointerId);
  },{signal});
  signal.addEventListener('abort',()=>sweep?.abort(),{once:true});
}

function enableHeaderScrolling(tools){
  const pageButton=(direction,label)=>{
    const button=el('button','area-header-page',direction<0?'‹':'›');
    button.type='button';button.hidden=true;
    button.setAttribute('aria-label',label);
    button.title=label+' · 滚轮或中键拖动';
    button.onclick=()=>{tools.scrollLeft+=direction*Math.max(40,tools.clientWidth-36);};
    return button;
  };
  const left=pageButton(-1,'向左滚动工具栏'),right=pageButton(1,'向右滚动工具栏');
  tools.before(left);tools.after(right);
  const overflow=()=>tools.scrollWidth>tools.clientWidth;
  const indicate=()=>{
    // Keep both buttons in the layout while scrolling so tools never jump.
    const w=tools.scrollWidth,c=tools.clientWidth,x=tools.scrollLeft
    const hidden=w<=c+1,first=x<=1,last=w-c-x<=1
    if(left.hidden!==hidden)left.hidden=right.hidden=hidden;
    if(left.disabled!==first)left.disabled=first;
    if(right.disabled!==last)right.disabled=last;
    tools.toggleAttribute('data-more-left',!first);
    tools.toggleAttribute('data-more-right',!last);
  };
  const resize=new ResizeObserver(indicate);resize.observe(tools);
  let scheduled=0
  const changes=new MutationObserver(()=>{
    if(!scheduled)scheduled=requestAnimationFrame(()=>{scheduled=0;if(tools.isConnected)indicate()})
  });
  changes.observe(tools,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden']});
  tools.addEventListener('scroll',indicate,{passive:true});
  tools.addEventListener('focusin',event=>{
    if(!overflow())return;
    const item=event.target.getBoundingClientRect(),port=tools.getBoundingClientRect();
    if(item.left<port.left)tools.scrollLeft+=item.left-port.left-2;
    else if(item.right>port.right)tools.scrollLeft+=item.right-port.right+2;
    indicate();
  });
  tools.addEventListener('wheel',event=>{
    if(event.ctrlKey||Math.abs(event.deltaX)>=Math.abs(event.deltaY)||!overflow())return;
    const left=tools.scrollLeft;
    const unit=event.deltaMode===1?16:event.deltaMode===2?tools.clientWidth:1;
    tools.scrollLeft+=event.deltaY*unit;
    if(tools.scrollLeft!==left)event.preventDefault();
  },{passive:false});
  let pan=null;
  tools.addEventListener('pointerdown',event=>{
    if(pan||event.button!==1||!overflow())return;
    pan={pointer:event.pointerId,x:event.clientX,left:tools.scrollLeft};
    tools.setPointerCapture(event.pointerId);tools.dataset.headerPanning='';event.preventDefault();
  });
  tools.addEventListener('pointermove',event=>{
    if(pan?.pointer===event.pointerId)tools.scrollLeft=pan.left+pan.x-event.clientX;
  });
  function end(event){
    if(pan?.pointer!==event.pointerId)return;
    pan=null;delete tools.dataset.headerPanning;
    if(tools.hasPointerCapture(event.pointerId))tools.releasePointerCapture(event.pointerId);
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])tools.addEventListener(type,end);
  return ()=>{cancelAnimationFrame(scheduled);resize.disconnect();changes.disconnect();};
}
export function createAreaWorkspace({host,registry,project,initial='material',restoreActive=true,desktopWorkspace=null,canChange=()=>true,onActivate=()=>{},onWorkspace=()=>{},onVisibleEditors=()=>{},onSaveState=()=>{}}){
  const key='arachne-area-workspaces-v1',views=new Map(),layouts={};let name=initial,active=null,gesture=null,maximized=null,timer=null,disposed=false,hoverPoint=null,localSaveError=null;
  let saved;
  try{saved=desktopWorkspace?.initial||JSON.parse(localStorage.getItem(key));}catch{}
  if(restoreActive&&typeof saved?.activeWorkspace==='string'&&Object.hasOwn(workspaceNames,saved.activeWorkspace))name=saved.activeWorkspace;
  for(const mode of Object.keys(workspaceNames)){
    if(!saved?.[mode])continue;
    try{layouts[mode]=saved.layerEditorVersion===2?validateLayout(saved[mode]):migrateLayerEditors(saved[mode],mode);}
    catch(error){console.warn('Skipping invalid workspace layout',mode,error);}
  }
  // Keep the full split tree (and editor state) when panels are tucked away.
  const hiddenByMode={};
  const simple=()=>document.documentElement.dataset.interface==='simple';
  const panelKey=mode=>(simple()&&mode!=='modeling'?'chromove-simple-panels-v1-':'chromove-panels-v1-')+mode;
  let focusMode=false,visibleIds=new Set();
  const canvasTypes=['viewport','uv','image','renderResult','shader'];
  function defaults(mode){
    if(mode==='modeling')return new Set();
    return new Set(simple()?['scene','textureSets','library']:['library']);
  }
  function initialLayout(mode){
    const tree=workspacePreset(mode);
    if(mode==='modeling')return tree;
    const list=leaves(tree),drawing=mode==='drawing';
    const layers=list.find(a=>a.editor===(drawing?'imageLayers':'layers'));
    const props=list.find(a=>a.editor===(drawing?'imageProperties':'properties'));
    return layers&&props&&list.indexOf(layers)<list.indexOf(props)?swapAreas(tree,layers.id,props.id):tree;
  }
  for(const mode of Object.keys(workspaceNames)){
    layouts[mode]??=initialLayout(mode);
    loadPanels(mode);
  }
  function loadPanels(mode){
    hiddenByMode[mode]=defaults(mode);
    try{
      const saved=JSON.parse(localStorage.getItem(panelKey(mode)));
      if(Array.isArray(saved))hiddenByMode[mode]=new Set(saved.filter(k=>Object.hasOwn(editorNames,k)));
    }catch{}
  }
  function rememberPanels(){
    try{localStorage.setItem(panelKey(name),JSON.stringify([...hiddenByMode[name]]));}catch{}
  }
  function reveal(type){
    focusMode=false;
    hiddenByMode[name].delete(type);
    rememberPanels();
  }
  function togglePanel(type){
    const exists=leaves(layouts[name]).some(a=>a.editor===type);
    if(!exists)return false;
    if(!canAdjust()){showError('请完成当前编辑或保存，再调整面板');return true;}
    const hidden=hiddenByMode[name];
    if(focusMode||hidden.has(type))reveal(type);
    else hidden.add(type);
    maximized=null;rememberPanels();render();
    return true;
  }
  function designView(next){
    if(name!=='material'||!['viewport','uv','both'].includes(next))return;
    const hidden=hiddenByMode[name];
    if(mutate(tree=>{
      let target=tree;
      for(const type of ['viewport','uv']){
        if(next!=='both'&&next!==type)continue;
        const list=leaves(target);
        if(list.some(a=>a.editor===type))continue;
        const other=list.find(a=>['viewport','uv'].includes(a.editor))||list[0];
        const side=area(type,crypto.randomUUID(),type==='viewport'?{mode:'view'}:{});
        const pair=type==='viewport'?split('x',side,other,.52):split('x',other,side,.52);
        target=validateLayout(replaceNode(target,other.id,pair));
      }
      for(const type of ['viewport','uv']){
        if(next==='both'||next===type)hidden.delete(type);else hidden.add(type);
      }
      return target;
    }))rememberPanels();
  }
  const root=el('div','area-layout'),notice=el('output','area-notice');notice.setAttribute('role','status');host.append(root,notice);host.classList.add('modular-workspace');
  const recovery=el('div','area-layout-save'),saveMessage=el('output'),retry=el('button','','重试保存布局'),
    useSaved=el('button','','使用已保存布局'),replace=el('button','','覆盖保存布局');
  recovery.hidden=true;retry.type=useSaved.type=replace.type='button';saveMessage.setAttribute('role','alert');
  retry.onclick=()=>desktopWorkspace?desktopWorkspace.retry():flushLocal();
  replace.onclick=()=>{if(window.confirm('用当前窗口的布局替换另一个窗口已保存的布局？'))void desktopWorkspace?.retry({replace:true});};
  useSaved.onclick=()=>{
    if(canAdjust()&&window.confirm('使用另一窗口已保存的布局？本窗口未保存的布局调整会放弃。'))
      void desktopWorkspace?.useSaved(adoptSavedLayout);
  };
  recovery.append(saveMessage,retry,useSaved,replace);host.append(recovery);
  function capture(){for(const [id,v] of views){const area=findNode(layouts[name],id);if(area?.kind==='area')area.states[area.editor]=v.instance.getState?.()||area.states[area.editor]||{};}}
  function showSaveState(message,conflict=false){
    if(disposed)return;
    recovery.hidden=!message;
    if(message)saveMessage.textContent='布局未保存。 '+message;
    replace.hidden=useSaved.hidden=!conflict;
    onSaveState();
  }
  function writeLayouts(next){
    const serialized=JSON.stringify({...next,activeWorkspace:name,layerEditorVersion:2});
    desktopWorkspace?.save(serialized,showSaveState);
    try{
      localStorage.setItem(key,serialized);
      if(localSaveError){localSaveError=null;showSaveState('');}
    }catch(error){
      if(desktopWorkspace)return true;
      localSaveError=Error(error?.name==='QuotaExceededError'?'浏览器存储空间不足，请腾出空间后重试。':'浏览器暂时无法写入本机存储，请检查站点存储权限后重试。');
      showSaveState(localSaveError.message);
      return false;
    }
    return true;
  }
  function persist(){
    if(disposed)return false;
    capture();
    return writeLayouts(layouts);
  }
  function flushLocal(){clearTimeout(timer);timer=null;return persist();}
  function replaceLayouts(file){
    if(!canAdjust())throw Error('请完成当前编辑或保存，再更换工作区布局');
    const incoming=parseWorkspaceLayoutFile(file);
    capture();
    const next=adoptWorkspaceLayouts(incoming,layouts);
    writeLayouts(next);
    Object.assign(layouts,next);
    maximized=null;
    render();
    save();
  }
  function adoptSavedLayout(saved){
    if(!canAdjust())throw Error('请完成当前编辑或保存，再更换工作区布局');
    const next=Object.fromEntries(Object.keys(workspaceNames).map(mode=>[mode,validateLayout(saved[mode])]));
    const before=name;
    clearTimeout(timer);
    for(const id of [...views.keys()])disposeView(id);
    Object.assign(layouts,next);
    name=saved.activeWorkspace;maximized=null;active=null;
    render({preserveFocus:false});
    if(before!==name)onWorkspace(name);
  }
  function save(){clearTimeout(timer);timer=setTimeout(persist,160);}
  function stateChanged(){save();}
  function activate(id,event){
    const view=views.get(id);if(!view)return;
    active=id;for(const [key,v] of views)v.section.toggleAttribute('data-active-area',key===id);
    view.instance.activate?.(event);onActivate(view.instance,id);save();
  }
  function showError(error){notice.textContent=error?.message||String(error);}
  const canAdjust=(fromWelcome=false)=>canChange(fromWelcome===true)&&!gesture&&![...views.values()].some(v=>v.instance.isEditing?.());
  function mutate(fn){
    if(!canAdjust()){showError('请完成当前编辑或保存，再调整区域');return false;}
    try{capture();layouts[name]=fn(layouts[name]);maximized=null;render();save();return true;}catch(error){showError(error);return false;}
  }
  function moveEditor(id,target){
    if(mutate(tree=>swapAreas(tree,id,target)))activate(id);
  }
  function disposeView(id){
    const view=views.get(id);if(!view)return;
    view.stopHeader();
    try{view.instance.dispose();}
    catch(error){console.warn('Editor cleanup failed',view.type,error);}
    finally{view.section.remove();views.delete(id);}
  }
  function menuFor(id){
    const menu=el('details','area-menu'),summary=el('summary');summary.innerHTML=areaIcons.more;summary.title='区域操作';summary.setAttribute('aria-label','区域操作');
    const content=el('div','area-menu-content');
    function item(label,action,icon,group=content){const b=el('button');if(icon)b.innerHTML=areaIcons[icon];b.append(el('span','',label));b.type='button';b.onclick=()=>{menu.open=false;action();};group.append(b);return b;}
    item('左右分割',()=>mutate(tree=>splitArea(tree,id,'x')),'splitX');item('上下分割',()=>mutate(tree=>splitArea(tree,id,'y')),'splitY');
    const joins=el('div','area-neighbor-options'),swaps=el('div','area-neighbor-options');content.append(joins,swaps);
    let previewed=null;
    function previewTarget(section){
      if(previewed)delete previewed.dataset.areaMenuTarget;
      previewed=section;
      if(previewed)previewed.dataset.areaMenuTarget='';
    }
    function neighborItem(label,neighbor,action,icon,group){
      const view=views.get(neighbor.id),b=item(label,action,icon,group);
      b.title=editorNames[view?.type]||'';
      b.onpointerenter=b.onfocus=()=>previewTarget(view?.section);
      b.onpointerleave=b.onblur=()=>previewTarget(null);
    }
    menu.addEventListener('toggle',()=>{
      previewTarget(null);
      if(!menu.open)return;
      const layout=layouts[name];
      joins.replaceChildren();swaps.replaceChildren();
      if(maximized)return;
      const {adjacent:neighbors,fullEdge}=areaRelations(layout,id);
      for(const neighbor of fullEdge){
        neighborItem(`与${directions[neighbor.direction]}合并`,neighbor,()=>mutate(tree=>joinAreas(tree,id,neighbor.id)),'join',joins);
      }
      for(const neighbor of neighbors){
        const direction=directions[neighbor.direction],type=editorNames[views.get(neighbor.id)?.type];
        const multiple=neighbors.some(other=>other!==neighbor&&other.direction===neighbor.direction);
        neighborItem(`与${direction}交换编辑器${multiple?'　'+type:''}`,neighbor,()=>moveEditor(id,neighbor.id),'swap',swaps);
      }
    });
    const maximizeItem=item('最大化区域',()=>maximize(id),'maximize'),shortcut=el('kbd','','Ctrl Space');shortcut.setAttribute('aria-hidden','true');maximizeItem.append(shortcut);
    const closeItem=item('关闭区域',()=>mutate(tree=>closeArea(tree,id)),'close');
    menu.addEventListener('toggle',()=>{
      maximizeItem.hidden=maximized===id;
      closeItem.disabled=layouts[name].kind==='area';
      closeItem.title=closeItem.disabled?'至少保留一个区域':'关闭当前区域，由相邻区域补位';
    });
    menu.append(summary,content);chromeMenu(menu,content);return menu;
  }
  function maximize(id){
    const view=views.get(id);
    if(!view||!canAdjust())return;
    const restoreFocused=document.activeElement===view.restore;
    active=id;maximized=maximized===id?null:id;render();
    if(maximized&&!view.section.contains(document.activeElement))view.restore.focus({preventScroll:true});
    if(!maximized&&restoreFocused)view.summary.focus({preventScroll:true});
  }
  // Local to this window. A new session always opens the painting tools.
  const uvLayouts=new Set();
  function createView(area,{defaultsOnly=false,failed=false}={}){
    const section=el('section','editor-area');section.dataset.areaId=area.id;section.dataset.editor=area.editor;section.setAttribute('aria-label',editorNames[area.editor]);
    const header=el('header','area-header'),select=el('select'),body=el('div','area-content');
    select.setAttribute('aria-label','编辑器类型');select.dataset.searchable='false';
    for(const [label,ids] of [
      ['视图与画布',['viewport','image','uv','renderResult']],
      ['贴图与图层',['shader','textureSets','layers','properties','imageLayers','imageProperties']],
      ['工程工具',['scene','renderSettings','library','console']]
    ]){
      const group=el('optgroup');group.label=label;
      for(const id of ids)group.append(new Option(editorNames[id],id));
      select.append(group);
    }
    select.value=area.editor;
    const actions=menuFor(area.id),title=el('span','area-local-title'),caption=el('span','area-caption',areaCaptions[area.editor]),tools=el('div','area-header-tools');
    const restore=el('button','area-restore');restore.type='button';restore.title='返回布局 · Ctrl Space';restore.hidden=true;
    restore.innerHTML=areaIcons.restore;restore.append(el('span','','返回布局'));restore.onclick=()=>maximize(area.id);
    header.append(select,caption,tools,title,restore,actions);section.append(header,body);
    const corner=el('button','area-corner');corner.type='button';corner.title='拖动分割 · Ctrl 拖动交换编辑器 · Esc 取消';corner.setAttribute('aria-label','拖动分割区域');section.append(corner);
    select.title=editorNames[area.editor]+' · 切换编辑器';
    enhanceSelectMenu(select,{menuClass:'editor-type-menu',optionIcon:option=>areaIcons[option.value],iconOnly:true});
    select.closest('.custom-select').classList.add('area-editor-picker');
    const savedState=area.states[area.editor];
    const fallback=area.editor==='viewport'&&name!=='modeling'?{mode:'view'}:{};
    const context={host:body,root:section,header,tools,title,maximize:()=>maximize(area.id),areaId:area.id,workspaceName:name,state:defaultsOnly?fallback:structuredClone(savedState||{}),project,onChange:stateChanged,
      activate:()=>activate(area.id),error:showError};
    if(name==='material'&&area.editor==='uv'){
      context.uvLayout=uvLayouts.has(area.id);
      context.toggleLayout=()=>{
        if(!canAdjust()){showError('请先确认或取消当前编辑');return;}
        capture();
        const target=findNode(layouts[name],area.id);
        if(target?.editor!=='uv')return;
        if(context.uvLayout)uvLayouts.delete(area.id);else uvLayouts.add(area.id);
        target.states.uv.tool='orbit';
        disposeView(area.id);render();save();
      };
    }
    // A single incompatible panel used to abort the entire layout after the
    // previous workspace had already been torn down. Retry on a fresh DOM.
    let instance;
    if(failed){
      const message=el('div','editor-message','此面板未能加载，其他区域仍可使用。');
      message.setAttribute('role','alert');
      const retry=el('button','','重新加载面板');retry.type='button';
      retry.onclick=()=>{
        if(!canAdjust())return showError('请完成当前编辑或保存，再调整面板');
        disposeView(area.id);render();
      };
      body.append(message,retry);
      // No getState: leave the stored settings intact until a retry succeeds.
      instance={type:area.editor,dispose(){}};
    }else{
      try{instance=registry.create(area.editor,context);}
      catch(error){
        console.warn('Editor initialization failed',name,area.editor,error);
        const retry=!defaultsOnly&&savedState&&Object.keys(savedState).length>0;
        return createView(area,{defaultsOnly:true,failed:!retry});
      }
    }
    const stopHeader=enableHeaderScrolling(tools),view={section,select,body,instance,restore,stopHeader,summary:actions.querySelector('summary'),type:area.editor};views.set(area.id,view);
    select.onchange=()=>{
      const pickerFocused=select.parentElement.contains(document.activeElement);
      if(!mutate(tree=>{const next=changeEditor(tree,area.id,select.value);reveal(select.value);return next;})){
        select.value=area.editor;syncSelectMenu(select);return;
      }
      if(pickerFocused)views.get(area.id).section.querySelector('.area-editor-picker>.custom-select-button').focus({preventScroll:true});
    };
    section.addEventListener('pointerdown',event=>{if(!event.target.closest('.area-menu,.area-corner'))activate(area.id,event);},true);
    section.addEventListener('focusin',()=>{if(active!==area.id)activate(area.id);});
    const ownsCorner=event=>gesture?.owner===corner&&gesture.pointer===event.pointerId;
    corner.onpointerdown=event=>{
      if(event.button||!canAdjust()||event.ctrlKey&&maximized)return;
      const common={id:area.id,pointer:event.pointerId,owner:corner};
      if(event.ctrlKey){
        gesture={...common,kind:'swap',target:null};
        section.dataset.areaSwap='source';
      }else{
        const rect=body.getBoundingClientRect(),preview=el('div','area-split-preview');body.append(preview);
        gesture={...common,kind:'split',start:{x:event.clientX,y:event.clientY},rect,preview,axis:null,ratio:.5};
      }
      corner.setPointerCapture(event.pointerId);event.preventDefault();
    };
    corner.onpointermove=event=>{
      if(!ownsCorner(event))return;
      const g=gesture;
      if(g.kind==='swap'){
        const hit=document.elementFromPoint(event.clientX,event.clientY)?.closest('.editor-area'),id=hit?.dataset.areaId;
        const target=id!==g.id&&views.get(id)?.section===hit?id:null;
        if(target===g.target)return;
        clearSwapTarget(g.target);g.target=target;
        if(target)hit.dataset.areaSwap='target';
        return;
      }
      const split=dragWorkspaceCorner(g.start,event.clientX,event.clientY,g.rect);
      if(!split)return;
      g.axis=split.axis;g.ratio=split.ratio;
      g.preview.dataset.axis=g.axis;g.preview.style.setProperty('--split-position',g.ratio*100+'%');
    };
    corner.onpointerup=event=>{
      if(!ownsCorner(event))return;
      const g=gesture;cancelGesture();
      if(g.kind==='swap'&&g.target)moveEditor(g.id,g.target);
      if(g.kind==='split'&&g.axis)mutate(tree=>splitArea(tree,area.id,g.axis,g.ratio));
    };
    corner.onpointercancel=corner.onlostpointercapture=event=>{if(ownsCorner(event))cancelGesture();};
    corner.oncontextmenu=event=>{
      if(gesture?.owner!==corner)return;
      event.preventDefault();event.stopPropagation();
      if(gesture.kind==='split')cancelGesture();
    };
    return view;
  }
  // Only adapt the stock inspector column. Never persist a ratio on window resize.
  function displayRatio(node){
    const width=root.clientWidth;
    if(!width||node!==layouts[name]||node.axis!=='x'||node.ratio!==0.79||
       node.first.first?.id!=='main'||!leaves(node.second).some(area=>area.id==='side-bottom'))return node.ratio;
    return Math.min(node.ratio,Math.max(0.68,1-312/width));
  }
  function fitColumns(){
    const node=layouts[name],element=root.firstElementChild;
    if(element&&!maximized&&node.axis==='x'&&gesture?.kind!=='resize'){
      showDividerRatio(element,element.children[1],displayRatio(node));
    }
  }
  const resizeColumns=new ResizeObserver(fitColumns);
  resizeColumns.observe(root);
  function divider(node,element){
    const handle=el('div','area-divider'),horizontal=node.axis==='x';
    handle.dataset.splitId=node.id;handle.dataset.axis=node.axis;handle.tabIndex=0;
    handle.setAttribute('role','separator');handle.setAttribute('aria-label',horizontal?'调整区域宽度':'调整区域高度');handle.setAttribute('aria-orientation',horizontal?'vertical':'horizontal');
    handle.setAttribute('aria-valuemin','5');handle.setAttribute('aria-valuemax','95');
    handle.title='拖动调整 · Ctrl 吸附 · Esc 取消';
    showDividerRatio(element,handle,displayRatio(node));
    const position=event=>horizontal?event.clientX:event.clientY;
    const owns=event=>gesture?.owner===handle&&gesture.pointer===event.pointerId;
    handle.onpointerdown=event=>{
      if(event.button||!canAdjust())return;
      const extent=splitExtent(element,node.axis);
      if(!extent)return;
      const ratio=displayRatio(node);
      gesture={kind:'resize',pointer:event.pointerId,ratio,previewRatio:ratio,start:position(event),extent,owner:handle,element};
      handle.setPointerCapture(event.pointerId);handle.dataset.resizing='';document.body.dataset.areaResizing=node.axis;event.preventDefault();
    };
    handle.onpointermove=event=>{
      if(!owns(event))return;
      const g=gesture,offset=position(event)-g.start;
      if(!offset&&g.previewRatio===g.ratio)return;
      g.previewRatio=dragWorkspaceDivider(g.ratio,offset,g.extent,event.ctrlKey);
      showDividerRatio(element,handle,g.previewRatio);
    };
    handle.onpointerup=event=>{
      if(!owns(event))return;
      if(gesture.previewRatio!==gesture.ratio)node.ratio=gesture.previewRatio;
      gesture=null;delete handle.dataset.resizing;delete document.body.dataset.areaResizing;
      if(handle.hasPointerCapture(event.pointerId))handle.releasePointerCapture(event.pointerId);
      fitColumns();save();
    };
    handle.onpointercancel=handle.onlostpointercapture=event=>{if(owns(event))cancelGesture();};
    handle.onkeydown=event=>{
      const back=horizontal?'ArrowLeft':'ArrowUp',forward=horizontal?'ArrowRight':'ArrowDown',key=event.key;
      if(![back,forward,'Home'].includes(key)||event.metaKey||event.altKey)return;
      event.preventDefault();event.stopPropagation();
      if(!canAdjust()){showError('请完成当前编辑或保存，再调整区域');return;}
      node.ratio=stepWorkspaceDivider(displayRatio(node),splitExtent(element,node.axis),key==='Home'?0:key===back?-1:1,event.shiftKey);
      showDividerRatio(element,handle,displayRatio(node));save();
    };
    handle.oncontextmenu=event=>{
      event.preventDefault();
      const edge=handle.getBoundingClientRect(),cross=horizontal?event.clientY:event.clientX;
      const bordering=leaves(node.first).map(({id})=>views.get(id)?.section).filter(Boolean).find(section=>{
        const r=section.getBoundingClientRect();
        return horizontal?workspaceDividerBorder(r.right,edge.left,cross,r.top,r.bottom):
          workspaceDividerBorder(r.bottom,edge.top,cross,r.left,r.right);
      });
      const menu=bordering?.querySelector('.area-menu');
      if(menu)openChromeMenu(menu,{x:event.clientX,y:event.clientY});
    };
    return handle;
  }
  function build(node){
    if(node.kind==='area')return views.get(node.id).section;
    const first=leaves(node.first).some(a=>visibleIds.has(a.id)),second=leaves(node.second).some(a=>visibleIds.has(a.id));
    if(!first)return build(node.second);
    if(!second)return build(node.first);
    const element=el('div','area-split');element.dataset.axis=node.axis;element.style.setProperty('--area-ratio',node.ratio);element.append(build(node.first),divider(node,element),build(node.second));return element;
  }
  function render({preserveFocus=true}={}){
    const focus=preserveFocus&&root.contains(document.activeElement)?document.activeElement:null;
    const wanted=leaves(layouts[name]);for(const [id,v] of [...views])if(!wanted.some(a=>a.id===id&&a.editor===v.type))disposeView(id);
    for(const area of wanted)if(!views.has(area.id))createView(area);
    // Move existing area elements; editor DOM and view instances survive tree edits.
    const hidden=hiddenByMode[name];
    // Panel visibility and the split tree are stored separately. A UV-only
    // preference can outlive its UV pane after a migration or a layout import.
    if(name==='material'&&!maximized&&!wanted.some(a=>canvasTypes.includes(a.editor)&&!hidden.has(a.editor))){
      const canvas=wanted.find(a=>a.editor==='viewport')||wanted.find(a=>a.editor==='uv');
      if(canvas)hidden.delete(canvas.editor);
    }
    const visible=wanted.filter(a=>maximized?a.id===maximized:!hidden.has(a.editor)&&(!focusMode||canvasTypes.includes(a.editor)));
    if(!visible.length)visible.push(wanted.find(a=>canvasTypes.includes(a.editor))||wanted[0]);
    visibleIds=new Set(visible.map(a=>a.id));
    const newRoot=build(layouts[name]),suspended=el('div');
    suspended.hidden=true;suspended.inert=true;
    for(const [id,v] of views)if(!visibleIds.has(id))suspended.append(v.section);
    root.replaceChildren(newRoot,suspended);
    host.dataset.workspace=name;root.toggleAttribute('data-maximized',!!maximized);
    host.toggleAttribute('data-focus',focusMode);
    if(!visibleIds.has(active))active=visible[0].id;
    const visibleEditors=[];
    for(const [id,v] of views){
      const shown=visibleIds.has(id);
      v.restore.hidden=id!==maximized;
      v.instance.setVisible?.(shown);
      if(shown)visibleEditors.push(v.instance);
    }
    onVisibleEditors(visibleEditors);
    host.dispatchEvent(new CustomEvent('studio-layout',{detail:{name,focusMode,visible:visible.map(a=>a.editor)}}));
    if(!active||!views.has(active))active=wanted[0]?.id;
    for(const [id,v] of views)v.section.toggleAttribute('data-active-area',id===active);
    if(focus?.isConnected&&!focus.closest('[hidden],[inert],[popover]:not(:popover-open)'))focus.focus({preventScroll:true});
    queueMicrotask(()=>{if(!disposed&&views.has(active))activate(active);});
  }
  function clearSwapTarget(id){
    const section=views.get(id)?.section;
    if(section)delete section.dataset.areaSwap;
  }
  function cancelGesture(){
    const g=gesture;if(!g)return;gesture=null;delete document.body.dataset.areaResizing;
    if(g.kind==='resize'){delete g.owner.dataset.resizing;showDividerRatio(g.element,g.owner,g.ratio);fitColumns();}
    else if(g.kind==='swap'){clearSwapTarget(g.id);clearSwapTarget(g.target);}
    else g.preview.remove();
    if(g.owner.hasPointerCapture(g.pointer))g.owner.releasePointerCapture(g.pointer);
  }
  const abort=new AbortController(),signal=abort.signal;
  document.addEventListener('before-interface-change',event=>{
    if(!canAdjust(event.detail?.fromWelcome)){
      event.preventDefault();
      showError('请先完成当前编辑或保存，再切换界面');
    }
  },{signal});
  document.addEventListener('interface-change',()=>{
    // A mode switch should leave the current 2D / 3D view in place.
    const previous=hiddenByMode[name];
    for(const mode of Object.keys(workspaceNames))loadPanels(mode);
    for(const type of canvasTypes){
      if(previous.has(type))hiddenByMode[name].add(type);
      else hiddenByMode[name].delete(type);
    }
    rememberPanels();
    render();
  },{signal});
  enablePanelSweep(host,signal);
  host.addEventListener('click',event=>{
    if(event.defaultPrevented||event.altKey||!(event.ctrlKey||event.metaKey||event.shiftKey))return;
    const summary=event.target.closest(panelSummary);
    if(!summary||event.target.closest('button,input,select,a,label'))return;
    const panel=summary.parentElement;
    const peers=panelPeers(panel);
    const solo=event.ctrlKey||event.metaKey,open=!panel.open;
    event.preventDefault();
    for(const item of peers)item.open=solo?item===panel:open;
    summary.scrollIntoView({block:'nearest',inline:'nearest'});
  },{signal});
  host.addEventListener('pointermove',event=>{hoverPoint=[event.clientX,event.clientY];},{capture:true,signal});
  host.addEventListener('pointerleave',()=>{hoverPoint=null;},{signal});
  window.addEventListener('keydown',event=>{
    if(compositionKey(event))return;
    if(event.key==='Escape'&&gesture){event.preventDefault();event.stopPropagation();cancelGesture();return;}
    if(event.code!=='Space'||!event.ctrlKey||event.altKey||event.metaKey||event.shiftKey)return;
    if(event.target.closest?.('input,textarea,select,[contenteditable]')||document.querySelector('dialog[open],.custom-select-menu,:popover-open:not(.paint-tooltip)'))return;
    const hovered=hoverPoint&&document.elementFromPoint(...hoverPoint)?.closest('.editor-area')?.dataset.areaId;
    const focused=event.target.closest?.('.editor-area')?.dataset.areaId;
    const target=maximized||hovered||focused||active;
    if(!views.has(target)||!canAdjust())return;
    event.preventDefault();event.stopPropagation();if(!event.repeat)maximize(target);
  },{capture:true,signal});
  // Run only after editor tools, temporary interactions and overlays had first refusal.
  window.addEventListener('keydown',event=>{
    if(name!=='drawing'||event.key!=='Escape'||event.defaultPrevented||event.repeat||compositionKey(event)||
       event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||
       event.composedPath().some(el=>el?.matches?.('input,textarea,select,[contenteditable=true],[role=textbox],dialog,.paint-menu[open]')||el?.shadowRoot)||
       document.querySelector('dialog[open],.custom-select-menu,.paint-menu[open],.area-toolbar-menu[open],.area-menu[open],:popover-open:not(.paint-tooltip)'))return;
    const link=document.getElementById('cm-open-artwork');
    if(!link||link.disabled)return;
    event.preventDefault();link.click();
  },{signal});
  window.addEventListener('blur',cancelGesture,{signal});window.addEventListener('pagehide',persist,{signal});
  host.addEventListener('contextmenu',event=>{if(event.target.closest('.area-header')){event.preventDefault();openChromeMenu(event.target.closest('.editor-area').querySelector('.area-menu'),{x:event.clientX,y:event.clientY});}},{signal});
  render();
  return {
    sync(){for(const view of views.values())view.instance.sync?.();},
    switchWorkspace(next){if(!Object.hasOwn(layouts,next)||next===name)return true;if(!canChange()||[...views.values()].some(v=>v.instance.isEditing?.()))return false;cancelGesture();persist();for(const id of [...views.keys()])disposeView(id);if(next==='drawing')host.dataset.drawingFrom=name;name=next;active=null;maximized=null;focusMode=false;render();onWorkspace(next);save();return true;},
    toggleCompanion(id,type){
      if(hiddenByMode[name].has(type)&&leaves(layouts[name]).some(a=>a.editor===type)){
        if(!canAdjust())return false;
        reveal(type);render();return true;
      }
      const tree=layouts[name],base=findNode(tree,id);
      if(base?.kind!=='area')return false;
      const paired=node=>node.kind==='split'&&(
        node.first.id===id&&node.second.editor===type||node.second.id===id&&node.first.editor===type?
        node:paired(node.first)||paired(node.second));
      const pair=paired(tree);
      if(maximized){
        if(!canAdjust())return false;
        maximized=null;render();if(pair)return true;
      }
      if(pair)return mutate(current=>validateLayout(replaceNode(current,pair.id,findNode(current,id))));
      const previous=leaves(tree).find(a=>a.editor===type);
      if(previous){activate(previous.id);views.get(previous.id)?.summary.focus({preventScroll:true});return true;}
      const side=area(type,crypto.randomUUID(),type==='viewport'?{mode:'view'}:{});
      return mutate(current=>validateLayout(replaceNode(current,id,split('x',findNode(current,id),side,.52))));
    },
    designView,togglePanel,
    toggleFocus(){
      if(!canAdjust())return showError('请先完成当前编辑');
      focusMode=!focusMode;maximized=null;render();
    },
    openEditor(type,{placement,reuse}={}){
      if(focusMode||hiddenByMode[name].has(type)){
        if(!canAdjust())return showError('请完成当前编辑或保存，再打开面板');
        reveal(type);render();
      }
      const existing=[...views].find(([,view])=>view.type===type);
      if(existing){
        const [id,view]=existing;
        if(maximized&&maximized!==id){
          if(!canAdjust())return;
          maximized=null;active=id;render({preserveFocus:false});
        }else activate(id);
        view.summary.focus({preventScroll:true});
        return;
      }
      const dock=reuse&&leaves(layouts[name]).find(a=>a.editor===reuse);
      if(dock){
        if(mutate(tree=>changeEditor(tree,dock.id,type)))activate(dock.id);
        return;
      }
      const target=leaves(layouts[name]).find(a=>['viewport','image','uv'].includes(a.editor))||leaves(layouts[name])[0],id=crypto.randomUUID();
      const changed=mutate(tree=>{
        if(placement==='sidebar'&&tree.kind==='split'&&tree.axis==='x'){
          const side=tree.second,pane=area(type,id);
          const column=type==='textureSets'?split('y',pane,side,.28):split('y',side,pane,.62);
          return validateLayout(replaceNode(tree,side.id,column));
        }
        return changeEditor(splitArea(tree,target.id,'y',type==='library'?.72:.62,id),id,type);
      });
      if(changed)activate(id);
    },
    reset(){mutate(()=>{hiddenByMode[name]=defaults(name);focusMode=false;rememberPanels();return initialLayout(name);});},
    exportLayouts:()=>workspaceLayoutFile(layouts),replaceLayouts,
    save:flushLocal,get layoutSaveError(){return localSaveError;},getState(){capture();return {workspace:name,tree:structuredClone(layouts[name]),active};},
    editors:()=>[...views.values()].map(v=>v.instance),
    editorFor(element){
      const section=element?.closest?.('.editor-area'),view=views.get(section?.dataset.areaId);
      return view&&view.section===section&&!section.closest('[inert]')?view.instance:undefined;
    },
    get active(){return views.get(active)?.instance;},get name(){return name;},
    dispose(){if(disposed)return;persist();disposed=true;resizeColumns.disconnect();abort.abort();cancelGesture();clearTimeout(timer);for(const id of [...views.keys()])disposeView(id);root.remove();notice.remove();recovery.remove();}
  };
}
