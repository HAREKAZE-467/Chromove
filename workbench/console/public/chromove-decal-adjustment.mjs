// SPDX-License-Identifier: GPL-3.0-only
import {createContextActions} from './area-chrome.mjs';
import {frameMotion} from './frame-motion.mjs';
import {alignMove,moveGuide} from './chromove-align-move.mjs';
import {Vector3} from 'three';
import {guarded,insideFrame,createCoverage} from './chromove-decal-guards.mjs';
import {basis,imageAspect,groupUpdates,groupCommand} from './chromove-decal-group.mjs';
import {footprint,sourceUV,adjustEdge,mirror,followSurface} from './chromove-decal-geometry.mjs';

const radians = Math.PI / 180;
const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));
const gap = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
const angle = (center,point) => Math.atan2(point[1]-center[1],point[0]-center[0]);

export function decalShortcut(event) {
  if(event.altKey||event.shiftKey)return null;
  const key=event.key.toLowerCase();
  if(event.ctrlKey||event.metaKey)return key==='t'?'free':null;
  return key==='v'?'move':null;
}

// Small alpha maps let the viewport pick a lower decal through transparent padding.
export function decalHitMaps(signal){
  const maps=new Map();
  let key=null,queued=[],working=false;
  async function load(){
    if(working)return;
    working=true;
    try{
      while(queued.length&&!signal.aborted){
        const id=queued.shift(),item=maps.get(id),project=key;
        if(!item||item.ready)continue;
        try{
          const response=await fetch('/api/projects/'+project+'/paint/assets/'+id,{signal});
          if(!response.ok)continue;
          const bitmap=await createImageBitmap(await response.blob());
          try{
            if(signal.aborted||maps.get(id)!==item)continue;
            const ratio=Math.min(1,512/Math.max(bitmap.width,bitmap.height));
            const w=Math.max(1,Math.round(bitmap.width*ratio)),h=Math.max(1,Math.round(bitmap.height*ratio));
            const ctx=new OffscreenCanvas(w,h).getContext('2d');
            ctx.drawImage(bitmap,0,0,w,h);
            const rgba=ctx.getImageData(0,0,w,h).data,alpha=new Uint8Array(w*h);
            for(let i=0;i<alpha.length;i++)alpha[i]=rgba[i*4+3];
            Object.assign(item,{w,h,alpha});
          }finally{bitmap.close();}
        }catch{}finally{item.ready=true;}
      }
    }finally{working=false;}
  }
  return {
    sync(doc){
      if(key!==doc.id){key=doc.id;maps.clear();}
      const wanted=new Set();
      for(let i=doc.paint.layers.length-1;i>=0&&wanted.size<24;i--){
        const l=doc.paint.layers[i];
        if(l.projector&&l.visible!==false&&l.opacity!==0&&l.image)wanted.add(l.image);
      }
      for(const id of maps.keys())if(!wanted.has(id))maps.delete(id);
      queued=[];
      for(const id of wanted){
        if(!maps.has(id))maps.set(id,{});
        if(!maps.get(id).ready)queued.push(id);
      }
      void load();
    },
    get:id=>maps.get(id)
  };
}
export function containsDecal(hit,projector,image,map){
  if(guarded(projector,hit.point))return false;
  const {normal,right,up}=basis(projector);
  const offset=new Vector3(...hit.point).sub(new Vector3(...projector.center));
  const [w,h]=footprint(projector,imageAspect(image));
  if(Math.abs(offset.dot(normal))>projector.depth||normal.dot(new Vector3(...hit.normal))<=.15)return false;
  const u=.5+offset.dot(right)/(projector.size*w),v=.5-offset.dot(up)/(projector.size*h);
  if(u<0||v<0||u>1||v>1)return false;
  if(!map?.alpha)return true;
  const [s,t]=sourceUV(projector,[u,v]);
  const x=Math.min(map.w-1,Math.floor(s*map.w)),y=Math.min(map.h-1,Math.floor(t*map.h));
  return map.alpha[y*map.w+x]>0;
}

export function createDecalAdjustment({view,viewport,signal,contentAction,pickMovement=viewport.pickTargetUV,preview:publish,refine,commit,exit,changed,error,getUV,centers=()=>[]}) {
  const shortcuts=createContextActions('贴花变换',error,'cm-transform-shortcuts')
  signal.addEventListener('abort',()=>shortcuts.dispose(),{once:true})
  function openTransformMenu(e){
    if(!edit||saving||drag||e.shiftKey||e.altKey)return
    if(!e.target.closest?.('.decal-transform-frame')&&!e.target.matches('canvas'))return
    e.preventDefault();e.stopImmediatePropagation()
    const session=edit
    const option=name=>()=>{if(edit===session)api.option(name)}
    const items=[]
    if(!edit.group){
      if(contentAction)items.push(contentAction(),null)
      items.push({label:'水平翻转',icon:'mirrorView',run:option('horizontal')},
        {label:'垂直翻转',icon:'mirrorView',run:option('vertical')},
        {label:edit.cropMode?'结束裁切':'裁切',icon:'crop',run:option('crop')},
        {label:'还原变换',icon:'refresh',run:option('reset')},null)
    }
    items.push({label:'确认变换',shortcut:'Enter',run:apply},{label:'取消变换',shortcut:'Esc',run:()=>api.cancel()})
    shortcuts.open(e,'贴花变换',items)
  }
  view.addEventListener('contextmenu',openTransformMenu,{capture:true,signal})
  function makeFrame(host,isUV=false){
    const overlay=document.createElement('div');
    overlay.className='decal-transform-frame';overlay.style.contain='layout style';
    overlay.setAttribute('role','group');
    overlay.setAttribute('aria-label','贴花变换');
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const outline=document.createElementNS(svg.namespaceURI,'polygon');
    outline.dataset.decalHandle='move';
    svg.setAttribute('aria-hidden','true');
    const coverage=document.createElementNS(svg.namespaceURI,'path');
    coverage.setAttribute('class','decal-coverage');
    svg.append(outline,coverage);
    overlay.append(svg);
    const handle=(tool,label)=>{
      const control=document.createElement('button');
      control.type='button';
      control.dataset.decalHandle=tool;
      control.setAttribute('aria-label',label);
      control.title=label;
      overlay.append(control);
      return control;
    };
    const corners=['左上','右上','右下','左下'].map(position=>handle('scale',position+'等比缩放'));
    const edges=['上','右','下','左'].map((name,i)=>{
      const node=handle('edge',name+'边');
      node.dataset.edge=i;
      return node;
    });
    const rotate=handle('rotate','旋转贴花');
    host.append(overlay);
    overlay.hidden=true;
    if(isUV){
      overlay.classList.add('uv-decal-frame');
      overlay.setAttribute('aria-label','贴花变换 · UV 局部投影');
      overlay.title='蓝框为局部变换框，青线为几何覆盖提示 · 遮挡与透明度以贴图预览为准';
    }
    const frame={host,overlay,outline,coverage,corners,edges,rotate,geometry:null,mark:createCoverage(svg)};
    if(isUV)overlay.addEventListener('contextmenu',openTransformMenu,{capture:true,signal});
    overlay.addEventListener('pointerdown',event=>begin(event,event.target.dataset.decalHandle,frame));
    overlay.addEventListener('pointermove',e=>{
      if(!drag||drag.pointer!==e.pointerId)return
      e.preventDefault();e.stopPropagation()
      moves.push(e)
    });
    for(const event of ['pointerup','pointercancel','lostpointercapture'])overlay.addEventListener(event,finish);
    return frame;
  }
  const model=makeFrame(view);
  let uv=null,edit=null,drag=null,saving=false,follow=false,viewPlane=false;
  signal.addEventListener('abort',()=>{uv?.overlay.remove();model.overlay.remove();},{once:true});

  let radius=8,coverage=null,pending=null;
  function updateGuards(guards){
    if(!edit||saving||drag||edit.group)return;
    edit.value={...edit.value,guards};
    preview(operation());render();changed();refine();
  }
  function pickZone(e){
    if(!edit?.protect||e.button!==0||e.altKey)return;
    const inModel=view.contains(e.target);
    if(!inModel&&!uv?.host.contains(e.target))return;
    if(e.target.closest('button,input,select'))return;
    e.stopImmediatePropagation();e.preventDefault();
    if(saving||drag)return;
    const hit=inModel?viewport.pickTargetUV(e.clientX,e.clientY):uv.move?.(e.clientX,e.clientY);
    const p=edit.value;
    if(!hit||!insideFrame(p,hit,edit.aspect)){
      error(Error('请在当前贴花覆盖的单一表面点选'));return;
    }
    const guards=[...(p.guards||[])];
    const at=guards.findLastIndex(g=>guarded({guards:[g]},hit.point));
    if(at>=0)guards.splice(at,1);
    else if(guards.length>=32){error(Error('最多 32 个保护区，点红色区域可移除'));return;}
    else guards.push([...hit.point,clamp(p.size*radius/100,.00001,40)]);
    updateGuards(guards);
  }
  window.addEventListener('pointerdown',pickZone,{capture:true,signal});
  function paintZones(){
    const value=edit?.value;
    const mask=edit?.protect&&coverage?.value===value?coverage:null;
    if(!mask){model.mark(null);uv?.mark(null);return;}
    const {normal,right,up}=basis(value),center=new Vector3(...value.center);
    model.mark(mask,([x,y,z])=>viewport.screenPoint(center.clone().addScaledVector(right,x)
      .addScaledVector(up,-y).addScaledVector(normal,z).toArray(),false));
    if(uv?.rect){
      const [x,y,w,h]=uv.rect;
      uv.mark(mask,([,,,u,v])=>[x+w*u,y+h*v]);
    }
  }
  function refreshZones(){
    if(!edit?.protect){pending=coverage=null;paintZones();return;}
    const value=edit.value;
    if(pending?.value===value||coverage?.value===value){paintZones();return;}
    const mask=pending={value,areas:[],blocked:[]};
    coverage=null;paintZones();
    const work=viewport.projectorOutline(value,basis(value),footprint(value,edit.aspect),mask);
    if(!work){pending=null;return;}
    function next(){
      if(signal.aborted||pending!==mask||!edit?.protect||edit.value!==value)return;
      const stop=performance.now()+5;
      do{
        if(work.next().done){
          pending=null;coverage=mask;paintZones();changed();return;
        }
      }while(performance.now()<stop);
      requestAnimationFrame(next);
    }
    requestAnimationFrame(next);
  }
  const fitted=()=>edit?.fit&&edit.fit.frame===edit.value?edit.fit:null;
  function fitMembers(){
    if(!edit?.group||drag||saving)return;
    if(fitted()){
      edit.value=edit.fit.before;edit.fit=null;
    }else{
      const updates=groupUpdates(edit.group,edit.value),hits=[],contacts=[];
      for(const op of updates){
        const p=op.patch.projector,hit=viewport.projectorUV(p,true);
        // Explicit group fitting follows each normal, matching the native group command.
        const patch=hit&&followSurface({...p,mapping:'surface'},hit);
        if(!patch){error(Error('有贴花在投射深度内找不到当前贴图的正向表面，已保留整组原位'));return;}
        op.patch.projector={...p,...patch};
        hits.push(hit);contacts.push({id:op.id,point:hit.point,normal:hit.normal});
      }
      const before=edit.value;
      edit.value={...before};
      edit.fit={before,frame:edit.value,updates,hits,contacts};
    }
    preview(edit.value===edit.original?null:operation());render();changed();refine();
  }
  const operation=()=>edit.group?(fitted()?.updates??groupUpdates(edit.group,edit.value)):({op:'update',id:edit.origin.layerId,patch:{projector:edit.value}});
  const place=(node,[x,y])=>{node.style.left='0px';node.style.top='0px';node.style.translate=x+'px '+y+'px';};

  function nearestHit(hits,u,v,center){
    const distance=h=>Math.hypot(...h.point.map((x,i)=>x-center[i]));
    const hit=hits.reduce((best,h)=>!best||distance(h)<distance(best)?h:best,null);
    return hit?{...hit,u,v}:null;
  }
  function render(){
    const pane=edit&&getUV?.();
    if(uv&&pane?.stage!==uv.host){uv.overlay.remove();uv=null;}
    if(!edit){model.overlay.hidden=true;model.geometry=null;pending=coverage=null;return;}
    draw(model,point=>viewport.screenPoint(point,false));
    refreshZones();
    if(!pane)return;
    uv??=makeFrame(pane.stage,true);
    if(uv.value!==edit.value){
      uv.chart=viewport.projectorUV(edit.value);
      if(edit.group&&!uv.chart)uv.chart=viewport.projectorUV(operation()[0].patch.projector);
      queueOutline(uv,edit.value,footprint(edit.value,edit.aspect));
      uv.value=edit.value;
    }
    const rect=pane.canvas.getBoundingClientRect(),stage=pane.stage.getBoundingClientRect();
    if(!uv.chart||!rect.width||!rect.height){uv.overlay.hidden=true;uv.geometry=null;return;}
    uv.rect=[rect.left-stage.left,rect.top-stage.top,rect.width,rect.height];
    paintOutline(uv);if(edit.protect)paintZones();
    const map=uv.chart;
    uv.move=(x,y)=>{
      const u=(x-rect.left)/rect.width,v=(y-rect.top)/rect.height;
      if(u<0||u>1||v<0||v>1)return null;
      const hits=viewport.traceUV(u,v,true);
      return nearestHit(hits,u,v,edit.value.center);
    };
    uv.point=(x,y)=>map.point((x-rect.left)/rect.width,(y-rect.top)/rect.height);
    draw(uv,point=>{
      const [u,v]=map.uv(point);
      return [rect.left-stage.left+rect.width*u,rect.top-stage.top+rect.height*v];
    });
  }

  function paintOutline(frame){
    if(!frame.segments||!frame.rect)return;
    const [x,y,w,h]=frame.rect;
    frame.coverage.setAttribute('transform','translate('+x+' '+y+') scale('+w+' '+h+')');
  }
  function queueOutline(frame,value,aspect){
    frame.coverage.removeAttribute('d');
    frame.segments=false;
    clearTimeout(frame.delay);
    const stale=()=>signal.aborted||uv!==frame||edit?.value!==value;
    frame.delay=setTimeout(()=>{
      if(stale())return;
      const projections=edit.group?operation().map((op,i)=>[op.patch.projector,edit.group.aspects[i]]):[[value,aspect]];
      function* outlines(){
        const segments=[];
        for(const [p,a] of projections){
          const work=viewport.projectorOutline(p,basis(p),a);
          if(work)for(const segment of yield* work)segments.push(segment);
          yield;
        }
        return segments;
      }
      const work=outlines();
      // A large model must not stall the next pointer event.
      function chunk(){
        if(stale())return;
        const until=performance.now()+4;
        do{
          const result=work.next();
          if(result.done){
            frame.coverage.setAttribute('d',result.value.map(([a,b])=>'M'+a.join(' ')+'L'+b.join(' ')).join(''));
            frame.segments=true;
            paintOutline(frame);return;
          }
        }while(performance.now()<until);
        requestAnimationFrame(chunk);
      }
      chunk();
    },140);
  }

  function draw(frame,screen){
    const {overlay,outline,corners,rotate}=frame;
    const {value}=edit,aspect=footprint(value,edit.aspect);
    const center=new Vector3(...value.center);
    const {normal,right,up}=basis(value);
    const height=value.size*aspect[1]*.5,width=value.size*aspect[0]*.5;
    const centerPx=screen(value.center);
    const vertices=[[-1,1],[1,1],[1,-1],[-1,-1]].map(([x,y])=>
      screen(center.clone().addScaledVector(right,x*width).addScaledVector(up,y*height).toArray()));
    if(!centerPx||vertices.some(point=>!point)){
      overlay.hidden=!edit.protect;frame.geometry=null;
      outline.removeAttribute('points');
      for(const node of [...corners,...frame.edges,rotate])node.hidden=true;
      return;
    }
    const facing=normal.dot(new Vector3(...viewport.viewFrame().normal));
    frame.geometry={center:centerPx,facing:facing>=0?-1:1};
    if(overlay.hidden)overlay.hidden=false;
    overlay.toggleAttribute('data-saving',saving);
    if(overlay.dataset.mode!==edit.tool)overlay.dataset.mode=edit.tool;
    outline.setAttribute('points',vertices.map(point=>point.join(',')).join(' '));
    overlay.toggleAttribute('data-compact',vertices.some((point,i)=>gap(point,vertices[(i+1)%4])<43));
    overlay.toggleAttribute('data-zones',!!edit.protect);
    const showHandles=!edit.cropMode&&!edit.protect;
    corners.forEach((node,i)=>{if(node.hidden===showHandles)node.hidden=!showHandles;if(node.disabled!==saving)node.disabled=saving;place(node,vertices[i]);});
    overlay.toggleAttribute('data-cropping',!!edit.cropMode);
    frame.edges.forEach((node,i)=>{
      const a=vertices[i],b=vertices[(i+1)%4];
      const hide=!!edit.protect||!!edit.group||!edit.cropMode&&(gap(a,b)<27||gap(a,vertices[(i+3)%4])<21);
      if(node.hidden!==hide)node.hidden=hide;
      if(node.disabled!==saving)node.disabled=saving;
      const title=(edit.cropMode?'裁切':'拉伸')+(i%2?'宽度':'高度');if(node.title!==title)node.title=title;
      node.style.cursor=Math.abs(a[0]-b[0])>Math.abs(a[1]-b[1])?'ns-resize':'ew-resize';
      place(node,[(a[0]+b[0])/2,(a[1]+b[1])/2]);
    });
    const top=vertices[0].map((value,index)=>(value+vertices[1][index])*.5);
    const length=Math.max(1,gap(centerPx,top));
    place(rotate,top.map((value,index)=>value+19*(value-centerPx[index])/length));
    if(rotate.hidden===showHandles)rotate.hidden=!showHandles;if(rotate.disabled!==saving)rotate.disabled=saving;
  }

  const gpu=viewport.dragProjection;
  let idle=0;
  function preview(op){
    clearTimeout(idle);
    gpu?.sync(op);
    publish(op);
    if(op)idle=setTimeout(()=>{if(edit&&!saving&&!signal.aborted)refine();},drag?480:200);
  }
  signal.addEventListener('abort',()=>{clearTimeout(idle);gpu?.clear()},{once:true});
  function close(notify=true){
    clearTimeout(idle);
    gpu?.clear();
    shortcuts.close();
    if(!edit)return false;
    const {value,original}=edit;
    const pointer=drag?.pointer,overlay=drag?.frame.overlay;
    drag?.guide?.remove();
    moves.reset();drag=null;edit=null;saving=false;
    if(pointer!==undefined&&overlay.hasPointerCapture(pointer))overlay.releasePointerCapture(pointer);
    if(value!==original)preview(null);
    render();
    if(notify)exit();
    return true;
  }

  function scaledDepth(size){
    return clamp(edit.original.depth*size/edit.original.size,.005,15);
  }
  async function apply(){
    if(!edit||drag||saving)return false;
    if(!fitted()&&(edit.value===edit.original||JSON.stringify(edit.value)===JSON.stringify(edit.original)))return close();
    saving=true;render();changed();
    try{
      const op=edit.copy?{op:'duplicate',id:edit.origin.layerId,copyProjector:edit.value}:edit.group?groupCommand(edit.group,edit.value):operation();
      const fit=fitted();
      if(fit)op.contacts=fit.contacts;
      await commit(op,edit.origin,fit?.hits??edit.hit);
      close();
      return true;
    }catch(cause){
      gpu?.hide();saving=false;render();changed();error(cause);
      return false;
    }
  }

  function relative(event,frame){
    const {left,top}=frame.host.getBoundingClientRect();
    return [event.clientX-left,event.clientY-top];
  }

  function begin(event,handle=event.target.dataset.decalHandle,frame=model){
    const {geometry,corners,overlay}=frame;
    if(event.button!==0||!edit||saving||drag||!geometry||!handle)return false;
    let tool=handle;
    if(handle==='move'&&edit.tool==='move'){
      if(event.ctrlKey||event.metaKey)tool='rotate';
      else if(event.shiftKey)tool='scale';
    }
    clearTimeout(idle);moves.reset();
    const start=relative(event,frame);
    const project=frame===model&&viewPlane&&tool==='move'
      ?(x,y,p)=>viewport.projectorPoint(x,y,p,true):frame.point||viewport.projectorPoint;
    const anchor=project(event.clientX,event.clientY,edit.value);
    drag={frame,project,move:frame.move,chart:frame.chart,hit:edit.hit,tool,pointer:event.pointerId,start,value:edit.value,geometry,anchor,
      edge:frame.edges.indexOf(event.target),corner:corners.indexOf(event.target),moved:false};
    if(tool==='move'){
      drag.copy=edit.copy||event.altKey&&!edit.group&&edit.tool==='move'&&edit.value===edit.original;
      const bounds=frame.host.getBoundingClientRect();
      drag.targets=frame===model?centers().map(p=>viewport.screenPoint(p,false)).filter(p=>p&&p[0]>=0&&p[1]>=0&&p[0]<=bounds.width&&p[1]<=bounds.height):[];
    }
    overlay.setPointerCapture(event.pointerId);
    frame.host.querySelector('canvas')?.focus({preventScroll:true});
    event.preventDefault();event.stopImmediatePropagation();
    return true;
  }
  function change(patch){
    edit.value={...drag.value,...patch};
    if(!edit.group&&!drag.copy&&drag.frame===model&&!edit.protect&&gpu?.update(edit.value)){
      clearTimeout(idle);drag.local=true;
    }else{
      gpu?.hide();drag.local=false;preview(operation());
    }
    render();changed();
  }
  function alignCenter(patch,value){
    if(edit.group||!drag.move&&!follow){edit.hit=null;return true;}
    const hit=(()=>{
      if(drag.move){
        const [u,v]=drag.chart.uv(patch.center);
        const hits=viewport.traceUV(u,v,true);
        return nearestHit(hits,u,v,patch.center);
      }
      const pixel=viewport.screenPoint(patch.center,false);
      const rect=view.getBoundingClientRect();
      return pixel&&viewport.pickTargetUV(rect.left+pixel[0],rect.top+pixel[1]);
    })();
    const fit=hit&&followSurface(value,hit);
    drag.invalid=!fit;
    if(drag.invalid)return false;
    Object.assign(patch,fit);
    edit.hit=hit;
    return true;
  }

  const moves=frameMotion(signal,motion)
  function motion(event){
    if(event.pointerId!==drag?.pointer)return;
    const {tool,start,value,anchor,corner,geometry:{center,facing}}=drag;
    const point=relative(event,drag.frame);
    if(!drag.moved&&gap(start,point)<3)return;
    drag.moved=true;
    if(tool==='move'){
      const {offset,guides}=alignMove(center,point.map((v,i)=>v-start[i]),drag.targets,event.ctrlKey||event.metaKey);
      drag.guide=moveGuide(drag.frame.overlay,offset,guides,drag.copy,drag.guide);
      point[0]=start[0]+offset[0];point[1]=start[1]+offset[1];
      if(!offset[0]&&!offset[1]){
        gpu?.hide();drag.local=false;drag.invalid=false;edit.value=value;edit.hit=drag.hit;
        preview(value===edit.original?null:operation());render();changed();
        event.preventDefault();event.stopPropagation();return;
      }
    }
    const bounds=drag.frame.host.getBoundingClientRect();
    const spot=drag.project(bounds.left+point[0],bounds.top+point[1],value);
    const delta=spot&&anchor?new Vector3(...spot).sub(new Vector3(...anchor)):null;
    if(tool==='move'){
      if(follow||(!edit.group&&drag.move)){
        const rect=drag.frame.host.getBoundingClientRect();
        const locate=drag.move||((x,y)=>pickMovement(x,y,edit));
        const hit=locate(rect.left+center[0]+point[0]-start[0],rect.top+center[1]+point[1]-start[1]);
        const patch=hit&&followSurface(edit.value,hit);
        drag.invalid=!patch;
        if(patch){
          edit.hit=hit;
          change(patch);
        }
        event.preventDefault();event.stopPropagation();return;
      }
      if(!delta)return;
      edit.hit=null;
      const next=new Vector3(...value.center).add(delta).toArray();
      if(next.every(v=>Math.abs(v)<=1000))change({center:next});
    }else if(tool==='edge'){
      if(!delta||drag.edge<0)return;
      const {right,up}=basis(value);
      const axis=drag.edge%2?0:1,side=drag.edge===1||drag.edge===2?1:-1;
      const vector=axis===0?right:up.negate();
      const patch=adjustEdge(value,edit.aspect,axis,side,delta.dot(vector)*side,vector,edit.cropMode);
      if(!alignCenter(patch,value))return;
      change(patch);
    }else if(tool==='scale'){
      let ratio=gap(point,center)/Math.max(4,gap(start,center));
      let diagonal;
      if(corner!==-1&&delta){
        const {right,up}=basis(value);
        const [w,h]=footprint(value,edit.aspect);
        diagonal=right.multiplyScalar((corner===0||corner===3?-w:w)*value.size)
          .addScaledVector(up,(corner<2?h:-h)*value.size);
        ratio=1+delta.dot(diagonal)/diagonal.lengthSq();
      }
      const size=edit.group?edit.original.size*clamp(value.size*ratio/edit.original.size,edit.group.low,edit.group.high):
        clamp(value.size*ratio,.02,40);
      const patch={size,depth:scaledDepth(size)};
      if(diagonal){
        patch.center=new Vector3(...value.center).addScaledVector(diagonal,(size/value.size-1)/2).toArray();
        if(!alignCenter(patch,value))return;
      }
      change(patch);
    }else{
      let turn=facing*(angle(center,point)-angle(center,start));
      if(spot&&anchor){
        const {right,up}=basis(value);
        const polar=p=>{
          const v=new Vector3(...p).sub(new Vector3(...value.center));
          return Math.atan2(v.dot(up),v.dot(right));
        };
        turn=polar(spot)-polar(anchor);
      }
      const rotation=value.rotation+Math.atan2(Math.sin(turn),Math.cos(turn))/radians;
      change({rotation:clamp(event.shiftKey?Math.round(rotation/15)*15:rotation,-36000,36000)});
    }
    event.preventDefault();event.stopPropagation();
  }
  function finish(event){
    if(event.pointerId!==drag?.pointer)return;
    moves.release(event);
    const {value:previous,tool,moved,hit,invalid,copy,local}=drag;
    drag.guide?.remove();
    drag=null;
    if(event.type!=='pointerup'||invalid){
      gpu?.hide();
      if(invalid&&event.type==='pointerup')error(Error('贴花中心需落在可编辑的模型表面，已恢复原位'));
      edit.hit=hit;
      edit.value=previous;
      preview(previous===edit.original?null:operation());render();changed();
    }else if((tool==='outside'&&!moved)||(edit.tool==='move'&&edit.value!==previous)){
      edit.copy=!!(copy||edit.copy);
      void apply();
    }else if(edit.value!==previous){
      if(local){gpu.settle(edit.value);preview(operation());}
      changed();
      if(!local)refine();
    }else if(edit.value!==edit.original)refine();
    event.preventDefault();event.stopPropagation();
  }
  function nudge(event){
    if(!edit||saving||drag||event.ctrlKey||event.metaKey||event.altKey)return false;
    const axes={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]};
    const direction=axes[event.key];
    if(!direction)return false;
    const value=edit.value;
    const {right,up}=basis({...value,rotation:0});
    const step=value.size*footprint(value,edit.aspect)[0]*(event.shiftKey?.1:.01);
    const center=new Vector3(...value.center).addScaledVector(right,step*direction[0]).addScaledVector(up,step*direction[1]).toArray();
    if(center.every(v=>Math.abs(v)<=1000)){
      edit.hit=null;
      edit.value={...value,center};
      preview(operation());render();changed();
    }
    return true;
  }
  view.addEventListener('viewport-camera',render,{signal});

  let api;return api={
    start(origin,projector,image,tool,group=null){
      if(saving)return;
      if(edit?.origin.layerId===origin.layerId&&edit.origin.revision===origin.revision&&edit.origin.selection===origin.selection){
        edit.tool=tool;edit.protect=false;if(tool==='move')edit.cropMode=false;
      }else{
        close(false);
        if(!group)void gpu?.prepare(origin);
        edit={origin,original:projector,value:projector,aspect:group?.aspect??imageAspect(image),tool,group};
      }
      render();changed();
    },
    fitMembers,
    groupField(name,number){
      if(!edit||saving||drag||!Number.isFinite(number))return;
      const {original,group,value}=edit;
      const axis=['x','y','z'].indexOf(name);
      if(axis>=0){
        const center=[...value.center];center[axis]=clamp(number,-1000,1000);
        edit.hit=null;edit.value={...value,center};
        if(center.every((v,i)=>v===original.center[i])&&Object.keys(value).every(k=>k==='center'||value[k]===original[k]))edit.value=original;
        preview(edit.value===original?null:operation());render();changed();refine();return;
      }
      if(!group){
        if(name==='reset'){edit.value=original;edit.hit=null;}
        else if(name==='scale'){
          if(number<=0)return;
          const size=clamp(original.size*number/100,.02,40);
          if(size===value.size)return;
          edit.value={...value,size,depth:scaledDepth(size)};
        }else if(name==='rotation')edit.value={...value,rotation:clamp(number,-36000,36000)};
        else return;
        if(Object.keys(edit.value).every(k=>edit.value[k]===original[k]))edit.value=original;
        preview(edit.value===original?null:operation());render();changed();refine();
        return;
      }
      if(name==='reset'){edit.value=original;edit.hit=null;}
      else if(name==='scale')edit.value={...value,size:original.size*clamp(number/100,group.low,group.high)};
      else edit.value={...value,rotation:clamp(number,-36000,36000)};
      if(edit.value.size===original.size&&edit.value.rotation===original.rotation&&
         ['center','normal','up'].every(key=>edit.value[key].every((n,i)=>n===original[key][i])))edit.value=original;
      preview(edit.value===original?null:operation());render();changed();refine();
    },
    guardRadius(value){
      if(Number.isFinite(value))radius=clamp(value,1,100);
      changed();
    },
    bend(i,degrees){
      if(!edit||edit.group||saving||drag||!Number.isFinite(degrees))return;
      const bend=[...(edit.value.bend||[0,0])];
      bend[i]=clamp(degrees,-85,85);
      edit.value={...edit.value,bend};
      preview(operation());render();changed();refine();
    },
    axis(i,value){
      if(!edit||edit.group||saving||drag||!Number.isFinite(value))return;
      const stretch=[...(edit.value.stretch||[1,1])];
      stretch[i]=Math.sign(stretch[i])*clamp(value,.05,8);
      edit.value={...edit.value,stretch};
      preview(operation());render();changed();refine();
    },
    option(name){
      if(!edit||drag||saving||edit.group&&!['follow','viewPlane'].includes(name))return;
      if(name==='protect'){edit.protect=!edit.protect;edit.tool='free';edit.cropMode=false;}
      else if(name==='clearGuards'){updateGuards([]);return;}
      else if(name==='follow'){follow=!follow;viewPlane=false;}
      else if(name==='viewPlane'){viewPlane=!viewPlane;follow=false;}
      else if(name==='crop'){edit.protect=false;edit.cropMode=!edit.cropMode;edit.tool='free';}
      else{
        edit.tool='free';
        const patch=name==='reset'?{stretch:[1,1],crop:[0,0,1,1],bend:[0,0]}:mirror(edit.value,name==='horizontal'?0:1);
        edit.value={...edit.value,...patch};
        preview(operation());refine();
      }
      render();changed();view.querySelector('canvas')?.focus({preventScroll:true});
    },
    state:()=>({fitted:!!fitted(),protect:!!edit?.protect,radius,zones:edit?.value.guards?.length||0,truncated:!!coverage?.truncated,count:edit?.group?.members.length,scale:edit?edit.value.size/edit.original.size*100:100,rotation:edit?.value.rotation??0,follow,viewPlane,x:edit?.value.center[0]??0,y:edit?.value.center[1]??0,z:edit?.value.center[2]??0,crop:!!edit?.cropMode,bend:edit?.value.bend||[0,0],stretch:edit?.value.stretch||[1,1]}),
    begin,nudge,dragging:()=>!!drag,
    beginUV:event=>uv?.geometry&&begin(event,'move',uv),
    dirty:()=>!!edit&&(!!drag||saving||edit.value!==edit.original),
    active:()=>!!edit,
    visible:()=>!!model.geometry||!!uv?.geometry,
    tool:()=>edit?.tool,
    saving:()=>saving,
    startedFor:(doc,layerId,selection)=>edit?.origin.selection===selection&&edit?.origin.id===doc?.id&&edit?.origin.revision===doc?.revision&&edit?.origin.layerId===layerId,
    apply,render,
    cancel:(notify=true)=>!saving&&close(notify),
  };
}
