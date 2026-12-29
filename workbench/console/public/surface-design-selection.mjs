import {boardTitle,openBoard} from './design-board.mjs';
import {impactTitle,openImpact} from './surface-impact.mjs';
import {spatialTool} from './spatial51-ui.mjs';
import {cleanupControls} from './surface-cleanup-controls.mjs';
import {surfacePalette} from './floating-panel.mjs';
import {companion,reserved,authoredInk} from './d4-base.mjs';
import {stagePanels,queryPanels} from './d40-board-panel.mjs';
import {pointRequest} from './d321-point.mjs';
import {pointPayload,preheatPointWorker,releaseIdle} from './d32-pick.mjs';
import {surfaceSelectionScopeBlock} from './surface-selection-scope.mjs';
import {maskEffectLimit} from './paint-mask-effects.mjs';
import {mountDesignRegions} from './surface-design-regions.mjs';
// UI only: Rust supplies clipped barycentric patches and selection booleans.
const xmlns='http://www.w3.org/2000/svg';
const el=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const action=(text,fn)=>{
  const b=el('button',text);b.type='button';b.onclick=fn;return b;
};
const select=(label,options)=>{
  const node=el('select');node.setAttribute('aria-label',label);
  node.setAttribute('data-no-custom-select','');
  for(const [value,text] of options){const o=el('option',text);o.value=value;node.append(o);}
  return node;
};
const textTarget=event=>event.target.closest?.('input,select,textarea,[contenteditable="true"]');
const isCanvas=event=>event.target.tagName==='CANVAS';

export function mountSurfaceDesignSelection({view,stage,signal,project,viewport,error,enter,leave,onCreate,onMask,onSpatialEdit,eraseTarget}){
  let baseParts=null;
  let active=false,token=null,projectId=null,selection=[],hover=null,points=[],rubber=null,drag=null,down=null;
  let selectionWork=null,hoverFrame=null,geometryCache=null;
  let boardDraft=null,regionHover=null,anchorFace=null,edgeSelection=new Map(),previousOutline=null,outlineCamera=null;
  let saving=false,gesture=0,mode='polygon',busy=false,savedId=null,hoverTimer,hoverRequest=null,pointCache=null,hoverPosition=null,cameraHoverTimer=null;
  const seedTriangle=[[[1,0,0],[0,1,0],[0,0,1]]];
  const previous=[],future=[];
  const panel=el('div');panel.className='surface-design-selection-controls';
  Object.assign(panel.style,{position:'absolute',zIndex:'6',top:'8px',left:'8px',right:'8px',width:'fit-content',maxWidth:'calc(100% - 16px)',
    display:'none',flexWrap:'wrap',gap:'6px',alignItems:'center',padding:'6px',borderRadius:'8px',background:'var(--studio-panel, #202630)'});
  const status=el('output');status.setAttribute('role','status');
  const tool=select('表面选区工具',[['point','点选'],['polygon','多边形'],['rectangle','矩形'],['spatial','空间框'],['curveBox','曲面框']]);
  tool.value=mode;
  const scope=select('点选范围',[['smart','跨板候选'],['plane','相连平面'],['triangle','单三角面'],['curved','连续曲面'],['part','完整零件'],['similar','相似板组'],['sameLine','同列板组']]);
  scope.value='plane';
  const smart=action('智能补面',()=>{
    if(busy||boardDraft||saving)return;
    tool.value=mode='point';feature.value='face';scope.value=scope.value==='smart'?'plane':'smart';
    forgetHover();abandonPolygon();redraw();
  });
  smart.title='点击主板、盖板或相邻斜面，预览同一材质的连续设计区域';
  const smartHost=el('div');smartHost.style.flexBasis='100%';
  const feature=select('几何选择类型',[['face','面：选区'],['anchor','点：主面锚'],['keep','边：保留连接'],['cut','边：切开连接']]);
  const snapping=select('选区吸附',[['none','不吸附'],['vertex','吸附顶点'],['edge','吸附边']]);
  const through=select('选区深度',[['visible','仅可见表面'],['through','穿透选择']]);
  const clearFeatures=action('清除点边约束',()=>{anchorFace=null;edgeSelection.clear();redraw();});
  const editOutline=action('编辑上次闭合轮廓',()=>{
    if(!previousOutline||previousOutline.camera!==viewport().cameraFingerprint())return;
    tool.value='polygon';mode='polygon';points=structuredClone(previousOutline.points);outlineCamera=previousOutline.camera;rubber=null;redraw('可移动节点，Shift 点击线段插点，Ctrl 点击节点删除；Enter 重新应用');
  });
  const operation=select('选区组合',[['replace','替换选区'],['add','添加到选区'],['subtract','从选区减去'],['intersect','保留重叠部分']]);
  const precision=select('多边形选择精度',[['partial','仅选轮廓内'],['board','扩展到整块表面']]);
  const angle=Object.assign(el('input'),{type:'number',value:'8',min:'0.1',max:'89',step:'0.1'});
  angle.setAttribute('aria-label','表面扩选折角阈值（度）'); angle.title='局部折角阈值（度）';angle.style.width='54px';
  const distance=Object.assign(el('input'),{type:'number',min:'0.001',step:'any',placeholder:'不限距离'});
  distance.setAttribute('aria-label','点选最大距离（模型单位）');distance.title='点选最大距离（模型单位）';distance.style.width='82px';
  const name=Object.assign(el('input'),{placeholder:'选区名称',maxLength:80});name.setAttribute('aria-label','选区名称');name.style.width='96px';
  const saved=select('已保存的选区',[['','已保存的选区…']]);
  saved.title='已保存的选区';
  const toggle=action('表面选择',()=>active?stop():start());
  toggle.dataset.unifiedSurface='';
  toggle.setAttribute('aria-pressed','false');
  const finish=action('闭合选区',()=>void finishPolygon());
  const boardConfirm=action('确认整块选区',commitBoard);
  const cancelCompute=action('取消表面计算',()=>cancelSelection('已取消计算，原选区没有变化；可缩小范围或重试'));
  cancelCompute.hidden=true;
  const boardCancel=action('取消整块预览',()=>cancelBoard('已取消整块预览，原选区没有变化'));
  boardConfirm.hidden=boardCancel.hidden=true;
  const impact=action(impactTitle(),()=>{
    if(!draft())return;
    openImpact({project,draft,signal,focus:receivers=>{
      if(active&&viewport().current(token))viewport().show(selection,receivers.map(f=>({id:f.id,triangles:seedTriangle})));
    }});
  });
  impact.dataset.impact='';
  const continuous=action(boardTitle(),()=>{
    const selection=draft();
    if(selection)openBoard(project.document,{selection});
  });
  continuous.dataset.continuous='';
  const save=action('保存选区',()=>void saveSelection());
  save.title='只记录选中的范围，方便以后再次载入。';
  name.placeholder='选区名称（可选）';
  const clear=action('清除',()=>{
    setSelection([]);
    savedId=null;saved.value='';name.value='';
  });
  const master=action('UV 再展开 · 4K',()=>void createDraft('master'));
  master.title='按当前观察方向拼接所选舱盖、底板及斜面，重叠表面共同接收画稿';
  // Use one entry for the toolbar, the Surface menu and the selection panel.
  const unwrap=action('UV 再展开',()=>{
    if(!active)return start();
    if(spatial.pending&&!spatial.launch.hidden)return spatial.launch.click();
    if(master.disabled)return palette.show();
    master.click();
  });
  unwrap.dataset.unifiedLayout='';
  unwrap.title='从模型选面，或将已有选区展开到独立画布';
  const fill=action('按选区填色',()=>void createDraft('fill'));
  fill.title='将填色做成可编辑的表面设计稿；确认应用前不会写原贴图';
  const shrink=action('收窄设计稿绑定',()=>void createDraft('shrink'));
  shrink.title='原画布和图层保持不变；已回贴稿需先保存当前选区并同步回贴';
  const expand=action('扩充现有画布',()=>void createDraft('expand'));
  expand.title='先保存新增选区；仅向已保存的正交画布空白处扩充，不改画布尺寸';
  const mask=action('用选区限制图层',openMask);
  const erase=action('擦除选区',()=>void eraseSelected());
  erase.hidden=true;erase.title='擦除选区 · Delete';
  mask.title='保留原蒙版，只叠加一个可关闭的选区交集。先保存当前精确选区';
  const maskDialog=el('dialog');maskDialog.className='paint-form-dialog';
  maskDialog.setAttribute('aria-label','用选区限制图层');
  const maskHeading=el('header');maskHeading.append(el('h2','用选区限制图层'));
  const maskBody=el('div');maskBody.className='paint-form-content';
  const maskTarget=el('fieldset');
  maskTarget.setAttribute('aria-label','选择各贴图组中的图层');
  const maskMessage=el('output');maskMessage.setAttribute('role','status');
  const maskFooter=el('footer');maskFooter.className='paint-form-footer';maskFooter.style.height='auto';
  const maskConfirm=action('确认叠加限制',()=>void commitMask());
  maskFooter.append(maskConfirm,action('取消',()=>maskDialog.close()));
  maskBody.append(el('p','给选区涉及的每个贴图组选一层。原蒙版不替换，关闭新增的「表面选区限制」即可恢复。'),maskTarget,maskMessage);
  maskDialog.append(maskHeading,maskBody,maskFooter);stage.append(maskDialog);
  let maskInput=null,maskRequest=null;
  maskDialog.addEventListener('close',()=>{maskRequest?.abort();maskRequest=null;maskInput=null;});
  const close=action('退出',()=>stop());
  const regions=mountDesignRegions({signal,project,viewport,error,canEdit:()=>active&&!busy&&!boardDraft&&!cleaner.engaged,
    preview(rows){regionHover=rows;redraw();},
    async setCoverage(rows,hint){
      if(!active||busy||boardDraft)return false;
      cancelHover();
      if(operation.value!=='replace'){
        const at=project.origin();
        busy=true;redraw();
        try{
          const result=await rpc({op:'combine',previous:selection,next:rows,mode:operation.value},at);
          if(!active||!viewport().current(token)||project.origin()?.revision!==at.revision)return false;
          rows=result.coverage;
        }catch(e){error(e);return false;}
        finally{busy=false;}
      }
      const replace=operation.value==='replace';
      setSelection(visibleRows(rows));
      if(replace){savedId=null;if(hint.name)name.value=hint.name;}
      const key=hint.main?.split(':').map(Number);
      if(key&&rows.some(r=>r.id.join(':')===hint.main))anchorFace=key;
      redraw();return true;
    },
    selectionForSave:()=>{savedId=null;void saveSelection();}});
  const look=async type=>{
    if(!selection.length||boardDraft||busy)return;
    try{await regions.aim(selection,type);}
    catch(e){writeStatus(e.message);}
  };
  const primary=action('转到主视',()=>void look('main')),secondary=action('转到辅视',()=>void look('aux'));
  primary.title=secondary.title='用记住的观察方向对准当前选区';
  const visibleRows=rows=>viewport().cleanup?.count?rows.filter(r=>!viewport().cleanup.hidden(r.id)):rows;
  const cleaner=cleanupControls({viewport,active:()=>active&&!busy&&!saving&&!boardDraft&&!points.length,
    selected:()=>selection,redraw,focus:()=>view.querySelector('canvas')?.focus({preventScroll:true}),
    change(){
      if(!active)return;
      forgetHover();discardGeometry();boardCache=null;previousOutline=null;
      regions.cancelPreview();regionHover=null;
      const next=visibleRows(selection);
      if(next.length!==selection.length){
        selection=next;savedId=null;saved.value='';
      }
      if(baseParts)baseParts={...baseParts,ids:baseParts.ids.filter(id=>!viewport().cleanup.hidden(id))};
      if(anchorFace&&viewport().cleanup.hidden(anchorFace))anchorFace=null;
      for(const [key,e] of edgeSelection)if(viewport().cleanup.hidden(e.face))edgeSelection.delete(key);
      redraw();
    }});
  let curveSelection=null
  const spatial=spatialTool({view,viewport,project,signal,report:error,commit:onSpatialEdit,repaint:()=>redraw(),
    operation,
    preview:onCreate?(rows,curveLayout)=>{
      if(!active||busy||saving||boardDraft||operation.value!=='replace'||!viewport().current(token))return
      const faces=rows.map(({id,triangles})=>({id,coverage:triangles}))
      onCreate({id:null,name:'表面选区',modelSha256:token.modelSha256,faces},'master',{curveLayout,adjustBox:true})
    }:null,
    accept:async(rows,layout,stamp)=>{
      const action=operation.value
      await run({op:'spatial'},action,rows)
      if(layout&&action==='replace'&&selection.length===rows.length&&selection.every((r,i)=>r===rows[i])&&active&&stamp())
        curveSelection={selection,layout,stamp}
    }});
  operation.addEventListener('change',()=>{if(active&&spatial.pending)redraw()},{signal});
  const palette=surfacePalette({stage,panel,signal,controls:{
    spatial:spatial.root,tool,smart,feature,clearFeatures,snapping,through,editOutline,scope,operation,precision,angle,distance,
    finish,boardConfirm,boardCancel,cancelCompute,name,save,impact,continuous,saved,clear,master,primary,secondary,fill,
    shrink,expand,mask,close,status,smartHost,cleanup:cleaner.root,regions:regions.node,toggle}});
  panel.style.maxHeight='calc(100% - 16px)';
  panel.style.overflowY='auto';
  panel.style.boxSizing='border-box';
  const always=[boardConfirm,boardCancel,status,smartHost];
  for(const element of always)element.classList.add('d40-keep');
  boardConfirm.classList.add('d40-confirm');
  stage.append(panel);
  const svg=document.createElementNS(xmlns,'svg');
  svg.setAttribute('aria-hidden','true');
  Object.assign(svg.style,{position:'absolute',inset:'0',width:'100%',height:'100%',zIndex:'4',pointerEvents:'none',display:'none'});
  view.append(svg);
  const line=document.createElementNS(xmlns,'path');
  line.setAttribute('stroke','#ffd65a');line.setAttribute('stroke-width','1.5px');line.setAttribute('fill','none');
  line.setAttribute('vector-effect','non-scaling-stroke');
  svg.append(line);

  function draft(){
    if(spatial.pending||cleaner.engaged||boardDraft||!selection.length||!viewport().current(token))return null;
    return {id:savedId,name:name.value.trim()||'表面选区',modelSha256:token.modelSha256,faces:selection.map(({id,triangles})=>({id:[...id],coverage:structuredClone(triangles)}))};
  }
  function writeStatus(message){
    if(cleaner.engaged){status.value='';return;}
    if(!message&&!busy&&boardDraft?.smart){
      status.value='金色为候选 · '+operation.querySelector('[value="'+boardDraft.combination+'"]').textContent+' · 原选区 '+selection.length+' 面 · 可转动模型查看';return;
    }
    if(!message&&!busy&&mode==='spatial'){
      status.value=selection.length?'已选 '+selection.length+' 个三角面':'';
      return;
    }
    if(!message&&!busy&&!boardDraft&&mode==='point'&&scope.value==='smart'&&feature.value==='face'){
      status.value=(selection.length?'已选 '+selection.length+' 面 · ':'')+'点主板或舱盖预览 · 同材质补面 · 取消保留原选区';return;
    }
    status.value=message??(selectionWork?.progress??(busy?'正在计算表面…':boardDraft?
      '整块范围预览 '+boardDraft.coverage.length+' 个三角面 · 确认前保留原选区，可用 Esc 取消':hover?.phase==='pending'?'正在计算候选范围…':hover?.phase==='ready'&&hover.coverage.length?
      '候选 '+hover.coverage.length+' 个三角面 · 点击确认':mode==='polygon'&&points.length?'已标记 '+points.length+' 个点 · Esc 取消':selection.length?'已选 '+selection.length+' 个三角面':mode==='point'?
      '点击表面选区；中键仍可转动':mode==='rectangle'?'拖动框选 · Esc 取消':'单击加点 · 中键转动模型'));
  }
  function pendingForOutline(){return !!boardDraft||!previousOutline||previousOutline.camera!==viewport().cameraFingerprint();}
  function redraw(message){
    if(active&&(!viewport().current(token)||project.document?.id!==projectId))return stop();
    if(active&&toggle.dataset.selecting!=='true'){toggle.textContent='退出选面';toggle.dataset.selecting='true';}
    toggle.setAttribute('aria-pressed',String(active));
    erase.hidden=!active||!selection.length||!!points.length||!eraseTarget?.();
    erase.disabled=busy||saving||!!boardDraft||!!spatial.pending||!!down;
    scope.hidden=feature.hidden=mode!=='point';clearFeatures.hidden=!anchorFace&&!edgeSelection.size;precision.hidden=through.hidden=mode==='point';
    snapping.hidden=mode==='point';editOutline.hidden=mode==='point'||!previousOutline;
    editOutline.disabled=busy||pendingForOutline();
    distance.hidden=angle.hidden=mode==='point'?!['plane','curved'].includes(scope.value):precision.value!=='board';
    spatial.display(mode==='spatial'&&!cleaner.engaged,busy||saving);
    const pending=!!boardDraft;
    primary.hidden=secondary.hidden=!selection.length||pending;primary.disabled=secondary.disabled=busy;
    finish.hidden=mode!=='polygon'||points.length===0;finish.disabled=points.length<3||busy||pending;
    boardConfirm.hidden=boardCancel.hidden=!pending;
    const preview=boardDraft?.smart;
    panel.classList.toggle('d40-preview',!!preview);
    panel.classList.toggle('d40-point',mode==='point'&&scope.value==='smart'&&feature.value==='face');
    smart.disabled=pending||busy||saving;
    smart.hidden=mode!=='point';
    smart.style.background=panel.classList.contains('d40-point')?'#166074':'';
    smart.style.color=panel.classList.contains('d40-point')?'#fff':'';
    for(const field of [angle,distance]){
      const wrapper=field.parentElement;
      if(wrapper&&wrapper!==panel)wrapper.hidden=field.hidden;
    }
    smart.setAttribute('aria-pressed',String(scope.value==='smart'&&mode==='point'&&feature.value==='face'));
    smartHost.hidden=!preview;
    if(!preview&&smartHost.firstChild)smartHost.replaceChildren();
    boardConfirm.textContent=preview?'确认补面':'确认整块选区';
    boardCancel.textContent=preview?'取消补面':'取消整块预览';
    boardConfirm.disabled=busy||!!preview&&!boardDraft.coverage.length;boardCancel.disabled=busy;
    cancelCompute.hidden=!selectionWork;
    for(const control of [tool,scope,feature,snapping,through,operation,precision,angle,distance,name,saved])control.disabled=pending||busy;
    clear.disabled=!selection.length||busy||pending;
    continuous.disabled=impact.disabled=save.disabled=!selection.length||!token?.modelSha256||busy||saving||pending;
    master.disabled=fill.disabled=shrink.disabled=expand.disabled=!selection.length||busy||!onCreate||pending;
    mask.disabled=!selection.length||busy||saving||!onMask||pending;
    mode==='point'||!points.length?svg.style.display='none':drawPolygon();
    panel.dataset.hoverState=hover?.phase??'none';
    panel.dataset.hoverFaces=String(hover?.coverage?.length??0);
    panel.dataset.confirmedFaces=String(selection.length);
    panel.dataset.boardPreview=pending?'ready':'none';
    panel.dataset.boardPreviewFaces=String(boardDraft?.coverage.length??0);
    if(spatial.pending){
      for(const button of [master,fill,mask,shrink,expand,save,clear,saved,primary,secondary])button.disabled=true;
    }
    operation.disabled||=spatial.root.dataset.editing==='true';
    master.disabled||=points.length>0;
    unwrap.disabled=active&&(busy||saving||spatial.pending&&(spatial.launch.hidden||spatial.launch.disabled));
    palette.sync(active,selection.length,pending,busy);
    cleaner.sync(busy||saving||pending||points.length>0 );
    status.hidden=cleaner.engaged;
    for(const child of cleaner.root.parentElement.children)if(child!==cleaner.root){
      if(cleaner.engaged)child.style.setProperty('display','none','important');else child.style.removeProperty('display');
    }
    if(active&&cleaner.engaged){
      master.disabled=unwrap.disabled=true;viewport().clear();
    }else if(active){
      if(pending)viewport().show([],boardDraft.coverage,false);
      else if(spatial.pending)viewport().show(selection,spatial.rows);
      else viewport().show(selection,regionHover??hover?.coverage,!regionHover&&hover?.phase==='pending');
    }
    writeStatus(message);
  }
  function savedList(){
    const id=savedId??'';
    saved.replaceChildren(Object.assign(el('option','已保存的选区…'),{value:''}));
    const rows=project.document?.paint?.surfaceSelections;
    if(Array.isArray(rows))for(const item of rows)if(!reserved(item.id))
      saved.append(Object.assign(el('option',item.name),{value:item.id,translate:false}));
    if([...saved.options].some(o=>o.value===id))saved.value=id;
  }
  function start(){
    if(active)return;
    if(enter?.()===false)return;
    token=viewport().identityToken();
    if(!token||!project.document){leave?.();return error(Error('请等待模型及工程载入'));}
    if(projectId!==project.document.id||token.modelSha256!==start.lastSha){
      baseParts=null;selection=[];previous.length=future.length=0;savedId=null;name.value='';anchorFace=null;edgeSelection.clear();previousOutline=null;regions.reset();
    }
    // Opening or folding the palette does not reset a tool in use.
    tool.value=mode='polygon';spatial.shortcut(false);
    start.lastSha=token.modelSha256;
    if(viewport().pointWire)preheatPointWorker();
    projectId=project.document.id;active=true;regions.loadProfile();
    savedList();
    redraw();palette.show();view.querySelector('canvas')?.focus({preventScroll:true});
  }
  function abandonPolygon(){
    points=[];outlineCamera=null;rubber=null;drag=null;line.removeAttribute('d');svg.style.display='none';
  }
  function stop(restore=true){
    if(!active)return;
    boardCache=null;releaseIdle();discardGeometry();selectionWork?.controller.abort();selectionWork=null;
    active=false;busy=false;gesture++;boardDraft=null;forgetHover();regions.hide();regionHover=null;down=null;abandonPolygon();
    curveSelection=null;spatial.clear();cleaner.clear();viewport().clear();
    erase.hidden=true;unwrap.disabled=false;palette.stop();delete toggle.dataset.selecting;toggle.textContent='表面选择';toggle.setAttribute('aria-pressed','false');
    if(restore)leave?.();
  }
  function setSelection(rows,record=true,base=null){
    if(record){
      previous.push({rows:selection,id:savedId,name:name.value,baseParts});
      if(previous.length>40)previous.shift();
      future.length=0;
    }
    curveSelection=null;selection=visibleRows(rows);
    if(selection.length!==rows.length){savedId=null;saved.value='';}
    baseParts=null;
    if(base&&rows.length){
      const art=new Set(rows.map(t=>t.id.join(':')));
      const ids=base.ids.filter(id=>!art.has(id.join(':'))&&!viewport().cleanup?.hidden(id));
      if(ids.length)baseParts={ids,color:base.color};
    }
    redraw();
  }
  function cancelSelection(message){
    if(!selectionWork)return false;
    discardGeometry();selectionWork.controller.abort();selectionWork=null;busy=false;gesture++;
    redraw(message);return true;
  }
  function cancelBoard(message){
    if(!boardDraft)return false;
    boardDraft=null;redraw(message);return true;
  }
  function commitBoard(){
    const pending=boardDraft,at=project.origin();
    if(!pending||busy)return;
    if(pending.smart){void commitPanels(pending);return;}
    if(!at||pending.origin.id!==at.id||pending.origin.revision!==at.revision||
       pending.camera!==viewport().cameraFingerprint()||!viewport().current(token)){
      cancelBoard('工程或视角已变化，旧预览已取消；原选区没有变化');return;
    }
    boardDraft=null;setSelection(pending.coverage);
  }
  // Store only one completed result, never the transferred geometry or UI edits.
  let boardCache=null;
  function samePanels(item){
    const at=project.origin();
    return active&&at?.id===item.origin.id&&at.revision===item.origin.revision&&
      viewport().current(token)&&viewport().boardStamp()===item.stamp;
  }
  async function propose(seed,combination){
    if(!seed||busy||saving||boardDraft)return;
    forgetHover();discardGeometry();
    const controller=new AbortController(),abort=AbortSignal.any([signal,controller.signal]);
    const work={origin:project.origin(),controller,camera:null,progress:'正在识别同材质板件…'};
    if(!work.origin)return;
    selectionWork=work;busy=true;redraw();
    let message;
    try{
      work.stamp=viewport().boardStamp();
      const key=seed.join(':');
      const reuse=boardCache?.stamp===work.stamp&&boardCache.key===key&&
        boardCache.origin.id===work.origin.id&&boardCache.origin.revision===work.origin.revision;
      const result=reuse?boardCache.result:await queryPanels(viewport().boardParts(seed),seed,abort);
      if(selectionWork!==work||abort.aborted)return;
      if(!samePanels(work))throw Error('模型已变化，请重新点选');
      boardCache={key,stamp:work.stamp,origin:work.origin,result};
      const pending={origin:work.origin,stamp:work.stamp,coverage:[],combination};
      pending.target=result.source;
      pending.smart=stagePanels(result,(rows,ids)=>{
        if(boardDraft!==pending)return;
        pending.coverage=rows;pending.baseIds=ids;if(!busy)redraw();
      },focus=>{
        if(active&&boardDraft===pending&&!busy)viewport().show(focus?.length?pending.coverage:[],focus??pending.coverage);
      });
      boardDraft=pending;
      smartHost.replaceChildren(pending.smart.body);
      pending.smart.refresh();
    }catch(e){if(!abort.aborted){message=e.message;boardDraft=null;error(e);}}
    finally{if(selectionWork===work){selectionWork=null;busy=false;redraw(message);}}
  }
  async function commitPanels(pending){
    if(!pending.coverage.length||saving)return;
    const work={origin:pending.origin,camera:null,controller:new AbortController(),progress:'正在合并选区…'};
    const abort=AbortSignal.any([signal,work.controller.signal]);
    let message;
    try{
      if(!samePanels(pending))return cancelBoard('已取消失效候选，请重新点选');
      let rows=pending.coverage;
      if(pending.combination!=='replace'){
        boardDraft=null;selectionWork=work;busy=true;redraw();
        ({coverage:rows}=await rpc({op:'combine',previous:selection,next:rows,mode:pending.combination},work.origin,abort));
        if(abort.aborted||selectionWork!==work)return;
        if(!samePanels(pending))throw Error('原选区已保留，请重新点选');
      }
      let base=pending.combination==='replace'?null:baseParts;
      if(pending.baseIds.length&&['replace','add'].includes(pending.combination)){
        boardDraft=null;selectionWork=work;busy=true;
        work.progress='正在读取涂装底色…';redraw();
        const color=base?.color??await authoredInk(project.document,pending.target,abort);
        if(abort.aborted||selectionWork!==work)return;
        if(!samePanels(pending))throw Error('模型已变化，请重新点选');
        const ids=[...new Map([...(base?.ids??[]),...pending.baseIds].map(id=>[id.join(':'),id])).values()];
        base={ids,color};
      }
      boardDraft=null;setSelection(rows,true,base);
      if(pending.combination==='replace'){
        savedId=null;saved.value='';name.value='智能补面 · '+pending.coverage.length+' 面';
      }
      message='已确认 '+rows.length+' 面 · 可继续手动加减或创建连续主图';
    }catch(e){if(!abort.aborted){message=e.message;error(e);}}
    finally{
      if(selectionWork===work){busy=false;selectionWork=null;}
      if(active&&!abort.aborted)redraw(message);
    }
  }
  function travel(redo){
    const stack=redo?future:previous,next=stack.pop();
    if(!next)return false;
    (redo?previous:future).push({rows:selection,id:savedId,name:name.value,baseParts});
    savedId=next.id;saved.value=savedId??'';name.value=next.name;
    setSelection(next.rows,false,next.baseParts);return true;
  }
  function pointLimits(){
    const localAngle=Number.isFinite(angle.valueAsNumber)?angle.valueAsNumber:8;
    const maxDistance=distance.valueAsNumber;
    return {localAngle,seedAngle:Math.min(89,localAngle*3),...(maxDistance>0?{maxDistance}:{})};
  }
  function pointInput(seed,origin=project.origin()){
    if(!origin)return null;
    const options={op:'point',seed,mode:scope.value,...pointLimits()};
    if(['similar','sameLine'].includes(options.mode)){
      // Native followers use a complete posed-part snapshot. Camera orbit
      // alone does not invalidate this geometry-scoped lookup.
      const regional=regions.options();delete regional.camera;
      return {origin,options,regional,key:JSON.stringify([origin.id,origin.revision,options,regional])};
    }
    const shape=viewport().pointShapeToken(seed[0]);
    return {origin,options,shape,key:JSON.stringify([origin.id,origin.revision,options,shape])};
  }
  function cancelHoverFrame(){
    if(hoverFrame!==null)cancelAnimationFrame(hoverFrame);
    hoverFrame=null;
  }
  function forgetHover(){
    cancelHoverFrame();
    hoverPosition=null;clearTimeout(cameraHoverTimer);cameraHoverTimer=null;cancelHover(true);
  }
  function cancelHover(clearCache=false){
    clearTimeout(hoverTimer);hoverTimer=null;hoverRequest?.abort();hoverRequest=null;hover=null;
    if(clearCache)pointCache=null;
  }
  function discardGeometry(){
    geometryCache?.controller.abort();
    geometryCache=null;
  }
  function pointGeometry(input){
    if(input.regional){
      return {op:'related-surfaces',seedFace:input.options.seed,related:input.options.mode,options:input.regional};
    }
    // Geometry depends on pose and revision, not on the camera or hover seed.
    // Reuse the pending promise as well as the completed Blob.
    const {origin,options}=input,node=options.seed[0],shape=input.shape??viewport().pointShapeToken(node);
    const cache=geometryCache;
    if(shape&&cache&&cache.node===node&&cache.shape===shape&&cache.id===origin.id&&cache.revision===origin.revision)
      return {...options,payload:cache};
    discardGeometry();
    const controller=new AbortController();
    const item=geometryCache={node,shape,id:origin.id,revision:origin.revision,controller};
    try{
      item.result=pointPayload(viewport(),node,controller,viewport().pointWire&&!viewport().cleanup?.count);
      if(item.result instanceof Promise)item.result.catch(()=>{if(geometryCache===item)discardGeometry();});
    }catch(e){discardGeometry();throw e;}
    return {...options,payload:item};
  }
  function previewPoint(seed){
    let input=null;
    try{input=seed&&pointInput(seed);}catch(e){cancelHover();redraw(e.message);return;}
    if(!input){if(hover){cancelHover();redraw();}return;}
    if(hover?.key===input.key)return;
    cancelHover();
    if(pointCache?.key===input.key){hover={...pointCache,phase:'ready'};redraw();return;}
    const pending=hover={...input,phase:'pending',coverage:[{id:seed,triangles:seedTriangle}]};
    const stillCurrent=()=>{
      try{return hover===pending&&active&&!busy&&mode==='point'&&viewport().current(token)&&
        !!hoverPosition&&viewport().hit(...hoverPosition)?.join(':')===seed.join(':')&&pointInput(seed)?.key===pending.key;}
      catch{return false;}
    };
    redraw();
    hoverTimer=setTimeout(async()=>{
      hoverTimer=null;
      if(!stillCurrent())return;
      const controller=hoverRequest=new AbortController();
      try{
        const {coverage}=await rpc(pointGeometry(input),input.origin,AbortSignal.any([signal,controller.signal]));
        if(!stillCurrent()||controller.signal.aborted)return;
        pointCache={key:input.key,origin:input.origin,coverage};
        hover={...pointCache,phase:'ready'};redraw();
      }catch(e){
        if(!stillCurrent()||controller.signal.aborted)return;
        hover={key:input.key,origin:input.origin,phase:'error',coverage:[]};redraw('未能预览候选范围，可点击重试：'+e.message);
      }finally{if(hoverRequest===controller)hoverRequest=null;}
    },geometryCache?.token&&geometryCache.shape===input.shape&&
      geometryCache.revision===input.origin.revision&&geometryCache.id===input.origin.id&&
      ['triangle','plane','curved'].includes(input.options.mode)?50:210);
  }
  async function rpc(op,origin,abort=signal){
    const isRelated=op.op==='related-surfaces';
    let body;
    if(op.op==='point'&&op.payload){
      const {payload,...options}=op;
      const facesJSON=await payload.result;
      if(facesJSON.packet){
        const check=()=>{
          const at=project.origin();
          if(at?.id!==origin.id||at?.revision!==origin.revision||payload.shape!==viewport().pointShapeToken(payload.node))
            throw Error('几何姿态或修订已变化，请重新选择');
        };
        return pointRequest('/api/projects/'+encodeURIComponent(origin.id)+'/surface-design/geometry',options,origin,payload,abort,check);
      }
      abort.throwIfAborted();payload.controller.signal.throwIfAborted();
      if(payload.shape!==viewport().pointShapeToken(payload.node))throw Error('几何姿态已变化，请重新选择');
      // Blob parts keep the geometry text separate from each small seed
      // request. Both pieces are JSON.stringify output, not user input.
      body=new Blob(['{"revision":',JSON.stringify(origin.revision),',"operation":',
        JSON.stringify(options).slice(0,-1),',"faces":',facesJSON,'}}'],{type:'application/json'});
    }else{
      body=JSON.stringify(isRelated?{revision:origin.revision,seedFace:op.seedFace,related:op.related,options:op.options}:
        {revision:origin.revision,operation:op});
    }
    if((typeof body==='string'?new Blob([body]).size:body.size)>(isRelated?2:24)*1024*1024)throw Error('当前候选面数据过大，请隐藏不需要的零件或分批选择');
    const r=await fetch('/api/projects/'+encodeURIComponent(origin.id)+'/surface-design/'+(isRelated?'regions':'geometry'),{
      method:'POST',headers:{'Content-Type':'application/json'},
      body,signal:abort
    });
    const data=await r.json();
    if(!r.ok||data.error)throw Error(data.error||'表面计算失败');
    if(op.payload&&op.payload.shape!==viewport().pointShapeToken(op.payload.node))throw Error('几何姿态已变化，请重新选择');
    return isRelated?{coverage:data.faceIds.filter(id=>!viewport().cleanup?.hidden(id)).map(id=>({id,triangles:seedTriangle}))}:data;
  }
  async function run(selectOperation,combination=operation.value,cached=null){
    if(busy||!active||boardDraft)return;
    const origin=project.origin();if(!origin)return;
    const captured=++gesture,screenBound=selectOperation.op==='polygon';
    const camera=screenBound?viewport().cameraFingerprint():null,whole=screenBound&&precision.value==='board';
    const controller=new AbortController(),abort=AbortSignal.any([signal,controller.signal]);
    const work={origin,camera,controller,progress:screenBound?'正在精确裁切框选范围…':'正在计算表面范围…'};
    const current=()=>captured===gesture&&selectionWork===work&&!abort.aborted&&active&&
      (!screenBound||camera===viewport().cameraFingerprint())&&viewport().current(token)&&
      project.document?.id===origin.id&&project.document.revision===origin.revision;
    selectionWork=work;busy=true;redraw();
    let issue;
    try{
      let coverage=cached??(await rpc(selectOperation,origin,abort)).coverage;
      if(!current())return;
      if(whole&&coverage.length){
        const next=[],seen=new Set();let expansions=0,visited=0;
        for(const {id} of coverage){
          if(!current())return;
          visited++;
          if(seen.has(id.join(':')))continue;
          if(++expansions>256)throw Error('整块扩选涉及太多独立面，请分批圈选或先使用精确范围');
          work.progress='正在扩展整块范围 '+visited+' / '+coverage.length+' 个裁切种子…';
          writeStatus();
          const options={op:'point',seed:id,mode:'plane',...pointLimits()};
          const grown=await rpc(pointGeometry({origin,options}),origin,abort);
          for(const f of grown.coverage){const k=f.id.join(':');if(!seen.has(k)){seen.add(k);next.push(f);}}
        }
        coverage=next;
      }
      if(combination!=='replace'){
        work.progress='正在与现有选区合并…';writeStatus();
        ({coverage}=await rpc({op:'combine',previous:selection,next:coverage,mode:combination},origin,abort));
        if(!current())return;
      }
      if(current()){
        if(whole)boardDraft={origin,camera,coverage};
        else {
          setSelection(coverage,true,combination==='replace'?null:baseParts)
          if(selectOperation.op==='spatial'){savedId=null;saved.value='';name.value=''}
        }
      }
    }catch(e){
      if(current()){issue=e.message+'；原选区没有变化';error(e);}
    }
    finally{if(selectionWork===work){selectionWork=null;busy=false;redraw(issue);}}
  }
  function snapPoint(event){
    const snap=snapping.value==='none'?null:viewport().featureAt(event.clientX,event.clientY,snapping.value);
    if(snap)return snap.point;
    const rect=view.querySelector('canvas').getBoundingClientRect();
    return [(event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2];
  }
  function viewPoint(p){
    const rect=view.querySelector('canvas').getBoundingClientRect(),v=view.getBoundingClientRect();
    return [rect.left-v.left+(p[0]+1)*rect.width*.5,rect.top-v.top+(1-p[1])*rect.height*.5];
  }
  function near(p,q){const a=viewPoint(p),b=viewPoint(q);return Math.hypot(a[0]-b[0],a[1]-b[1])<9;}
  function drawPolygon(){
    svg.style.display=points.length?'':'none';
    const rect=view.getBoundingClientRect();
    svg.setAttribute('viewBox','0 0 '+Math.max(1,rect.width)+' '+Math.max(1,rect.height));
    let chain=points;
    if(mode==='rectangle'&&rubber&&points.length){
      const [x,y]=points[0], [u,v]=rubber;chain=[[x,y],[u,y],[u,v],[x,v],[x,y]];
    }else if(rubber)chain=points.concat([rubber]);
    line.setAttribute('d',chain.map((p,i)=>(i?'L':'M')+viewPoint(p).join(' ')).join(' '));
    for(const n of [...svg.children].slice(1))n.remove();
    if(mode==='polygon')for(const p of points){
      const c=document.createElementNS(xmlns,'circle'),[x,y]=viewPoint(p);
      c.setAttribute('cx',x);c.setAttribute('cy',y);c.setAttribute('r','3');c.setAttribute('fill','#ffd65a');svg.append(c);
    }
  }
  function finishPolygon(rectangle=null,combination=operation.value){
    if(busy||!active||boardDraft)return;
    const polygon=rectangle||points.slice();
    if(polygon.length<3)return;
    if(!rectangle)previousOutline={camera:viewport().cameraFingerprint(),points:structuredClone(polygon)};
    abandonPolygon();redraw();
    try{return run({op:'polygon',faces:viewport().readTriangles('polygon',null,null,polygon),polygon,visibleOnly:through.value!=='through'},combination);}
    catch(e){error(e);}
  }
  async function eraseSelected(){
    const layer=eraseTarget?.(),value=draft(),origin=project.origin();
    if(!layer||!value||saving||busy||points.length||down||!active)return;
    if(project.document.id!==origin.id||project.document.revision!==origin.revision)return;
    const reason=surfaceSelectionScopeBlock(layer,maskEffectLimit);
    if(reason)return error(Error(reason));
    saving=true;redraw('正在生成蒙版…');
    try{
      await onMask(origin,{eraseSelection:value,targets:[{layerId:layer.id,target:project.document.source.material}]},signal);
      if(active&&project.document?.id===origin.id){setSelection([],false);stop();}
    }catch(e){error(e);}finally{saving=false;if(active)redraw();}
  }
  async function saveSelection(){
    const value=draft();if(!value||busy||saving)return;
    value.id??=crypto.randomUUID();
    const origin=project.origin();saving=true;redraw();
    try{
      await project.commands([{op:'saveSurfaceSelection',selection:value,...(baseParts?{autoBase:baseParts}:{})}],origin);
      if(project.document?.id!==origin.id)return;
      savedId=value.id;savedList();saved.value=savedId;name.value=value.name;
    }catch(e){error(e);}
    finally{saving=false;if(active)redraw();}
  }
  const attestedRows=faces=>JSON.stringify(faces.map(f=>[f.id,f.coverage]));
  const chosenMasks=()=>Array.from(maskTarget.querySelectorAll('select'),node=>node.value&&
    ({target:node.dataset.target,layerId:node.value})).filter(Boolean);
  function openMask(){
    if(!onMask||maskDialog.open)return;
    const now=project.origin(),local=draft();
    const stored=project.document?.paint?.surfaceSelections?.find(s=>s.id===local?.id);
    if(!now||!local||!stored||stored.modelSha256!==local.modelSha256||attestedRows(stored.faces)!==attestedRows(local.faces)){
      redraw('请先保存当前精确表面选区，再限制现有图层');return;
    }
    const doc=project.document,stacks=[[doc.source.material,doc.paint.layers],
      ...Object.entries(doc.paint.textureSets??{}).map(([slot,set])=>[slot,set.layers??[]])];
    maskTarget.replaceChildren();
    for(const [target,layers] of stacks){
      const choices=layers.filter(layer=>!surfaceSelectionScopeBlock(layer,maskEffectLimit)&&!layer.id.startsWith('surface-'));
      if(!choices.length)continue;
      const label=el('label',target+' ');
      const input=select(target+' 的图层',[['','不选择'],...choices.map(layer=>[layer.id,layer.name])]);
      input.dataset.target=target;
      label.append(input);label.style.display='block';maskTarget.append(label);
    }
    maskInput={now,selectionId:stored.id};
    maskTarget.disabled=!maskTarget.childElementCount;
    maskConfirm.disabled=true;maskMessage.value=maskTarget.disabled?'当前无符合条件的图层':'请选择选区涉及的每个贴图组；其他组留空';
    maskDialog.showModal();
  }
  maskTarget.onchange=()=>{
    const count=chosenMasks().length;
    maskConfirm.disabled=count<1||count>4||!!maskRequest;
    if(count>4)maskMessage.value='一次最多限制四个贴图组';
  };
  async function commitMask(){
    const targets=chosenMasks();
    if(!maskInput||!targets.length||targets.length>4||maskRequest)return;
    const at=maskInput,now=project.origin();
    if(now?.id!==at.now.id||now?.revision!==at.now.revision){maskMessage.value='工程已变化，请关闭后重新打开';return;}
    const controller=new AbortController();
    maskRequest=controller;maskConfirm.disabled=maskTarget.disabled=true;
    maskMessage.value='正在核对所有目标的原 UV 共享者并生成限制…';
    try{
      await onMask(at.now,{selectionId:at.selectionId,targets},AbortSignal.any([signal,controller.signal]));
      if(controller.signal.aborted||!maskDialog.open)return;
      maskDialog.close();if(active)redraw('已叠加 '+targets.length+' 组表面选区限制');
    }catch(e){
      if(!controller.signal.aborted){maskMessage.value=e.message;error(e);}
    }finally{
      if(maskRequest===controller){maskRequest=null;maskConfirm.disabled=!chosenMasks().length;maskTarget.disabled=false;}
    }
  }
  async function createDraft(intent='master'){
    const value=draft();if(!value||!onCreate||busy||points.length)return;
    const previous=selection,model=token;
    try{
      const hints=await regions.readingHints();
      if(!active||busy||boardDraft||selection!==previous||model!==token||!viewport().current(model))return;
      const curveLayout=intent==='master'&&curveSelection?.selection===selection&&curveSelection.stamp()?curveSelection.layout:null
      await onCreate(value,intent,{autoBase:baseParts,...hints,anchorFace,edges:[...edgeSelection.values()],curveLayout});}catch(e){error(e);}
  }
  saved.onchange=()=>{
    if(!active||busy)return;
    const row=project.document?.paint?.surfaceSelections?.find(s=>s.id===saved.value);
    if(!row)return;
    if(row.modelSha256!==token?.modelSha256){saved.value='';error(Error('模型已变化，不能重开旧选区'));return;}
    abandonPolygon();
    const aux=companion(project.document.paint,'s',row);
    setSelection(row.faces.map(({id,coverage})=>({id:[...id],triangles:structuredClone(coverage)})),true,
      aux?{color:aux.color,ids:aux.faces.map(f=>f.id)}:null);savedId=selection.length===row.faces.length?row.id:null;saved.value=savedId??'';name.value=row.name;redraw();
  };
  precision.onchange=()=>redraw();
  feature.onchange=scope.onchange=angle.oninput=distance.oninput=()=>{forgetHover();redraw();};
  tool.onchange=()=>{mode=tool.value==='curveBox'?'spatial':tool.value;spatial.shortcut(tool.value==='curveBox');forgetHover();abandonPolygon();redraw();};
  view.addEventListener('pointerdown',event=>{
    if(!active||event.button!==0||!isCanvas(event)||event.altKey)return;
    event.preventDefault();event.stopImmediatePropagation();
    event.target.focus({preventScroll:true});
    if(busy)return;
    if(cleaner.engaged){cleaner.pick(event,true);return;}
    if(boardDraft){
      if(boardDraft.smart){
        down={pointer:event.pointerId,client:[event.clientX,event.clientY],preview:boardDraft};
        try{view.setPointerCapture(event.pointerId);}catch{}
      }
      return;
    }
    if(regionHover)regions.cancelPreview();
    cancelHoverFrame();clearTimeout(cameraHoverTimer);cameraHoverTimer=null;hoverPosition=null;
    const p=snapPoint(event);
    down={p,pointer:event.pointerId,client:[event.clientX,event.clientY],
      combination:event.shiftKey&&operation.value==='replace'?'add':operation.value};
    if(mode==='polygon'){
      const i=points.findIndex(q=>near(p,q));
      if(i>=0&&event.ctrlKey){points.splice(i,1);down=null;redraw();return;}
      if(i>=0)drag={i,start:points[i],moved:false};
      else if(event.shiftKey&&points.length>1){
        const v=viewPoint(p);let nearIndex=-1,dist=9;
        for(let j=0;j<points.length;j++){
          const a=viewPoint(points[j]),b=viewPoint(points[(j+1)%points.length]),x=b[0]-a[0],y=b[1]-a[1];
          const t=((v[0]-a[0])*x+(v[1]-a[1])*y)/(x*x+y*y);
          const d=Math.hypot(v[0]-a[0]-x*t,v[1]-a[1]-y*t);
          if(t>0&&t<1&&d<dist){dist=d;nearIndex=j+1;}
        }
        if(nearIndex>=0){points.splice(nearIndex,0,p);down=null;redraw();return;}
      }
    }else if(mode==='rectangle'){outlineCamera=viewport().cameraFingerprint();points=[p];rubber=p;drawPolygon();}
    try{view.setPointerCapture(event.pointerId);}catch{}
  },{capture:true,signal});
  function updateHover(){
    hoverFrame=null;
    if(!active||busy||boardDraft||down||mode!=='point'||!hoverPosition||signal.aborted)return;
    if(feature.value==='face'&&scope.value==='smart')return;
    if(feature.value==='face')previewPoint(viewport().hit(...hoverPosition));
    else{
      const f=viewport().featureAt(...hoverPosition,feature.value==='anchor'?'vertex':'edge');
      if(f)status.value=(feature.value==='anchor'?'候选主面锚 ':'候选边 ')+f.id.join(':')+(feature.value==='anchor'?'':':'+f.index);
    }
  }
  view.addEventListener('pointermove',event=>{
    if(!active||busy||boardDraft||!isCanvas(event)&&!down||down&&event.pointerId!==down.pointer)return;
    if(cleaner.engaged){if(!event.buttons)cleaner.pick(event,false);return;}
    if(mode==='spatial'){
      if(down&&tool.value==='curveBox'&&(event.buttons&1)){
        if(!spatial.pending&&!down.pulling&&Math.hypot(event.clientX-down.client[0],event.clientY-down.client[1])>=6){
          down.pulling=true
          spatial.place(...down.client,true)
        }
        if(down.pulling)spatial.spread(event.clientX,event.clientY,false)
      }
      return
    }
    if(mode==='point'){
      if(down)return;
      if(event.buttons||event.altKey){if(hover||hoverPosition){forgetHover();redraw();}return;}
      hoverPosition=[event.clientX,event.clientY];
      clearTimeout(cameraHoverTimer);cameraHoverTimer=null;
      if(hoverFrame===null)hoverFrame=requestAnimationFrame(updateHover);
      return;
    }
    const p=snapPoint(event);
    if(drag&&down&&(!near(p,down.p)||drag.moved)){drag.moved=true;points[drag.i]=p;}
    rubber=p;drawPolygon();
  },{capture:true,signal});
  view.addEventListener('pointerup',event=>{
    if(!active||event.button!==0||event.altKey||!down&&!isCanvas(event))return;
    event.preventDefault();event.stopImmediatePropagation();
    if(down?.pointer!==event.pointerId)return;
    const start=down;down=null;
    try{if(view.hasPointerCapture(event.pointerId))view.releasePointerCapture(event.pointerId);}catch{}
    if(start.preview){
      if(start.preview===boardDraft&&Math.hypot(event.clientX-start.client[0],event.clientY-start.client[1])<=5){
        if(!samePanels(boardDraft))return cancelBoard('模型已变化，请重新点选');
        const id=viewport().hit(event.clientX,event.clientY);
        if(id&&boardDraft.baseIds.some(t=>t.join(':')===id.join(':')))writeStatus('小件自动使用底色');
        else if(!boardDraft.smart.pick(id))writeStatus('这块面不在候选内，可确认后用加选补入');
      }
      return;
    }
    if(mode==='spatial'){
      if(start.pulling){spatial.spread(event.clientX,event.clientY,true);return}
      if(Math.hypot(event.clientX-start.client[0],event.clientY-start.client[1])<6)spatial.place(event.clientX,event.clientY);
      return;
    }
    const p=snapPoint(event),movement=Math.hypot(event.clientX-start.client[0],event.clientY-start.client[1]);
    if(mode==='point'){
      if(movement>5)return;
      if(feature.value!=='face'){
        const f=viewport().featureAt(event.clientX,event.clientY,feature.value==='anchor'?'vertex':'edge');
        if(!f){redraw('请靠近可见的'+(feature.value==='anchor'?'顶点':'表面边')+'再确认');return;}
        if(feature.value==='anchor'){anchorFace=f.id;redraw('已定主面锚：'+f.id.join(':')+'（折展或曲面建稿时使用）');}
        else{
          const id=f.id.join(':')+':'+f.index;
          edgeSelection.set(id,{face:f.id,edge:f.index,kind:feature.value});
          redraw('已登记 '+edgeSelection.size+' 条边约束（折展时校验是否真实共边）');
        }
        return;
      }
      const seed=viewport().hit(event.clientX,event.clientY);
      if(scope.value==='smart'){
        if(seed)void propose(seed,start.combination);
        else writeStatus('请点在车体表面，原选区已保留');
        return;
      }
      if(!seed){cancelHover();if(start.combination==='replace')setSelection([]);else redraw();return;}
      try{
        const input=pointInput(seed);if(!input)return;
        const cached=pointCache?.key===input.key?pointCache.coverage:null;
        cancelHover();void run(cached?input.options:pointGeometry(input),start.combination,cached);
      }catch(e){error(e);redraw();}
    }else if(mode==='rectangle'){
      if(movement<5){abandonPolygon();redraw();return;}
      const [x,y]=start.p,[u,v]=p;
      void finishPolygon([[x,y],[u,y],[u,v],[x,v]],start.combination);
    }else if(drag){
      const d=drag;drag=null;
      if(!d.moved&&d.i===0&&points.length>=3)void finishPolygon();
      else redraw();
    }else if(points.length>=64){error(Error('多边形最多 64 个顶点，请先闭合或撤回一点'));}
    else{if(!points.length)outlineCamera=viewport().cameraFingerprint();points.push(p);rubber=null;redraw();}
  },{capture:true,signal});
  view.addEventListener('lostpointercapture',()=>{
    if(!active||!down)return;
    if(down.pulling)spatial.clear();
    down=null;
    if(drag){points[drag.i]=drag.start;drag=null;}
    if(mode==='rectangle')abandonPolygon();
    redraw();
  },{signal});
  view.addEventListener('pointerleave',()=>{
    if(!active||down)return;forgetHover();rubber=null;redraw();
  },{signal});
  view.addEventListener('viewport-camera',()=>{
    if(active&&selectionWork&&selectionWork.camera!==null&&
       selectionWork.camera!==viewport().cameraFingerprint()&&
       cancelSelection('视角已变化，计算已取消；原选区没有变化'))return;
    if(active&&boardDraft&&!boardDraft.smart&&boardDraft.camera!==viewport().cameraFingerprint()&&
       cancelBoard('视角已变化，旧预览已取消；原选区没有变化'))return;
    // A 2D outline cannot be reapplied to a different camera silently. Already
    // committed 3D patches remain attached and track the new camera naturally.
    // Match the tolerance used by pending selections. Camera settling can
    // emit notifications for unchanged views, particularly at the poles.
    if(active&&points.length&&outlineCamera!==viewport().cameraFingerprint()){down=null;abandonPolygon();redraw('视角已变化，请重新画选区');}
    else if(active&&mode==='point'){
      if(cameraHoverTimer===null&&hoverPosition&&!busy)cameraHoverTimer=setTimeout(()=>{
        cameraHoverTimer=null;
        if(hoverFrame===null)updateHover();
      },160);
    }
  },{signal});
  document.addEventListener('keydown',event=>{
    if(!active||event.target.closest?.('dialog[open]')||!stage.contains(event.target)||textTarget(event)||event.target.closest?.('.cm-float'))return;
    if(cleaner.engaged){
      if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();cleaner.finish();}
      return;
    }
    let consume=true;
    if(spatial.pending&&event.key==='Escape'){if(down?.pulling)down=null;spatial.clear();redraw();}
    else if(spatial.pending&&event.key==='Enter'){spatial.apply();}
    else if(event.key==='Escape'){
      if(cancelSelection('已取消计算，原选区没有变化；可缩小范围或重试')){}
      else if(cancelBoard('已取消整块预览，原选区没有变化')){}
      else if(points.length){down=null;abandonPolygon();redraw();}
      else stop();
    }else if(event.key==='Enter'&&boardDraft){
      if(boardDraft.smart&&event.target.closest('button,summary,input'))return;
      commitBoard();
    }
    else if(event.key==='Enter'&&mode==='polygon'&&points.length>=3){void finishPolygon(null,event.shiftKey&&operation.value==='replace'?'add':operation.value);}
    else if(event.key==='Delete'&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&selection.length&&!points.length&&eraseTarget?.()){void eraseSelected();}
    else if(event.key==='Backspace'&&mode==='polygon'){points.pop();redraw();}
    else if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'){
      if(busy||boardDraft){event.preventDefault();event.stopImmediatePropagation();return;}
      consume=travel(event.shiftKey);
    }else consume=false;
    if(consume){event.preventDefault();event.stopImmediatePropagation();}
  },{capture:true,signal});
  const unsubscribe=project.subscribe(event=>{
    if(active&&(!viewport().current(token)||project.document?.id!==projectId))return stop();
    if(active){
      if(spatial.pending&&['project','sceneElement','textureView'].includes(event.kind)){spatial.clear();redraw();}
      if(event.kind==='sceneElement'||event.kind==='project'){boardCache=null;discardGeometry();}
      const revisionKey=project.origin();
      if(selectionWork&&(event.kind==='sceneElement'||event.kind==='project'&&
         (revisionKey?.id!==selectionWork.origin.id||revisionKey?.revision!==selectionWork.origin.revision)))
        cancelSelection('工程已变化，计算已取消；原选区没有变化');
      if(boardDraft&&(event.kind==='sceneElement'||event.kind==='project'&&
         (revisionKey?.id!==boardDraft.origin.id||revisionKey?.revision!==boardDraft.origin.revision)))
        cancelBoard('工程已变化，旧预览已取消；原选区没有变化');
      if((event.kind==='sceneElement'||
          (event.kind==='project'&&revisionKey?.revision!==(hover?.origin??pointCache?.origin)?.revision))&&(hover||pointCache)){
        forgetHover();redraw();
      }
      savedList();
    }
  });
  signal.addEventListener('abort',()=>{unsubscribe?.();maskRequest?.abort();maskDialog.remove();stop(false);},{once:true});
  function contextItems(){
    if(!active||saving||down||drag)return [];
    const shortcut=(label,icon,b,keys='')=>({label,icon,shortcut:keys,enabled:!b.disabled,run:()=>{if(active&&!b.disabled)b.click();}});
    if(spatial.pending)return [
      ...(!spatial.launch.hidden?[shortcut(spatial.launch.textContent,'fit',spatial.launch,tool.value==='curveBox'?'Enter':'')]:[]),
      {label:'选面设置',icon:'settings',run:()=>palette.show()},
      {label:'取消框',icon:'close',shortcut:'Esc',run:()=>{spatial.clear();redraw();}}];
    if(busy)return selectionWork?[shortcut('取消表面计算','close',cancelCompute,'Esc')]:[];
    if(cleaner.engaged)return [{label:cleaner.tool?'完成':'取消计算',icon:'return',shortcut:'Esc',run:()=>cleaner.finish()}];
    if(boardDraft)return [shortcut(boardConfirm.textContent,'marquee',boardConfirm,'Enter'),shortcut('取消整块预览','close',boardCancel,'Esc')];
    if(points.length)return [
      shortcut('闭合选区','polygonLasso',finish,'Enter'),
      {label:'撤销上一个点',icon:'undo',shortcut:'Backspace',run:()=>{if(active&&!busy&&points.length){points.pop();redraw();}}},
      {label:'取消当前轮廓',icon:'close',shortcut:'Esc',run:()=>{if(active&&!busy){abandonPolygon();redraw();}}}
    ];
    const clean=(k,label,icon)=>shortcut(label,icon,cleaner.root.querySelector('[data-clean="'+k+'"]'));
    const picked=selection.length>0,hidden=viewport().cleanup?.count;
    return [
      ...(picked&&!erase.hidden?[shortcut('擦除选区','eraser',erase,'Delete')]:[]),
      ...(picked?[shortcut(impact.textContent,'fit',impact),shortcut('UV 再展开 · 4K','fit',master),shortcut('按选区填色','fillLayer',fill),
        shortcut('保存选区','save',save),shortcut('清除选区','close',clear),null]:[]),
      {label:'选择方式',icon:'polygonLasso',children:[['polygon','多边形'],['point','点选'],['rectangle','矩形'],['spatial','空间框'],['curveBox','曲面框']].map(([key,label])=>({
        label,icon:key==='point'?'selectable':key==='polygon'?'polygonLasso':'marquee',enabled:key!==tool.value,run:()=>{if(active&&!busy){tool.value=key;tool.onchange();}}
      }))},
      clean('auto','自动清理','wand'),clean('hide',picked?'隐藏选中':'点选隐藏','hidden'),
      ...(hidden?[clean('restore','点选恢复','eye'),clean('all','恢复全部','refresh')]:[]),null,
      {label:'选面设置',icon:'settings',run:()=>{if(active)palette.show();}},
      shortcut('退出选面','return',toggle,'Esc')
    ];
  }
  const regionsToggle=action('设计区域',()=>{if(!active)start();if(active)palette.showRegions();});
  return {toggle,unwrap,erase,start,contextItems,previewDraft:()=>createDraft(),settings:palette.toggle,pendingAction:palette.shortcut,regionsToggle,active:()=>active,stop,draft,comparisonHints:()=>active?{draft:draft(),anchorFace,edges:[...edgeSelection.values()]}:null,isEditing:()=>busy||spatial.pending||!!boardDraft||!!down||points.length>0};
}
