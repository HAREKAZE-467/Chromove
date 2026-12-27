// SPDX-License-Identifier: GPL-3.0-only
// Adapter to the existing image workspace. Geometry and application stay in
// the native transaction paths; this panel never writes the model or its UV.
import {curveChart} from './spatial51-layout.mjs';
import {mountReading} from './d4-reading.mjs';
import {currentLanguage,translate} from './workbench-language.mjs';
import {turnPoint} from './d4-axes.mjs';
import {compositionTools} from './d5-uv-controls.mjs';
import {cornerGraph,clipBand} from './scene-edges.mjs';
import {fitComposition,nearbyProjection,buildMaster,contextPoints,mountLocator} from './d3-master.mjs';
import {guardPanel} from './d3-panel.mjs';
import {mountSurfaceGuideLinksPanel} from './surface-design-guide-links-panel.mjs';
import {mountSurfaceOppositePanel} from './surface-design-opposite-panel.mjs';
import {mountSurfaceLayoutPanel} from './surface-design-layout-panel.mjs';
import {editDocumentSize} from './image-size-dialog.mjs';
import {mountSurfaceDesignMaterial} from './surface-design-material.mjs';
import {documentFrame,editingSide} from './image-document-size.mjs';
import {routeEditor} from './surface-design-route-editor.mjs';
const html=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const button=(label,fn)=>Object.assign(html('button',label),{type:'button',onclick:fn});
const choice=(label,items)=>{
  const select=html('select');select.setAttribute('aria-label',label);
  select.setAttribute('data-no-custom-select','');
  for(const [value,label] of items)select.append(Object.assign(html('option',label),{value}));
  return select;
};
const key=id=>id.join(':');
const modes=[['continuous','按主视角拼接'],['boards','多板连续展开'],['bridge','跨板接边展开'],['stripe','空间色带'],['hull','按表面长度环绕'],['composition','构图自适应'],['orthographic','正交投影（不重叠）'],['fold','沿共边展开'],['curved','局部曲面'],['path','路径条带'],['cylinder','圆柱 / 锥管'],['wrap','轴向环绕'],['lowDistortion','加权低变形']];
const routeModes=new Set(['path','cylinder','wrap','lowDistortion']);
function clipLine(a,b){
  let lo=0,hi=1;
  for(let i=0;i<2;i++){
    const d=b[i]-a[i];
    if(Math.abs(d)<1e-14){if(a[i]<0||a[i]>1)return null;}
    else{const x=-a[i]/d,y=(1-a[i])/d;lo=Math.max(lo,Math.min(x,y));hi=Math.min(hi,Math.max(x,y));}
  }
  return hi-lo<1e-8?null:[lo,hi].map(t=>a.map((v,i)=>Math.max(0,Math.min(1,v+t*(b[i]-v)))));
}
function endpoint(origin,kind){return '/api/projects/'+encodeURIComponent(origin.id)+'/surface-design/'+kind;}
async function call(origin,kind,body,signal){
  const r=await fetch(endpoint(origin,kind),body?{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body),signal}:{signal});
  const data=await r.json();
  if(!r.ok||data.error)throw Error(data.error||'无法读取表面设计稿');
  return data;
}
function groupEdges(faces){
  const graph=new Map();
  for(const face of faces)for(const [a,b] of [[0,1],[1,2],[2,0]]){
    const ids=[face.vertices[a],face.vertices[b]].sort((u,v)=>u-v);
    const k=face.id[0]+':'+ids.join(':');
    if(!graph.has(k))graph.set(k,{ids,uses:[]});
    graph.get(k).uses.push({face,a,b});
  }
  return [...graph.values()].filter(e=>e.uses.length===2);
}
import {widePanel} from './wide-panel.mjs';
export function mountSurfaceDesignEditor({project,uploadWide,view,stage,signal,report,openImage,applyDraft,onPreview,onNewSelection,preview}){
  const dialog=html('dialog'),header=html('header');
  header.append(html('h2','表面设计稿'));header.tabIndex=-1;header.autofocus=true;
  Object.assign(header.style,{display:'flex',alignItems:'center',minHeight:'38px',padding:'8px 12px',boxSizing:'border-box',position:'sticky',top:'0',zIndex:'1',background:'#202020'});
  dialog.className='surface-design-editor paint-form-dialog';
  dialog.style.width='min(780px, 92vw)';
  dialog.setAttribute('aria-label','表面设计稿');
  const pane=html('div');pane.className='paint-form-content';
  const name=Object.assign(html('input'),{placeholder:'稿件名称',maxLength:80});
  name.setAttribute('aria-label','稿件名称');
  let unpaintable=0;
  const mode=choice('展开方式',modes);
  // Keep saved numeric values and handlers while grouping the existing nine solvers.
  for(const [label,keys] of [
    ['主视构图',['continuous','composition','boards','bridge','stripe','orthographic']],
    ['相连表面',['fold','lowDistortion']],
    ['曲面与环绕',['curved','cylinder','wrap','hull']],
    ['路径排列',['path']]
  ]){
    const group=Object.assign(document.createElement('optgroup'),{label});
    for(const key of keys)group.append([...mode.options].find(o=>o.value===key));
    mode.append(group);
  }
  mode.value='continuous';mode.dataset.noCustomSelect='';
  let curveMap=null,boxReturn=false,boxName=''
  const boxOption=new Option('按曲面框展开','surfaceBox')
  function setupBox(map=null,back=false){
    curveMap=map;boxReturn=!!(map&&back)
    if(curveMap){boxOption.textContent=translate('按曲面框展开');mode.prepend(boxOption)}
    else boxOption.remove()
  }
  const adaptive=()=>mode.value==='composition';
  const assisted=()=>mode.value==='continuous'||['boards','bridge','stripe'].includes(mode.value)||adaptive();
  const compose=compositionTools({html,choice,button,controls,refresh:()=>{
    invalidate();void run(calculate);
  }});
  const resolution=choice('画布长边',[['1024','1024 px'],['2048','2048 px'],['4096','4096 px']]);
  const anchor=choice('主面',[]),edgeControls=html('div'),status=html('output');
  status.setAttribute('role','status');
  const legend=html('p','蓝色：可画范围　橙色：相连边　紫色虚线：指定切边　绿色虚线：虚拟对位　空白：没有接收面');
  const canvas=html('canvas');canvas.setAttribute('aria-label','展开轮廓预览');
  const routeUI=routeEditor({changed:()=>invalidate(),announce:message=>controls(message),requestReference:()=>{
    controls('没有可用的参考画布。请先计算正交或沿共边展开，再切回路径方式。');
  }});
  const traceOutput=html('output');traceOutput.setAttribute('aria-label','模型命中的源稿位置');
  traceOutput.hidden=true;
  let sourceTrace=null;
  const distortionPanel=html('details'),distortionSummary=html('summary'),distortionPosition=html('output');
  distortionPanel.setAttribute('aria-label','展开变形检查');
  distortionPosition.setAttribute('aria-live','polite');
  const previousDistortion=button('上一个高变形面',()=>locateDistortion(-1));
  const nextDistortion=button('下一个高变形面',()=>locateDistortion(1));
  const clearDistortion=button('取消定位',()=>locateDistortion(0));
  distortionPanel.append(distortionSummary,previousDistortion,nextDistortion,clearDistortion,distortionPosition);
  let distortionFaces=[],distortionKeys=new Set(),locatedDistortion=-1;
  function updateDistortion(faces=[]){
    distortionFaces=faces;distortionKeys=new Set(faces.map(f=>key(f.id)));locatedDistortion=-1;
  }
  function locateDistortion(direction){
    if(!chart||active||busy||!distortionFaces.length)return;
    const count=distortionFaces.length;
    locatedDistortion=!direction?-1:locatedDistortion<0?(direction>0?0:count-1):(locatedDistortion+direction+count)%count;
    renderDistortionPanel();render();
  }
  function renderDistortionPanel(){
    const count=chart&&!active?distortionFaces.length:0;
    distortionPanel.hidden=!count;
    if(!count)return;
    distortionSummary.textContent='查看容易拉伸的区域 · '+count+' 面';
    previousDistortion.disabled=nextDistortion.disabled=busy;
    clearDistortion.disabled=busy||locatedDistortion<0;
    const face=distortionFaces[locatedDistortion];
    const label=face?' '+(locatedDistortion+1)+' / '+count+' · '+face.target+' · 原面 '+face.id.join('/'):' 尚未定位';
    if(distortionPosition.value!==label)distortionPosition.value=label;
  }
  Object.assign(canvas.style,{display:'block',maxWidth:'100%',height:'auto',marginInline:'auto',border:'1px solid currentColor',
    borderRadius:'6px',boxSizing:'content-box'});
  const bar=html('div');
  Object.assign(bar.style,{display:'flex',flexWrap:'wrap',gap:'8px'});
  const footer=html('footer');footer.className='paint-form-footer';
  Object.assign(footer.style,{display:'flex',flexWrap:'wrap',gap:'8px',justifyContent:'start',height:'auto',minHeight:'40px'});
  const compute=button('更新预览',()=>void run(calculate));
  const cancelCompute=button('取消展开预览',cancelCalculation);cancelCompute.hidden=true;
  const save=button('保存设计稿',()=>void run(saveDraft));
  const shrinkPicks=choice('选择未应用设计稿',[['','选择未应用设计稿…']]);
  const shrinkCommit=button('确认收窄绑定',()=>void run(commitShrink));
  const shrinkHint=html('p','只保留相交的接收面。画布、原稿内容和留存角点保持不变。');
  const fillColor=Object.assign(html('input'),{type:'color',value:'#d69f59'});
  fillColor.setAttribute('aria-label','选区填色颜色');
  const prepareFill=button('创建填色稿',()=>void run(fillDraft));
  prepareFill.title='新增可编辑颜色层；应用前不写原贴图';
  const edit=button('在素材画布编辑',()=>void run(editDraft));
  const bake=button('贴为新图层',()=>void run(publish));
  let placed=false;
  const staleBox=html('section'),staleList=html('ol'),staleText=html('p');
  staleBox.setAttribute('aria-label','旧设计稿绑定核对');
  staleBox.hidden=true;
  staleList.style.maxHeight='110px';staleList.style.overflow='auto';
  const rebindStale=button('按同一游戏 UV 重新绑定',()=>void run(applyEquivalentRebind));
  const locateStale=button('定位已核对的接收面',()=>void run(locateEquivalentFaces));
  const freshStale=button('重新选区并新建稿件',()=>{
    if(!staleMode||!onNewSelection||busy)return;
    dialog.close();onNewSelection();
  });
  const artStale=button('打开保留的素材画布',()=>{
    if(!staleMode||!active?.imageDocumentId||!openImage||busy)return;
    const id=active.imageDocumentId;
    dialog.close();openImage(id);
  });
  staleBox.append(staleText,staleList,locateStale,rebindStale,freshStale,artStale);
  const grow=button('扩展画布',()=>void run(growCanvas));
  grow.title='保留原画稿像素和游戏贴图上的位置，只增加画布空白';
  const layoutTab=button('调整排版',()=>void run(async signal=>{
    if(layoutOpen){leaveLayout();return '已回到设计稿';}
    leaveOpposite();leaveGuideLinks();layoutOpen=true;layoutPanel.visible(true);controls();
    try{return await layoutPanel.load(signal);}
    catch(error){leaveLayout();throw error;}
  }));
  layoutTab.setAttribute('aria-pressed','false');
  let layoutOpen=false,layoutLocated=false;
  const layoutPanel=mountSurfaceLayoutPanel({callOrigin:current,readDraft:()=>active,run,
    editContent:()=>void run(editDraft),showReceivers(rows){view()?.show(rows);layoutLocated=true;},
    closeReceivers(){if(layoutLocated)view()?.clear?.();layoutLocated=false;},
    showArt(draft,blob,signal){
      const visible=view();if(!visible)throw Error('视口未准备，无法试贴');
      preview?.close();
      return visible.showArt(draft,blob,signal);
    },
    clearArt(){view()?.clearArt?.();},
    async commit(candidate,signal){
      const at=current(),draft=active;
      const response=await applyDraft(draft,at,signal,{layoutCommit:candidate});
      const latest=response?.document, fork=response?.forkedDesignId;
      const saved=latest?.paint?.surfaceDesigns?.find(d=>d.id===(fork??draft.id));
      if(!saved||saved.version!==(fork?1:draft.version+1)||
         Boolean(fork)!==Boolean(candidate.saveAsName))throw Error('未收到新排版保存回执，请重开稿件');
      origin={id:latest.id,revision:latest.revision};active=saved;name.value=saved.name;sourceTrace=null;
      if(fork)return '已另存备选稿与可编辑素材，不改原稿或原贴图';
      return candidate.behavior==='preserve'?'保留外观排版已保存，可一次撤销':'重新构图已确认，可一次撤销';
    }});
  function leaveLayout(){layoutOpen=false;layoutPanel.reset();}
  let oppositeOpen=false;
  const oppositeTab=button('复制到另一侧',()=>void run(()=>{
    if(oppositeOpen){leaveOpposite();return '已回到设计稿';}
    leaveLayout();leaveGuideLinks();
    oppositeOpen=true;
    try{return oppositePanel.start();}
    catch(error){leaveOpposite();throw error;}
  }));
  oppositeTab.setAttribute('aria-pressed','false');
  const oppositePanel=mountSurfaceOppositePanel({readDraft:()=>active,readProject:()=>project.document,
    callOrigin:current,run,
    async commit(candidate,signal){
      const at=current(),before=active;
      const answer=await applyDraft(before,at,signal,{oppositeCommit:candidate});
      const latest=answer?.document,fork=latest?.paint?.surfaceDesigns?.find(d=>d.id===answer?.forkedDesignId);
      if(!fork||fork.id===before.id||fork.version!==1||fork.outputs?.length)
        throw Error('未收到独立对侧稿保存回执');
      origin={id:latest.id,revision:latest.revision};active=fork;name.value=fork.name;sourceTrace=null;
      leaveOpposite();
      return '已另存可编辑的对侧稿；原稿和原贴图没有变化。';
    }});
  function leaveOpposite(){oppositeOpen=false;oppositePanel.close();}
  let guideLinksOpen=false;
  const guideLinksTab=button('跨稿对位',()=>void run(async signal=>{
    if(guideLinksOpen){leaveGuideLinks();return '已回到设计稿';}
    leaveLayout();leaveOpposite();guideLinksOpen=true;guideLinksPanel.show();controls();
    try{return await guideLinksPanel.load(signal);}
    catch(error){leaveGuideLinks();throw error;}
  }));
  guideLinksTab.setAttribute('aria-pressed','false');
  const guideLinksPanel=mountSurfaceGuideLinksPanel({callOrigin:current,readDraft:()=>active,run,
    async commit(candidate,signal){
      const at=current(),before=active;
      const answer=await applyDraft(before,at,signal,{guideCommit:candidate});
      const latest=answer?.document,saved=latest?.paint?.surfaceDesigns?.find(d=>d.id===before.id);
      if(!saved||saved.version<before.version||saved.version>before.version+1)
        throw Error('未收到跨稿对位保存回执');
      origin={id:latest.id,revision:latest.revision};active=saved;sourceTrace=null;leaveGuideLinks();
      return candidate.operation==='unlink'?'已解除关联，保留两稿线条。':'共享对位已更新，可一次撤销。';
    }});
  function leaveGuideLinks(){guideLinksOpen=false;guideLinksPanel.close();}
  const teardown=button('移除稿件与回贴',()=>{teardownArmed=true;controls();});
  teardown.title='只移除该稿及它自己的回贴图层；素材画布和其他图层保留，可撤销';
  const teardownCommit=button('确认移除并恢复下层',()=>void run(removeApplied));
  const teardownCancel=button('保留设计稿',()=>{teardownArmed=false;controls();});
  const teardownHint=html('p','移除该稿件及它自己的回贴图层，显示此刻的下层。素材画布、素材库和其他图层不会删除。可一次撤销。');
  const orderedIds=new Set();
  let batchProject;
  const chosen=html('ol'),batchPanel=html('details');
  const choose=choice('添加批量回贴稿件',[]);
  const enqueue=button('加入批量',()=>{
    if(choose.value&&orderedIds.size<8)orderedIds.add(choose.value);
    syncBatch();
  });
  const batch=button('一次回贴所选稿件',()=>void run(publishBatch));
  batchPanel.append(html('summary','批量回贴'),html('p','按从底到顶的顺序加入稿件。同一贴图上，所选稿件移到其他图层上方。'),
    choose,enqueue,chosen,batch);
  function syncBatch(){
    if(batchProject!==project.document?.id){orderedIds.clear();batchProject=project.document?.id;}
    const drafts=(project.document?.paint?.surfaceDesigns??[]).filter(d=>d.imageDocumentId);
    const versioned=new Map(drafts.map(d=>[d.id,d]));
    for(const id of orderedIds)if(!versioned.has(id))orderedIds.delete(id);
    const options=drafts.filter(d=>!orderedIds.has(d.id));
    choose.replaceChildren(...options.map(d=>Object.assign(html('option',d.name),{value:d.id})));
    choose.disabled=enqueue.disabled=busy||!options.length||orderedIds.size>=8;
    batch.disabled=busy||!applyDraft||orderedIds.size<2;
    chosen.replaceChildren(...[...orderedIds].map(id=>{
      const row=html('li',versioned.get(id).name+' ');
      const remove=button('移除',()=>{orderedIds.delete(id);syncBatch();});
      remove.disabled=busy;row.append(remove);return row;
    }));
    batchPanel.hidden=shrinkIntent||drafts.length<2;
  }
  const tryArt=button('在模型上试贴',()=>void run(previewArt));
  const close=button('关闭',requestClose);
  const closePrompt=html('dialog'),closeHeading=html('header'),closeBody=html('div'),closeFooter=html('footer');
  closePrompt.className='paint-form-dialog';closePrompt.setAttribute('aria-label','关闭未应用稿件');
  closeHeading.append(html('h2','关闭未应用稿件'));
  closeBody.className='paint-form-content';
  closeBody.append(html('p','保留草稿不会回贴。放弃仅丢弃本次尚未保存的改动；已保存的画布和原贴图都保留。'));
  closeFooter.className='paint-form-footer';closeFooter.style.height='auto';
  const keepDraft=button('保留草稿',()=>void keepAndClose());
  const discardLocal=button('放弃未保存更改',()=>{closePrompt.close();dialog.close();});
  const returnEdit=button('返回编辑',()=>closePrompt.close());
  closeFooter.append(keepDraft,discardLocal,returnEdit);closePrompt.append(closeHeading,closeBody,closeFooter);stage.append(closePrompt);
  const align=button('加虚拟对位线',()=>{
    drawingLine=!drawingLine;guideStart=null;
    controls(drawingLine?'在稿面点两点添加虚拟对位线，空隙仍然不接收颜色。':undefined);
  });
  const picks=choice('重开设计稿',[['','重开设计稿…']]);picks.className='surface-design-reopen';
  const emptyText='先在视口选择表面，或重开已保存的稿。';
  let calculating=false;
  let autoBase=null;
  let binding=null,origin=null,input=null,chart=null,source=null,active=null,edges=[],settings=new Map(),busy=false,request=null,drawingLine=false,guideStart=null,fillIntent=false,shrinkIntent=false,expandIntent=false,shrinkPlan=null,shrinkDone=false,teardownArmed=false,teardownDone=false,staleMode=false,staleInfo=null,staleShown=false;
  const locator=mountLocator(canvas,signal,{view,project});
  const helpers=html('div'),proofToggle=html('button','方向试读'),regionToggle=html('button','区域定位');
  helpers.className='d4-helpers';helpers.hidden=true;
  helpers.style.cssText='margin:5px 0;color:#96acb9;font-size:12px';
  helpers.append(proofToggle,regionToggle);
  let useProof=false,useRegions=true,canAssist=false;
  function syncHelpers(){
    helpers.hidden=!canAssist;
    proofToggle.textContent=useProof?'收起试读':'方向试读';
    regionToggle.textContent=useRegions?'收起模型':'对照模型';
    for(const [c,on] of [[proofToggle,useProof],[regionToggle,useRegions]]){
      c.type='button';c.style.marginRight='6px';c.disabled=busy;
      c.setAttribute('aria-expanded',String(on));c.style.color=on?'#83e1d7':'';
    }
    reading.sync(canAssist&&useProof,busy,!!active);
  }
  proofToggle.onclick=()=>{useProof=!useProof;syncHelpers();};
  regionToggle.onclick=()=>{useRegions=!useRegions;controls();};
  function resetHelpers(){
    extraTools.open=distortionPanel.open=false;
    useProof=canAssist=false;useRegions=true;locator.reset();helpers.hidden=true;
  }
  const reading=mountReading({project,redraw:adjustReading,observe(frame){
    if(!dialog.open||!contextInput||!master||!active)return;
    contextInput={...contextInput,frame:{...frame,origin:contextInput.frame.origin}};
    cloud=null;locator.clear();render();
  }});
  function adjustReading(op){
    if(!source||!assisted()||busy||drawingLine||!binding)return;
    current();
    const guides=(chart?.edges??[]).filter(e=>e.kind==='virtual');
    if(guides.length&&!['cw','ccw','flip'].includes(op))throw Error('请先保存带对位线的预览，再切换投影');
    if(adaptive()||['boards','bridge','stripe'].includes(mode.value)){
      if(guides.length)throw Error('请先保存带对位线的预览，再切换投影');
      invalidate();void run(calculate);return;
    }
    const message=projectMaster(guides.map(e=>({...e,from:turnPoint(e.from,op),to:turnPoint(e.to,op)})));
    controls(message);
  }
  function projectMaster(guides=[]){
    const frame=reading.frame(input.frame.origin);
    const result=buildMaster({...input,frame},Number(resolution.value));
    chart=result.chart;chart.edges=guides;
    master=true;cloud=null;
    contextInput={...input,frame:reading.viewer(input.frame.origin)};
    const warned=new Set(result.grazing.map(key));
    updateDistortion(chart.faces.filter(f=>warned.has(key(f.id))));
    routeUI.bind(chart);
    return '';
  }
  const guard=guardPanel({run,call,current,applyDraft,active:()=>active,accept:(doc,next)=>{
    active=next;origin={id:doc.id,revision:doc.revision};
  }});
  let cloud=null,contextInput=null,master=false;
  const compareModel=()=>useRegions&&!drawingLine&&!compose.picking()&&!!contextInput;
  const tiltButton=button('',()=>{
    if(busy||!source||chart||!input)return;
    const frame=nearbyProjection(input.faces,reading.frame(input.frame.origin));
    if(!frame){tiltButton.hidden=true;return;}
    reading.setTilt(frame,tiltButton.textContent);
    mode.value='continuous';mode.onchange();void run(calculate);
  });
  tiltButton.translate=false;
  tiltButton.dataset.tilt='true';
  tiltButton.hidden=true;
  const masterButton=button('改用主视角拼接 · 4K',()=>{
    if(busy||!source)return;
    mode.value='continuous';resolution.value='4096';mode.onchange();void run(calculate);
  });
  const syncPicks=()=>{
    const selected=picks.value;
    picks.replaceChildren(Object.assign(html('option','重开设计稿…'),{value:''}));
    for(const item of project.document?.paint?.surfaceDesigns??[]){
      picks.append(Object.assign(html('option',item.name+' · v'+item.version),{value:item.id}));
    }
    if([...picks.options].some(o=>o.value===selected))picks.value=selected;
    picks.disabled=picks.options.length<2;
  };
  function current(){
    const now=project.origin();
    if(!now||!origin||now.id!==origin.id||now.revision!==origin.revision)throw Error('工程已变化，请重新打开设计稿');
    return now;
  }
  const material=mountSurfaceDesignMaterial({getContext:()=>{
    const now=project.origin();
    if(!active||!origin||!now||staleMode||shrinkIntent||teardownArmed||teardownDone||
       now.id!==origin.id||now.revision!==origin.revision)return null;
    return {doc:project.document,draft:active,origin:now};
  },report});
  function render(){
    const data=active??routeUI.capturePreview()??chart;
    const w=data?.width??420,h=data?.height??210,scale=Math.min((compareModel()?475:760)/w,330/h,1);
    canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
    canvas.style.width=canvas.width+'px';
    const ctx=canvas.getContext('2d'),cw=canvas.width,ch=canvas.height;
    ctx.fillStyle='#121a23';ctx.fillRect(0,0,cw,ch);
    if(!data){locator.clear();return;}
    function polygon(points){
      ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x*cw,y*ch):ctx.moveTo(x*cw,y*ch));ctx.closePath();
    }
    function facePatch(face,tri){
      polygon(tri.map(weights=>[0,1].map(axis=>weights.reduce((sum,value,i)=>sum+value*face.designUv[i][axis],0))));
    }
    const warnings=chart&&!active?distortionKeys:null;
    const accents=new Set(warnings);
    ctx.lineWidth=1;
    for(const face of data.faces){
      const warning=warnings?.has(key(face.id));
      const pin=adaptive()&&!active&&compose.locked(face);
      if(pin)accents.add(key(face.id));
      ctx.fillStyle=pin?'#ddb569':warning?'#cb664e':'#326782';
      ctx.strokeStyle=warning?'#ff967e':'#73d7ff';
      if(master&&!warning)ctx.strokeStyle=ctx.fillStyle;
      for(const tri of face.coverage){facePatch(face,tri);ctx.fill();ctx.stroke();}
    }
    for(const line of data.edges??[]){
      ctx.setLineDash(line.kind==='fold'?[]:[5,4]);ctx.strokeStyle=line.kind==='fold'?'#ffb55d':line.kind==='virtual'?'#82e1a1':'#cfb0ff';
      ctx.beginPath();ctx.moveTo(line.from[0]*cw,line.from[1]*ch);ctx.lineTo(line.to[0]*cw,line.to[1]*ch);ctx.stroke();
    }
    ctx.setLineDash([]);
    if(sourceTrace&&active&&!staleMode){
      const [x,y]=sourceTrace.uv.map((v,i)=>v*[cw,ch][i]);
      ctx.strokeStyle='#ffd480';ctx.lineWidth=1.8;ctx.beginPath();
      ctx.arc(x,y,5,0,2*Math.PI);ctx.moveTo(x-9,y);ctx.lineTo(x+9,y);ctx.moveTo(x,y-9);ctx.lineTo(x,y+9);ctx.stroke();
    }
    const focused=warnings&&distortionFaces[locatedDistortion];
    if(focused){
      ctx.lineWidth=2;ctx.setLineDash([4,3]);ctx.strokeStyle='#fff1dc';
      for(const tri of focused.coverage){facePatch(focused,tri);ctx.stroke();}
    }
    routeUI.overlay(ctx,data);
    if(contextInput&&!drawingLine&&!canvas.hidden&&!staleMode&&!teardownArmed&&!teardownDone){
      if(compareModel()){
        try{
          cloud??=contextPoints(view()?.identityToken()?.root,contextInput.frame);
          locator.update(data,contextInput,cloud,accents);
        }catch(e){
          locator.clear();regionToggle.title='区域定位暂不可用';console.warn('区域定位',e);
        }
      }else locator.clear();
      if(master)reading.update(data,contextInput);
    }else locator.clear();
  }
  function controls(message){
    syncBatch();
    compute.disabled=busy||!source;save.disabled=busy||(!active&&!chart);
    edit.disabled=busy||!openImage||(!active&&!chart)||(fillIntent&&!active?.imageDocumentId);
    fillColor.hidden=prepareFill.hidden=!fillIntent;
    fillColor.disabled=prepareFill.disabled=busy||!!active?.imageDocumentId||(!chart&&!active);
    bake.disabled=busy||!applyDraft||!active?.imageDocumentId;
    grow.disabled=busy||!applyDraft||!active?.imageDocumentId||(active.width===4096&&active.height===4096);
    tryArt.disabled=busy||!active?.imageDocumentId;
    align.disabled=busy||!chart;align.setAttribute('aria-pressed',String(drawingLine));
    name.disabled=busy;mode.disabled=busy||!source;
    resolution.disabled=busy||!source;anchor.hidden=['surfaceBox','orthographic','continuous','composition','boards','bridge','stripe','hull'].includes(mode.value);anchor.disabled=busy||!source;
    edgeControls.hidden=!['fold','path','lowDistortion'].includes(mode.value)||!source;
    routeUI.busy(busy);
    routeUI.panel.hidden=(!routeModes.has(mode.value)&&mode.value!=='hull')||!source||staleMode||shrinkIntent||teardownArmed||teardownDone;
    for(const control of edgeControls.querySelectorAll('select'))control.disabled=busy;
    shrinkPicks.hidden=shrinkCommit.hidden=shrinkHint.hidden=!shrinkIntent;
    shrinkPicks.disabled=busy||shrinkDone||shrinkPicks.options.length<2;
    shrinkCommit.disabled=busy||!shrinkPlan||shrinkDone;
    if(shrinkIntent){
      const target=project.document?.paint?.surfaceDesigns?.find(d=>d.id===shrinkPicks.value);
      const applied=!!target?.outputs?.length;
      shrinkCommit.textContent=expandIntent?(shrinkPlan?.canvasGrowth?'扩画并绑定（不回贴）':applied?'扩充并同步回贴':'确认扩充绑定'):
        (applied?'修改绑定并同步回贴':'确认收窄绑定');
      shrinkHint.textContent=expandIntent?
        '先保存新增选区。正交加入可用空白；折面及局部曲面要用真实共边增量展开，旧稿不动。预览超界时可先扩展空白画布。':applied?
        '确认后一次更新绑定与原贴图，被移出的旧颜色会清除，可一次撤销。画布和稿面内容保持不变。':
        '只保留两者相交的接收面，画布与稿面内容保持不变。原贴图不受影响。已回贴稿只能使用当前已保存的精确选区。';
    }
    for(const control of [name,mode,resolution,compute,align,save,edit,bake,grow,tryArt])
      control.hidden=shrinkIntent||teardownArmed||teardownDone;
    teardown.hidden=shrinkIntent||teardownArmed||!applyDraft||!active?.outputs?.length;
    teardownCommit.hidden=teardownCancel.hidden=teardownHint.hidden=!teardownArmed;
    teardown.disabled=teardownCommit.disabled=teardownCancel.disabled=busy;
    if(teardownArmed||teardownDone){anchor.hidden=true;edgeControls.hidden=true;batchPanel.hidden=true;}
    if(shrinkIntent){anchor.hidden=true;edgeControls.hidden=true;}
    staleBox.hidden=!staleMode;
    if(staleMode){
      for(const control of [name,mode,resolution,compute,align,save,edit,bake,grow,tryArt,teardown,anchor,edgeControls,batchPanel])
        control.hidden=true;
      const message=staleInfo?.canRebind?
        '原游戏 UV 与 '+staleInfo.faceCount+' 个旧接收面、角点全部相同。可以重新登记绑定，不会重新烘焙或移除已回贴内容。':
        staleInfo?'无法验证完整对应。保留旧稿和素材，不尝试用旧面号找新面。可另选新的表面创建稿件。':
        '原模型已变化。先核对旧接收面的真实身份和角点，不写入游戏贴图。';
      staleText.textContent=active.name+' · '+message;
      staleList.replaceChildren(...(staleInfo?.faces??[]).map(({id,target,status})=>html('li',
        target+' · '+id.join('/')+' · '+(status==='same'?'可核对':'未确认'))));
      if(staleInfo?.moreFaces)staleList.append(html('li','其余 '+staleInfo.moreFaces+' 个接收面未逐条列出'));
      rebindStale.disabled=locateStale.disabled=busy||!staleInfo?.canRebind;
      freshStale.disabled=busy||!onNewSelection;
      artStale.disabled=busy||!active?.imageDocumentId||!openImage;
    }
    layoutTab.hidden=shrinkIntent||teardownArmed||teardownDone||staleMode||oppositeOpen||guideLinksOpen;
    oppositeTab.hidden=shrinkIntent||teardownArmed||teardownDone||staleMode||layoutOpen||guideLinksOpen;
    oppositeTab.disabled=busy||!active?.imageDocumentId||!applyDraft;
    oppositeTab.textContent=oppositeOpen?'退出对侧复制':'复制到另一侧';
    oppositeTab.setAttribute('aria-pressed',String(oppositeOpen));
    guideLinksTab.hidden=shrinkIntent||teardownArmed||teardownDone||staleMode||layoutOpen||oppositeOpen;
    guideLinksTab.disabled=busy||!active||!applyDraft;
    guideLinksTab.textContent=guideLinksOpen?'退出跨稿对位':'跨稿对位';
    guideLinksTab.setAttribute('aria-pressed',String(guideLinksOpen));
    layoutTab.disabled=busy||!active?.imageDocumentId||!applyDraft;
    layoutTab.textContent=layoutOpen?'退出调整排版':'调整排版';
    layoutTab.setAttribute('aria-pressed',String(layoutOpen));
    canvas.hidden=legend.hidden=layoutOpen||oppositeOpen||guideLinksOpen;
    traceOutput.hidden=!sourceTrace||!active||staleMode||layoutOpen||oppositeOpen||guideLinksOpen;
    if(!traceOutput.hidden){
      const [x,y]=sourceTrace.uv.map((u,i)=>Math.min([active.width,active.height][i]-1,
        Math.floor(u*[active.width,active.height][i])));
      traceOutput.textContent='源稿定位：'+x+', '+y+' px · '+sourceTrace.target+
        (sourceTrace.layerName?' · 输出层 '+sourceTrace.layerName+(sourceTrace.locked?'（锁定）':''):' · 尚无输出层');
    }
    if(layoutOpen||oppositeOpen||guideLinksOpen)for(const c of [name,mode,resolution,compute,align,save,edit,bake,grow,tryArt,teardown,batchPanel,anchor,edgeControls])
      c.hidden=true;
    layoutPanel.busy(busy);oppositePanel.busy(busy);guideLinksPanel.busy(busy);
    masterButton.hidden=mode.value==='continuous'||!!chart||!source||shrinkIntent||staleMode||layoutOpen||oppositeOpen||guideLinksOpen||teardownArmed||teardownDone;
    masterButton.disabled=busy;
    tiltButton.hidden=busy||!!chart||!source||!assisted()||shrinkIntent||staleMode||
      !/与视线平行的面|侧立面无法安全展开|edge-on|parallel to the view|視線.*平行/i.test(message||'');
    if(!tiltButton.hidden){
      masterButton.hidden=true;
      tiltButton.textContent=({en:'Adjust projection ≤ 2° · Stitch',ja:'投影を微調整して合成（2°以内）'})[currentLanguage()]||'微调投影并拼接（≤ 2°）';
    }
    const auxiliary=canvas.hidden||shrinkIntent||staleMode||teardownArmed||teardownDone;
    canAssist=!auxiliary&&!drawingLine&&!staleMode&&!teardownArmed&&!teardownDone&&((!!source&&assisted())||!!active&&master&&!!contextInput);
    compose.sync(!auxiliary&&!!source&&adaptive()&&!drawingLine,busy,!!chart);
    syncHelpers();
    guard.sync(!auxiliary&&!!active?.imageDocumentId,busy);
    if(auxiliary)locator.clear();
    legend.textContent=master?(useRegions?'各色代表连通区域，重叠处共用主图。小件底色独立处理。':'蓝色为可画范围。小件底色独立处理。'):'蓝色：可画范围　橙色：相连边　紫色虚线：指定切边　绿色虚线：虚拟对位　空白：没有接收面';
    cancelCompute.hidden=!calculating;
    status.value=message??(calculating?'正在核对和计算展开…':staleMode?'旧稿模式 · 不能应用到原贴图':teardownDone?'稿件与它自己的回贴已移除，素材画布仍在，可一次撤销':
      teardownArmed&&!busy?'请确认；现在还未修改工程':shrinkIntent&&!busy?
      (expandIntent?(shrinkDone?'扩充绑定已保存，画布、图层和已有坐标保持不变':
        shrinkPicks.options.length<2?'请先保存当前新增选区，并确保存在基准匹配的设计稿':
        shrinkPlan?'将新增 '+shrinkPlan.addedPieces+' 个覆盖片'+(shrinkPlan.canvasGrowth?'，画幅扩大至 '+shrinkPlan.canvasGrowth.width+' × '+shrinkPlan.canvasGrowth.height:'')+'，确认前不修改工程':'请选择一张设计稿'):
       shrinkDone?'绑定已收窄，原画布、图层及留存映射未变化':
       shrinkPicks.options.length<2?'当前模型没有可安全收窄的设计稿；已回贴稿需要先保存当前选区':
       shrinkPlan?'交集已就绪；确认前不修改设计稿或原贴图':'请选择一个设计稿'):(busy?'正在处理…':active?
      '设计稿已保存':chart?
      '展开就绪 · '+chart.width+' × '+chart.height+' · 预览不改变游戏 UV':emptyText));
    material.show(active&&!staleMode&&origin?{doc:project.document,draft:active,origin}:null,
      !busy&&!layoutOpen&&!oppositeOpen&&!guideLinksOpen&&!shrinkIntent&&!teardownArmed&&!teardownDone);
    renderDistortionPanel();if(layoutOpen||oppositeOpen||guideLinksOpen)distortionPanel.hidden=true;else render();
    syncDraftUI(auxiliary);
  }
  function cancelCalculation(){
    if(!calculating||!request)return;
    request.abort();request=null;calculating=false;busy=false;
    if(dialog.open)controls('已取消展开预览，原稿和原贴图未改；可重新计算或按同一基准分稿');
  }
  async function run(fn){
    if(busy||!dialog.open)return;
    request=new AbortController();
    const work=request;busy=true;calculating=fn===calculate;controls();
    let message;
    try{message=await fn(work.signal);}
    catch(e){if(!work.signal.aborted){message=e.message;report(e);}}
    finally{if(request===work){busy=false;calculating=false;request=null;if(dialog.open)controls(message);}}
  }
  const bandPanel=html('div'),bandInputs={};
  const bandRow=html('div');bandPanel.append(bandRow);
  Object.assign(bandRow.style,{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:'12px'});
  function bandField(k,text,min,max,value){
    const label=html('label',text),ctrl=html('input');
    Object.assign(ctrl,{type:'number',min,max,value,defaultValue:value,step:'any'});
    ctrl.setAttribute('aria-label',text);ctrl.style.width='66px';ctrl.style.margin='0 12px 0 6px';
    ctrl.oninput=invalidate;label.append(ctrl);bandRow.append(label);bandInputs[k]=ctrl;
  }
  bandField('angle','倾角 °',-180,180,25);
  bandField('center','中心 %',0,100,50);
  bandField('width','带宽 %',1,100,20);
  function invalidate(){
    if(source&&!busy){drawingLine=false;guideStart=null;chart=null;updateDistortion();controls('设置已更改，点击「更新预览」查看结果。');}
  }
  mode.onchange=()=>{master=false;routeUI.mode((assisted()||mode.value==='surfaceBox')?'orthographic':mode.value==='hull'?'wrap':mode.value,mode.value==='hull');bindEditors();invalidate();};
  resolution.onchange=anchor.onchange=invalidate;
  let invalidHintEdges=[],pendingAnchor='';
  const graphCache=new WeakMap();
  function joinedInput(data){
    if(!graphCache.has(data)){
      const joined={...data,faces:cornerGraph(data.faces)};
      graphCache.set(data,joined);graphCache.set(joined,joined);
    }
    return graphCache.get(data);
  }
  function bindEditors(){
    if(source&&input&&['fold','curved'].includes(mode.value)){
      const joined=joinedInput(input);
      if(joined!==input){input=joined;edges=groupEdges(input.faces)}
    }
    const previous=anchor.value||pendingAnchor;
    anchor.replaceChildren();edgeControls.replaceChildren();
    if(!source||['surfaceBox','continuous','orthographic','composition','boards','bridge','stripe','hull'].includes(mode.value)){pendingAnchor=previous;return;}
    for(const f of input?.faces??[])
      anchor.append(Object.assign(html('option',f.target+' · '+key(f.id)),{value:key(f.id)}));
    if(previous&&[...anchor.options].some(o=>o.value===previous))anchor.value=previous;
    if(!['fold','path','lowDistortion'].includes(mode.value))return;
    for(const e of edges){
      const [{face,a,b}]=e.uses,k=face.id[0]+':'+e.ids.join(':');
      const row=html('label',face.target+' · 边 '+a+'–'+b+' · '+key(face.id)+' ');
      const control=choice('连接方式 '+k,[['','自动'],['keep','保留连接'],['cut','切开']]);
      control.value=settings.get(k)??'';
      control.onchange=()=>{settings.set(k,control.value);invalidate();};
      row.style.display='block';row.append(control);edgeControls.append(row);
    }
    edgeControls.style.maxHeight='95px';edgeControls.style.overflow='auto';
  }

  function fitAsync(data,signal){
    return new Promise((resolve,reject)=>{
      signal.throwIfAborted();
      const worker=new Worker(new URL('./d6-layout-worker.mjs',import.meta.url),{type:'module'});
      const finish=(fn,value)=>{worker.terminate();signal.removeEventListener('abort',stop);fn(value)};
      const stop=()=>finish(reject,signal.reason);
      signal.addEventListener('abort',stop,{once:true});
      worker.onmessage=({data})=>data.error?finish(reject,Error(data.error)):finish(resolve,data);
      worker.onerror=e=>finish(reject,Error(e.message||'布局计算失败'));
      try{worker.postMessage(data)}catch(e){finish(reject,e)}
    });
  }
  async function fitD6(kind,frame,signal,extras={}){
    const result=await fitAsync({faces:input.faces.map(({positions,id})=>({positions,id})),frame,...extras,kind},signal);
    signal.throwIfAborted();current();
    const candidate=fitComposition({faces:input.faces,frame},Number(resolution.value),result.points);
    const warnings=result.warned.map(i=>candidate.faces[i]);
    if(mode.value==='stripe'){
      const clipped=clipBand(input.faces,frame,Object.fromEntries(Object.entries(bandInputs).map(([k,e])=>[k,e.valueAsNumber])));
      const cover=new Map(clipped.map(f=>[key(f.id),f.coverage]));
      candidate.faces=candidate.faces.filter(f=>cover.has(key(f.id))).map(f=>({...f,coverage:cover.get(key(f.id))}));
    }
    if(!candidate.faces.every(f=>f.designUv.every(p=>p.every(Number.isFinite))))throw Error('展开坐标无效');
    chart=candidate;master=true;cloud=null;
    contextInput={...input,frame:reading.viewer(input.frame.origin)};
    updateDistortion(mode.value==='stripe'?[]:warnings);routeUI.bind(chart);
    if(mode.value==='stripe')return translate('空间色带')+' · '+chart.faces.length+' / '+input.faces.length;
    if(kind==='bridge')return translate('跨板接边展开')+' · '+result.main+' / '+input.faces.length+' · '+translate('另排')+' '+result.separate;
    return chart.width+' × '+chart.height+' · '+(kind==='panels'?'主板 '+result.main+' 面，另排 '+result.separate+' 面':'按表面长度环绕 · '+chart.faces.length+' 面'+(result.pairs?' · '+result.pairs+' 处重叠，请检查':''));
  }
  async function calculate(signal){
    const initial=current(),layout=mode.value==='hull'?'wrap':mode.value,seed=anchor.value.split(':').map(Number);
    const signature=await call(initial,'binding',null,signal);
    if(signature.revision!==initial.revision||signature.modelSha256!==source.modelSha256)
      throw Error('模型绑定已变化');
    binding=signature;
    if(layout==='surfaceBox'){
      const result=curveChart(input,curveMap,Number(resolution.value))
      if(!result){
        mode.value='composition';mode.onchange()
        const hint=await calculate(signal)
        return translate('曲面坐标不可用，已改用构图自适应')+' · '+hint
      }
      chart=result.chart;master=true;cloud=null
      contextInput={...input,frame:input.frame}
      updateDistortion(result.warnings);routeUI.bind(chart)
      return translate('按曲面框展开')+' · '+chart.width+' × '+chart.height+' · '+chart.faces.length+' '+translate('面')
    }
    if(mode.value==='hull'){const options=routeUI.options(true);routeUI.release();return fitD6('hull',input.frame,signal,options)}
    if(layout==='bridge')return fitD6('bridge',reading.frame(input.frame.origin),signal);
    if(layout==='boards'||layout==='stripe')return fitD6('panels',reading.frame(input.frame.origin),signal);
    if(layout==='composition'){
      const frame=reading.frame(input.frame.origin),side=Number(resolution.value);
      const result=await compose.project(input.faces,frame,signal);
      signal.throwIfAborted();current();
      chart=fitComposition({faces:input.faces,frame},side,result.points);
      master=true;cloud=null;
      contextInput={...input,frame:reading.viewer(input.frame.origin)};
      const warned=new Set(result.warnings);
      updateDistortion(chart.faces.filter(f=>warned.has(key(f.id))));
      routeUI.bind(chart);
      return '构图自适应 '+chart.width+' × '+chart.height+' · '+chart.faces.length+' 面 · 重叠处共用画面';
    }
    if(layout==='continuous'){
      return projectMaster();
    }
    master=false;
    const routed=routeModes.has(layout);
    const opts={op:routed?'route':layout,faces:input.faces,frame:input.frame};
    if(routed){
      opts.route=routeUI.options();
      routeUI.release();
      opts.coverage=input.faces.map(({id,coverage})=>({id,triangles:coverage}));
    }
    if(layout!=='orthographic')opts.seed=seed;
    if(['fold','path','lowDistortion'].includes(layout)){
      if(invalidHintEdges.length)throw Error('已有边约束没有对应所选范围中的真实共边：'+invalidHintEdges.join('、')+'。请回到表面选区调整，或清除点边约束。');
      opts.cutEdges=[];opts.keepEdges=[];
      for(const e of edges){
        const k=e.uses[0].face.id[0]+':'+e.ids.join(':'),placement=settings.get(k);
        if(placement==='cut')opts.cutEdges.push(e.ids);
        if(placement==='keep')opts.keepEdges.push(e.ids);
      }
    }
    signal.throwIfAborted();
    controls('已核对原模型；正在计算画布几何…');
    const result=await call(initial,'geometry',{revision:initial.revision,operation:opts},signal);
    current();if(signal.aborted)return;
    const d=result.diagnostics;
    if(d?.overlap?.length||d?.degenerate?.length||d?.flipped?.length){
      const ids=[...(d.degenerate??[]),...(d.flipped??[]),...(d.overlap??[]).flat()].slice(0,6).map(key);
      if(layout==='orthographic'&&d.overlap?.length&&!d.degenerate?.length)
        return '选区上下层有重叠。点击「改用主视角拼接 · 4K」让它们共用同一幅画。';
      throw Error('展开存在退化、翻面或重叠，请改变视角、切边或分稿：'+ids.join('、'));
    }
    const [[lx,ly],[hx,hy]]=result.bounds,long=Number(resolution.value);
    const scale=(long-4)/Math.max(hx-lx,hy-ly);
    if(!Number.isFinite(scale)||scale<=0)throw Error('展开尺寸无效');
    const width=Math.min(long,Math.max(4,Math.ceil((hx-lx)*scale)+4)),height=Math.min(long,Math.max(4,Math.ceil((hy-ly)*scale)+4));
    const toUV=([x,y])=>[((x-lx)*scale+2)/width,((y-ly)*scale+2)/height];
    const selected=new Map(input.faces.map(face=>[key(face.id),face]));
    const mapped=result.faces.map(face=>{
      const s=selected.get(key(face.id));
      if(!s)throw Error('展开返回了不在选区中的三角面');
      return {id:s.id,coverage:s.coverage,gameUv:s.gameUv,designUv:face.design.map(toUV),target:s.target};
    });
    if(mapped.length!==input.faces.length)throw Error('展开丢失面，未保存设计稿');
    const mappedByFace=new Map(mapped.map(f=>[key(f.id),f]));
    const references=[];
    if(['fold','path','lowDistortion'].includes(layout))for(const e of edges){
      const [{face,a,b}]=e.uses,k=face.id[0]+':'+e.ids.join(':'),f=mappedByFace.get(key(face.id));
      const kind=settings.get(k)==='cut'?'cut':'fold';
      references.push({kind,from:f.designUv[a],to:f.designUv[b]});
    }
    for(const [kind,lines] of [['cut',result.seams],['virtual',result.guides]])
      for(const line of lines??[]){
        const [a,b]=line.map(toUV);
        const clipped=clipLine(a,b);
        if(clipped)references.push({kind,from:clipped[0],to:clipped[1]});
      }
    chart={width,height,mode:layout,frame:input.frame,faces:mapped,edges:references};
    contextInput=input;cloud=null;
    if(!routed)routeUI.bind(chart);
    const warned=new Set((d?.highDistortion??[]).map(key));
    updateDistortion(mapped.filter(face=>warned.has(key(face.id))));
    const description=result.routeReport?.subtype==='conicalSector'?'锥管：扇形展开':result.routeReport?.subtype==='ring'?'环绕：在参考姿态展开':result.routeReport?.subtype==='mitredSurfacePath'?'路径：带宽线为导引，空白不会写入原贴图':result.routeReport?.subtype==='cylinder'?'圆柱：按实际长度展开':result.routeReport?.subtype==='weightedLowDistortion'?'加权低变形：'+(result.routeReport.objective==='angle'?'保角':'保长度')+' · 最大长度偏差 '+(result.routeReport.maxAbsoluteRelativeEdgeError*100).toFixed(1)+'%':'';
    return distortionFaces.length?(description?description+' · ':'')+'部分区域投影变形较大。请查看橙红色标记，或换展开方式重新计算。':description||undefined;
  }
  async function saveDraft(){
    const initial=current();
    const title=name.value.trim()||active?.name||translate('未命名设计稿');name.value=title;
    if(active&&active.name===title)return;
    if(!active&&!chart)throw Error('请先计算展开');
    const draft=active?{...active,name:title,version:active.version+1}:{
      ...chart,id:crypto.randomUUID(),name:title,version:1,modelSha256:binding.modelSha256,uvSha256:binding.uvSha256,
      ...(mode.value!=='stripe'&&source.id&&project.document.paint.surfaceSelections?.some(s=>s.id===source.id)?{selectionId:source.id}:{})
    };
    const result=await project.commands([{op:'saveSurfaceDesign',baseVersion:active?.version??0,draft,...(!active&&autoBase?{autoBase}:{})}],initial);
    origin={id:result.id,revision:result.revision};
    active=result.paint.surfaceDesigns.find(d=>d.id===draft.id);
    if(!active)throw Error('未收到设计稿保存回执');
    source=null;chart=null;syncPicks();picks.value=active.id;
  }
  async function linkArtwork(fill=null){
    if(!active)throw Error('请先保存设计稿');
    if(active.imageDocumentId){
      if(fill)throw Error('稿件已有素材画布，请在素材画布编辑填色图层');
      return;
    }
    const documentId=crypto.randomUUID(),layerId=crypto.randomUUID();
    const patch={name:active.name,colorSpace:'srgb',width:active.width,height:active.height};
    let layer={op:'image',action:'addLayer',documentId,layerId,kind:'pixel',patch:{name:'涂装内容'}};
    if(fill){
      const [x,y,width,height]=documentFrame(patch);
      layer={...layer,kind:'shape',patch:{
        name:'选区填色',x:(x+width/2)/editingSide,y:(y+height/2)/editingSide,scale:Math.max(width,height)/editingSide,
        shape:{kind:'rectangle',width,height,fill,stroke:null,strokeWidth:0,cornerRadius:0}
      }};
    }
    const result=await project.commands([{op:'image',action:'create',documentId,patch},layer],current());
    origin={id:result.id,revision:result.revision};
    const linked={...active,version:active.version+1,imageDocumentId:documentId};
    const saved=await project.commands([{op:'saveSurfaceDesign',baseVersion:active.version,draft:linked}],current());
    origin={id:saved.id,revision:saved.revision};active=saved.paint.surfaceDesigns.find(d=>d.id===linked.id);
    if(!active?.imageDocumentId)throw Error('未收到素材画布绑定回执');
  }
  async function fillDraft(){
    if(!fillIntent&&mode.value!=='stripe')throw Error('请从表面选区进入填色');
    const ink=fillColor.value;
    if(!/^#[0-9a-f]{6}$/i.test(ink))throw Error('请选择有效填色颜色');
    await saveDraft();
    await linkArtwork(ink);
    return '已创建填色稿。可先在模型上试贴。';
  }
  async function editDraft(){
    if(!openImage)throw Error('当前工作区不支持打开素材画布');
    await saveDraft();
    await linkArtwork();
    // Close before asking the workspace to switch.
    dialog.close();busy=false;openImage(active.imageDocumentId);
  }
  function askPrivateCanvas(signal){
    return new Promise(resolve=>{
      const confirm=html('dialog'),header=html('header'),body=html('div'),footer=html('footer');
      confirm.className='paint-form-dialog';confirm.setAttribute('aria-label','先复制共享画布');
      header.append(html('h2','先复制共享画布'));
      body.className='paint-form-content';
      body.append(html('p','另一个稿件或图层正在使用原画布。创建本稿的独立副本后再扩展；原画布及它的其他使用者不变。'));
      footer.className='paint-form-footer';
      footer.append(button('返回，不修改',()=>confirm.close()),button('复制并扩展',()=>confirm.close('copy')));
      confirm.append(header,body,footer);stage.append(confirm);
      const abort=()=>confirm.close();
      signal.addEventListener('abort',abort,{once:true});
      confirm.onclose=()=>{
        signal.removeEventListener('abort',abort);
        const accepted=confirm.returnValue==='copy'&&!signal.aborted;confirm.remove();resolve(accepted);
      };
      confirm.showModal();footer.firstChild.focus();
    });
  }
  function clearStaleTrace(){
    if(staleShown)view()?.clear?.();
    staleShown=false;
  }
  async function checkEquivalentFaces(signal){
    const at=current();
    if(!staleMode||!active)throw Error('请打开登记已变的旧稿');
    const preview=await call(at,'stale-report',{revision:at.revision,designId:active.id,baseVersion:active.version},signal);
    current();signal.throwIfAborted();
    if(preview.saved!==false||preview.revision!==at.revision||preview.designId!==active.id)
      throw Error('未获得当前修订的旧稿核对');
    staleInfo=preview;
    return preview.canRebind?'原 UV 与全部已有接收面已核对，仅等待明确确认':'旧绑定已保留，可重新选择当前模型表面';
  }
  async function locateEquivalentFaces(){
    if(!staleMode||!staleInfo?.canRebind||view()?.identityToken()?.modelSha256!==staleInfo.modelSha256)
      throw Error('当前模型不能显示旧范围');
    current();view().show(active.faces.map(({id,coverage},i)=>({id:staleInfo.recoveredIds?.[i]??id,triangles:coverage})));
    staleShown=true;
    return '轮廓仅定位已核对接收面，不是应用结果';
  }
  async function applyEquivalentRebind(signal){
    const at=current(),old=active;
    if(!staleMode||!staleInfo?.canRebind||!applyDraft)throw Error('旧范围没有全部核对，不能重新绑定');
    const response=await applyDraft(old,at,signal,{equivalentRebind:true});
    const doc=response?.document, saved=doc?.paint?.surfaceDesigns?.find(d=>d.id===old.id);
    if(!saved||saved.version!==old.version+1||saved.modelSha256!==staleInfo.modelSha256)
      throw Error('未收到已核对绑定的保存回执');
    clearStaleTrace();origin={id:doc.id,revision:doc.revision};active=saved;staleMode=false;staleInfo=null;
    return '新版绑定已保存。原画布、输出和游戏贴图不变，可一次撤销';
  }
  async function growCanvas(signal){
    if(!active?.imageDocumentId||!applyDraft)throw Error('请先创建并保存素材画布');
    const at=current(),draft=active,image=project.document.paint.imageDocuments?.[draft.imageDocumentId];
    if(!image||image.width!==draft.width||image.height!==draft.height)
      throw Error('原稿画布尺寸与绑定不符，请重新打开');
    const patch=await editDocumentSize('growCanvas',image,{signal});
    if(!patch)return '画布未修改';
    current();
    let result;
    try{result=await applyDraft(draft,at,signal,{growCanvas:patch});}
    catch(error){
      if(error.status!==409||!error.copyRequired)throw error;
      if(!await askPrivateCanvas(signal))return '画布未修改';
      current();result=await applyDraft(draft,at,signal,{growCanvas:{...patch,copyShared:true}});
    }
    const saved=result?.document?.paint.surfaceDesigns?.find(d=>d.id===draft.id);
    if(!saved||saved.width!==patch.width||saved.height!==patch.height||saved.version!==draft.version+1)
      throw Error('未能读取扩展后的设计稿，请重开工程确认');
    active=saved;name.value=saved.name;sourceTrace=null;origin={id:result.document.id,revision:result.document.revision};
    return '画布已扩展；原图案位置和现有回贴不变';
  }
  async function publish(signal){
    if(!active?.imageDocumentId||!applyDraft)throw Error('请先保存稿件并编辑内容');
    await saveDraft();
    const result=await applyDraft(active,current(),signal,{independent:true});
    if(result?.document){
      origin={id:result.document.id,revision:result.document.revision};
      active=result.document.paint.surfaceDesigns.find(d=>d.id===active.id)??active;
    }
    placed=true;
    if(result.warnings?.some(w=>w.code==='sharedTile'))return '已创建独立贴花。部分贴图组跨瓦片复用，其他位置可能显示相同图案。';
    return result.warnings?.length?'已新建贴花图层。部分表面共用 UV，图案也可能出现在其他位置。':'已新建贴花图层，可在图层面板单独调整。';
  }
  async function removeApplied(signal){
    if(!teardownArmed||!active?.outputs?.length||!applyDraft)throw Error('请先确认已回贴稿件');
    const at=current(),before=active;
    const result=await applyDraft(before,at,signal,{teardown:true});
    const saved=result?.document;
    if(!saved||saved.paint.surfaceDesigns?.some(d=>d.id===before.id))
      throw Error('没有收到移除回执，请重新检查工程');
    origin={id:saved.id,revision:saved.revision};
    clearPreview();active=null;chart=null;teardownArmed=false;teardownDone=true;syncPicks();
    return '稿件与它自己的回贴已移除，素材画布仍在，可一次撤销';
  }
  async function publishBatch(signal){
    const original=current();
    const byId=new Map((project.document?.paint?.surfaceDesigns??[]).map(d=>[d.id,d]));
    const drafts=[...orderedIds].map(id=>byId.get(id));
    if(drafts.length<2||drafts.some(d=>!d?.imageDocumentId)||!applyDraft)throw Error('请选择至少两张已保存稿件');
    const result=await applyDraft(drafts,original,signal);
    origin={id:result.document.id,revision:result.document.revision};
    if(active)active=result.document.paint.surfaceDesigns.find(d=>d.id===active.id)??active;
    return '已一次回贴 '+drafts.length+' 张稿件，可一次撤销';
  }
  function requestClose(){
    if(!dialog.open||closePrompt.open)return;
    if(calculating){cancelCalculation();return;}
    if(busy)return;
    if(guideLinksOpen){leaveGuideLinks();controls('已退出跨稿对位，未确认的关联没有写入');return;}
    if(oppositeOpen){leaveOpposite();controls('已退出对侧复制，未确认的复制没有写入');return;}
    if(layoutOpen){leaveLayout();controls('已退出排版，未确认的候选未改变原稿');return;}
    if(shrinkIntent||teardownDone||(!active&&!source)){dialog.close();return;}
    if(boxReturn&&source&&!active&&mode.value==='surfaceBox'&&!chart?.edges?.length&&!drawingLine&&name.value===boxName){
      dialog.close();return
    }
    const local=active?name.value.trim()!==active.name:!!source;
    // A saved source canvas may be newer than its published color, but cannot
    // be 'discarded' here. Only temporary chart/name edits belong to this dialog.
    if(!local&&(placed||active?.outputs?.length)){dialog.close();return;}
    keepDraft.disabled=!active&&!chart;
    discardLocal.disabled=!local;
    closePrompt.showModal();returnEdit.focus();
  }
  async function keepAndClose(){
    closePrompt.close();
    if(!active||name.value.trim()!==active.name){
      await run(saveDraft);
      if(!active||name.value.trim()!==active.name)return;
    }
    dialog.close();
  }
  async function previewArt(signal){
    if(!active?.imageDocumentId||!preview)throw Error('请先编辑稿件内容');
    signal.throwIfAborted();
    preview.start(active,current());onPreview?.();dialog.close();
  }
  function savedShrinkSelection(){
    const saved=project.document?.paint?.surfaceSelections?.find(row=>row.id===source?.id);
    if(!saved?.uvSha256||saved.modelSha256!==source.modelSha256)return null;
    const sorted=faces=>JSON.stringify(faces.map(f=>[f.id,f.coverage]).sort(([a],[b])=>
      a[0]-b[0]||a[1]-b[1]||a[2]-b[2]));
    return sorted(saved.faces)===sorted(source.faces)?saved:null;
  }
  function offerShrinkTargets(){
    const stored=!!applyDraft&&savedShrinkSelection();
    const heading=expandIntent?'选择要扩充的设计稿':stored?'选择要收窄的设计稿':'选择未应用设计稿';
    shrinkPicks.setAttribute('aria-label',heading);
    shrinkPicks.replaceChildren(Object.assign(html('option',heading+'…'),{value:''}));
    for(const draft of project.document?.paint?.surfaceDesigns??[]){
      if(draft.modelSha256!==source?.modelSha256)continue;
      if(expandIntent&&(!stored||(draft.mode==='orthographic'?!draft.frame:!['fold','curved'].includes(draft.mode))||stored.uvSha256!==draft.uvSha256))continue;
      const applied=!!draft.outputs?.length;
      if(applied&&(!stored||stored.uvSha256!==draft.uvSha256||!draft.imageDocumentId))continue;
      shrinkPicks.append(Object.assign(html('option',draft.name+(applied?' · 已回贴':'')),{value:draft.id}));
    }
  }
  async function shrinkCandidate(signal){
    shrinkPlan=null;chart=null;
    if(!shrinkIntent||!shrinkPicks.value)return;
    const at=current();
    const base=project.document.paint.surfaceDesigns?.find(d=>d.id===shrinkPicks.value);
    if(!base)throw Error('请重开正确版本的设计稿');
    const applied=!!base.outputs?.length;
    const stored=(applied||expandIntent)?savedShrinkSelection():null;
    if(expandIntent){
      if(!stored||stored.uvSha256!==base.uvSha256||!applyDraft)throw Error('请先保存当前精确新增选区');
      const reply=await call(at,'expand-preview',{revision:at.revision,designId:base.id,
        baseVersion:base.version,selectionId:stored.id},signal);
      current();signal.throwIfAborted();
      if(reply.saved!==false||reply.revision!==at.revision||reply.replacement?.id!==base.id||
         reply.replacement?.version!==base.version+1||!reply.addedPieces)
        throw Error('未收到同画布扩充预览；请重新打开稿件');
      chart=reply.replacement;
      shrinkPlan={base,chart,savedSelectionId:stored.id,addedPieces:reply.addedPieces,applied,canvasGrowth:reply.canvasGrowth};
      return;
    }
    if(applied&&(!applyDraft||!stored||!base.imageDocumentId||stored.uvSha256!==base.uvSha256))
      throw Error('请先保存当前精确选区，再收窄已回贴的设计稿');
    const verified=await call(at,'binding',null,signal);
    if(verified.modelSha256!==base.modelSha256||verified.uvSha256!==base.uvSha256||verified.revision!==at.revision)
      throw Error('原模型或 UV 已变化，不能收窄此稿');
    const rows=faces=>faces.map(({id,coverage})=>({id,triangles:coverage}));
    const baked=await call(at,'geometry',{revision:at.revision,operation:{
      op:'combine',mode:'intersect',previous:rows(base.faces),next:rows(source.faces)
    }},signal);
    current();signal.throwIfAborted();
    if(!baked.coverage?.length)throw Error('当前选区与该稿没有交集，保留原设计稿');
    const cover=new Map(baked.coverage.map(row=>[key(row.id),row.triangles]));
    const faces=base.faces.filter(face=>cover.has(key(face.id))).map(face=>({...face,coverage:cover.get(key(face.id))}));
    if(faces.length!==cover.size)throw Error('交集包含原稿没有的面，未更改绑定');
    const {selectionId,...rest}=base;
    chart={...rest,faces};
    shrinkPlan={base,chart,savedSelectionId:stored?.id};
  }
  shrinkPicks.onchange=()=>void run(shrinkCandidate);
  async function commitShrink(signal){
    if(!shrinkIntent||!shrinkPlan||shrinkDone)throw Error(expandIntent?'请先确认扩充预览':'请先确认交集预览');
    const at=current(),{base,chart:rebound,savedSelectionId,applied,canvasGrowth}=shrinkPlan;
    const found=project.document.paint.surfaceDesigns?.find(d=>d.id===base.id);
    if(!found||found.version!==base.version||!!found.outputs?.length!==(expandIntent?applied:!!savedSelectionId))
      throw Error('设计稿已变化，未更改绑定');
    let result;
    if(expandIntent){
      if(!applyDraft||savedShrinkSelection()?.id!==savedSelectionId)throw Error('当前保存选区已变化，未更改绑定');
      const response=await applyDraft(base,at,signal,{expandSelectionId:savedSelectionId,expandBind:!applied,expandGrow:!!canvasGrowth});
      result=response?.document;
    }else if(savedSelectionId){
      if(!applyDraft||savedShrinkSelection()?.id!==savedSelectionId)throw Error('当前保存选区已变化，未更改绑定');
      const response=await applyDraft(base,at,signal,{shrinkSelectionId:savedSelectionId});
      result=response?.document;
    }else{
      result=await project.commands([{op:'rebindSurfaceDesign',baseVersion:base.version,
        draft:{...rebound,version:base.version+1}}],at);
    }
    const saved=result?.paint.surfaceDesigns.find(d=>d.id===base.id);
    if(!saved||saved.version!==base.version+1)throw Error('未收到绑定保存回执');
    origin={id:result.id,revision:result.revision};shrinkDone=true;chart=saved;syncPicks();
    if(expandIntent)return canvasGrowth?'已扩画并保存绑定，旧图案位置不变。新增区域可编辑后另行回贴。':applied?'已扩充并同步回贴，可一次撤销':'绑定已扩充，未修改游戏原贴图';
    return savedSelectionId?'已收窄并同步回贴，可一次撤销':'绑定已收窄，原画布、图层及留存映射未变化';
  }
  function start(selection,surface,{intent='layout',color,autoBase:trim,frontAxis,upAxis,readingProfile,anchorFace,edges:edgeHints=[],curveLayout=null,adjustBox=false}={}){
    if(dialog.open)return;
    extraTools.insertBefore(guard.root,batchPanel);
    sourceTrace=null;compose.reset();guard.reset();locator.clear();cloud=null;contextInput=null;master=false;
    clearStaleTrace();updateDistortion();staleMode=false;staleInfo=null;teardownArmed=false;teardownDone=false;origin=project.origin();if(!origin)throw Error('请选择工程');
    setupBox(intent==='master'?curveLayout:null,adjustBox);
    autoBase=trim??null;
    fillIntent=intent==='fill';expandIntent=intent==='expand';shrinkIntent=intent==='shrink'||expandIntent;shrinkPlan=null;shrinkDone=false;
    fillColor.value=typeof color==='string'&&/^#[0-9a-f]{6}$/i.test(color)?color:'#d69f59';
    invalidHintEdges=[];source=selection;input=shrinkIntent?null:surface.chartInput(selection.faces);
    if(shrinkIntent){
      canvas.width=420;canvas.height=210;edges=[];settings=new Map();chart=null;active=null;binding=null;
      offerShrinkTargets();controls();dialog.showModal();header.focus({preventScroll:true});dialog.scrollTop=0;
      return;
    }
    unpaintable=0;
    const paintable=input.faces.filter(f=>{
      if(!f.gameUv)return true;
      const [[x,y],[u,v],[s,t]]=f.gameUv;
      return Math.abs((u-x)*(t-y)-(v-y)*(s-x))>1e-14;
    });
    if(!paintable.length)throw Error('原 UV 均为零面积，无法接收图案。原选区已保留');
    unpaintable=input.faces.length-paintable.length;
    if(unpaintable)input={...input,faces:paintable};
    reading.begin(input,selection.modelSha256,{frontAxis,upAxis,reading:readingProfile});
    name.value=selection.name==='表面选区'?translate('未命名设计稿'):selection.name;
    if(edgeHints.length)input=joinedInput(input);
    for(const c of Object.values(bandInputs))c.value=c.defaultValue;
    edges=groupEdges(input.faces);settings=new Map();chart=null;active=null;binding=null;
    for(const e of edgeHints){
      const entry=edges.find(x=>x.uses.some(u=>key(u.face.id)===key(e.face)&&u.a===e.edge));
      if(!entry){invalidHintEdges.push(key(e.face)+':'+e.edge);continue;}
      const id=entry.uses[0].face.id[0]+':'+entry.ids.join(':');
      if(settings.has(id)&&settings.get(id)!==e.kind)invalidHintEdges.push(key(e.face)+':'+e.edge);
      else settings.set(id,e.kind);
    }
    boxName=name.value;mode.value=curveMap?'surfaceBox':intent==='master'?'composition':'continuous';resolution.value='4096';
    resetHelpers();routeUI.reset();bindEditors();
    configureTargets();
    pendingAnchor=anchorFace?key(anchorFace):'';
    controls();dialog.showModal();header.focus({preventScroll:true});dialog.scrollTop=0;
    void run(calculate);
  }
  function reopen(draft,{trace}={}){
    if(dialog.open)return;
    guard.reset();locator.clear();cloud=null;master=false;contextInput=null;
    extraTools.insertBefore(guard.root,batchPanel);
    sourceTrace=Array.isArray(trace?.uv)&&trace.uv.length===2&&trace.uv.every(v=>Number.isFinite(v)&&v>=0&&v<=1)?trace:null;
    clearStaleTrace();updateDistortion();staleMode=false;staleInfo=null;teardownArmed=false;teardownDone=false;origin=project.origin();if(!origin)throw Error('请选择工程');
    routeUI.reset();
    const token=view()?.identityToken();
    if(!token)throw Error('请先等待当前登记模型加载');
    staleMode=token.modelSha256!==draft.modelSha256;
    autoBase=null;fillIntent=false;shrinkIntent=false;expandIntent=false;shrinkPlan=null;shrinkDone=false;active=draft;source=null;chart=null;binding=null;input=null;settings=new Map();edges=[];invalidHintEdges=[];
    setupBox();resetHelpers();if(!staleMode){
      try{
        contextInput=view().chartInput(draft.faces);
        if(['orthographic','lowDistortion'].includes(draft.mode)){
          reading.begin(contextInput,draft.modelSha256,{},draft);
          contextInput.frame=reading.viewer(contextInput.frame.origin);master=true;
        }
      }catch{contextInput=null;}
    }
    name.value=draft.name;mode.value=draft.mode;
    resolution.value=String(Math.max(draft.width,draft.height));
    bindEditors();controls();dialog.showModal();header.focus({preventScroll:true});dialog.scrollTop=0;
    if(staleMode)void run(checkEquivalentFaces);
  }
  canvas.addEventListener('click',event=>{
    const pinning=adaptive()&&compose.picking()&&!drawingLine&&!!chart;
    if(busy||!pinning&&(!drawingLine||!chart)&&!routeUI.capturePreview())return;
    const rect=canvas.getBoundingClientRect(),w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const p=[(event.clientX-rect.left-canvas.clientLeft)/w,(event.clientY-rect.top-canvas.clientTop)/h];
    if(p.some(n=>!Number.isFinite(n)||n<0||n>1))return;
    if(pinning)return compose.click(chart,p);
    if(routeUI.click(p))return;
    if(!guideStart){guideStart=p;controls('请点击虚拟对位线的终点');return;}
    if(Math.hypot(p[0]-guideStart[0],p[1]-guideStart[1])<1e-5)return;
    chart.edges.push({kind:'virtual',from:guideStart,to:p});
    drawingLine=false;guideStart=null;controls('虚拟对位线已添加，保存后下次会原样显示');
  },{signal});
  const field=(title,control)=>{
    const label=html('label');label.className='cm-draft-field';
    label.append(html('span',title),control);return label;
  };
  const titleField=field('设计稿名称',name),modeField=field('展开方式',mode),sizeField=field('画布长边',resolution);
  const destination=choice('绘制到',[]),destinationField=field('绘制到',destination);
  destinationField.classList.add('cm-draft-destination');
  destinationField.append(html('span','只影响本张设计稿，模型选区不变。'));
  function configureTargets(){
    const all=input,original=source,base=autoBase,allEdges=edges,allInvalid=invalidHintEdges;
    const counts=new Map();
    for(const f of all.faces)counts.set(f.target,(counts.get(f.target)||0)+1);
    destination.replaceChildren(new Option('全部贴图组',''));
    if(counts.size<2)return;
    for(const [target,n] of [...counts].sort((a,b)=>b[1]-a[1])){
      destination.add(Object.assign(new Option(target+' · '+n,target),{translate:false}));
    }
    destination.onchange=()=>{
      if(!source||busy)return;
      const target=destination.value;
      input=target?{...all,faces:all.faces.filter(f=>f.target===target)}:all;
      const ids=new Set(input.faces.map(f=>key(f.id)));
      source=target?{...original,id:null,faces:original.faces.filter(f=>ids.has(key(f.id)))}:original;
      autoBase=target?null:base;
      edges=target?groupEdges(input.faces):allEdges;
      invalidHintEdges=target?allInvalid.filter(id=>ids.has(id.slice(0,id.lastIndexOf(':')))):allInvalid;
      contextInput=null;cloud=null;master=false;locator.clear();routeUI.reset();compose.reset();
      routeUI.mode((assisted()||mode.value==='surfaceBox')?'orthographic':mode.value==='hull'?'wrap':mode.value,mode.value==='hull');bindEditors();invalidate();void run(calculate);
    };
  }
  bar.className='cm-draft-settings';
  bar.append(titleField,modeField,sizeField,compute,cancelCompute,anchor,shrinkPicks,shrinkCommit);
  const intro=html('p'),stageHint=html('p'),pair=html('div'),extraTools=html('details');
  intro.className='cm-draft-intro';stageHint.className='cm-draft-hint';
  pair.className='cm-draft-preview';
  locator.root.style.cssText='flex:1 1 245px;min-width:210px';
  const board=html('section'),boardTitle=html('strong','展开结果');
  board.className='cm-unwrapped';board.append(boardTitle,canvas);
  pair.append(locator.root,board);
  const moreRow=html('div');
  extraTools.className='cm-draft-more';
  moreRow.append(grow,layoutTab,oppositeTab,guideLinksTab,teardown);
  extraTools.append(html('summary','更多设计工具'),moreRow,guard.root,batchPanel,material.panel);
  helpers.append(align);
  const tools=html('div');
  tools.className='cm-draft-tools';tools.append(helpers);
  const regularAlign=html('div');tools.append(regularAlign);
  const info=html('span');info.className='cm-draft-size';
  header.append(info);
  const summaries={
    surfaceBox:'使用选面时的曲面坐标，留白区域不会回贴。',
    continuous:'按主视角把选区拼成一张画布，重叠的表面共用同一图案。',
    orthographic:'沿观察方向平铺选区，适合没有前后重叠的表面。',
    composition:'在保持主视角构图的同时，适当展开倾斜的表面。',
    fold:'沿相邻面之间的边摊开，适合跨折角绘制。',
    curved:'把弯曲表面摊平，适合机身或车体的局部曲面。',
    cylinder:'沿管壁展开，适合炮管等圆柱或锥形结构。',
    bridge:'沿重合的整条板边拼接，分离面另排。原模型和 UV 保持不变。',
    stripe:'色带按主视角穿过选区。调整参数后更新预览，选择颜色并创建填色稿。',
    boards:'沿主视角对齐装甲，重叠和侧向板件单独排在下方。',
    hull:'按表面实际长度展开船体。默认按 Y 轴自动找切口，也可以指定轴线和切口。',
    wrap:'围绕一条轴展开，适合环绕物体的图案。',
    path:'沿指定路径展开，适合跨多个零件的长条图案。',
    lowDistortion:'优先减少图案拉伸，可指定需要保形的重点区域。'
  };
  const wide=widePanel({doc:()=>project.document,html,run,saveDraft,current,upload:uploadWide,get:()=>active??chart,
    commands:(ops,at)=>project.commands(ops,at),open:id=>{current();dialog.close();openImage(id)},
    change:(d,id)=>{origin={id:d.id,revision:d.revision};active=d.paint.surfaceDesigns.find(a=>a.id===id);if(!active)throw Error('稿件已变化');syncPicks();picks.value=id}});
  function syncDraftUI(auxiliary){
    close.textContent=translate(boxReturn&&source&&!active&&mode.value==='surfaceBox'?'返回调框':'关闭');
    const ready=!!(chart||active),linked=!!active?.imageDocumentId;
    if(!canAssist){
      if(regionToggle.parentElement!==regularAlign)regularAlign.prepend(regionToggle);
    }else if(regionToggle.parentElement!==helpers)helpers.append(regionToggle);
    regionToggle.hidden=!ready||!contextInput||auxiliary||drawingLine||compose.picking();
    if(!regionToggle.hidden){
      regionToggle.textContent=useRegions?'收起模型':'对照模型';
      regionToggle.disabled=busy;
      regionToggle.setAttribute('aria-expanded',String(useRegions));
    }
    boardTitle.hidden=locator.root.hidden;
    const filling=(fillIntent||mode.value==='stripe'&&!!source)&&!linked;
    bandPanel.hidden=auxiliary||!source||mode.value!=='stripe';
    for(const c of Object.values(bandInputs))c.disabled=busy;
    header.firstElementChild.textContent=auxiliary?'表面设计稿':active?'编辑设计稿':'UV 再展开预览';
    const data=active||chart;
    info.textContent=!auxiliary&&data?data.width+' × '+data.height+' px':'';
    intro.hidden=stageHint.hidden=auxiliary;
    titleField.hidden=name.hidden;
    if(!source)anchor.hidden=true;
    destinationField.hidden=auxiliary||!source||destination.options.length<3;
    destination.disabled=busy;
    modeField.hidden=sizeField.hidden=auxiliary||!source;
    compute.hidden=auxiliary||!source||calculating;
    compute.classList.toggle('cm-draft-primary',!ready);
    extraTools.hidden=auxiliary?!layoutOpen&&!oppositeOpen&&!guideLinksOpen:!active;
    if(layoutOpen||oppositeOpen||guideLinksOpen)extraTools.open=true;
    if(!auxiliary){
      const conflict=linked&&/原 UV 像素.*冲突|共享 UV.*冲突/.test(status.value);
      if(conflict){
        if(guard.root.parentElement===extraTools)pane.insertBefore(guard.root,status);
        requestAnimationFrame(()=>{if(dialog.open)guard.root.scrollIntoView({block:'nearest'});});
      }
      intro.textContent=source?(summaries[mode.value]+(unpaintable&&!shrinkIntent?' · 已保留原选区，'+unpaintable+' 面原 UV 为零面积，无法接收图案。':'')):linked?
        '每次回贴都会新增独立贴花图层，保留原贴图和设计稿。':
        '设计稿已保存。打开画布即可添加图片、文字或绘制图案。';
      stageHint.textContent=linked?'从素材画布返回这里，试贴或应用图案。':filling?
        '选好颜色后创建填色稿，仍可在画布中修改颜色。':active?
        '编辑后点击「返回表面设计稿」，即可在模型上试贴。':
        '开始绘制会保存设计稿并打开画布，原贴图保持不变。';
      stageHint.hidden=!ready||linked;
      if(conflict){
        stageHint.hidden=false;
        stageHint.textContent='多个表面共用同一处贴图。可先检查冲突范围，再决定是否跳过这些区域。';
      }
      if(/设计 UV 无效或已退化/.test(status.value)){
        stageHint.hidden=false;
        stageHint.textContent='有表面展开后过窄，无法安全贴图。请回到模型，转到更正对该表面的角度重新预览，或将它单独圈选绘制。';
        requestAnimationFrame(()=>{if(dialog.open)stageHint.scrollIntoView({block:'nearest'});});
      }
      legend.hidden=!ready;
      if(!busy&&source&&destination.options.length>2&&/跨瓦片|所有者|瓦片/.test(status.value))stageHint.textContent='可在「绘制到」选择需要的贴图组重试，或返回模型缩小选区。';
      if(master&&!useRegions)legend.textContent=distortionFaces.length?
        '蓝色区域可以绘制。橙红色区域可能拉伸，可换个角度预览或单独绘制。':'蓝色表示可以绘制的范围，空白处不会贴到模型上。';
      if(!locator.root.hidden)legend.textContent='移动指针对照两侧，单击锁定。橙红色提示可能拉伸。';
      save.hidden=!ready;
      save.textContent=active?'保存设计稿':'仅保存设计稿';
      edit.hidden=!ready||filling;
      edit.textContent=linked?'编辑画布':active?'打开画布':'保存并开始绘制';
      tryArt.hidden=bake.hidden=!linked;
      grow.hidden=layoutTab.hidden=oppositeTab.hidden=!linked;
      guideLinksTab.hidden=!active;
      align.hidden=!chart;
      if(align.parentElement!==(canAssist?helpers:regularAlign))(canAssist?helpers:regularAlign).append(align);
      tools.hidden=!canAssist&&!chart&&regionToggle.hidden;
      edit.classList.toggle('cm-draft-primary',!linked);
      bake.classList.toggle('cm-draft-primary',linked);
    }else tools.hidden=true;
    if(wide.sync(active??chart,busy,auxiliary||filling||!ready)){
      edit.hidden=grow.hidden=layoutTab.hidden=oppositeTab.hidden=true;
    }
    pair.hidden=canvas.hidden||(!ready&&!auxiliary&&!routeUI.capturePreview());
    fillColor.hidden=prepareFill.hidden=auxiliary||!filling||!ready;
    prepareFill.classList.add('cm-draft-primary');
  }
  pane.append(bar,destinationField,intro,wide.panel,bandPanel,compose.panel,masterButton,tiltButton,staleBox,shrinkHint,teardownHint,edgeControls,routeUI.panel,
    tools,reading.root,pair,legend,distortionPanel,traceOutput,layoutPanel.root,oppositePanel.root,guideLinksPanel.root,
    extraTools,status,stageHint);
  footer.append(close,save,fillColor,prepareFill,edit,tryArt,bake,teardownCommit,teardownCancel);
  dialog.append(header,pane,footer);stage.append(dialog);
  picks.onchange=()=>{const row=project.document?.paint?.surfaceDesigns?.find(d=>d.id===picks.value);
    picks.value='';if(row)try{reopen(row);}catch(e){report(e);}};
  const un=project.subscribe(event=>{
    if(event.kind!=='project')return;
    const latest=project.origin();
    if(latest?.revision!==origin?.revision||latest?.id!==origin?.id)material.close();
    syncPicks();syncBatch();
    if(teardownArmed||teardownDone||staleMode)batchPanel.hidden=true;
  });
  dialog.addEventListener('cancel',event=>{event.preventDefault();requestClose();});
  dialog.addEventListener('close',()=>{setupBox();placed=false;destination.onchange=null;destination.replaceChildren();resetHelpers();reading.clear();cloud=null;contextInput=null;guard.reset();locator.clear();material.close();leaveLayout();leaveOpposite();leaveGuideLinks();clearStaleTrace();if(closePrompt.open)closePrompt.close();request?.abort();request=null;busy=false;calculating=false;drawingLine=false;guideStart=null;});
  signal.addEventListener('abort',()=>{material.close();leaveLayout();leaveOpposite();leaveGuideLinks();un?.();request?.abort();closePrompt.remove();dialog.remove();},{once:true});
  syncPicks();return {start,reopen,picks,busy:()=>busy||closePrompt.open};
}
