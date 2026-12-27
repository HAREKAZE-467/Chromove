// SPDX-License-Identifier: GPL-3.0-only
import {createContextActions} from './area-chrome.mjs';
import {frameMotion} from './frame-motion.mjs';
import {createDecalAdjustment} from './chromove-decal-adjustment.mjs';

const stop=e=>{e.preventDefault();e.stopImmediatePropagation();};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const radians=Math.PI/180;
const delta=(a,b)=>a.map((v,i)=>v-b[i]);
const length=p=>Math.hypot(...p);

// A UV layer stays in its original coordinates. Use the tangent of the actual
// registered triangle for its on-model handles, including mirrored UV islands.
function surfaceFrame(model,name,value,aspect,previous){
  const {x,y,scale}=value;
  const offsets=[[0,0],[.2,0],[-.2,0],[0,.2],[0,-.2],[.35,.35],[-.35,.35],[.35,-.35],[-.35,-.35]];
  let fallback;
  for(const [i,j] of offsets){
    const u=x+i*aspect[0]*scale,v=y+j*aspect[1]*scale;
    const hits=model.traceUV(u,v,false,name,true);
    for(const hit of hits){
      const {point,tangents}=hit;
      const pixel=hit.pixel||model.screenPoint(point,false,true);
      if(!pixel||!tangents)continue;
      const [a,b]=tangents.map(t=>{
        const p=model.screenPoint(point.map((v,k)=>v+t[k]*.0001),false,true);
        return p&&delta(p,pixel).map(n=>n*10000);
      });
      if(!a||!b||!Number.isFinite(length(a)+length(b))||
        Math.abs(a[0]*b[1]-a[1]*b[0])<length(a)*length(b)*.04+1)continue;
      const origin=pixel.map((q,k)=>q+(x-u)*a[k]+(y-v)*b[k]);
      const frame={origin,a,b};
      if(hit.pixel)return frame;
      fallback??=frame;
    }
  }
  return fallback||previous;
}

export function startSurfaceTransform({stage,canvas,model,name,item,asset,origin,signal:owner,preview,save,done,error}){
  const controller=new AbortController(),{signal}=controller;
  let current,grip,changed=false,updateFrame=0,observer,closing=false;
  const end=()=>{
    if(signal.aborted)return;
    controller.abort();observer?.disconnect();cancelAnimationFrame(updateFrame);
    current?.overlay.remove();if(changed)preview(null);done();
  };
  owner.addEventListener('abort',end,{signal,once:true});
  let apply,cancel=end,nudge;
  const listen=(target,type,fn)=>target.addEventListener(type,fn,{capture:true,signal});
  listen(window,'keydown',e=>{
    if(e.isComposing)return;
    if(e.key==='Escape'){stop(e);cancel();}
    else if(e.key==='Enter'){stop(e);void apply();}
    else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='t')stop(e);
    else if(e.key.startsWith('Arrow')&&nudge?.(e))stop(e);
  });
  listen(window,'pointerdown',e=>{
    if(e.button!==0||grip||e.target.closest?.('.decal-transform-frame [data-decal-handle],.cm-transform-shortcuts'))return;
    stop(e);void apply();
  });
  listen(window,'blur',()=>{if(!closing)cancel();});

  if(item.projector){
    // Reuse the same 3D manipulator as the primary material.
    const pick=(x,y)=>model.pickTargetUV(x,y,name);
    const viewport={...model,pickTargetUV:pick,
      traceUV:(u,v,g)=>model.traceUV(u,v,g,name),
      projectorUV:(p,contact)=>model.projectorUV(p,contact,name),
      projectorOutline:(p,axes,aspect,mask)=>model.projectorOutline(p,axes,aspect,mask,name)};
    const tool=createDecalAdjustment({view:stage,viewport,signal,preview:op=>{changed=!!op;preview(op?.patch??null);},
      refine:()=>{},changed:()=>{},exit:end,error,
      commit:async op=>{closing=true;try{await save(op.patch);}finally{closing=false;}}});
    apply=tool.apply;cancel=()=>tool.cancel();nudge=tool.nudge;
    listen(stage,'viewport-camera',tool.render);
    tool.start({...origin,layerId:item.id},item.projector,asset,'free');
    return end;
  }

  const overlay=document.createElement('div');
  overlay.className='decal-transform-frame surface-direct';
  overlay.setAttribute('role','group');overlay.setAttribute('aria-label','自由变换');
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const outline=document.createElementNS(svg.namespaceURI,'polygon');
  outline.dataset.decalHandle='move';svg.append(outline);overlay.append(svg);
  const handle=(key,label)=>{
    const b=document.createElement('button');b.type='button';b.dataset.decalHandle=key;
    b.setAttribute('aria-label',label);b.title=label;overlay.append(b);return b;
  };
  const corners=['左上','右上','右下','左下'].map(k=>handle('scale',k+'缩放手柄'));
  const rotate=handle('rotate','旋转手柄');
  const place=(el,[x,y])=>{el.style.left=x+'px';el.style.top=y+'px';};
  stage.append(overlay);
  const aspect=[asset.width,asset.height].map((n,i)=>Math.abs(item.uvScale?.[i]??1)*n/Math.max(asset.width,asset.height));
  let frame,value={x:item.x,y:item.y,scale:item.scale,rotation:item.rotation??0};
  current={overlay};
  const point=e=>{
    const r=overlay.getBoundingClientRect();
    return [e.clientX-r.left,e.clientY-r.top];
  };
  function draw(reset=false){
    const bounds=overlay.getBoundingClientRect();
    if(canvas){
      const r=canvas.getBoundingClientRect();
      frame={origin:[r.left-bounds.left+r.width*value.x,r.top-bounds.top+r.height*value.y],
        a:[r.width,0],b:[0,r.height]};
    }else if(reset||!frame){
      frame=surfaceFrame(model,name,value,aspect,frame);
      if(!frame){end();error(Error('当前视角找不到贴图所在的面，请转到该部件或打开 UV 画布'));return;}
    }
    const {origin,a,b}=frame,theta=value.rotation*radians;
    const c=Math.cos(theta),s=Math.sin(theta);
    const screen=(i,j)=>{
      const x=aspect[0]*value.scale*i/2,y=aspect[1]*value.scale*j/2;
      return origin.map((v,k)=>v+a[k]*(c*x-s*y)+b[k]*(s*x+c*y));
    };
    const points=[screen(-1,-1),screen(1,-1),screen(1,1),screen(-1,1)];
    outline.setAttribute('points',points.map(p=>p.join(',')).join(' '));
    corners.forEach((el,i)=>place(el,points[i]));
    const top=screen(0,-1),d=delta(top,origin);
    place(rotate,top.map((x,i)=>x+26*d[i]/Math.max(1,length(d))));
    overlay.toggleAttribute('data-compact',Math.min(length(delta(points[0],points[1])),length(delta(points[1],points[2])))<43);
  }
  function update(next){
    value=next;changed=true;draw();
    if(grip){cancelAnimationFrame(updateFrame);updateFrame=0;preview({...value})}
    else if(!updateFrame)updateFrame=requestAnimationFrame(()=>{updateFrame=0;preview({...value});});
  }
  function move(start,vector){
    const {a,b,origin}=start.frame;
    const det=a[0]*b[1]-a[1]*b[0];
    if(!det)return;
    let x=start.value.x+(vector[0]*b[1]-vector[1]*b[0])/det;
    let y=start.value.y+(vector[1]*a[0]-vector[0]*a[1])/det;
    if(!canvas){
      const r=overlay.getBoundingClientRect();
      const hit=model.pickTargetUV(r.left+origin[0]+vector[0],r.top+origin[1]+vector[1],name);
      if(hit&&Math.hypot(hit.u-x,hit.v-y)<value.scale*.25){x=hit.u;y=hit.v;}
      frame={a,b,origin:origin.map((v,i)=>v+a[i]*(x-start.value.x)+b[i]*(y-start.value.y))};
    }
    update({...start.value,x:clamp(x,0,1),y:clamp(y,0,1)});
  }
  const shortcuts=createContextActions('自由变换',error,'cm-transform-shortcuts')
  signal.addEventListener('abort',()=>shortcuts.dispose(),{once:true})
  listen(stage,'contextmenu',e=>{
    if(grip||closing||!e.target.closest?.('.decal-transform-frame,canvas'))return
    stop(e)
    const items=['水平翻转','垂直翻转'].map((label,i)=>({label,icon:'mirrorView',run:()=>{
      const uvScale=[...(value.uvScale??item.uvScale??[1,1])]
      uvScale[i]*=-1;update({...value,uvScale})
    }}))
    shortcuts.open(e,'自由变换',[...items,null,{label:'确认变换',shortcut:'Enter',run:apply},{label:'取消变换',shortcut:'Esc',run:cancel}])
  })
  listen(overlay,'pointerdown',e=>{
    const tool=e.target.dataset.decalHandle;
    if(!tool||grip||e.button!==0)return;
    stop(e);overlay.setPointerCapture(e.pointerId);
    grip={tool,id:e.pointerId,value,frame,point:point(e)};
  });
  listen(overlay,'pointermove',e=>{
    if(grip?.id!==e.pointerId)return
    stop(e);motion.push(e)
  })
  const motion=frameMotion(signal,e=>{
    if(grip?.id!==e.pointerId)return;
    const p=point(e),{tool,value:initial,frame:{origin,a,b}}=grip;
    if(tool==='move'){move(grip,delta(p,grip.point));return;}
    const toLocal=q=>{
      const [x,y]=delta(q,origin);
      return [x*b[1]-y*b[0],y*a[0]-x*a[1]];
    };
    const before=toLocal(grip.point),after=toLocal(p);
    if(tool==='scale')update({...initial,scale:clamp(initial.scale*length(after)/Math.max(.0001,length(before)),.01,4)});
    else{
      const angle=v=>Math.atan2(v[1],v[0])/radians;
      const turn=initial.rotation+angle(after)-angle(before);
      update({...initial,rotation:(((e.shiftKey?Math.round(turn/15)*15:turn)%360+540)%360)-180});
    }
  });
  listen(overlay,'pointerup',e=>{if(grip?.id===e.pointerId){stop(e);motion.release(e);grip=null;draw(true);}});
  listen(overlay,'pointercancel',end);
  listen(overlay,'lostpointercapture',()=>{if(grip)end();});
  listen(stage,'viewport-camera',()=>draw(true));
  observer=new ResizeObserver(()=>{if(!signal.aborted&&!grip)draw(true);});observer.observe(stage);
  nudge=e=>{
    const dx=Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft');
    const dy=Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp');
    move({value,frame},[dx,dy].map(x=>x*(e.shiftKey?10:1)));return true;
  };
  apply=()=>{
    if(grip||closing)return;
    const commit=changed&&Object.keys(value).some(k=>value[k]!== (item[k]??0));
    closing=true;end();
    if(commit)save(value).catch(error);
  };
  draw(true);
  return end;
}
