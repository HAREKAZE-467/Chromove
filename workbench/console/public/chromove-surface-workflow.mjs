// SPDX-License-Identifier: GPL-3.0-only
// The selection is shared by views, never by projects. Only a completed gesture
// writes to the document, so a cancel or stale revision cannot save half a stroke.
import {frameMotion} from './frame-motion.mjs';
import {startSurfaceTransform} from './chromove-surface-transform.mjs';
import {updateScope} from './texture-scope.mjs';
import {surfaceProjector} from './chromove-decal-chart.mjs';
import {containsDecal} from './chromove-decal-adjustment.mjs';
import {layerLockOwner,layerIsVisible} from './paint-layer-tree.mjs';
import {hasAssetDrag,readAssetDrag,currentAssetDrag} from './paint-asset-drag.mjs';
import {personalImageType,readPersonalImage} from './personal-library-client.mjs';

import {registeredTextureSlots,registerTextureSlots} from './material-focus.mjs';

const sessions=new WeakMap();
const titles={auto:'跟随落点',uv:'UV 排版',project:'曲面铺贴',fit:'法线对齐'};
const layers=(doc,name)=>name===doc.source.material?doc.paint.layers:doc.paint.textureSets?.[name]?.layers??[];
const editable=(stack,item)=>item&&!layerLockOwner(stack,item)&&layerIsVisible(stack,item);
const linked=item=>item?.id.startsWith('surface-');
function session(project){
  const id=project.document?.id;
  if(!sessions.has(project)||sessions.get(project).id!==id)sessions.set(project,{id,intent:'auto',names:[],tool:'move',issues:[],views:new Set()});
  return sessions.get(project);
}
function node(tag,text){
  const n=document.createElement(tag);
  if(text)n.textContent=text;
  return n;
}
function stop(e){e.preventDefault();e.stopImmediatePropagation();}
function pickUV(canvas,x,y){
  const b=canvas.getBoundingClientRect(),u=(x-b.left)/b.width,v=(y-b.top)/b.height;
  return u>=0&&u<=1&&v>=0&&v<=1?{u,v}:null;
}
function selected(project,name){
  const doc=project.document,stack=layers(doc,name);
  const id=name===doc.source.material?project.layerId:project.textureSelection?.layerId;
  return stack.find(l=>l.id===id)??(name===doc.source.material?null:stack.at(-1));
}
function choose(project,name,id){
  project.selectTextureSet(name,id);
  if(name===project.document.source.material&&id&&id!==project.layerId)project.selectLayer(id);
}
const local=(doc,name,edit)=>name===doc.source.material?edit:{op:'textureSet',name,edit};
export function linkedPaintSlots(doc,item){
  if(item?.kind==='paint'&&linked(item))return recipients(doc,item);
}
function recipients(doc,item){
  return [doc.source.material,...Object.keys(doc.paint.textureSets??{})].filter(n=>layers(doc,n).some(l=>l.id===item.id));
}
// Numeric and drag controls operate on the same draft. Nothing is written
// before form submit. Projection size is in world units, UV size is normalized.
function transformHandles(form,fields,asset,id){
  const box=node('div'),frame=node('div'),img=node('img');
  box.className='surface-gizmo';form.prepend(box);box.append(frame);frame.append(img);
  img.src='/api/projects/'+id+'/paint/assets/'+asset.id;img.alt='';
  const size=fields.size??fields.scale,angle=fields.rotation,original=Number(size.value);
  const ratio=asset.width/asset.height||1;
  function refresh(){
    const length=Math.max(18,Math.min(116,78*Number(size.value)/original));
    frame.style.width=(length*Math.min(1,ratio))+'px';
    frame.style.height=(length*Math.min(1,1/ratio))+'px';
    frame.style.transform='translate(-50%,-50%) rotate('+Number(angle.value)+'deg)';
  }
  for(const field of [size,angle])field.addEventListener('input',refresh);
  for(const mode of ['缩放','旋转']){
    const handle=node('button');handle.type='button';handle.title=mode+' · 拖动手柄';
    handle.setAttribute('aria-label',mode+'手柄');frame.append(handle);
    handle.onpointerdown=e=>{
      if(e.button!==0)return;
      stop(e);handle.setPointerCapture(e.pointerId);
      const r=box.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
      const length=Math.hypot(e.clientX-x,e.clientY-y),start=Math.atan2(e.clientY-y,e.clientX-x);
      const initial=Number(angle.value),base=Number(size.value);
      handle.onpointermove=event=>{
        if(!handle.hasPointerCapture(event.pointerId))return;
        const dx=event.clientX-x,dy=event.clientY-y;
        if(mode==='缩放')size.value=Math.max(.001,Math.min(4,base*Math.hypot(dx,dy)/Math.max(1,length))).toFixed(4);
        else angle.value=((initial+(Math.atan2(dy,dx)-start)*180/Math.PI+540)%360-180).toFixed(1);
        refresh();
      };
      handle.onlostpointercapture=()=>{handle.onpointermove=null;};
    };
  }
  refresh();
}
export function mountSurface({ctx,bridge,toolbar,stage,canvas,signal,view,slot,valid,projector,selectSlot,ink,paintInView,leavePaint,routeLinked}){
  const {project}=ctx,uv=!!canvas,doc=()=>project.document,s=()=>session(project);
  const viewport=()=>uv?bridge.surfacePenModel()?.viewport:view();
  const active=()=>uv?(slot()||doc().source.material):(project.textureSelection?.name||doc().source.material);
  const button=node('button','表面'),hint=node('div'),ghost=node('img'),notice=node('span');
  button.type='button';button.dataset.surfaceOptions='';button.setAttribute('aria-label','放置方式与作用范围');
  toolbar.append(button);
  hint.className='surface-feedback';ghost.alt='';hint.append(ghost,notice);hint.hidden=true;stage.append(hint);
  let drag=null,menu=null,prior=null;
  const fail=error=>{if(!signal.aborted)ctx.error(error);};
  function sync(showPin=false){
    if(!doc())return;
    const state=s();
    if(prior!==state){prior?.views.delete(sync);prior=state;state.views.add(sync);}
    if(showPin)pin();
    const count=state.names.length;
    const label=state.tool==='move'?(state.intent==='auto'?'表面':titles[state.intent]):state.tool==='paint'?'绘制中':'蒙版中';
    button.textContent=label+(count?' · '+count+' 组':'');
    button.title=titles[state.intent]+' · '+(state.names.join(' / ')||'当前部件')+' · 放置、绘制与参考图层';
  }
  const broadcast=()=>s().views.forEach(refresh=>refresh(true));
  // Only a completed, unmoved model click changes focus. The compact layout
  // need not mount the texture-set panel, so resolve untouched UV slots here.
  async function followPick(name){
    const d=doc(),request={};
    if(!d)return;
    const state=s(),intentEpoch=project.materialIntentEpoch;
    state.pick=request;
    const current=()=>{
      const now=doc(),pick=viewport()?.pickedSurface?.();
      return !signal.aborted&&now?.id===d.id&&now.revision===d.revision&&now.source.material===d.source.material&&
        now.source.reviewSource===d.source.reviewSource&&
        now.source.files?.[now.source.reviewSource]===d.source.files?.[d.source.reviewSource]&&
        project.materialIntentEpoch===intentEpoch&&state.pick===request&&pick?.name===name&&
        state.tool==='move'&&!drag&&valid()&&!bridge.busy();
    };
    if(!name||name===d.source.material||d.source.format!=='glb'||!current())return;
    let slot;
    if(!Object.hasOwn(d.paint.textureSets??{},name)){
      let slots=registeredTextureSlots(d);
      if(!slots){
        const response=await fetch('/api/projects/'+d.id+'/paint/render-objects',{signal});
        const info=await response.json();
        if(!current())return;
        if(!response.ok)throw Error(info.error);
        slots=info.textureSlots;registerTextureSlots(d,slots);
      }
      if(!Object.hasOwn(slots,name))return; // Inspection-only material (no drawable UV).
      slot=slots[name];
    }
    if(project.selectTextureSet(name,undefined,undefined,slot)!==false)ctx.onChange();
  }
  const release=project.subscribe(e=>{
    if(e.kind==='project'&&drag&&drag.origin.revision!==doc()?.revision)cancel();
    if(uv&&e.kind==='textureSelection'&&doc()){
      const name=project.textureSelection?.name;
      if(name===doc().source.material||doc().paint.textureSets?.[name])selectSlot(name===doc().source.material?'':name);
    }
    if(e.kind==='project'||e.kind==='textureSelection'||e.kind==='selection')sync(e.kind==='textureSelection'&&!drag);
  });
  signal.addEventListener('abort',()=>{release();prior?.views.delete(sync);menu?.remove();cancel();},{once:true});
  sync();
  async function add(name,kind,patch,origin=project.origin(),names=s().names.length?[...s().names]:[name]){
    if(!names.includes(name))throw Error('此部件不在作用范围，请重新选择贴图组');
    if(names.some(n=>project.textureView.hidden.has(n)))throw Error('作用范围包含隐藏的贴图组，请先显示或排除它');
    if(names.length>1&&patch.space==='uv')throw Error('跨组请使用曲面铺贴或曲面贴合');
    const old=new Set(layers(doc(),name).map(l=>l.id));
    const next=await project.commands([{op:'surface',names,edit:{op:'add',kind,patch}}],origin);
    if(doc()?.id!==origin.id)return;
    const layer=layers(next,name).findLast(l=>!old.has(l.id)&&l.kind===kind);
    if(layer)choose(project,name,layer.id);
    return layer;
  }
  async function linkBoard(names,projecting){
    if(bridge.busy()||drag||menu?.open||bridge.materialStrokes.size)throw Error('请先结束当前编辑');
    if(names.length<2)throw Error('请选择至少两张贴图');
    const name=names.includes(doc().source.material)?doc().source.material:names[0];
    if(projecting===undefined){
      const layer=await add(name,'paint',{name:'联合绘画'},project.origin(),[...names]);
      if(!layer)throw Error('图层已变化，请检查当前选择');
      s().tool='move';
    }else{
      if(projecting&&names.some(n=>project.textureView.hidden.has(n)))throw Error('请先显示所选贴图组');
      Object.assign(s(),{tool:'move',intent:projecting?'project':'auto',names:projecting?[...names]:[]});
    }
    broadcast();
  }
  function projectsTo(names){
    const state=s();
    return state.intent==='project'&&names.length>1&&names.length===state.names.length&&names.every(n=>state.names.includes(n));
  }
  function save(name,item,patch,origin){
    return project.commands([local(doc(),name,{op:'update',id:item.id,patch})],origin);
  }
  function startTransform(){
    if(!doc()||!valid()||bridge.busy()||drag||menu?.open)return false;
    const state=s(),name=active(),item=selected(project,name),origin=project.origin();
    if(state.transform)return true;
    if(item?.kind!=='decal'||!item.image||(!item.projector&&item.space!=='uv'))return false;
    if(item.projector&&name===doc().source.material)return false;
    if(!editable(layers(doc(),name),item)){fail(Error('请先显示并解锁该贴花'));return true;}
    const model=viewport(),host=item.projector&&uv?bridge.surfacePenModel()?.host:stage;
    if(!host||(!uv||item.projector)&&!model)return false;
    const asset=doc().paint.assets[item.image];
    if(!asset)return false;
    state.tool='move';
    const owner=state.transform={};
    const done=()=>{if(state.transform===owner)state.transform=null;};
    owner.close=startSurfaceTransform({stage:host,canvas:item.projector?null:canvas,model,name,item,asset,origin,signal,
      preview:patch=>project.draft(patch?local(doc(),name,{op:'update',id:item.id,patch}):null),
      save:patch=>save(name,item,patch,origin),done,error:fail});
    return true;
  }
  async function options(){
    if(!doc()||bridge.busy()||drag||menu?.open)return;
    const state=s(),name=active(),item=selected(project,name),origin=project.origin();
    const box=menu=node('dialog');box.className='surface-options';
    const close=()=>box.close();
    box.onclose=()=>{box.remove();if(menu===box)menu=null;};
    box.addEventListener('keydown',e=>e.stopPropagation());
    function action(parent,label,fn){
      const b=node('button',label);b.type='button';parent.append(b);
      b.onclick=()=>{if(doc()?.id!==origin.id||doc().revision!==origin.revision){close();fail(Error('工程已更新，请重新选择'));return;}
        Promise.resolve().then(fn).catch(fail);};return b;
    }
    const title=node('header','放置与绘制');box.append(title);action(title,'关闭',close);
    const info=node('p',name+' · '+(item?.name??'尚未选层'));box.append(info);
    if(item&&linked(item))info.append(' · 联动 '+recipients(doc(),item).join(' / '));
    {
      const modes=node('div');box.append(modes);
      for(const [id,label] of Object.entries(titles)){
        const b=action(modes,label,()=>{state.intent=id;state.tool='move';broadcast();leavePaint?.();close();});
        b.setAttribute('aria-pressed',String(state.intent===id));
      }
      box.append(node('small','跟随落点时，在 UV 画布排版，在模型上沿曲面铺贴。指定后切换视图保持不变。'));
      const scope=node('fieldset');scope.append(node('legend','作用范围 · 不勾选时跟随部件'));box.append(scope);
      const count=node('small');scope.append(count);
      const update=()=>{state.names=updateScope(scope,count);broadcast();};
      for(const [label,all] of [['全部可见',true],['清空范围',false]])action(scope,label,()=>{
        for(const el of scope.querySelectorAll('input'))el.checked=all&&el.dataset.hidden!=='1';
        update();
      });
      const install=names=>{
        if(!box.open||s()!==state)return;
        scope.querySelectorAll('label').forEach(n=>n.remove());
        for(const key of names){
          const label=node('label'),check=node('input');check.type='checkbox';check.value=key;check.checked=state.names.includes(key);
          if(project.textureView.hidden.has(key))check.dataset.hidden='1';
          check.onchange=update;
          label.append(check,key);scope.append(label);
        }
        updateScope(scope,count);
      };
      const strip=node('div');strip.className='surface-brush';
      const color=node('input');color.type='color';color.value=bridge.foreground();color.title='前景色';
      color.oninput=()=>bridge.setForeground(color.value);strip.append(color);
      const erase=node('input'),eraseLabel=node('label','擦除');erase.type='checkbox';erase.checked=state.erase??false;
      erase.onchange=()=>{state.erase=erase.checked;};eraseLabel.append(erase);strip.append(eraseLabel);
      const setting=ink(),radius=node('input'),radiusLabel=node('label','半径');
      const localUV=uv&&!linked(item),key=localUV?'uvRadius':'worldRadius';
      radius.type='range';radius.min=localUV?1:.01;radius.max=localUV?512:1;radius.step=localUV?1:.005;
      radius.value=state[key]??setting[key];radius.oninput=()=>{state[key]=radius.valueAsNumber;radius.title=radius.value;};
      radiusLabel.append(radius);strip.append(radiusLabel);
      const mask=node('input'),maskLabel=node('label','恢复蒙版');mask.type='checkbox';mask.checked=!!bridge.maskInk();
      mask.onchange=()=>bridge.setMaskInk(Number(mask.checked));maskLabel.append(mask);strip.append(maskLabel);
      box.append(strip);
      const actions=node('div');box.append(actions);
      action(actions,'选择 / 移动',()=>{state.tool='move';broadcast();leavePaint?.();close();});
      action(actions,'新建绘画层',()=>{close();return switchTool('new');});
      if(item?.kind==='paint')action(actions,'画笔',()=>{close();return switchTool('paint');});
      if(item)action(actions,'蒙版笔刷',()=>{close();return switchTool('mask');});
      action(actions,'新建填充层',async()=>{close();await project.commands([local(doc(),name,{op:'add',kind:'fill',patch:{name:'表面填充',values:{color:bridge.foreground(),metallic:0,roughness:.5}}})],origin);
        choose(project,name,layers(doc(),name).at(-1)?.id);});
      if(item&&item.kind!=='group'){
        const edit=node('div');box.append(edit);
        action(edit,item.reference?'恢复参与导出':'设为参考图层',()=>{close();return save(name,item,{reference:!item.reference},origin);});
        action(edit,item.locked?'解锁':'锁定',()=>{close();return save(name,item,{locked:!item.locked},origin);});
        if(item.kind==='decal'&&!item.text){
          action(edit,'关联源稿…',()=>{close();bridge.manageInstances(item.image,item);});
          action(edit,'编辑内容',()=>{close();bridge.editProjectedArt(false,item);});
          action(edit,'替换为所选素材',()=>{const image=bridge.selectedAsset();if(!image)throw Error('请先在素材库选择图片');close();return save(name,item,{image},origin);});
        }
      }
      appendChecks(box,state,name,action,close);
      document.body.append(box);box.showModal();
      const names=[doc().source.material,...Object.keys(doc().paint.textureSets??{})];install(names);
      if(doc().source.format==='glb')fetch('/api/projects/'+origin.id+'/paint/render-objects',{signal})
        .then(r=>r.json()).then(data=>install([...new Set([...names,...Object.keys(data.textureSlots??{})])])).catch(fail);
    }
    if(item?.kind==='decal'&&!item.text){
      const form=node('form');form.className='surface-transform';box.append(form);
      const values={},p=item.projector;
      for(const [key,label,value] of p?[['x','X',p.center[0]],['y','Y',p.center[1]],['z','Z',p.center[2]],['size','尺寸',p.size],['rotation','角度',p.rotation]]:
        [['x','U',item.x],['y','V',item.y],['scale','比例',item.scale],['rotation','角度',item.rotation??0]]){
        const input=node('input'),wrapper=node('label',label);
        input.type='number';input.step='any';input.required=true;input.value=value;input.name=key;values[key]=input;
        wrapper.append(input);form.append(wrapper);
      }
      if(doc().paint.assets[item.image])transformHandles(form,values,doc().paint.assets[item.image],doc().id);
      form.append(node('button','应用变换'));
      form.onsubmit=e=>{e.preventDefault();const v=Object.fromEntries(Object.entries(values).map(([key,i])=>[key,i.valueAsNumber]));
        if(doc()?.id!==origin.id||doc().revision!==origin.revision){close();return;}
        close();save(name,item,p?{projector:{...p,center:[v.x,v.y,v.z],size:v.size,rotation:v.rotation}}:v,origin).catch(fail);};
    }
  }
  button.onclick=()=>void options().catch(fail);

  function feedback(x,y,label,image,width=64){
    const r=stage.getBoundingClientRect();
    hint.hidden=false;ghost.hidden=!image;notice.textContent=label;
    if(image){
      const url='/api/projects/'+doc().id+'/paint/assets/'+image;
      if(ghost.getAttribute('src')!==url)ghost.src=url;
      ghost.style.width=width+'px';
    }
    hint.style.left=(x-r.left)+'px';hint.style.top=(y-r.top)+'px';
  }
  function point(e){
    if(uv)return pickUV(canvas,e.clientX,e.clientY);
    return viewport()?.pickTargetUV(e.clientX,e.clientY,true);
  }
  const hitName=hit=>uv?active():(hit.sourceMaterial||doc().source.material);
  const intent=()=>s().intent==='auto'?(uv?'uv':'project'):s().intent;
  function onSurface(hit,name){
    if(!uv)return hit;
    const model=viewport();
    if(!model)throw Error('曲面铺贴需要双视图，请打开模型或选择 UV 排版');
    const hits=model.traceUV(hit.u,hit.v,true,name);
    if(!hits.length)issue(hit,name,'无映射 · 请改用 UV 排版');
    return {...hits[0],u:hit.u,v:hit.v};
  }
  function issue(hit,name,label){
    const {u,v}=hit;
    s().issues.unshift({u,v,label,name});
    throw Error(label);
  }
  async function verify(hit,name){
    const d=doc();
    const response=await fetch('/api/projects/'+d.id+'/paint/live',{signal,method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({revision:d.revision,textureSet:name,pickUv:[hit.u,hit.v]})});
    if(response.status===204)throw Error('工程已更新，请重新放置');
    if(!response.ok)throw Error((await response.json()).error);
    const code=new Uint8Array(await response.arrayBuffer())[0];
    if(code&&code!==2)issue(hit,name,['','保护区域','','无映射'][code]||'不能写入此位置');
  }
  async function place(image,hit,name){
    const origin=project.origin(),kind=intent(),target=doc().source.material,scope=s().names.join('\n'),focusEpoch=project.materialFocusEpoch;
    let patch={name:bridge.assetTitle(image),image};
    if(kind==='uv')Object.assign(patch,{x:hit.u,y:hit.v,scale:.25,space:'uv'});
    else{
      const surface=onSurface(hit,name);
      const base=uv?{center:surface.point,normal:surface.normal,up:[0,0,1],rotation:0,size:Math.min(4,Math.max(.02,surface.scale*.22||.3)),depth:.2}:projector(surface);
      patch.projector=kind==='fit'||uv?surfaceProjector(surface,base):base;
      await verify(hit,name);
    }
    if(signal.aborted||doc()?.id!==origin.id||doc().revision!==origin.revision||
       target!==doc().source.material||focusEpoch!==project.materialFocusEpoch||kind!==intent()||scope!==s().names.join('\n'))throw Error('落点已过期，请重试');
    s().tool='move';broadcast();await add(name,'decal',patch,origin);
  }
  const markTarget=name=>!uv&&name&&name!==doc().source.material&&intent()==='project'&&
    !s().names.length&&!doc().paint.textureSets?.[name]&&!doc().paint.sourceMaterials?.[name]?.mark;
  const canDrop=e=>hasAssetDrag(e.dataTransfer)||e.dataTransfer?.types.includes(personalImageType)||e.dataTransfer?.types.includes('Files');
  const listen=(type,fn)=>stage.addEventListener(type,fn,{capture:true,signal});
  listen('dragover',e=>{
    if(!doc()||!canDrop(e)||!valid())return;
    stop(e);e.dataTransfer.dropEffect='copy'
    hover.push({clientX:e.clientX,clientY:e.clientY,shiftKey:e.shiftKey})
  });
  const hover=frameMotion(signal,e=>{
    if(!doc()||!valid()){hint.hidden=true;return}
    const hit=point(e),name=hit&&hitName(hit);
    const scope=s().names,blocked=checkHint(e,hit,name);

    const label=markTarget(name)&&e.shiftKey?'原材质标记':titles[intent()];
    feedback(e.clientX,e.clientY,blocked||label+' · '+name+(scope.length?' → '+scope.join(' / '):'')+
      (markTarget(name)&&!e.shiftKey?' · Shift 放置原材质标记':''),currentAssetDrag()?.id);
  });
  listen('dragleave',e=>{if(!stage.contains(e.relatedTarget)){hover.reset();hint.hidden=true;}});
  window.addEventListener('dragend',()=>{hover.reset();hint.hidden=true},{signal});
  listen('drop',e=>{
    hover.reset();hint.hidden=true;if(!doc()||!canDrop(e))return;
    const hit=point(e),name=hit&&hitName(hit);
    const blocked=checkHint(e,hit,name)
    if(blocked){stop(e);fail(Error(blocked));return}
    if(!valid()||bridge.busy()){if(uv||s().names.length||s().intent!=='auto'){stop(e);fail(Error('请先结束当前编辑'));}return;}
    // Keep the full primary editor (including groups and the two-point tool).
    if(!s().names.length&&name===doc().source.material&&
      (uv&&intent()==='uv'||!uv&&intent()==='project'))return;
    stop(e);
    const before=s(),targetIntent=intent(),scope=before.names.join('\n'),focusEpoch=project.materialFocusEpoch;
    const dt=e.dataTransfer,files=[...dt.files],d=doc(),drag=dt.types.includes(personalImageType)&&readPersonalImage(dt,d);
    const id=readAssetDrag(dt,d,true)?.id;
    void (async()=>{
      const image=files.length?await bridge.importModelImages(files):drag?await bridge.importShelfImage(drag.item,drag.revision):id;
      if(files.length>1){bridge.openAssetLibrary();return;}
      if(!image||signal.aborted||doc().id!==d.id||!doc().paint.assets[image])throw Error('素材已变化，请重新拖放');
      if(before!==s()||d.source.material!==doc().source.material||focusEpoch!==project.materialFocusEpoch||targetIntent!==intent()||scope!==s().names.join('\n')||uv&&active()!==name)throw Error('作用范围已变化，请重新放置');
      if(e.shiftKey&&markTarget(name)){
        const reason=checkHint(e,hit,name);if(reason)throw Error(reason);
        await bridge.placeSourceMark(project.origin(),name,image,projector(hit));return;
      }
      await place(image,hit,name);
    })().catch(fail);
  });
  function cancel(){
    moveSamples.reset();const old=drag;drag=null;hint.hidden=true;
    old?.ink?.remove();
    if(old&&stage.hasPointerCapture(old.pointer))stage.releasePointerCapture(old.pointer);
  }
  function find(hit,name){
    const stack=layers(doc(),name);
    return stack.findLast(l=>{
      if(l.kind!=='decal'||!l.opacity||!editable(stack,l))return false;
      if(l.projector){
        const surface=uv?viewport()?.traceUV(hit.u,hit.v,true,name):[hit];
        return surface?.some(p=>containsDecal(p,l.projector,doc().paint.assets[l.image]));
      }
      if(l.space!=='uv')return false;
      const a=doc().paint.assets[l.image],angle=(l.rotation||0)*Math.PI/180,dx=hit.u-l.x,dy=hit.v-l.y;
      return Math.abs(dx*Math.cos(angle)+dy*Math.sin(angle))<=l.scale/2&&
        Math.abs(dy*Math.cos(angle)-dx*Math.sin(angle))<=l.scale*a.height/a.width/2;
    });
  }
  function sample(e){
    const g=drag;if(!g||g.pointer!==e.pointerId)return;
    const hit=g.ink?viewport()?.pickTargetUV(e.clientX,e.clientY,'brush'):point(e);
    if(!hit||!g.names.includes(hitName(hit))){g.invalid=true;hint.hidden=true;return;}
    g.invalid=false;
    try{
      const world=g.layer.projector||g.stroke&&!g.stroke.uv?onSurface(hit,g.name):null;
      if(g.stroke){
        const p=world?[...world.point,...world.normal]:[hit.u,hit.v];
        const stamps=g.stroke.stamps,prev=stamps.at(-1),dim=world?3:2;
        const d=prev?Math.hypot(...p.slice(0,dim).map((v,i)=>v-prev[i])):0;
        if(prev&&d<g.stroke.radius*.07)return;
        const count=prev&&d<=g.stroke.radius*12?Math.max(1,Math.ceil(d/g.stroke.radius*2)):1;
        if(stamps.length+count>1024)throw Error('本笔过长，请分段绘制');
        for(let j=1;j<=count;j++)stamps.push(j===count?p:p.map((v,i)=>i<dim?prev[i]+(v-prev[i])*j/count:v));
        g.ink?.stamp(hit,g.stroke.radius);
      }else{
        if(Math.hypot(e.clientX-g.x,e.clientY-g.y)<3)return;
        const p=g.layer.projector;
        g.patch=p?{projector:{...p,center:world.point.map((v,i)=>v+g.offset[i])}}:
          {x:hit.u+g.offset[0],y:hit.v+g.offset[1]};
      }
      feedback(e.clientX,e.clientY,g.names.join(' / ')+' · '+(g.stroke?'绘制':'移动'),g.stroke?null:g.layer.image);
    }catch(err){cancel();fail(err);}
  }
  listen('pointerdown',e=>{
    if(e.button!==0||e.altKey||e.target.tagName!=='CANVAS'||!doc()||!valid()||bridge.busy()||drag||bridge.textureSetBrush&&s().tool==='move')return;
    const hit=point(e);if(!hit)return;
    const name=hitName(hit),main=name===doc().source.material,tool=s().tool;
    if(tool==='move'&&main&&!uv&&active()===name&&!layers(doc(),name).some(l=>l.space==='uv'))return;
    const layer=tool==='move'?find(hit,name):selected(project,active());
    if(tool==='move'&&main&&uv&&layer?.projector&&!linked(layer)&&viewport())return;
    if(tool==='move'&&main&&!uv&&layer?.projector){if(active()!==name)choose(project,name,layer.id);return;}
    if(!layer){
      if(tool!=='move'){stop(e);fail(Error('请先选择绘制图层'));}
      return;
    }
    const names=recipients(doc(),layer);
    if(names.some(n=>project.textureView.hidden.has(n))){
      stop(e);fail(Error('关联图层包含隐藏部件，请先显示该组，或另建独立图层'));return;
    }
    if(!names.includes(name)||!editable(layers(doc(),name),layer)){
      if(tool!=='move'){stop(e);fail(Error('当前层未覆盖此处，或已隐藏、锁定'));}
      return;
    }
    // Keep a linked projector in the same transform session on either receiver.
    if(tool==='move'&&!uv&&!main&&linked(layer)&&layer.projector&&routeLinked?.(hit,layer))return;
    stop(e);
    if(tool==='move'){
      choose(project,name,layer.id);
      if(e.detail===2){bridge.editProjectedArt(false,layer);return;}
    }
    const g={origin:project.origin(),pointer:e.pointerId,x:e.clientX,y:e.clientY,name,layer,names};
    try{
      if(tool==='move'){
        g.offset=layer.projector?onSurface(hit,name).point.map((v,i)=>layer.projector.center[i]-v):[layer.x-hit.u,layer.y-hit.v];
      }else{
        if(layer.kind!=='paint'&&tool==='paint')throw Error('请先新建或选择绘画层');
        const localUV=uv&&!linked(layer),settings={...ink(),...s()};
        g.target=tool==='paint'?'material':'mask';
        g.stroke={...(localUV?{uv:true}:{}),radius:localUV?settings.uvRadius/4096:settings.worldRadius,
          hardness:settings.hardness,opacity:settings.opacity,stamps:[],
          ...(tool==='mask'?{value:bridge.maskInk()}:{values:{...layer.values,color:bridge.foreground()},
            channels:{...layer.channels},erase:!!settings.erase})};
      }
      if(!uv&&g.target==='material')g.ink=viewport()?.brushInk?.gesture(g.stroke,layer.opacity);
      drag=g;stage.setPointerCapture(e.pointerId);if(g.stroke)sample(e);
    }catch(err){cancel();fail(err);}
  });
  const moveSamples=frameMotion(signal,sample)
  listen('pointermove',e=>{if(drag&&drag.pointer===e.pointerId){stop(e);if(drag.stroke)sample(e);else moveSamples.push(e);}});
  listen('pointerup',e=>{
    if(!drag||e.pointerId!==drag.pointer)return;
    stop(e);if(drag.stroke)sample(e);else moveSamples.release(e);const g=drag,ink=g?.ink;
    if(g?.stroke?.stamps.length)g.ink=null;
    cancel();
    if(!g||g.invalid&&!g.stroke)return;
    if(g.stroke?.stamps.length){
      const ops=[];
      if(g.target==='mask'&&!g.layer.maskEnabled)ops.push({op:'update',id:g.layer.id,patch:{maskEnabled:true,maskBase:1}});
      ops.push({op:'stroke',target:g.target,id:g.layer.id,stroke:g.stroke});
      project.commands(ops.map(o=>local(doc(),g.name,o)),g.origin)
        .then(saved=>ink?.saved(saved.revision)).catch(error=>{ink?.remove();fail(error);});
    }else if(g.patch)save(g.name,g.layer,g.patch,g.origin).catch(fail);
  });
  for(const type of ['pointercancel','lostpointercapture'])listen(type,cancel);
  window.addEventListener('keydown',e=>{
    // An empty workbench has no surface session. Let dialogs handle Escape.
    if(menu?.open||!doc()||s().transform||e.target.closest?.('dialog[open]'))return;
    if(e.key==='Escape'&&(drag||s().tool!=='move')){
      stop(e);cancel();s().tool='move';broadcast();return;
    }
    if(!doc()||!stage.getClientRects().length||!valid()||!(e.ctrlKey||e.metaKey)||e.key.toLowerCase()!=='t'||
       e.target.closest?.('input,textarea,dialog,[contenteditable]'))return;
    const pane=e.target.closest?.('.editor-image-stage,.editor-viewport');
    if(pane&&!stage.contains(e.target)||!pane&&uv&&viewport())return;
    if(uv&&!slot()&&!doc().textureSetName)return;
    if(!e.altKey&&!e.shiftKey&&startTransform())stop(e);
  },{signal,capture:true});
  function appendChecks(box,state,name,action,close){
    const list=node('section'),buttons=node('div');
    box.append(buttons,list);
    const ignoreKey='chromove.shared.'+state.id;
    let ignored=[];
    try{ignored=JSON.parse(localStorage.getItem(ignoreKey)||'[]');}catch{}
    const key=i=>[i.name,i.u,i.v].join('/');
    let page=0;
    const stopScan=new AbortController();
    box.addEventListener('close',()=>stopScan.abort(),{once:true});
    const scanSignal=AbortSignal.any([signal,stopScan.signal]);
    function display(){
      list.replaceChildren();
      const rows=state.issues.filter(i=>i.name===name),perPage=40;
      if(rows.length>perPage){
        const nav=node('div');list.append(nav);
        action(nav,'上一页',()=>{page--;display();}).disabled=page===0;
        nav.append(node('span',' '+(page+1)+' / '+Math.ceil(rows.length/perPage)+' 页 · '+rows.length+' 项 '));
        action(nav,'下一页',()=>{page++;display();}).disabled=(page+1)*perPage>=rows.length;
      }
      for(const i of rows.slice(page*perPage,(page+1)*perPage)){
        const row=node('div'),shared=i.label.includes('共享'),skip=shared&&ignored.includes(key(i));
        action(row,(skip?'有意复用 · ':'')+i.label+' ('+i.u.toFixed(3)+', '+i.v.toFixed(3)+')',()=>{
          close();state.pin=i;broadcast();
        });
        if(shared)action(row,skip?'取消标注':'标为有意',()=>{
          ignored=skip?ignored.filter(k=>k!==key(i)):[...ignored,key(i)];
          localStorage.setItem(ignoreKey,JSON.stringify(ignored));display();
        });
        list.append(row);
      }
    }
    display();
    const check=action(buttons,'检查当前组',async()=>{
      check.disabled=true;
      try{
        const d=doc();list.textContent='检查 256 px 覆盖范围…';
        const response=await fetch('/api/projects/'+d.id+'/paint/live',{signal:scanSignal,method:'POST',headers:{'content-type':'application/json'},
          body:JSON.stringify({revision:d.revision,textureSet:name,resolution:256,format:'pbr8'})});
        if(!response.ok||response.status===204){list.textContent='请先在该组添加图层，再检查当前修订';throw Error(list.textContent);}
        const bytes=new Uint8Array(await response.arrayBuffer());
        if(doc()?.id!==d.id||doc()?.revision!==d.revision||active()!==name){list.textContent='工程或贴图组已切换，请重新检查';return;}
        if(bytes.length!==256*256*15){list.textContent='返回的贴图尺寸异常，请重新检查';throw Error(list.textContent);}
        const seen=new Set(),issues=[];
        function addProblem(u,v,label){
          const id=label+'/'+Math.floor(u*4)+'/'+Math.floor(v*4);
          if(!seen.has(id)){seen.add(id);issues.push({u,v,name,label});}
        }
        for(let p=0;p<65536;p++){
          const c=bytes[p*15+5]&3;
          if(c===1||c===2)addProblem((p%256+.5)/256,(Math.floor(p/256)+.5)/256,c===1?'保护区域':'共享 UV');
        }
        for(const l of layers(d,name)){
          if(l.space==='uv'&&l.image){
            const asset=d.paint.assets[l.image],w=l.scale/2,h=w*asset.height/asset.width;
            const a=(l.rotation||0)*Math.PI/180,c=Math.abs(Math.cos(a)),q=Math.abs(Math.sin(a)),rx=c*w+q*h,ry=q*w+c*h;
            if(l.x-rx<0||l.x+rx>1||l.y-ry<0||l.y+ry>1)addProblem(l.x,l.y,'贴花越界风险');
          }
          if(l.kind!=='group'&&l.channels&&!Object.values(l.channels).some(Boolean))addProblem(l.x??.5,l.y??.5,'无输出通道 · '+l.name);
        }
        list.textContent='正在检查当前组全部可见三角面…';
        let result;
        try{result=await viewport()?.checkSurface(name,layers(d,name),bytes,(u,v,label)=>issues.push({u,v,name,label}),scanSignal);}
        catch(error){list.textContent='接缝检查未完成，请重新检查';throw error;}
        if(scanSignal.aborted||doc()!==d||active()!==name){list.textContent='目标已改变，请重新检查';return;}
        page=0;state.issues=[...issues,...state.issues.filter(i=>i.name!==name)];display();
        if(!issues.length)list.textContent=result?.count?'当前采样未发现异常':'没有可供检查的几何数据';
        if(!result)list.append(node('p','打开双视图可同时检查几何接缝和铺贴范围。'));
        else list.append(node('p','已检查当前组可见 UV 三角面 '+result.count+' 个 · 256 px 颜色采样'));
      }finally{check.disabled=false;}
    });
    action(buttons,'清除定位',()=>{state.pin=null;broadcast();close();});
  }
  function pin(){
    const issue=s().pin;
    if(!issue){if(!drag)hint.hidden=true;return;}
    const {u,v,name}=issue;
    if(uv&&name!==active()){hint.hidden=true;return;}
    if(uv){
      const r=canvas.getBoundingClientRect();feedback(r.left+u*r.width,r.top+v*r.height,'⊕ '+issue.label);
    }else if(!uv){
      const hits=viewport()?.traceUV(u,v,false,name)??[],r=stage.getBoundingClientRect();
      const pixel=hits.find(h=>h.pixel)?.pixel;
      if(pixel)feedback(r.left+pixel[0],r.top+pixel[1],'⊕ '+issue.label);
      else feedback(r.left+r.width/2,r.top+24,'当前视角无可见落点');
    }
  }
  function refreshPin(){
    if(!drag&&doc()&&s().pin)pin();
  }
  if(!uv)stage.addEventListener('viewport-camera',refreshPin,{signal});
  async function switchTool(tool){
    if(!doc()||drag||bridge.busy())return;
    const name=active(),state=s();
    if(tool==='new'||tool==='paint'&&selected(project,name)?.kind!=='paint'){
      await add(name,'paint',{name:'表面绘制'});
      tool='paint';
    }
    if(tool==='mask'&&!selected(project,name))throw Error('请先选择蒙版的目标图层');
    if(tool!=='move')bridge.textureSetBrush?.disarm();
    // Unrestricted model painting uses the same tool as the viewport toolbar.
    // Keep explicit linked groups and UV-only gestures on their scoped path.
    if(tool==='paint'&&paintInView&&!state.names.length&&name===doc().source.material&&selected(project,name)&&recipients(doc(),selected(project,name)).length===1){
      state.tool='move';broadcast();
      return paintInView(state.worldRadius);
    }
    if(tool!=='move')leavePaint?.();
    state.tool=tool;broadcast();
  }
  function checkHint(e,hit,name){
    if(!hit||s().names.length&&!s().names.includes(name))return '未命中所选范围';
    if(project.textureView.hidden.has(name))return '已隐藏 · '+name;
    if(intent()==='uv')return s().names.length>1?'跨组请选择曲面铺贴':'';
    if(uv){
      if(!viewport())return '当前需要双视图 · 或选 UV 排版';
      const hits=viewport().traceUV(hit.u,hit.v,true,name);
      if(!hits.length)return '没有映射到模型';
    }
    return '';
  }
  return {place,linkBoard,projectsTo,followPick:name=>followPick(name).catch(fail),switchTool,refreshPin,transform:startTransform,tool:()=>s().tool,custom:()=>s().intent==='fit'||s().intent==='uv'||s().names.length>0,editing:()=>!!drag||!!s().transform};
}
