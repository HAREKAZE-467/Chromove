import {createContextActions} from './area-chrome.mjs';
import {stripeControls} from './chromove-stripes.mjs';
import {readPath,pathPatch,editAnchor} from './chromove-vector.mjs';
import {canvasCoordinates,canvasPoint} from './image-canvas-coordinates.mjs';
import {enhanceSelectMenu,syncSelectMenu} from './paint-select.mjs';
import {createImagePenSession} from './uv-selection-geometry.mjs';

const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text)node.textContent=text;return node;};
const svg=(tag,cls)=>{const node=document.createElementNS('http://www.w3.org/2000/svg',tag);if(cls)node.setAttribute('class',cls);return node;};
const modifier=event=>event.metaKey||event.ctrlKey;
const emptyView={id:'',name:'',selected:null,building:false,closed:false,count:0};
const emptyPaths=[];

export function createImagePenTool({stage,canvas,parameters,signal,context,save,remove,select,renderPath,previewPath,onError,onChange}){
  const tools=el('div','editor-toolbar document-pen-options'),notice=el('output','document-pen-notice');
  const saved=el('select');saved.setAttribute('aria-label','钢笔路径');
  const name=el('input');name.type='text';name.maxLength=100;name.placeholder='路径名称';name.setAttribute('aria-label','路径名称');
  const selectionMode=el('select');selectionMode.setAttribute('aria-label','路径选区模式');
  selectionMode.append(new Option('新建选区','replace'),new Option('添加到选区','add'),
    new Option('从选区减去','subtract'),new Option('与选区相交','intersect'));
  function button(label,action){
    const node=el('button','',label);node.type='button';node.onclick=action;return node;
  }
  const create=button('新建路径',()=>{finish();target=null;load('');stage.focus({preventScroll:true});});
  const end=button('结束开放路径',finish),close=button('闭合路径',closePath);
  const store=button('保存路径',storePath),trash=button('删除路径',deletePath);
  const convert=button('转为选区',makeSelection);
  tools.append(saved,create,name,end,close,store,trash,selectionMode,convert,notice);parameters.append(tools);
  enhanceSelectMenu(saved);enhanceSelectMenu(selectionMode);
  const overlay=svg('svg','document-pen-overlay'),outline=svg('path','document-pen-line'),handles=svg('g');
  overlay.setAttribute('aria-hidden','true');
  overlay.append(outline,handles);stage.append(overlay);
  const pen=createImagePenSession(signal);
  let active=false,view=emptyView,drag=null,writing=false,savedKey='',lastError='';
  let sourceOwner,sourcePaths,sourceFrozen;
  const paint=el('div','chromove-path-paint'),preview=svg('path','chromove-path-preview');
  overlay.prepend(preview);
  const nodeBar=el('div'),inkBar=el('div'),message=el('output');
  const addNode=button('加中点',()=>modify('split')),smooth=button('平滑',()=>modify('smooth'));
  const corner=button('尖角',()=>modify('corner')),removeNode=button('删点',()=>change('removeAnchor'));
  const reopen=button('断开',()=>modify('open'));
  const apply=button('生成路径层',()=>void commitPath()),edit=button('编辑节点',editLayer);
  const abandon=button('取消编辑',()=>{releaseTarget();layout();stage.focus();});
  const stroke=el('input'),fill=el('input'),strokeColor=el('input'),fillColor=el('input'),width=el('input');
  stroke.type=fill.type='checkbox';stroke.checked=true;
  strokeColor.type=fillColor.type='color';strokeColor.value='#f0c46a';fillColor.value='#735689';
  width.type='number';width.min='1';width.max='512';width.step='1';width.value='16';
  function label(title,input){
    input.setAttribute('aria-label',title);
    const label=el('label');label.append(input,title.replace('路径',''));return label;
  }
  width.setAttribute('aria-label','路径描边宽度');
  strokeColor.setAttribute('aria-label','路径描边颜色');fillColor.setAttribute('aria-label','路径填充颜色');
  addNode.title='在所选节点之后将曲线等分，保持形状不变';
  smooth.title='建立相切的方向柄，按 Alt 拖动可分别调整';
  reopen.title='移除末点至起点的闭合段';
  const effects=el('div','chromove-path-effects');
  const effectButton=button('线型与对称',()=>showEffects(effects.hidden));
  function showEffects(show){
    effects.hidden=!show;effectButton.setAttribute('aria-expanded',String(show));
  }
  showEffects(false);
  const taper=el('input'),shade=el('input'),gradient=el('input');
  taper.type=shade.type=gradient.type='checkbox';
  const endWidth=width.cloneNode(),angle=width.cloneNode();
  endWidth.min='0';endWidth.value='0';endWidth.setAttribute('aria-label','末端宽度');
  angle.min='-180';angle.max='180';angle.value='0';angle.setAttribute('aria-label','填色角度');
  const strokeEnd=strokeColor.cloneNode(),fillEnd=fillColor.cloneNode();
  strokeEnd.setAttribute('aria-label','描边终色');fillEnd.setAttribute('aria-label','填色终色');
  function mirrorButton(text){
    const node=button(text,()=>{node.setAttribute('aria-pressed',String(!pressed(node)));layout();});
    node.setAttribute('aria-pressed','false');
    node.title='以画布中心为对称轴绘制，移动图层时对称轴跟随图层';
    return node;
  }
  const pressed=node=>node.getAttribute('aria-pressed')==='true';
  const mirrorX=mirrorButton('左右对称'),mirrorY=mirrorButton('上下对称');
  const reset=button('重置效果',()=>{setEffects({});layout();});
  const radial=el('input');radial.type='checkbox';radial.oninput=()=>layout();
  const stripes=stripeControls(effects,()=>{lastError='';layout();});
  function setEffects(style){
    stripes.reset(style);radial.checked=!!style.radialFill;
    taper.checked=style.endWidth!=null;endWidth.value=style.endWidth??0;
    shade.checked=!!style.strokeEnd;strokeEnd.value=style.strokeEnd||'#aa495c';
    gradient.checked=!!style.fillEnd;fillEnd.value=style.fillEnd||'#e7c9ab';angle.value=style.fillAngle??0;
    mirrorX.setAttribute('aria-pressed',String(!!style.mirror?.includes('x')));
    mirrorY.setAttribute('aria-pressed',String(!!style.mirror?.includes('y')));
    if(taper.checked||shade.checked||gradient.checked||style.mirror)showEffects(true);
  }
  setEffects({});
  const widthLabel=label('路径变宽',taper);
  effects.append(widthLabel,endWidth,'px',label('路径描边渐变',shade),strokeEnd,
    label('路径填色渐变',gradient),fillEnd,angle,'°',label('径向填色',radial),mirrorX,mirrorY,reset);
  nodeBar.append(addNode,smooth,corner,removeNode,reopen,edit,abandon,effectButton);
  inkBar.append(label('路径描边',stroke),strokeColor,width,'px',label('路径填充',fill),fillColor,apply);
  paint.append(nodeBar,inkBar,message,effects);stage.parentElement.append(paint);
  for(const input of [stroke,fill,strokeColor,fillColor,width,taper,endWidth,shade,strokeEnd,gradient,fillEnd,angle]){
    input.oninput=()=>{lastError='';layout();};
  }
  const number=input=>Math.min(+input.max,Math.max(+input.min,Math.round(Number(input.value)||0)));
  for(const input of [width,endWidth,angle])input.onchange=()=>{input.value=String(number(input));layout();};
  const ink=()=>({stroke:stroke.checked?strokeColor.value:null,fill:fill.checked&&view.closed?fillColor.value:null,
    ...(stroke.checked?stripes.read():{}),strokeWidth:number(width),endWidth:stroke.checked&&taper.checked?number(endWidth):undefined,
    strokeEnd:stroke.checked&&shade.checked?strokeEnd.value:undefined,
    fillEnd:fill.checked&&view.closed&&gradient.checked?fillEnd.value:undefined,fillAngle:number(angle),radialFill:radial.checked,
    mirror:(pressed(mirrorX)?'x':'')+(pressed(mirrorY)?'y':'')});
  const previewId=crypto.randomUUID();
  let target=null,previewKey='',frame=0;
  function updatePreview(next){
    const key=next?JSON.stringify(next):'';
    if(key===previewKey)return;
    previewKey=key;cancelAnimationFrame(frame);
    if(!next){previewPath(null);return;}
    frame=requestAnimationFrame(()=>{if(!signal.aborted)previewPath(next);});
  }
  signal.addEventListener('abort',()=>cancelAnimationFrame(frame),{once:true});
  function releaseTarget(){
    target=null;lastError='';command('load',{});sourceFrozen=undefined;
  }
  function editLayer(){
    const {layer,owner}=context();
    if(!owner||writing||drag||layer?.shape?.kind!=='path'||layer.locked)return;
    if(view.count&&!window.confirm('放弃正在编辑的工作路径，改为编辑所选图层？'))return;
    try{
      const geometry=readPath(layer);
      if(!command('editPath',{geometry,name:layer.name,selected:0,fresh:true}))throw Error('无法读取当前路径');
      target={id:layer.id,owner:sourceOwner,key:signature(layer)};
      const style=layer.shape;
      stroke.checked=!!style.stroke;fill.checked=!!style.fill;
      if(style.stroke)strokeColor.value=style.stroke;
      if(style.fill)fillColor.value=style.fill;
      width.value=style.strokeWidth||1;setEffects(style);
      lastError='';stage.focus({preventScroll:true});layout();
    }catch(error){lastError=error.message;onError(error);layout();}
  }
  function signature(l){return JSON.stringify([l.shape,l.x,l.y,l.scale,l.stretch,l.rotation,l.warp,l.name]);}
  function draft(){
    return command('store',{id:crypto.randomUUID(),count:context().paths.length});
  }
  function modify(action){
    if(writing||drag||view.count<2)return;
    try{
      const {geometry}=draft();
      const next=action==='open'?{geometry:{...geometry,closed:false},selected:0}:editAnchor(geometry,view.selected,action);
      if(!command('editPath',{...next,name:view.name,fresh:false}))throw Error('无法修改所选节点');
      lastError='';layout();onChange();stage.focus({preventScroll:true});
    }catch(error){lastError=error.message;layout();}
  }
  async function commitPath(){
    if(writing||drag||view.count<2)return;
    const state=context(),editing=target;
    if(!state.enabled)return;
    try{
      finish();
      const layer=editing?state.layer:null;
      if(editing&&(layer?.id!==editing.id||layer.locked||signature(layer)!==editing.key))
        throw Error('路径层已改变，请取消后重新编辑');
      const saved=draft(),patch=pathPatch(saved.geometry,ink(),layer,state.canvasCenter);
      patch.name=view.name.trim()?saved.name:'路径 '+state.nextPath;
      writing=true;lastError='';layout();
      await renderPath(state.origin,patch,layer?.id);
      if(!signal.aborted&&sourceOwner===JSON.stringify(state.owner)){
        releaseTarget();stage.focus({preventScroll:true});
      }
    }catch(error){if(!signal.aborted){lastError=error.message;onError(error);}}
    finally{writing=false;if(!signal.aborted){layout();onChange();}}
  }
  function layoutPaint(state,usable){
    const {closed,count,selected}=view;
    const busy=!usable||!!drag;
    addNode.disabled=smooth.disabled=corner.disabled=busy||count<2||selected==null;
    removeNode.disabled=busy||selected==null;reopen.disabled=busy||!closed;
    edit.hidden=!!target||count>0||state.layer?.shape?.kind!=='path';edit.disabled=busy||!!state.layer?.locked;
    abandon.hidden=!target;abandon.disabled=busy;
    fill.disabled=busy||!closed;fillColor.disabled=fill.disabled||!fill.checked;
    stroke.disabled=busy;strokeColor.disabled=width.disabled=busy||!stroke.checked;
    stripes.sync(width.disabled);
    taper.disabled=shade.disabled=width.disabled;
    endWidth.disabled=taper.disabled||!taper.checked;strokeEnd.disabled=shade.disabled||!shade.checked;
    gradient.disabled=fillColor.disabled;fillEnd.disabled=radial.disabled=gradient.disabled||!gradient.checked;
    angle.disabled=radial.disabled||radial.checked;
    angle.title='沿图层方向渐变，0° 向右，90° 向下';
    const widthText=closed?'半程线宽':'末端线宽';
    if(widthLabel.lastChild.data!==widthText)widthLabel.lastChild.data=widthText;
    widthLabel.title=endWidth.title=strokeEnd.title=closed?'沿路径一半处达到设定值，再渐变回起点':'沿曲线长度渐变至末端';
    reset.disabled=mirrorX.disabled=mirrorY.disabled=effectButton.disabled=busy;
    apply.disabled=busy||count<2||!(stroke.checked||fill.checked&&closed)||(!target&&!state.canInsert);
    apply.textContent=target?'更新路径层':'生成路径层';
    apply.title=target?'保留图层位置和原有样式设置':'将曲线和颜色保存为独立的可编辑形状层';
    message.textContent=lastError||(!target&&!state.canInsert?'无法新增图层，请检查锁定和图层数量':
      target?'正在编辑「'+state.layer.name+'」 · '+count+' 个节点':count?'已绘制 '+count+' 个节点'+(!closed?' · 闭合后可填色':''):'单击加点，拖出方向柄');
    message.toggleAttribute('data-error',!!lastError);
    const style=ink();
    preview.setAttribute('fill',style.fill||'none');preview.setAttribute('fill-rule','evenodd');
    preview.setAttribute('stroke',style.stroke||'none');
    preview.setAttribute('stroke-width',String(style.strokeWidth*canvasCoordinates(canvas).width/4096));
    preview.setAttribute('stroke-linecap','round');preview.setAttribute('stroke-linejoin','round');
    // An existing layer must be previewed in place, including its blend and mask.
    let next=null;
    const styled=style.motif||style.lineCap||style.lineJoin||style.mirror||style.dash||style.outlineWidth||style.endWidth!=null||style.strokeEnd||style.fillEnd;
    const ready=target?!state.layer.locked&&signature(state.layer)===target.key:styled&&state.canInsert;
    if(ready&&count>=2&&!writing&&(style.stroke||style.fill)){
      try{
        const patch=pathPatch(draft().geometry,style,target?state.layer:null,state.canvasCenter);
        const common={op:'image',documentId:state.origin.documentId};
        next=target?{...common,action:'updateLayer',layerId:target.id,patch}:
          {...common,action:'addLayer',layerId:previewId,kind:'shape',...state.insertion,patch:{...patch,name:'路径预览'}};
      }catch(error){message.textContent=error.message;message.setAttribute('data-error','');}
    }
    updatePreview(next);
    preview.toggleAttribute('hidden',count<2||!!target||!!next);
  }

  function command(action,fields){
    const {result,view:next}=pen.command({action,...fields});
    view=next??emptyView;
    if(name.value!==view.name)name.value=view.name;
    return result;
  }
  function releaseDrag(){
    if(!drag)return;
    const {pointer}=drag;
    drag=null;
    if(stage.hasPointerCapture(pointer))stage.releasePointerCapture(pointer);
  }
  function syncDocument({owner,paths}){
    const key=owner?JSON.stringify(owner):null,frozen=writing||!!drag;
    if(paths.length===0)paths=emptyPaths;
    if(sourceOwner===key&&sourcePaths===paths&&sourceFrozen===frozen)return;
    sourceOwner=key;sourcePaths=paths;sourceFrozen=frozen;
    if(command('sync',{owner:key,paths,frozen})){
      releaseDrag();
      lastError='';
    }
  }
  function travel(direction){
    if(signal.aborted||!active||writing||drag||!command('travel',{redo:direction==='redo'}))return false;
    layout();onChange();return true;
  }
  function load(id){
    command('load',{path:context().paths.find(path=>path.id===id)});
    lastError='';layout();onChange();
  }
  saved.onchange=()=>{target=null;load(saved.value);};
  name.oninput=()=>{command('name',{name:name.value});layout();};
  function layout(){
    if(signal.aborted)return;
    const state=context();
    syncDocument(state);
    if(target&&!writing&&(target.owner!==sourceOwner||target.id!==state.layer?.id||state.layer?.shape?.kind!=='path')){
      if(target.owner===sourceOwner)releaseTarget();else target=null;
    }
    const {id:pathId,selected,building,closed,count}=view;
    const keyForPaths=JSON.stringify(state.paths.map(({id,name})=>[id,name]));
    if(keyForPaths!==savedKey){
      savedKey=keyForPaths;saved.replaceChildren(new Option('工作路径',''),...state.paths.map(({id,name})=>new Option(name,id)));
    }
    const persisted=state.paths.some(path=>path.id===pathId);
    saved.value=persisted&&pathId?pathId:'';syncSelectMenu(saved);
    tools.hidden=paint.hidden=!active||!state.owner;
    overlay.toggleAttribute('hidden',!active||!count||!state.owner);
    stage.toggleAttribute('data-image-pen',active);
    if(!active){updatePreview(null);return;}
    const usable=state.enabled&&!writing;
    saved.disabled=create.disabled=!usable||!!drag;
    name.disabled=!usable||!count||!!drag;
    end.disabled=!usable||!building||!!drag;
    close.disabled=!usable||closed||count<2||!!drag;
    trash.disabled=!usable||!saved.value||!!drag;
    store.disabled=!usable||!count||!!drag||!!target;
    layoutPaint(state,usable);
    convert.disabled=selectionMode.disabled=!usable||!closed||!!drag;
    syncSelectMenu(saved);syncSelectMenu(selectionMode);
    notice.textContent=lastError||(closed?'拖动锚点或方向柄修整轮廓':building?
      '点起点或 Enter 闭合 · ⌘ / Ctrl + Enter 保留开放路径':'单击加点 · 拖动拉出曲线');
    if(!count)return;
    const at=canvasCoordinates(canvas).toLocal(stage.getBoundingClientRect());
    const {anchors,controls,directions,curves}=pen.guide(count,selected);
    let path='M'+at(anchors[0]).join(',');
    for(let i=0;i<curves.length;i+=3)
      path+=' C'+curves.slice(i,i+3).map(point=>at(point).join(',')).join(' ');
    outline.setAttribute('d',path+(closed?' Z':''));
    preview.setAttribute('d',outline.getAttribute('d'));
    handles.replaceChildren();
    for(const [i,anchor] of anchors.entries()){
      const [x,y]=at(anchor);
      if(i===selected)for(const [index,key] of ['incoming','outgoing'].entries()){
        if(!(directions&(1<<index)))continue;
        const [u,v]=at(controls[index]);
        const line=svg('line','document-pen-handle-line'),handle=svg('circle','document-pen-handle');
        for(const [attr,value] of Object.entries({x1:x,y1:y,x2:u,y2:v}))line.setAttribute(attr,value);
        for(const [attr,value] of Object.entries({cx:u,cy:v,r:4}))handle.setAttribute(attr,value);
        handle.dataset.anchor=i;handle.dataset.handle=key;handles.append(line,handle);
      }
      const node=svg('rect','document-pen-anchor');
      for(const [attr,value] of Object.entries({x:x-3,y:y-3,width:6,height:6}))node.setAttribute(attr,value);
      node.dataset.anchor=i;node.toggleAttribute('data-selected',i===selected);
      node.toggleAttribute('data-close',building&&i===0&&count>=2);
      handles.append(node);
    }
  }
  function change(action,fields){
    if(drag||!command(action,fields))return false;
    layout();onChange();return true;
  }
  function finish(){return change('finish',{closed:false});}
  function closePath(){return change('finish',{closed:true});}
  async function storePath(){
    if(!view.count||writing||drag||target)return;
    finish();
    const state=context(),owner=sourceOwner;
    const patch=command('store',{id:view.id||crypto.randomUUID(),count:state.paths.length});
    writing=true;lastError='';layout();
    try{
      await save(state.origin,patch);
      if(!signal.aborted)command('saved',{owner,id:patch.id,name:patch.name});
    }catch(error){if(!signal.aborted){lastError=error.message;onError(error);}}
    finally{writing=false;if(!signal.aborted){layout();onChange();}}
  }
  async function deletePath(){
    if(!saved.value||writing)return;
    const state=context(),owner=sourceOwner,id=view.id;
    writing=true;lastError='';layout();
    try{
      await remove(state.origin,id);
      if(!signal.aborted)command('deleted',{owner});
    }catch(error){if(!signal.aborted){lastError=error.message;onError(error);}}
    finally{writing=false;if(!signal.aborted){layout();onChange();}}
  }
  async function makeSelection(){
    if(!view.closed||writing||drag)return;
    const geometry=command('geometry');
    lastError='';
    const pending=select(geometry,selectionMode.value);
    if(!pending)return;
    writing=true;layout();
    try{await pending;}finally{writing=false;if(!signal.aborted){layout();onChange();}}
  }
  function cancelDrag(){
    if(signal.aborted||!drag)return false;
    command('cancel');releaseDrag();layout();onChange();return true;
  }
  function convertPath(){
    if(!view.closed&&view.count>=3)closePath();
    if(view.closed)void makeSelection();
  }
  const menu=createContextActions('路径操作',onError);
  signal.addEventListener('abort',()=>menu.dispose(),{once:true});
  stage.addEventListener('contextmenu',event=>{
    if(!active||!view.count||drag||writing||!context().enabled)return;
    event.preventDefault();event.stopImmediatePropagation();
    menu.open(event,'工作路径',[
      {label:'建立选区',shortcut:'Ctrl+Enter',enabled:view.closed||view.count>=3,run:convertPath},
      {label:'闭合路径',enabled:!view.closed&&view.count>=3,run:closePath},
      {label:'结束开放路径',enabled:view.building,run:finish}
    ]);
  },{signal,capture:true});
  stage.addEventListener('pointerdown',event=>{
    const state=context();
    if(!active||!state.enabled||writing||drag||event.button!==0)return;
    const {anchor,handle}=event.target.dataset;
    if(view.building&&view.count>=3&&!handle){
      const first=handles.querySelector('[data-close]')?.getBoundingClientRect();
      if(anchor==='0'||(anchor===undefined&&first&&Math.hypot(event.clientX-first.left-first.width/2,event.clientY-first.top-first.height/2)<=9)){
        event.preventDefault();event.stopImmediatePropagation();
        closePath();stage.focus({preventScroll:true});return;
      }
    }
    if(anchor===undefined&&event.target!==canvas)return;
    if(target&&anchor===undefined&&!view.building)return;
    const point=canvasPoint(canvas,event);
    const result=command('begin',{point,index:anchor===undefined?null:Number(anchor),handle,
      snap:event.shiftKey,alt:event.altKey});
    if(result==='ignored')return;
    if(result.limit){lastError='路径已达到 '+result.limit+' 个锚点';layout();return;}
    lastError='';
    if(result==='drag'){
      drag={pointer:event.pointerId,client:[event.clientX,event.clientY]};
      stage.setPointerCapture(event.pointerId);
    }
    stage.focus({preventScroll:true});
    event.preventDefault();event.stopImmediatePropagation();layout();
    if(result==='closed')onChange();
  },{signal,capture:true});
  function update(event){
    if((drag&&drag.pointer!==event.pointerId)||(!drag&&(!active||!view.building)))return;
    const dx=drag?event.clientX-drag.client[0]:0,dy=drag?event.clientY-drag.client[1]:0;
    if(!pen.move(canvasPoint(canvas,event),dx,dy,event.shiftKey,event.altKey))return;
    layout();
    if(drag)event.stopImmediatePropagation();
  }
  stage.addEventListener('pointermove',update,{signal,capture:true});
  stage.addEventListener('pointerleave',()=>{if(pen.clearCursor())layout();},{signal});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(type,event=>{
    if(drag?.pointer!==event.pointerId)return;
    if(type!=='pointerup'){cancelDrag();return;}
    update(event);
    command('end');releaseDrag();layout();onChange();
  },{signal,capture:true});
  function setActive(next){
    if(signal.aborted)return;
    if(active&&!next)cancelDrag();
    active=next;
    if(!active)pen.clearCursor();
    layout();
  }
  function key(event){
    if(signal.aborted||!active||writing)return false;
    if(event.key==='Escape'){
      if(cancelDrag()||finish())return true;
      if(target){releaseTarget();layout();return true;}
    }
    if(event.key==='Enter'){
      if(modifier(event)&&(view.closed||view.count>=3)){convertPath();return true;}
      if(target){void commitPath();return true;}
      if(modifier(event)&&view.building)return finish();
      if(view.count&&!view.closed)return closePath();
      if(view.closed){void makeSelection();return true;}
    }
    if(['Delete','Backspace'].includes(event.key)&&!modifier(event))return change('removeAnchor');
    return false;
  }
  return {layout,setActive,key,cancelDrag,travel,editLayer,isEditing:()=>!!drag||writing};
}
