// SPDX-License-Identifier: GPL-3.0-only
import {collectionObjectIds} from './scene-collections.mjs';
import {prepareMoveKernel} from './image-move-kernel.mjs';

const saved=new WeakMap();
function check(value,code){if(!value)throw Error(code)}
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<1e12);
function validateCamera(c){
  check(c&&['perspective','orthographic'].includes(c.projection)&&vector(c.eye)&&vector(c.target)&&vector(c.up)&&
    c.eye.some((x,i)=>x!==c.target[i])&&Math.hypot(...c.up)>0&&
    Number.isFinite(c.fov)&&c.fov>0&&c.fov<180&&Number.isFinite(c.orthoHeight)&&c.orthoHeight>0,'invalid_camera');
}
const visibility=m=>JSON.stringify([m.localActive,[...m.visibility]]);
function summary({model:m,mode},modeler,viewport){
  const active=mode==='object'||mode==='edit';
  return {mode,camera:viewport.readCamera(),active:active?m?.activeId:null,selected:active?m?.selectedIds:[],
    isolated:active&&!!m?.localActive,topology:active?m?.topologyState:null,
    objects:(m?.sceneItems??[]).map(o=>({...o,visibility:active?m.visibility.get(o.id):undefined})),
    components:mode==='edit'&&m.elementCount<=64000?modeler.readComponents():null,
    elementCount:mode==='edit'?m.elementCount:0};
}

// Only the explicitly paired agent tab may access these transient editor controls.
// Neither renderVisibility nor project geometry is modified.
export async function studioViewport(editor,a,{modeler,chooseElement,setMode,project,valid,signal,read,bridge,painter,elements}){
  const {viewport,flowSurface}=editor;
  const {operation:op='state',mode='object',parts,rect,combine='replace'}=a;
  const guard=()=>{
    signal.throwIfAborted();
    check(valid()&&read().ready,'viewport_busy');
  };
  const result=()=>summary(read(),modeler,viewport);
  if(op==='state')return result();
  guard();
  if(op==='brush'){
    const target=a.target??'paint';
    check(['paint','mask'].includes(target)&&(!a.colors||['swap','reset'].includes(a.colors))&&
      (a.mirror===undefined||typeof a.mirror==='boolean'),'brush_parameters');
    if(a.colors)bridge.colorKey(a.colors==='swap'?'x':'d',target);
    if(a.mirror!==undefined){
      elements['brush-mirror-enabled'].checked=a.mirror;
      elements['brush-mirror-enabled'].onchange();
    }
    return {colors:bridge.colorPair(target),mirror:painter.getSettings().mirror};
  }
  if(op==='plan'){
    check(['object','edit'].includes(read().mode),'select_model_first');
    const {operation,values,proportional:p,rail=0,factor,layout,kind}=a.plan;
    if(['translate','rotate','scale'].includes(operation)){
      check(vector(values)&&(!p||Number.isFinite(p.radius)&&p.radius>0&&p.radius<=10000&&Number.isInteger(p.curve??0)&&
        (p.curve??0)>=0&&(p.curve??0)<6),'numeric_transform');
    }else if(operation==='slide')check(Number.isInteger(rail)&&rail>=0&&Number.isFinite(factor)&&factor>0&&factor<1,'slide_settings');
    else if(operation==='arrange')check(layout&&[0,1,2].includes(layout.axis)&&['start','center','end','space','centers','fixed'].includes(layout.action),'layout_settings');
    else if(operation==='reset')check(['position','rotation','scale'].includes(kind),'reset_kind');
    else check(operation==='ground','unknown_transform');
    return {plan:modeler.studioPlan(a.plan)};
  }
  if(op==='clearPin'){
    const clear=document.getElementById('uv-pin-clear');
    check(clear,'uv_pin_unavailable');
    clear.click();
    check(clear.hidden,'uv_pin_busy');
    return {pin:null};
  }
  if(op==='resume'){
    const welcome=document.getElementById('welcome-dialog');
    check(project.document?.id&&welcome,'no_active_project');
    if(welcome.open)welcome.close();
    return {project:project.document.id,resumed:!welcome.open};
  }
  if(op==='locate'){
    const point=a.point;
    check(Array.isArray(point)&&point.length===2&&point.every(unit),'viewport_point');
    const b=flowSurface.querySelector('canvas').getBoundingClientRect();
    const hit=viewport.pickTargetUV(b.left+b.width*point[0],b.top+b.height*point[1],true);
    return {point,uv:hit?[hit.u,1-hit.v]:null,hit:hit?{...hit,material:hit.sourceMaterial??project.document.source.material}:null,camera:viewport.readCamera()};
  }
  if(op==='camera'){
    const camera=typeof a.camera==='string'?project.document.paint.renderBookmarks?.find(b=>b.id===a.camera)?.camera:a.camera;
    validateCamera(camera);editor.flowView(camera);
    return result();
  }
  check(['select','box','isolate','restore','hide','show','frame'].includes(op),'viewport_operation');
  check(['object','vertex','edge','face'].includes(mode),'viewport_mode');
  if(['frame','isolate','restore'].includes(op))check(!read().cameraLocked,'viewport_camera_locked');
  const component=mode!=='object';
  if(op==='box'){
    check(Array.isArray(rect)&&rect.length===4&&rect.every(unit)&&rect[0]<rect[2]&&rect[1]<rect[3],'viewport_box');
    check(['replace','extend','subtract','toggle','intersect'].includes(combine),'viewport_combine');
    await prepareMoveKernel();guard();
  }else if(op==='select'&&component){
    check(Array.isArray(parts)&&parts.every(p=>p&&Number.isSafeInteger(p.primitive)&&p.primitive>=0&&
      Array.isArray(p.selected)&&p.selected.every(Number.isSafeInteger)),'viewport_parts');
  }else check(!component,'viewport_mode');
  check(['view','object','edit'].includes(read().mode),'finish_active_tool');
  const enter=next=>{
    if(read().mode!==next)setMode(next);
    check(read().mode===next&&read().model,'model_not_ready');
  };
  if(read().mode==='view')enter('object');
  const m=read().model,nodes=a.collectionId!=null?collectionObjectIds(project.document.paint.sceneCollections,a.collectionId,m.sceneItems):
    a.nodes==='all'?m.sceneItems.map(o=>o.id):a.nodes??m.selectedIds;
  if(a.collectionId!=null)check(nodes.length,'collection_empty');
  check(Array.isArray(nodes)&&nodes.every(id=>m.visibility.has(id))&&new Set(nodes).size===nodes.length,'viewport_nodes');
  if(op==='frame'){
    check(nodes.length&&modeler.frameObjects(nodes),'viewport_empty');
    return result();
  }
  if(['hide','show','isolate','restore'].includes(op)){
    const previous=saved.get(modeler);
    if(previous&&(previous.binding!==m.binding||previous.expected!==visibility(m))){
      saved.delete(modeler);
      throw Error('visibility_changed');
    }
    if(op==='restore'){
      check(previous,'nothing_to_restore');
      if(m.localActive)check(modeler.toggleLocalView(),'restore_failed');
      const hide=[],show=[];
      for(const [id,s] of read().model.visibility){
        if(previous.hidden.has(id)&&s!=='hidden')hide.push(id);
        if(!previous.hidden.has(id)&&s==='hidden')show.push(id);
      }
      if(show.length)check(modeler.setObjectVisibility(show,true),'restore_failed');
      if(hide.length)check(modeler.setObjectVisibility(hide,false),'restore_failed');
      saved.delete(modeler);
    }else{
      check(!m.localActive&&nodes.length,'restore_or_select_first');
      const snapshot=previous??{binding:m.binding,hidden:new Set([...m.visibility].filter(([,s])=>s==='hidden').map(([id])=>id))};
      if(op==='isolate'){
        check(nodes.every(id=>m.visibility.get(id)==='visible'),'viewport_hidden');
        enter('object');modeler.setObjectSelection(nodes,nodes.at(-1));
        check(read().model.selectedIds.length===nodes.length&&modeler.toggleLocalView(),'isolation_failed');
      }else check(modeler.setObjectVisibility(nodes,op==='show'),'visibility_failed');
      snapshot.expected=visibility(read().model);saved.set(modeler,snapshot);
    }
    return result();
  }
  if(component)check(nodes.length===1,'single_node_required');
  if(op==='select'||component)check(nodes.every(id=>m.visibility.get(id)==='visible'),'viewport_hidden');
  if(project.sceneElement)project.selectSceneElement(null,'viewport');
  if(!component){
    enter('object');
    if(op==='select'){
      modeler.setObjectSelection(nodes,nodes.at(-1));
      check(read().model.selectedIds.length===nodes.length,'selection_restricted');
    }
  }else{
    if(m.activeId!==nodes[0]||m.selectedIds.length!==1){
      enter('object');modeler.setObjectSelection(nodes,nodes[0]);
    }
    enter('edit');
    const end=performance.now()+15000;
    while(read().model.topologyState==='loading'&&performance.now()<end){
      await new Promise(resolve=>setTimeout(resolve,30));guard();
    }
    check(read().mode==='edit'&&read().model.activeId===nodes[0]&&read().model.topologyState==='ready','topology_not_ready');
    chooseElement(mode);
    if(op==='select')check(modeler.selectComponents({node:nodes[0],mode,parts}),'invalid_selection');
  }
  if(op==='box'){
    const [l,t,r,b]=rect;
    check(modeler.boxSelect([2*l-1,1-2*b,2*r-1,1-2*t],combine),'viewport_box_failed');
  }
  return result();
}
