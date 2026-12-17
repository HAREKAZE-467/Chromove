import {canvasCoordinates,canvasMatrix,canvasPoint} from './image-canvas-coordinates.mjs';
import {imagePlacement,smoothMeshSteps,warpModes} from './image-warp.mjs';
import {createImageWarpDraft,projectWarpOverlay} from './uv-selection-geometry.mjs';
import {enhanceSelectMenu,syncSelectMenu} from './paint-select.mjs';

const svgNS='http://www.w3.org/2000/svg';
const svg=(tag,cls)=>{const element=document.createElementNS(svgNS,tag);element.setAttribute('class',cls);return element;};
const button=(label,action)=>{const element=document.createElement('button');element.type='button';element.textContent=label;element.onclick=action;return element;};

export function createImageWarpTool({stage,canvas,parameters,signal,context,preview,commit,onError}){
  const toolbar=document.createElement('div');
  toolbar.className='editor-toolbar document-warp-options';
  const mode=document.createElement('select');
  mode.setAttribute('aria-label','变形方式');
  for(const [value,label] of warpModes)mode.append(new Option(label,value));
  const notice=document.createElement('span');
  notice.className='document-sample-status';
  notice.setAttribute('role','status');
  const applyButton=button('应用变形',()=>void apply());
  const resetButton=button('重置变形',reset);
  const cancelButton=button('取消变形',cancel);
  const startButton=button('编辑变形',begin);
  const density=document.createElement('select');
  density.setAttribute('aria-label','网格密度');
  for(const n of smoothMeshSteps)density.append(new Option(n+' × '+n,n));
  density.append(new Option('自定义','custom'));density.lastChild.disabled=true;
  const insertColumn=button('插入列',()=>insert('u')),insertRow=button('插入行',()=>insert('v'));
  const coords=['X','Y'].map((axis,i)=>{
    const input=document.createElement('input');
    input.type='number';input.step='any';input.min=-32768;input.max=32768;input.dataset.scrubNumber='';
    input.dataset.scrubSpeed='1';input.dataset.scrubSuffix=' px';input.setAttribute('aria-label','控制点 '+axis);
    input.onchange=()=>{
      if(!draft||!input.validity.valid)return;
      edit({action:'coordinate',axis:i,value:input.valueAsNumber});
    };
    input.onkeydown=event=>{if(event.key==='Enter'){event.stopPropagation();input.blur();}};
    return input;
  });
  const pin=button('锁定点',()=>edit({action:'togglePin'}));
  const protect=button('保护邻域',()=>edit({action:'protectArea'}));
  protect.title='锁定选中点和相邻一圈控制点';
  const unlock=button('全部解锁',()=>edit({action:'clearPins'}));
  toolbar.append(startButton,mode,density,insertColumn,insertRow,...coords,pin,protect,unlock,applyButton,resetButton,cancelButton,notice);
  parameters.append(toolbar);enhanceSelectMenu(mode);enhanceSelectMenu(density);
  const overlay=svg('svg','document-layout-overlay document-warp-overlay');
  const grid=svg('path','document-warp-grid'),influence=svg('path','document-warp-influence');
  const handles=[];
  overlay.append(influence,grid);stage.append(overlay);
  function fitHandles(count){
    while(handles.length>count)handles.pop().remove();
    while(handles.length<count){
      const handle=svg('circle','document-layout-handle');
      handle.dataset.warpHandle=handles.length;
      handles.push(handle);overlay.append(handle);
    }
  }

  let active=false,draft=null,pointer=null;
  const owner=state=>JSON.stringify([state.origin.id,state.origin.revision,state.origin.documentId,state.layer?.id,state.origin.target,state.layerIds]);
  function travel(direction){
    if(!draft||pointer!==null)return false;
    const redo=direction==='redo';
    if(redo?draft.view.canRedo:draft.view.canUndo){
      edit({action:'travel',redo});
      mode.value=draft.view.warp.mode;syncSelectMenu(mode);
    }
    return true;
  }
  function command(){
    return {op:'image',action:'updateLayer',documentId:draft.state.origin.documentId,layerId:draft.state.layer.id,
      patch:{warp:draft.view.reset?null:draft.view.warp}};
  }
  function layout(){
    const state=context();
    if(draft&&owner(draft.state)!==owner(state))discard();
    toolbar.hidden=!active;
    overlay.toggleAttribute('hidden',!active||!draft);
    stage.toggleAttribute('data-image-warp',active);
    if(!active)return;
    const working=!!draft;
    startButton.hidden=working;startButton.disabled=!state.enabled;
    const pins=draft?.view.warp.pins??[],locked=pins.includes(draft?.view.index);
    pin.hidden=!working;protect.hidden=!working||!['mesh','smooth'].includes(draft.view.warp.mode);
    unlock.hidden=!pins.length;
    pin.textContent=locked?'解锁点':'锁定点';pin.setAttribute('aria-pressed',String(locked));
    mode.disabled=resetButton.disabled=!working||!!pins.length;
    syncSelectMenu(mode);
    insertColumn.disabled=insertRow.disabled=!!pins.length;
    cancelButton.disabled=!working;
    applyButton.disabled=!draft?.view.changed;
    notice.textContent=working?(draft.view.invalid?'控制点不能交叉或使网格折叠':'拖动控制点 · Enter 应用 · Esc 取消'):state.reason;
    const smooth=working&&draft.view.warp.mode==='smooth';
    density.disabled=!smooth||!!pins.length;syncSelectMenu(density);
    if(working&&!draft.view.invalid){
      const warning=draft.view.stretch>=1.5?' · 局部拉伸约 '+draft.view.stretch.toFixed(2)+' 倍':'';
      notice.textContent=(pins.length?'已锁 '+pins.length+' 点 · 更改网格前请先解锁':notice.textContent)+warning;
    }
    density.parentElement.hidden=!smooth;
    insertColumn.hidden=insertRow.hidden=!smooth;
    for(const input of coords){input.hidden=!working;input.disabled=locked;}
    if(!working)return;
    const {warp,index}=draft.view,placement=draft.placement,project=canvasCoordinates(canvas).toLocal(stage.getBoundingClientRect());
    const {points,lines,influence:ring,density:uniformDensity}=projectWarpOverlay(warp,index,placement.parameters,canvasMatrix(project));
    const path=points=>'M'+points.map(point=>point.join(',')).join(' L');
    fitHandles(points.length);
    if(smooth){
      density.value=uniformDensity?String(uniformDensity):'custom';
      syncSelectMenu(density);
      grid.setAttribute('d',lines.map(path).join(' '));
      influence.setAttribute('d',path(ring)+' Z');
    }else{
      influence.removeAttribute('d');
      grid.setAttribute('d',lines.map(points=>path(points)+' Z').join(' '));
    }
    for(const [i,handle] of handles.entries()){
      handle.setAttribute('r',i===index?'6':'4');
      handle.classList.toggle('is-active',i===index);
      handle.toggleAttribute('data-pinned',pins.includes(i));
      handle.style.fill=pins.includes(i)?'#e6972d':'';
      handle.style.cursor=pins.includes(i)?'pointer':'';
      handle.setAttribute('cx',points[i][0]);handle.setAttribute('cy',points[i][1]);
    }
    for(const [i,input] of coords.entries()){
      if(document.activeElement!==input)input.value=String(Math.round(warp.points[index][i]*409600)/100);
    }
  }
  function install(view){
    draft.view=view;
    if(!view.invalid)preview(view.changed?command():null);
    layout();
  }
  const edit=request=>install(draft.session.command(request));
  const insert=axis=>edit({action:'insert',axis});
  density.onchange=()=>{if(draft&&density.value!=='custom')edit({action:'resize',cells:Number(density.value)});};

  function begin(){
    if(draft)return;
    const state=context();
    if(!state.enabled){layout();return;}
    const placement=imagePlacement(state.layer,state.assets);
    const session=createImageWarpDraft({mode:mode.value,original:state.layer.warp});
    draft={state,placement,session,view:session.view()};
    mode.value=draft.view.warp.mode;syncSelectMenu(mode);
    layout();
  }
  function release(){
    const id=pointer;pointer=null;
    if(id!==null&&stage.hasPointerCapture(id))stage.releasePointerCapture(id);
  }
  function close(){
    release();draft.session.close();draft=null;
  }
  function discard(){
    if(!draft)return;
    close();preview(null);
  }
  function cancel(){
    if(!draft)return false;
    discard();layout();return true;
  }
  function reset(){
    if(!draft)return;
    edit({action:'reset'});
  }
  async function apply(){
    if(!draft)return false;
    const operation=draft.view.changed?command():null,origin=draft.state.origin;
    close();
    try{if(operation)await commit(operation,origin);}
    catch(error){onError(error);}
    finally{preview(null);layout();}
    return true;
  }
  mode.onchange=()=>{
    if(!draft)return;
    edit({action:'switch',mode:mode.value});
    mode.value=draft.view.warp.mode;syncSelectMenu(mode);
  };
  function local(event){
    return draft.placement.toLayer(canvasPoint(canvas,event));
  }
  stage.addEventListener('pointerdown',event=>{
    const handle=event.target.dataset.warpHandle;
    if(!active||pointer!==null||event.button!==0||handle===undefined)return;
    begin();
    if(!draft)return;
    event.preventDefault();event.stopImmediatePropagation();
    stage.focus({preventScroll:true});
    draft.view=draft.session.command({action:'startDrag',index:Number(handle),point:local(event)});
    pointer=event.pointerId;stage.setPointerCapture(pointer);layout();
  },{capture:true,signal});
  stage.addEventListener('pointermove',event=>{
    if(pointer!==event.pointerId)return;
    event.stopImmediatePropagation();
    install(draft.session.move(local(event),event.shiftKey));
  },{capture:true,signal});
  stage.addEventListener('pointerup',event=>{
    if(pointer!==event.pointerId)return;
    event.preventDefault();event.stopImmediatePropagation();
    draft.view=draft.session.command({action:'endDrag'});release();layout();
  },{capture:true,signal});
  for(const type of ['pointercancel','lostpointercapture'])stage.addEventListener(type,event=>{
    if(pointer===event.pointerId)cancel();
  },{signal});
  signal.addEventListener('abort',()=>{if(draft)close();},{once:true});
  return {layout,cancel,travel,isEditing:()=>!!draft,
    setActive(value){if(active&&!value)discard();active=value;layout();},
    begin,
    key(event){
      if(!active)return false;
      if(event.key==='Escape')return cancel();
      if(draft&&(event.metaKey||event.ctrlKey)&&!event.altKey&&event.key.toLowerCase()==='z')
        return travel(event.shiftKey?'redo':'undo');
      if(event.key==='Enter'&&draft){void apply();return true;}
      return false;
    }
  };
}
