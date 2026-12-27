// SPDX-License-Identifier: GPL-3.0-only
import {identityPanel,layoutKey,layoutGrid,layoutPoint,patchPoints} from './surface-design-layout-math.mjs';
const node=(tag,label='')=>Object.assign(document.createElement(tag),{textContent:label});
const button=(label,fn)=>Object.assign(node('button',label),{type:'button',onclick:fn});
const value=(label,v,min,max,step=1)=>{
  const result=Object.assign(node('input'),{type:'number',value:String(v),min:String(min),max:String(max),step:String(step)});
  if(step<1)result.step='any';
  result.setAttribute('aria-label',label);result.style.width='6em';
  const title=node('label',label+' ');title.append(result);
  return [title,result];
};
const copy=value=>structuredClone(value);
const requestBase=(at,draft)=>({revision:at.revision,designId:draft.id,baseVersion:draft.version});
async function rpc(at,operation,body,signal){
  const r=await fetch('/api/projects/'+encodeURIComponent(at.id)+'/surface-design/layout-'+operation,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
  const size=Number(r.headers.get('Content-Length'));
  if(size>40*1024*1024)throw Error('板块预览响应过大，请分稿');
  const result=await r.json();
  if(!r.ok)throw Object.assign(Error(result.error||'不能读取排版板块'),{conflict:result.conflict});
  return result;
}
const numeric=n=>Number(n.toFixed(5));
const editable=(panel,config=identityPanel)=>({anchor:panel.anchor,membership:panel.membership,
  offset:[...config.offset],degrees:config.degrees,scale:config.scale,
  ...(config.parked?{parked:true}:{}),...(config.locked?{locked:true}:{})});
export function mountSurfaceLayoutPanel({callOrigin,readDraft,run,commit,showReceivers,closeReceivers,editContent,showArt,clearArt}){
  const root=node('section');root.className='surface-design-layout-panel';
  root.setAttribute('role','region');root.setAttribute('aria-label','独立表面排版');root.hidden=true;
  const explanatory=node('p','调整排版移动板块，不是移动素材图层。切回「编辑图案」打开原始素材画布，继续编辑同一份可编辑源。');
  const mode=node('select');mode.dataset.noCustomSelect='';mode.setAttribute('aria-label','排版改动意图');
  mode.append(Object.assign(node('option','保留现有外观'),{value:'preserve'}),
    Object.assign(node('option','重新构图：移动取样区域'),{value:'recompose'}));
  const pick=node('select');pick.dataset.noCustomSelect='';pick.setAttribute('aria-label','可排版板块');
  const [xLabel,x]=value('水平位移 px',0,-8192,8192,.25);
  const [yLabel,y]=value('垂直位移 px',0,-8192,8192,.25);
  const [rLabel,r]=value('旋转 °',0,-360,360,.25);
  const [sLabel,scale]=value('等比缩放',1,.125,8,.01);
  const [snapLabel,step]=value('吸附间隔 px（0 关闭）',0,0,128,.25);
  const loc=button('在模型定位板块',()=>locate());
  const lock=button('锁定主面',()=>{
    locked=locked===activeId?null:activeId;
    for(const p of panels){
      const key=layoutKey(p.anchor), c=config.get(key)??identityPanel, want=key===locked;
      if(want!==!!c.locked)change(p,{...c,locked:want},false);
    }
    invalidate();
  });
  const tray=node('div'),park=button('暂放托盘',()=>{
    const panel=current();
    if(!panel)return;
    const c=config.get(activeId)??identityPanel;
    change(panel,{...c,parked:!c.parked});
  });
  tray.setAttribute('role','group');tray.setAttribute('aria-label','零件托盘');
  lock.setAttribute('aria-pressed','false');
  const spacing=button('还原实际间距',()=>{for(const panel of panels)
    if(layoutKey(panel.anchor)!==locked){
      const prior=config.get(layoutKey(panel.anchor));
      change(panel,{...identityPanel,parked:prior?.parked??false},false);
    }
    sync();invalidate();
  });
  const snug=button('收缝横排',()=>rowLayout(1));
  const equal=button('横向等距分布',()=>rowLayout(12));
  const align=button('水平中线对齐',()=>alignRow());
  const preview=button('校验排版候选',()=>void run(stage));
  const accept=button('确认排版',()=>void run(signal=>save(signal)));
  const projectArt=button('3D 临时试看',()=>void run(signal=>tryArt(signal)));
  const endArt=button('隐藏 3D 试看',()=>{dropPreview();sync();});
  const forkName=Object.assign(node('input'),{placeholder:'备选稿名称',maxLength:80});
  forkName.setAttribute('aria-label','备选稿名称');
  const fork=button('另存备选稿',()=>void run(signal=>save(signal,forkName.value.trim())));
  forkName.oninput=()=>sync();
  const edit=button('编辑图案',editContent);
  const status=node('output');status.setAttribute('role','status');
  const indicators=node('div');
  Object.assign(indicators.style,{display:'flex',gap:'6px',flexWrap:'wrap'});
  indicators.append(mode,pick,loc,lock,park,xLabel,yLabel,rLabel,sLabel,snapLabel,spacing,snug,equal,align);
  const footer=node('div');Object.assign(footer.style,{display:'flex',gap:'6px',flexWrap:'wrap'});
  footer.append(preview,projectArt,endArt,accept,forkName,fork,edit,status);
  const visual=node('div');
  Object.assign(visual.style,{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:'10px',margin:'7px 0'});
  const plot=(caption)=>{
    const outline=node('figure');outline.style.margin='0';
    const c=node('canvas');c.setAttribute('aria-label',caption);
    Object.assign(c.style,{display:'block',width:'100%',height:'auto',border:'1px solid #496077'});
    outline.append(node('figcaption',caption),c);visual.append(outline);return c;
  };
  const before=plot('调整前'),after=plot('当前排版候选');after.style.touchAction='none';
  root.append(explanatory,indicators,visual,tray,footer);

  let at=null,draft=null,panels=[],byId=new Map(),config=new Map(),initial=new Map(),activeId=null,locked=null,raster=null,artTask=null;
  let candidate=null,lockedUI=false,drag=null,renderId=0,issue=null,sourceBlob=null,artShown=false,beforeDirty=true;
  const current=()=>activeId?byId.get(activeId):null;
  function sync(){
    const panel=current(),frozen=activeId===locked||lockedUI, c=config.get(activeId)??identityPanel;
    x.value=String(c.offset[0]);y.value=String(c.offset[1]);r.value=String(c.degrees);scale.value=String(c.scale);
    for(const o of [x,y,r,scale])o.disabled=!panel||frozen;
    lock.textContent=activeId===locked?'解锁主面':'锁定主面';lock.setAttribute('aria-pressed',String(activeId===locked));
    park.textContent=c.parked?'放回排版':'暂放托盘';park.disabled=!panel||lockedUI||activeId===locked;
    tray.replaceChildren(node('span','零件托盘：'),...panels.filter(p=>config.get(layoutKey(p.anchor))?.parked).map(p=>{
      const label='板块 '+(panels.indexOf(p)+1)+' · '+p.targets.join(' / ');
      return button(label,()=>select(layoutKey(p.anchor)));
    }));
    tray.hidden=tray.children.length===1;
    for(const o of [pick,loc,lock,spacing,snug,equal,align,mode,preview])o.disabled=!panel||lockedUI;
    accept.disabled=lockedUI||!candidate;edit.disabled=lockedUI;
    fork.disabled=lockedUI||!candidate||!forkName.value.trim();forkName.disabled=lockedUI;
    projectArt.disabled=lockedUI||!candidate||!sourceBlob||!showArt;
    endArt.hidden=!artShown;endArt.disabled=lockedUI;
    pick.value=activeId??'';
  }
  function dropPreview(){if(artShown){clearArt?.();artShown=false;}}
  function noArtwork(){
    dropPreview();
    artTask?.abort();artTask=null;raster?.close();raster=null;sourceBlob=null;
  }
  function paintCanvas(canvas,sample,list,behavior,highlight,outlineIssue){
    if(!draft)return;
    const zoom=Math.min(330/draft.width,235/draft.height,1),w=Math.max(1,Math.round(zoom*draft.width)),
      h=Math.max(1,Math.round(zoom*draft.height)),sx=w/draft.width,sy=h/draft.height;
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const ctx=canvas.getContext('2d');
    ctx.resetTransform();ctx.fillStyle='#111923';ctx.fillRect(0,0,w,h);
    ctx.scale(sx,sy);
    if(raster&&behavior==='recompose'){
      ctx.globalAlpha=.25;ctx.drawImage(raster,0,0,draft.width,draft.height);ctx.globalAlpha=1;
    }
    for(const panel of list){
      const id=layoutKey(panel.anchor),c=sample.get(id)??identityPanel,[cx,cy]=panel.center;
      if(c.parked)continue;
      const isActive=highlight&&id===activeId,mark=outlineIssue?.some?.(item=>item&&layoutKey(item)===id);
      ctx.save();
      ctx.translate(cx+c.offset[0],cy+c.offset[1]);ctx.rotate(c.degrees*Math.PI/180);ctx.scale(c.scale,c.scale);ctx.translate(-cx,-cy);
      ctx.fillStyle=isActive?'#264e65':'#284556';ctx.fill(panel.path);
      if(raster){
        ctx.save();ctx.clip(panel.path);
        if(behavior==='recompose')ctx.setTransform(sx,0,0,sy,0,0);
        ctx.drawImage(raster,0,0,draft.width,draft.height);
        ctx.restore();
      }
      ctx.restore();
      // Draw the panel's selection box without stroking every tessellation edge.
      const [l,t,rr,b]=layoutGrid(panel,c);
      if(isActive||mark){
        ctx.save();ctx.strokeStyle=mark?'#ff8374':id===locked?'#ffc16e':'#90efff';
        ctx.lineWidth=1.3/Math.max(sx,sy);
        if(id===locked)ctx.setLineDash([4/sx,4/sx]);
        ctx.strokeRect(l,t,rr-l,b-t);ctx.restore();
      }
    }
    // Only guides in the source frame are drawn here. A virtual line is
    // reference metadata, never added to artwork or original UV textures.
    if(!highlight)for(const edge of draft.edges??[]){
      ctx.strokeStyle=edge.kind==='fold'?'#ffb55d':edge.kind==='virtual'?'#82e1a1':'#cfb0ff';
      ctx.setLineDash(edge.kind==='fold'?[]:[4/sx,3/sx]);ctx.lineWidth=1/Math.max(sx,sy);
      ctx.beginPath();ctx.moveTo(edge.from[0]*draft.width,edge.from[1]*draft.height);
      ctx.lineTo(edge.to[0]*draft.width,edge.to[1]*draft.height);ctx.stroke();
    }
    ctx.setLineDash([]);ctx.resetTransform();
  }
  function draw(){
    if(renderId||root.hidden)return;
    renderId=requestAnimationFrame(()=>{
      renderId=0;if(root.hidden||!draft)return;
      if(beforeDirty){
        paintCanvas(before,initial,panels,'preserve',false);
        beforeDirty=false;
      }
      paintCanvas(after,config,panels,mode.value,true,[issue?.panel,issue?.other]);
    });
  }
  function invalidate(message='候选仅供查看，尚未更新工程。'){
    dropPreview();candidate=null;issue=null;status.value=message;sync();draw();
  }
  function change(panel,next,notify=true){
    const key=layoutKey(panel.anchor);
    config.set(key,editable(panel,next));
    if(notify)invalidate();
  }
  function rowLayout(gap){
    if(!draft||lockedUI)return;
    const ordered=panels.filter(p=>!config.get(layoutKey(p.anchor))?.parked).sort((a,b)=>a.center[0]-b.center[0]||a.center[1]-b.center[1]);
    const placed=ordered.map(p=>{
      const c=config.get(layoutKey(p.anchor))??identityPanel;
      return {p,c,rect:layoutGrid(p,c)};
    });
    const anchor=placed.findIndex(({p})=>layoutKey(p.anchor)===locked);
    let cursor=anchor<0?Math.min(...placed.map(v=>v.rect[0])):placed[anchor].rect[2]+gap;
    const staged=new Map();
    for(let i=Math.max(0,anchor+1);i<placed.length;i++){
      const {p,c,rect:[l,,rr]}=placed[i];
      staged.set(p,{...c,offset:[numeric(c.offset[0]+cursor-l),c.offset[1]]});cursor+=rr-l+gap;
    }
    if(anchor>=0){
      cursor=placed[anchor].rect[0]-gap;
      for(let i=anchor-1;i>=0;i--){
        const {p,c,rect:[l,,rr]}=placed[i];
        staged.set(p,{...c,offset:[numeric(c.offset[0]+cursor-rr),c.offset[1]]});cursor-=rr-l+gap;
      }
    }
    for(const [p,c] of staged){
      const [l,,rr]=layoutGrid(p,c);
      if(l< -1e-7||rr>draft.width+1e-7){status.value='横排放不下，保留原候选。先扩展画布或手动调整比例。';return;}
    }
    for(const [p,c] of staged)change(p,c,false);
    invalidate();
  }
  function alignRow(){
    const ref=byId.get(locked)??current();
    if(!ref)return;
    const c0=config.get(layoutKey(ref.anchor))??identityPanel, y0=ref.center[1]+c0.offset[1], proposed=[];
    for(const p of panels){
      if(p===ref||config.get(layoutKey(p.anchor))?.parked)continue;
      const c=config.get(layoutKey(p.anchor))??identityPanel;
      const next={...c,offset:[c.offset[0],numeric(y0-p.center[1])]};
      const [,t,,b]=layoutGrid(p,next);
      if(t< -1e-7||b>draft.height+1e-7){status.value='对齐会越界，保留原候选。';return;}
      proposed.push([p,next]);
    }
    for(const [p,c] of proposed)change(p,c,false);
    invalidate();
  }
  function locate(){
    const panel=current();
    if(panel)showReceivers(panel.rows.map(face=>({id:face.id,triangles:face.coverage})));
  }
  function activeValue(){
    if(!current()||lockedUI||activeId===locked)return;
    if([x,y,r,scale].some(o=>!o.value||!o.checkValidity())){
      invalidate('输入无效，保持上一次有效预览。确认前须重新预检。');return;
    }
    change(current(),{offset:[+x.value,+y.value],degrees:+r.value,scale:+scale.value});
  }
  for(const control of [x,y,r,scale])control.onchange=activeValue;
  function select(id){if(!byId.has(id))return;activeId=id;sync();draw();}
  pick.onchange=()=>select(pick.value);
  mode.onchange=()=>invalidate();
  function eventPoint(e){
    const box=after.getBoundingClientRect();
    return [(e.clientX-box.left)*draft.width/box.width,(e.clientY-box.top)*draft.height/box.height];
  }
  function hit(point){
    const ctx=after.getContext('2d');
    for(let i=panels.length-1;i>=0;i--){
      const panel=panels[i],c=config.get(layoutKey(panel.anchor))??identityPanel;
      if(c.parked)continue;
      const a=-c.degrees*Math.PI/180,[cx,cy]=panel.center;
      const x=(point[0]-cx-c.offset[0])/c.scale,y=(point[1]-cy-c.offset[1])/c.scale;
      if(ctx.isPointInPath(panel.path,cx+Math.cos(a)*x-Math.sin(a)*y,cy+Math.sin(a)*x+Math.cos(a)*y))return panel;
    }
    return null;
  }
  after.addEventListener('pointerdown',e=>{
    if(lockedUI||e.button!==0||!draft)return;
    const start=eventPoint(e),panel=hit(start);if(!panel)return;
    const id=layoutKey(panel.anchor);select(id);
    if(locked===id)return;
    const base=copy(config.get(id)??identityPanel);
    drag={id:e.pointerId,start,base,panel};after.setPointerCapture(e.pointerId);
  });
  after.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return;
    const p=eventPoint(e),snap=Number(step.value);
    const next={...drag.base,offset:p.map((n,i)=>{
      const v=drag.base.offset[i]+n-drag.start[i];
      return numeric(snap>0?Math.round(v/snap)*snap:v);
    })};
    change(drag.panel,next);
  });
  after.addEventListener('lostpointercapture',()=>{drag=null;});
  after.addEventListener('pointercancel',()=>{if(drag){const old=drag;drag=null;change(old.panel,old.base);}});
  async function stage(signal){
    const now=callOrigin(),saved=readDraft();
    if(!at||!current()||now.revision!==at.revision||saved?.id!==draft.id||saved.version!==draft.version)
      throw Error('工程已变化，重新打开排版');
    const geometry={...requestBase(now,saved),behavior:mode.value,
      panels:[...config.values()].filter(c=>c.offset.some(v=>v!==0)||c.degrees!==0||c.scale!==1||
        mode.value==='preserve'&&(c.locked||c.parked))};
    const result=await rpc(now,'preview',geometry,signal).catch(error=>{issue=error.conflict;status.value=error.message;draw();throw error;});
    if(result.saved!==false||typeof result.fingerprint!=='string'||result.version!==saved.version)
      throw Error('没有收到可信的排版候选');
    candidate={behavior:geometry.behavior,panels:geometry.panels,fingerprint:result.fingerprint};
    status.value='预检完成 · 调整 '+result.changed+' 块 · '+(result.willApply?'确认时一次同步已应用贴图':'确认仅保存稿件，不写原贴图');
    sync();
    return status.value;
  }
  async function tryArt(signal){
    if(!sourceBlob||!candidate||!draft)throw Error('先取得同修订的源稿与排版候选');
    const now=callOrigin();
    if(now.id!==at.id||now.revision!==at.revision)throw Error('工程已变化，请重新预览排版');
    let previewDraft=draft;
    if(candidate.behavior==='recompose'){
      const transforms=new Map(candidate.panels.filter(c=>!c.parked).map(row=>[layoutKey(row.anchor),row]));
      const byFace=new Map();
      for(const panel of panels){
        const transform=transforms.get(layoutKey(panel.anchor));if(!transform)continue;
        for(const face of panel.rows)byFace.set(layoutKey(face.id),{panel,transform});
      }
      previewDraft={...draft,faces:draft.faces.map(face=>{
        const info=byFace.get(layoutKey(face.id));if(!info)return face;
        return {...face,designUv:face.designUv.map(([u,v])=>{
          const [x,y]=layoutPoint([u*draft.width,v*draft.height],info.panel,info.transform);
          return [x/draft.width,y/draft.height];
        })};
      })};
    }
    artShown=true;
    try{
      await showArt(previewDraft,sourceBlob,signal);
      signal.throwIfAborted();
      const still=callOrigin();
      if(still.id!==now.id||still.revision!==now.revision)throw Error('工程已变化，取消 3D 试看');
    }
    catch(error){dropPreview();throw error;}
    status.value='3D 试看已显示。未修改工程；不替代原 UV 冲突与独立材料检查。';
    sync();
    return status.value;
  }
  async function save(signal,saveAsName){
    if(!candidate)throw Error('请先校验当前排版候选');
    const result=await commit({...candidate,...(saveAsName?{saveAsName}:{})},signal);
    at=callOrigin();draft=readDraft();candidate=null;
    try{await load(signal);}
    catch(error){
      if(signal.aborted)throw error;
      status.value=result+'。候选视图未能刷新，请重开稿件。';
      return status.value;
    }
    return result;
  }
  async function load(signal){
    noArtwork();beforeDirty=true;panels=[];byId=new Map();config=new Map();initial=new Map();activeId=null;locked=null;issue=null;
    at=callOrigin();draft=readDraft();
    if(!draft?.imageDocumentId)throw Error('先保存与素材画布相连的设计稿');
    status.value='读取真实板块…';sync();
    const data=await rpc(at,'inspect',requestBase(at,draft),signal);
    if(draft.version!==data.version||at.revision!==data.revision)throw Error('排版已过期');
    const lookup=new Map(draft.faces.map(f=>[layoutKey(f.id),f]));
    panels=data.panels.map(raw=>{
      const rows=raw.faces.map(id=>lookup.get(layoutKey(id)));
      if(rows.some(f=>!f))throw Error('未收到完整的排版板块');
      const path=new Path2D();
      for(const face of rows)for(const patch of face.coverage){
        patchPoints(face,patch,draft.width,draft.height).forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y));path.closePath();
      }
      return {...raw,rows,path};
    });
    byId=new Map(panels.map(p=>[layoutKey(p.anchor),p]));
    activeId=layoutKey(panels[0].anchor);
    const main=panels.find(p=>p.stored?.locked);
    locked=main?layoutKey(main.anchor):activeId;
    initial=new Map(panels.filter(p=>p.stored).map(p=>[layoutKey(p.anchor),p.stored]));
    config=new Map(Array.from(initial,([key,v])=>[key,copy(v)]));
    pick.replaceChildren(...panels.map((p,i)=>Object.assign(node('option','板块 '+(i+1)+' · '+p.targets.join(' / ')+' · '+p.rows.length+' 面'),
      {value:layoutKey(p.anchor)})));
    mode.options[1].disabled=!data.recomposable;mode.value='preserve';
    invalidate('已读取板块。主面默认锁定；可随时解锁，原素材图层保持可编辑。');
    // Reference rendering asynchronously; blank status is not a failure of the mapping.
    const work=artTask=new AbortController(), origin=at,source=draft;
    void fetch('/api/projects/'+encodeURIComponent(origin.id)+'/paint/image-export',{
      method:'POST',headers:{'Content-Type':'application/json'},signal:work.signal,
      body:JSON.stringify({revision:origin.revision,documentId:source.imageDocumentId,outputSpace:'srgb'})
    }).then(async response=>{
      if(!response.ok)throw Error('读取原稿图像失败');
      const blob=await response.blob(),img=await createImageBitmap(blob);
      if(artTask!==work||work.signal.aborted||img.width!==source.width||img.height!==source.height){
        img.close();return;
      }
      raster=img;sourceBlob=blob;beforeDirty=true;sync();draw();
    }).catch(error=>{if(artTask===work&&!work.signal.aborted&&!candidate)status.value='暂未读取原图，显示真实板块轮廓；'+error.message;});
    return '排版已打开，不修改原贴图';
  }
  function visible(show){
    root.hidden=!show;
    if(show)draw();else{closeReceivers();noArtwork();}
  }
  return {root,load,visible,busy(value){lockedUI=value;sync();},reset(){visible(false);candidate=null;drag=null;forkName.value='';}};
}
