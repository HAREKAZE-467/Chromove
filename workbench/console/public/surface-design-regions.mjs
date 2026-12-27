// SPDX-License-Identifier: GPL-3.0-only
import {viewSettings,eye,neg} from './d4-axes.mjs';
const full=[[[1,0,0],[0,1,0],[0,0,1]]];
const zh={front:'前视',rear:'后视',left:'左视',right:'右视',top:'顶视',bottom:'底视',oblique:'斜视',current:'当前视角'};
const axes=[['+z',[0,0,1]],['-z',[0,0,-1]],['+x',[1,0,0]],['-x',[-1,0,0]],['+y',[0,1,0]],['-y',[0,-1,0]]];
const labels={orthographic:'正交',fold:'折展',curved:'曲面'};
const el=(name,content='')=>Object.assign(document.createElement(name),{textContent:content});
const button=(text,run)=>Object.assign(el('button',text),{type:'button',onclick:run});
const uid=id=>id.join(':');
const storageKey=(id,sha)=>'chromove-d2-regions:'+id+':'+sha;
// The caption describes the overlap of two first pages, not identical coverage.
// A visibility filter may intentionally change the list, but never compare
// IDs parsed from another project, revision, model or original UV binding.
export function regionPageComparison(previous,current){
  if(!previous||previous.offset!==0||current.offset!==0||!previous.candidates?.length||
     previous.key!==current.key||previous.revision!==current.revision||
     previous.modelSha256!==current.modelSha256||previous.uvSha256!==current.uvSha256)return null;
  const visible=new Set(current.candidates.map(row=>uid(row.id)));
  return [previous.candidates.filter(row=>visible.has(uid(row.id))).length,previous.candidates.length];
}
const readNote=key=>{
  try{const data=JSON.parse(localStorage.getItem(key)||'{}');return data&&typeof data==='object'?data:{};}catch{return {};}
};
function selector(label,value){
  const s=el('select');s.setAttribute('aria-label',label);s.dataset.noCustomSelect='';
  for(const [id] of axes)s.append(Object.assign(el('option',id.toUpperCase()),{value:id}));
  s.value=value;return s;
}
export function mountDesignRegions({signal,project,viewport,error,canEdit,preview,setCoverage,selectionForSave}){
  const details=el('details');details.className='surface-design-regions';
  Object.assign(details.style,{flexBasis:'100%',maxWidth:'min(730px, 99%)',minWidth:'min(290px, 94%)'});
  details.append(el('summary','设计区域'));
  const controls=el('div'),list=el('div'),status=el('span');
  status.setAttribute('role','status');
  Object.assign(list.style,{maxHeight:'min(42vh, 320px)',overflow:'auto',display:'grid',gap:'4px'});
  const front=selector('修正车头方向','+z'),up=selector('修正顶部方向','+y');
  const force=button('分析设计区域',()=>void overview(0));
  const stop=button('停止分析',()=>teardown('已取消，现有选区没有变化'));
  const next=button('更多区域',()=>void overview(last?.nextOffset));
  const isolate=button('隐藏其他部件',()=>void isolateSelected());
  const restore=button('恢复其他部件',()=>{viewport().isolateRegion(null);status.textContent='已恢复其他部件；建议重新分析完整视口。';});
  const coverage=button('确认板件选区',()=>void confirm());
  const restoreExcluded=button('恢复排除件',()=>{
    if(!last)return;
    excluded.clear();render(last);
    if(staged.size)void show([...staged.values()]);
  });
  const takeAsSelection=button('另存当前人工更正',()=>selectionForSave());
  stop.disabled=next.disabled=coverage.disabled=true;
  controls.className='cm-region-controls';
  list.className='cm-region-list';
  const axesRow=el('div');axesRow.className='cm-region-axes';
  for(const [label,select] of [['车头',front],['顶部',up]]){
    const field=el('label',label);field.append(select);axesRow.append(field);
  }
  controls.append(axesRow,force,stop,coverage,next,isolate,restore,restoreExcluded,takeAsSelection);
  details.append(controls,status,list);
  let request=null,last=null,workspace=null,serial=0,notes={},staged=new Map(),excluded=new Set(),main=null,cache=new Map();
  let hoverTimer=null,hovered=null,hoverOverlay=false;
  const vectors=()=>[axes.find(a=>a[0]===front.value)[1],axes.find(a=>a[0]===up.value)[1]];
  function teardown(message){
    serial++;clearTimeout(hoverTimer);hoverTimer=null;request?.abort();request=null;hoverOverlay=false;preview(null);
    force.disabled=false;stop.disabled=true;next.disabled=last?.nextOffset==null;
    coverage.disabled=!staged.size||[...staged.keys()].every(key=>excluded.has(key));
    if(message)status.textContent=message;
  }
  function reset(){
    teardown();last=null;workspace=null;notes={};main=null;staged.clear();excluded.clear();cache.clear();
    viewport()?.isolateRegion(null);list.replaceChildren();status.textContent='';next.disabled=coverage.disabled=true;
  }
  function token(){
    const origin=project.origin(),model=viewport()?.identityToken();
    return origin&&model&&{origin,model};
  }
  async function rpc(input,at,abort){
    const callSignal=AbortSignal.any([signal,abort]);
    const path='/api/projects/'+encodeURIComponent(at.origin.id)+'/surface-design/regions';
    const body=JSON.stringify({...input,revision:at.origin.revision});
    for(let attempt=0;;attempt++){
      callSignal.throwIfAborted();
      const r=await fetch(path,{method:'POST',body,headers:{'Content-Type':'application/json'},signal:callSignal});
      const data=await r.json();
      if(r.ok&&!data.error)return data;
      if(attempt<2&&r.status===409&&String(data.error).startsWith('正在分析另一份区域请求')){
        // A hover was cancelled immediately before a click. Avoid discarding
        // the click while the previous response is closing, but never retry
        // a stale project revision or silently restart a cancelled request.
        await new Promise(done=>setTimeout(done,100*(attempt+1)));continue;
      }
      throw Error(data.error||'设计区域分析失败');
    }
  }
  function current(at){
    const now=token();
    return now&&now.origin.id===at.origin.id&&now.origin.revision===at.origin.revision&&viewport().current(at.model);
  }
  function currentPose(){
    const [f,u]=vectors();
    return viewport().regionOptions(f,u);
  }
  async function overview(offset){
    if(!details.open||offset==null||!canEdit())return;
    const at=token();if(!at)return;
    teardown();
    const key=storageKey(at.origin.id,at.model.modelSha256);
    if(workspace!==key){workspace=key;staged.clear();excluded.clear();main=null;}
    notes=readNote(workspace);
    const ticket=serial;const c=request=new AbortController();
    stop.disabled=false;force.disabled=true;next.disabled=coverage.disabled=true;
    status.textContent='正在按原面扫描、分析连接与遮挡，可继续手动选面或停止。';
    try{
      const options=currentPose();
      const data=await rpc({offset,options},at,c.signal);
      if(ticket!==serial||!current(at)||!details.open)return;
      const nextCamera=currentPose();
      const page={...data,key,offset};
      const comparison=regionPageComparison(last,page);
      if(offset===0)cache.clear();
      last={...page,at,options,pose:JSON.stringify(options.parts),
        staleView:JSON.stringify(nextCamera.camera)!==JSON.stringify(options.camera),comparison};
      render(last);
    }catch(e){if(ticket===serial&&!c.signal.aborted){status.textContent=e.message;error(e);}}
    finally{if(ticket===serial){request=null;force.disabled=false;stop.disabled=true;next.disabled=last?.nextOffset==null;
      coverage.disabled=![...staged.keys()].some(k=>!excluded.has(k));}}
  }
  function saveNotes(){
    try{const clean=Object.fromEntries(Object.entries(notes).slice(0,192));localStorage.setItem(workspace,JSON.stringify(clean));}
    catch{/* project selection persistence still remains available */}
  }
  function render(data){
    list.replaceChildren();
    status.textContent='已分析 '+data.candidateCount+' 个几何区域；'+
      (!data.complete?'按可见面积优先显示前 '+data.availableCount+' 个。':'轮廓仅用于定位。')+
      (data.staleView?' 当前视角已移动，可重新分析。':'')+
      (data.comparison?' 本页与上一次有 '+data.comparison[0]+'／'+data.comparison[1]+' 个同编号区域。':'');
    const actual=new Set(data.candidates.map(c=>uid(c.id)));
    const locked=Object.entries(notes).filter(([k,v])=>v.locked&&!actual.has(k)).slice(0,12);
    for(const [id,v] of locked){
      const row=el('div','固定区域 '+id+' · '+v.name+'（本页未显示）');
      row.append(button('取消固定',()=>{delete notes[id];saveNotes();render(data);}));
      list.append(row);
    }
    for(const c of data.candidates){
      const id=uid(c.id),v=notes[id]??{},type=c.kind==='plate'?'板面':'连续曲面';
      const suggestion=zh[c.bestView]+type;
      const row=el('div');row.dataset.regionId=id;row.dataset.regionSelected=String(staged.has(id)&&!excluded.has(id));
      row.style.border='1px solid var(--studio-border,#676b73)';row.style.padding='4px';
      const thumb=el('canvas');thumb.width=thumb.height=16;thumb.style.width=thumb.style.height='32px';thumb.style.imageRendering='pixelated';
      thumb.setAttribute('aria-label','区域几何轮廓');
      const ctx=thumb.getContext('2d');ctx.fillStyle='#efd364';
      c.outline.forEach((bits,y)=>{for(let x=0;x<16;x++)if(bits&(1<<x))ctx.fillRect(x,y,1,1);});
      const rename=el('input');rename.value=v.name||suggestion;rename.maxLength=80;rename.style.width='94px';
      rename.setAttribute('aria-label','区域名称 '+id);
      rename.onchange=()=>{notes[id]={...notes[id],name:rename.value.trim()||suggestion};saveNotes();};
      const locate=button('定位',()=>void show([c.id],null,c.bestView));
      row.onpointerenter=()=>{
        hovered=id;clearTimeout(hoverTimer);hoverTimer=setTimeout(()=>void show([c.id],id),220);
      };
      row.onpointerleave=()=>{
        hovered=null;clearTimeout(hoverTimer);hoverTimer=null;
        if(hoverOverlay){hoverOverlay=false;preview(null);}
      };

      const add=button(!staged.has(id)?'加选':excluded.has(id)?'恢复':'减选',()=>{
        if(staged.has(id)&&!excluded.has(id))excluded.add(id);
        else{staged.set(id,c.id);excluded.delete(id);}
        render(data);void show([...staged.values()].filter(p=>!excluded.has(uid(p))));
      });
      const lock=button(v.locked?'解除固定':'固定',()=>{notes[id]={name:rename.value,locked:!v.locked};saveNotes();render(data);});
      const fix=button(main===id?'主面已固定':'固定主面',()=>{
        main=id;if(!staged.has(id))staged.set(id,c.id);excluded.delete(id);
        render(data);void show([...staged.values()].filter(p=>!excluded.has(uid(p))));
      });
      const similar=button('选择相似 ('+c.similar.length+')',()=>choose([c.id,...c.similar]));
      const line=button('选择同列 ('+c.sameLine.length+')',()=>choose([c.id,...c.sameLine]));
      similar.disabled=!c.similar.length;line.disabled=!c.sameLine.length;
      const views=c.views.map(q=>zh[q.view]+' '+(Number.isFinite(q.visibleFractionEstimate)?
        '约 '+Math.round(q.visibleFractionEstimate*100)+'% 投影可见':
        q.qualityKnown?q.visibleSamples+' 栅格（面积太小或无正投影）':'未知')).join('、');
      const blurb=el('span',' #'+id+' · '+c.partCount+' 件 / '+c.targetCount+' 组 · '+c.triangleCount+' 面');
      blurb.title=views;
      const title=el('div'),commands=el('div');
      title.className='cm-region-name';title.append(thumb,rename,locate);
      commands.className='cm-region-actions';commands.append(add,fix,lock,similar,line);
      row.append(title,blurb,commands);
      const detail=el('small','建议 '+c.suggestedModes.map(m=>labels[m]).join('／')+
        ' · 原 UV 密度 '+(Number.isFinite(c.uvDensity)?c.uvDensity.toPrecision(3)+' / 模型单位':'未知')+
        (c.exactSharedFaces?' · 已发现同材质同坐标 '+c.exactSharedFaces+' 面':' · 无确证共享（不代表可独立上色）')+
        ' · 实际像素待核验');
      detail.style.display='block';row.append(detail);list.append(row);
    }
    coverage.disabled=![...staged.keys()].some(k=>!excluded.has(k));
  }
  function choose(ids){
    staged=new Map(ids.map(v=>[uid(v),v]));excluded.clear();render(last);void show(ids);
  }
  async function resolve(ids){
    if(!last||!canEdit()||!ids.length)return null;
    const at=token();if(!at||at.model.modelSha256!==last.modelSha256)return null;
    if(JSON.stringify(currentPose().parts)!==last.pose){
      teardown('模型姿态或可见部件已变化，请重新分析；已保存人工选区不会改变。');return null;
    }
    const key=JSON.stringify(ids);if(cache.has(key))return cache.get(key);
    teardown();
    const c=request=new AbortController(),ticket=serial;
    stop.disabled=false;status.textContent='正在读取完整原始面，未修改选区。';
    try{
      const data=await rpc({selectIds:ids,options:last.options},at,c.signal);
      if(ticket!==serial||!current(at)||!details.open||!canEdit())return null;
      const rows=data.faceIds.map(id=>({id,triangles:full}));
      if(cache.size>=6)cache.delete(cache.keys().next().value);
      cache.set(key,rows);return rows;
    }catch(e){if(ticket===serial&&!c.signal.aborted)status.textContent=e.message;return null;}
    finally{
      if(ticket===serial){request=null;stop.disabled=true;coverage.disabled=![...staged.keys()].some(k=>!excluded.has(k));}
    }
  }
  let remembered=null,loadRequest=null,loading=null;
  function acceptProfile(profile){
    remembered=profile;
    if(!profile)return;
    if(front.value!==profile.front||up.value!==profile.up){
      reset();front.value=profile.front;up.value=profile.up;
    }
  }
  function loadProfile(){
    loadRequest?.abort();remembered=null;
    const task=loadRequest=new AbortController();
    const model=viewport()?.identityToken(),id=project.document?.id;
    if(!model?.modelSha256||!id)return;
    const oldFront=front.value,oldUp=up.value;
    loading=viewSettings(id,model.modelSha256,AbortSignal.any([signal,task.signal])).then(profile=>{
      if(task.signal.aborted||project.document?.id!==id||!viewport()?.current(model))return;
      if(oldFront===front.value&&oldUp===up.value&&profile)acceptProfile(profile);
      else remembered=profile;
    }).catch(e=>{if(!task.signal.aborted&&e.name!=='AbortError')status.textContent=e.message;});
  }
  window.addEventListener('d4-reading',e=>{
    const {id,sha,profile}=e.detail;
    if(id!==project.document?.id||sha!==viewport()?.identityToken()?.modelSha256)return;
    loadRequest?.abort();acceptProfile(profile);
  },{signal});
  async function aim(rows,type){
    const token=viewport()?.identityToken();await loading;
    if(!canEdit()||!token||!viewport()?.current(token))return;
    const frame=remembered?.[type];
    if(!frame)throw Error('先在连续主图里点「记住视角」');
    viewport().locateRegion(rows,eye(frame),neg(frame.down));
  }
  async function readingHints(){
    // Preferences load in the background. Never hold up a new drawing.
    return {frontAxis:front.value,upAxis:up.value,readingProfile:remembered};
  }
  function viewAxes(name){
    if(name==='current')return [null,null];
    const [f,u]=vectors(),right=[f[1]*u[2]-f[2]*u[1],f[2]*u[0]-f[0]*u[2],f[0]*u[1]-f[1]*u[0]];
    const negative=v=>v.map(x=>-x);
    return ({front:[f,u],rear:[negative(f),u],right:[right,u],left:[negative(right),u],
      top:[u,f],bottom:[negative(u),f],oblique:[f.map((x,i)=>x+right[i]+u[i]*0.45),u]})[name]??[null,null];
  }
  async function isolateSelected(){
    const ids=[...staged.values()].filter(p=>!excluded.has(uid(p))),rows=await resolve(ids);
    if(rows?.length){
      try{
        viewport().isolateRegion(rows);preview(rows);
        status.textContent='只显示已选部件；这是视口隔离，不会改变已保存选区或导出。';
      }catch(e){status.textContent=e.message;}
    }
  }
  async function show(ids,requiredHover=null,locateView=null){
    if(!ids.length){teardown('没有待确认的板件。');return;}
    const rows=await resolve(ids);
    if(rows&&(!requiredHover||requiredHover===hovered)){
      if(locateView)viewport().locateRegion(rows,...viewAxes(locateView));
      hoverOverlay=requiredHover!==null;preview(rows);status.textContent='预览 '+rows.length+' 个原三角面；不会更改当前选区。';}
  }
  async function confirm(){
    const ids=[...staged.values()].filter(p=>!excluded.has(uid(p)));
    const rows=await resolve(ids);
    if(rows&&await setCoverage(rows,{main,name:notes[main??uid(ids[0])]?.name})){
      preview(null);status.textContent='已确认 '+rows.length+' 个候选面；现在可点选或用多边形继续加、减。';
    }
  }
  for(const control of [front,up])control.onchange=()=>teardown('朝向已改，请重新分析；当前人工选择保留。');
  details.addEventListener('toggle',()=>{if(!details.open){teardown();viewport()?.isolateRegion(null);}},{signal});
  signal.addEventListener('abort',reset,{once:true});
  return {node:details,options:currentPose,reset,loadProfile,aim,readingHints,hide:()=>{teardown();viewport()?.isolateRegion(null);},cancelPreview:()=>teardown()};
}
