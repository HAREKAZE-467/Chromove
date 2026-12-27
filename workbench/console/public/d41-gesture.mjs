// SPDX-License-Identifier: GPL-3.0-only
import {documentFrame} from './image-document-size.mjs';
import {imageLayoutTargets} from './image-layout.mjs';
const label=(type,text)=>Object.assign(document.createElement(type),{textContent:text});
function button(text,fn){
  const b=label('button',text);b.type='button';b.onclick=fn;
  b.style.cssText='border:1px solid #52606b;color:#edf3f7;background:#202831e8;padding:4px 7px;font-size:12px;border-radius:5px;cursor:pointer';
  return b;
}
const point=(frame,uv)=>uv.map((v,i)=>(frame[i]+frame[i+2]*v)/4096);
export function mountReverse({host,view,editor,project,session,signal}){
  const panel=label('div',''),note=label('div',''),row=label('div',''),thumb=label('canvas','');
  panel.className='d41-pair';panel.hidden=true;
  panel.style.cssText='position:absolute;top:34px;left:8px;z-index:12;max-width:calc(100% - 72px);pointer-events:none';
  row.style.cssText='display:flex;gap:4px;flex-wrap:wrap;pointer-events:auto;width:max-content;max-width:100%';
  note.style.cssText='font-size:12px;color:#d6edf0;background:#101822db;padding:4px 7px;margin-top:4px;border-radius:4px;max-width:315px;line-height:1.45';
  thumb.style.cssText='width:215px;height:auto;max-width:100%;margin-top:4px;border:1px solid #83c4c9;border-radius:5px;background:#232931';
  note.hidden=thumb.hidden=true;
  const edit=button('三维移图',toggle),pin=button('固定副视',pinView),focus=button('对准主图',()=>{const s=session();if(s)view.locateRegion(s.draft.faces);});
  edit.title='点击取层，拖动当前图层。Shift 旋转，Ctrl 缩放，Alt 点击轮换重叠面，Esc 取消。';
  pin.title='保留当前镜头，再旋转主视图。副视仅在试贴内容变化时刷新。';
  let follow=false;
  const curve=button('沿曲面',()=>{
    if(anchor)return;
    follow=!follow;
    curve.setAttribute('aria-pressed',String(follow));
    curve.style.color=follow?'#74ebd7':'#edf3f7';curve.textContent=follow?'沿曲面 ✓':'沿曲面';
  });
  curve.setAttribute('aria-pressed','false');curve.hidden=true;
  curve.title='沿相连的设计面移动，遇到断缝或重叠时保持当前切面。关闭时始终按起点切面移动。';
  row.append(edit,focus,pin,curve);panel.append(row,note,thumb);host.append(panel);
  let enabled=false,anchor=null,pinned=null,picking=null,pickEpoch=0,lastFace=null,seq=0,current=null,activeEditor=null;
  const help='点选图层 · 拖动已选层 · Shift 旋转 · Ctrl 缩放 · Alt 点选重叠面';
  function say(s){note.textContent=s;note.hidden=!s;}
  function unpin(){pinned?.dispose();pinned=null;thumb.hidden=true;pin.textContent='固定副视';}
  thumb.addEventListener('pinerror',()=>{unpin();say('副视暂不可用');},{signal});
  function pinView(){
    if(pinned){unpin();return;}
    try{pinned=view.fixView(thumb);thumb.hidden=false;pin.textContent='取消固定';}
    catch(e){say(e.message);}
  }
  function abortPick(){pickEpoch++;picking?.abort();picking=null;}
  function cancel(){
    abortPick();
    if(!anchor)return;
    const a=anchor;anchor=null;cancelAnimationFrame(a.tick);
    if(host.hasPointerCapture(a.pid))host.releasePointerCapture(a.pid);
    if(a.op)a.editor.surfaceGesture(null);
    say(enabled?help:'');
  }
  function toggle(){
    enabled=!enabled;curve.hidden=!enabled;cancel();lastFace=null;
    if(enabled){activeEditor=editor();activeEditor?.surfaceMode(true);}
    else{activeEditor?.surfaceMode(false);activeEditor=null;}
    edit.setAttribute('aria-pressed',String(enabled));edit.style.color=enabled?'#74ebd7':'#edf3f7';
    edit.textContent=enabled?'结束移图':'三维移图';say(enabled?help:'');
  }
  function valid(a,final=false){
    const c=project.imageContext;
    return enabled&&!panel.hidden&&current===session()&&a.editor===editor()&&
      project.origin()?.id===a.at.id&&project.origin()?.revision===a.at.revision&&
      c?.documentId===a.doc&&c.layerId===a.layer&&String(c.layerIds)===a.ids&&
      view.current(a.token)&&view.cameraFingerprint(true)===a.fastPose&&(!final||view.cameraFingerprint()===a.pose);
  }
  function down(e){
    if(!enabled||panel.hidden||e.button!==0||e.target.tagName!=='CANVAS'||!e.isPrimary||anchor)return;
    const s=session(),c=project.imageContext,img=editor();
    if(!s||s!==current||c?.documentId!==s.draft.imageDocumentId||!img)return;
    const hits=view.anchors(e.clientX,e.clientY);
    if(!hits.length)return;
    const visible=e.altKey?null:view.hit(e.clientX,e.clientY);
    let hit=hits.find(h=>String(h.id)===String(visible));
    const old=hits.findIndex(h=>String(h.id)===lastFace);
    if(e.altKey)hit=hits[(old+1)%hits.length];
    else if(old>=0&&hit)hit=hits[old];
    if(!hit){say('此处有遮挡，Alt 点击可指定下面的接收面');return;}
    if(e.altKey)lastFace=String(hit.id);
    else if(old<0)lastFace=null;
    e.preventDefault();e.stopImmediatePropagation();abortPick();
    if(img.isEditing()||!img.surfaceReady()){say('完成当前编辑后即可移图');return;}
    const frame=documentFrame(s.image),pivot=point(frame,hit.uv);
    anchor={pid:e.pointerId,editor:img,at:project.origin(),doc:c.documentId,layer:c.layerId,ids:String(c.layerIds),
      layers:c.layerIds?.length?[...c.layerIds]:[c.layerId],frame,x:e.clientX,y:e.clientY,hit,pivot,
      token:view.identityToken(),pose:view.cameraFingerprint(),fastPose:view.cameraFingerprint(true),kind:e.ctrlKey?'scale':e.shiftKey?'turn':'move'};
    const i=hits.indexOf(hit);
    say('接收面 '+hit.id.join('/')+(hits.length>1?' · '+(i+1)+' / '+hits.length:''));
    host.setPointerCapture(e.pointerId);
  }
  function update(a){
    a.tick=0;
    if(a!==anchor||!valid(a)){cancel();return;}
    const [x,y]=a.last,dx=x-a.x,dy=y-a.y;
    if(!a.moved&&Math.hypot(dx,dy)<3)return;
    a.moved=true;
    try{
      if(!a.layer||project.imageContext.target==='mask')throw Error('先点击图案选中图层，或从二维图层列表选择');
      if(!a.name){
        const {roots}=imageLayoutTargets(current.image.layers,a.layers);
        a.name=roots.map(l=>l.name).join('、');
      }
      const uv=a.hit.project(x,y,follow&&a.kind==="move");if(!uv)throw Error('视角过窄，请转动相机');
      const dest=point(a.frame,uv);
      const offset=a.kind==='move'?dest.map((v,i)=>v-a.pivot[i]):[0,0];
      if(offset.some(v=>!Number.isFinite(v)||Math.abs(v)>8))throw Error('移图范围过大');
      const scale=a.kind==='scale'?Math.min(8,Math.max(.05,Math.exp(-dy/150))):1;
      const angle=a.kind==='turn'?Math.max(-360,Math.min(360,dx*.6)):0;
      a.op={op:'image',action:'layoutLayers',documentId:a.doc,transforms:[{pivot:a.pivot,layerIds:a.layers,offset,scale,angle}]};
      a.editor.surfaceGesture(a.op);
      const value=a.kind==='turn'?angle.toFixed(1)+'°':a.kind==='scale'?Math.round(scale*100)+'%':offset.map(v=>Math.round(v*4096)).join(', ')+' px';
      const now=performance.now();
      if(!a.noted||now-a.noted>=85){say(a.name+' · '+value+' · Esc 取消');a.noted=now;}
    }catch(e){cancel();say(e.message);}
  }
  async function pick(a){
    const id=++pickEpoch,req=picking=new AbortController();
    try{
      const r=await fetch('/api/projects/'+encodeURIComponent(a.at.id)+'/paint/image-layout-probe',{
        method:'POST',signal:req.signal,headers:{'Content-Type':'application/json'},
        body:JSON.stringify({revision:a.at.revision,documentId:a.doc,point:a.pivot,layerIds:[],resolution:1024})
      });
      if(r.status===204||!valid(a,true)||pickEpoch!==id)return;
      const res=await r.json();
      if(!valid(a,true)||pickEpoch!==id)return;
      if(!r.ok)throw Error(res.error||'拾取失败');
      const item=current.image.layers.find(l=>l.id===res.hit);
      if(!item){say('该点没有可见图案');return;}
      a.editor.surfaceSelect(item.id);say('已选 '+item.name+' · 面 '+a.hit.id.join('/'));
    }catch(e){if(pickEpoch===id&&e.name!=='AbortError')say(e.message);}
    finally{if(picking===req)picking=null;}
  }
  function move(e){
    const a=anchor;if(!a||a.pid!==e.pointerId)return;
    e.stopImmediatePropagation();a.last=[e.clientX,e.clientY];
    if(!a.tick)a.tick=requestAnimationFrame(()=>update(a));
  }
  async function up(e){
    const a=anchor;if(!a||a.pid!==e.pointerId)return;
    e.stopImmediatePropagation();cancelAnimationFrame(a.tick);
    if(!a.last||a.last[0]!==e.clientX||a.last[1]!==e.clientY||a.tick){
      a.last=[e.clientX,e.clientY];update(a);
    }
    if(anchor!==a||!valid(a,true)){cancel();return;}
    anchor=null;
    if(host.hasPointerCapture(e.pointerId))host.releasePointerCapture(e.pointerId);
    if(!a.moved)return pick(a);
    const t=a.op?.transforms[0],stamp=++seq;
    if(!t||t.scale===1&&!t.angle&&t.offset.every(v=>Math.abs(v)<1e-8)){a.editor.surfaceGesture(null);say(help);return;}
    try{
      await a.editor.surfaceCommit(a.op,a.at);
      if(enabled&&seq===stamp&&!anchor)say('已更新 '+a.name+' · 可撤销');
    }catch(e){if(enabled&&seq===stamp)say(e.message);}
  }
  for(const [name,fn] of [['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',cancel],['lostpointercapture',e=>{if(anchor?.pid===e.pointerId)cancel();}]]){
    host.addEventListener(name,fn,{capture:true,signal});
  }
  window.addEventListener('keydown',e=>{
    if(anchor&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cancel();}
  },{capture:true,signal});
  window.addEventListener('blur',cancel,{signal});
  function reset(){seq++;cancel();if(enabled)toggle();unpin();say('');panel.hidden=true;current=null;}
  signal.addEventListener('abort',()=>{reset();panel.remove();},{once:true});
  return {sync(s){if(current!==s){reset();current=s;}panel.hidden=!s;},reset,
    refresh(transient){pinned?.request(transient);},stop:cancel};
}