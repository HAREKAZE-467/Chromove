// SPDX-License-Identifier: GPL-3.0-only
// Edit one world-space projector. UV tiles are hit targets, never a new atlas.
import {basis} from './chromove-decal-group.mjs';
import {layerLockOwner,layerIsVisible} from './paint-layer-tree.mjs';
import {boardRequest} from './board-scheduler.mjs';

export function boardTransform({project,bridge,signal,root,bar,button,add,cards,notice,ready,draw,restore}){
  let edit=null,drag=null,timer=0,request=null;
  const start=button(bar,'自由变换',begin);
  start.title='选择联动投射素材后变换 · Ctrl+T';
  const tools=add(root,'div','','editor-toolbar board-transform');tools.hidden=true;
  bar.after(tools);
  const modes=['移动','缩放','旋转'].map((label,i)=>button(tools,label,()=>mode(i)));
  function field(label,min,max,step,read,patch){
    const holder=add(tools,'label',label),input=add(holder,'input');
    input.type='number';input.min=min;input.max=max;input.step=step;
    input.onchange=()=>{
      if(!edit||edit.saving)return;
      if(Number.isFinite(input.valueAsNumber))change(patch(Math.max(min,Math.min(max,input.valueAsNumber))));
      input.value=read(edit.value);
    };
    return p=>input.value=read(p);
  }
  const size=field('大小',.02,40,.01,p=>+p.size.toFixed(4),size=>({size}));
  const angle=field('角度',-36000,36000,1,p=>+(p.rotation??0).toFixed(2),rotation=>({rotation}));
  const apply=button(tools,'确认',commit),cancel=button(tools,'取消',()=>close());
  function mode(n){
    if(!edit||edit.saving)return;
    edit.mode=n;
    modes.forEach((b,i)=>b.setAttribute('aria-pressed',String(n===i)));
    notice.textContent=['在贴图上拖动 · 双视图支持跨图移动 · Enter 确认 · Esc 取消',
      '向右拖动放大，向左拖动缩小','左右拖动旋转 · Shift 吸附 15°'][n];
  }
  const selected=()=>project.document?.paint.layers.find(l=>l.id===project.layerId);
  const eligible=l=>l?.projector&&l.kind==='decal'&&l.id.startsWith('surface-')&&!l.text;
  function sync(){
    const l=selected();
    start.hidden=!eligible(l);
    if(edit&&!edit.saving&&(project.document?.id!==edit.origin.id||
      project.document?.revision!==edit.origin.revision||l?.id!==edit.id||
      project.document.source.material!==edit.name||edit.slots.some(n=>project.textureView.hidden.has(n))))
      close('选择或工程已变化，已取消变换');
  }
  function begin(){
    if(edit||!ready())return;
    const d=project.document,l=selected();
    if(!eligible(l))return;
    const stacks=[[d.source.material,d.paint],...Object.entries(d.paint.textureSets??{})];
    const slots=[];
    for(const [name,stack] of stacks){
      const layer=stack.layers.find(other=>other.id===l.id);
      if(!layer)continue;
      if(project.textureView.hidden.has(name)||layerLockOwner(stack.layers,layer)||!layerIsVisible(stack.layers,layer)){
        notice.textContent='请先显示并解锁所有关联图层和贴图';return;
      }
      slots.push(name);
    }
    if(!slots.some(n=>cards.has(n))){notice.textContent='请先显示该投射关联的贴图';return;}
    edit={origin:project.origin(),id:l.id,name:d.source.material,slots,value:l.projector,initial:l.projector};
    root.classList.add('transforming');bar.hidden=true;tools.hidden=false;
    size(l.projector);angle(l.projector);mode(0);
  }
  function close(message='已取消变换'){
    if(!edit)return;
    const old=edit;
    edit=null;drag=null;clearTimeout(timer);request?.abort();request=null;
    if(old.previewed&&project.document?.id===old.origin.id)project.draft(null);
    bar.hidden=false;tools.hidden=true;root.classList.remove('transforming');
    apply.disabled=cancel.disabled=false;
    restore();notice.textContent=message;sync();
  }
  function operation(){
    return {op:'update',id:edit.id,patch:{projector:edit.value}};
  }
  function preview(){
    if(!edit||edit.saving)return;
    const op=operation(),draft=edit;
    draft.previewed=true;project.draft(op);
    request?.abort();
    const controller=request=new AbortController();
    for(const name of draft.slots){
      const c=cards.get(name);if(!c)continue;
      void (async()=>{
        const response=await boardRequest('/api/projects/'+draft.origin.id+'/paint/live',{
          method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},
          body:JSON.stringify({revision:draft.origin.revision,textureSet:name,uvGuide:true,resolution:256,format:'pbr8',operation:op})
        });
        if(response.status===204)return;
        if(!response.ok)throw Error((await response.json()).error||'预览失败');
        const pixels=new Uint8Array(await response.arrayBuffer());
        if(!controller.signal.aborted&&edit===draft&&edit.value===op.patch.projector){
          c.draft={request:{size:256,revision:draft.origin.revision},pixels};
          draw(c);
        }
      })().catch(e=>{if(!controller.signal.aborted&&edit===draft)notice.textContent=e.message;});
    }
  }
  function change(patch){
    if(patch.size!==undefined){
      const p=edit.initial;
      patch={...patch,depth:Math.max(.005,Math.min(15,p.depth*patch.size/p.size))};
    }
    edit.value={...edit.value,...patch};
    size(edit.value);angle(edit.value);
    clearTimeout(timer);timer=setTimeout(preview,90);
  }
  async function commit(){
    if(!edit||edit.saving||drag)return;
    if(JSON.stringify(edit.initial)===JSON.stringify(edit.value)){close('位置未变化');return;}
    const draft=edit;draft.saving=true;apply.disabled=cancel.disabled=true;
    clearTimeout(timer);request?.abort();
    try{
      await project.commands([operation()],draft.origin);
      if(edit===draft)close('已更新 '+draft.slots.length+' 张贴图 · 可一次撤销');
    }catch(error){
      if(edit!==draft)return;
      draft.saving=false;apply.disabled=cancel.disabled=false;
      notice.textContent=error.message;sync();
    }
  }
  function locate(e){
    const model=bridge.surfacePenModel()?.viewport;
    if(!model)return null;
    for(const name of edit.slots){
      const c=cards.get(name);if(!c)continue;
      const r=c.overlay.getBoundingClientRect();
      if(!r.width||e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)continue;
      const hits=model.traceUV((e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height,true,name);
      if(hits.length)return hits.reduce((best,hit)=>{
        const d=h=>Math.hypot(...h.point.map((v,i)=>v-edit.value.center[i]));
        return d(hit)<d(best)?hit:best;
      }).point;
    }
    return null;
  }
  function pointerDown(e,c){
    if(!edit)return false;
    e.preventDefault();e.stopPropagation();
    if(edit.saving||drag||e.button!==0)return true;
    if(!edit.slots.includes(c.name)){notice.textContent='此图未关联当前素材';return true;}
    const world=edit.mode===0?locate(e):null;
    if(!edit.mode&&!world&&bridge.surfacePenModel()){
      notice.textContent='请从有 UV 映射的区域起笔';return true;
    }
    drag={pointer:e.pointerId,x:e.clientX,y:e.clientY,world,from:edit.value,side:c.overlay.getBoundingClientRect().width};
    c.overlay.setPointerCapture(e.pointerId);
    return true;
  }
  function move(e){
    if(!drag||drag.pointer!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y,p=drag.from;
    if(edit.mode===1)change({size:Math.min(40,Math.max(.02,p.size*2**(dx/100)))});
    else if(edit.mode===2){
      const r=(p.rotation??0)+dx;
      change({rotation:Math.max(-36000,Math.min(36000,e.shiftKey?15*Math.round(r/15):r))});
    }else if(drag.world){
      const to=locate(e);
      if(!to){notice.textContent='空白区域，保留上一个有效位置';return;}
      change({center:p.center.map((v,i)=>v+to[i]-drag.world[i])});
      notice.textContent='模型表面移动 · Enter 确认 · Esc 取消';
    }else{
      // UV-only layout has no ray caster. Translate in the projector plane.
      const {right,up}=basis({...p,rotation:0});
      const delta=right.multiplyScalar(dx).addScaledVector(up,-dy).multiplyScalar(p.size/drag.side);
      change({center:p.center.map((v,i)=>v+delta.getComponent(i))});
      notice.textContent='沿投射平面移动 · 切到双视图可按模型表面定位';
    }
  }
  function finish(e,commitDrag){
    if(!drag||drag.pointer!==e.pointerId)return;
    if(commitDrag)move(e);else change(drag.from);
    drag=null;
  }
  window.addEventListener('keydown',e=>{
    if(!root.getClientRects().length||e.isComposing||document.querySelector('dialog[open]'))return;
    if(!edit){
      if(start.hidden||!(e.ctrlKey||e.metaKey)||e.key.toLowerCase()!=='t'||
        e.target.closest('input,textarea,[contenteditable]')||!root.parentElement.matches(':hover,:focus-within'))return;
      e.preventDefault();e.stopImmediatePropagation();begin();return;
    }
    if(!['Escape','Enter'].includes(e.key))return;
    e.preventDefault();e.stopImmediatePropagation();
    if(edit.saving)return;
    if(e.key==='Escape')close();
    else {if(tools.contains(document.activeElement))document.activeElement.blur();void commit();}
  },{capture:true,signal});
  start.hidden=true;
  return {active:()=>!!edit,sync,close,pointerDown,move,finish};
}
