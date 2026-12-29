import {studioViewport} from './cli-studio-viewport.mjs';
import {textSource} from './decal-text-source.mjs';
import {mountToolOptions} from './compact-toolbar.mjs';
import {mountSurfaceDesignCompare} from './surface-design-compare.mjs';
import {mountSurfaceAgentPanel} from './surface-design-agent.mjs';
import {mountSurfaceDesignCompanion} from './surface-design-companion.mjs';
import {mountTextureBoard} from './texture-board.mjs';
import {bindGesture} from './ui-gesture.mjs';
import {updateTextureUsage} from './texture-resources.mjs';
import {textureLayout} from './texture-layout.mjs';
import {reduceMaterial} from './uv-selection-geometry.mjs';
import {createUVEditor} from './uv-editor.mjs';
import {registerEditorCommands} from './editor-commands.mjs';
import {createSourceMaterialFields} from './object-property-editor.mjs';
import {shadingMenu} from './object-shading.mjs';
import {axisField,formatTransformField} from './workspace-range.mjs';
import {enableResourceGridKeys,enableResourceSearchKeys,revealSelectedResource,resourcePreview} from './paint-library-preview.mjs';
import {filterSearch,searchTerms} from './search-picker.mjs';
import {retouchControls,retouchKey} from './chromove-retouch.mjs';
import {surfaceControls,selectionControls} from './area-paint-controls.mjs';
import {createDocumentEditor,createImagePanel} from './image-document-editors.mjs';
import {isSelectionAsset} from './uv-selection-region.mjs';
import {mountTextureSets,mountTextureLayerProperties} from './texture-set-editor.mjs';
import {createMaterialLayerEditor} from './material-layer-editor.mjs';
import {bindMaterialTile,syncFillAction} from './smart-material-placement.mjs';
import {paintChannels,channelSpecs} from './paint-channels.mjs';
import {renderChannel} from './paint-live-raster.mjs';
import {controlAction,headerControls,libraryBrowseControls,chromeButton,chromeMenu,areaIcons,createContextActions,setShortcutHints} from './area-chrome.mjs';
import {projectionIsCurrent} from './paint-surface-state.mjs';
import {createViewport} from './viewport3d.mjs';
import {modelPivotLabels} from './paint-model-transform.mjs';
import {createPaintModeling} from './paint-modeling.mjs';
import {createModelProportional} from './model-proportional.mjs';
import {createModelSnapping} from './model-snapping.mjs';
import {createObjectActions} from './model-object-actions.mjs';
import {createMeshSmoothingDialog} from './mesh-smoothing-dialog.mjs';
import {modelTemplates} from './model-templates.mjs';
import {createWeldPanel} from './mesh-weld-panel.mjs';
import {createMeshOperationDialog,meshLabels} from './mesh-operation-dialog.mjs';
import {createModelToolbar,createViewMarks} from './viewport-model-toolbar.mjs';
import {createViewportMarquee} from './paint-model-marquee.mjs';
import {createViewportDisplayControls} from './viewport-display-controls.mjs';
import {createModelViewportSidebar} from './model-viewport-sidebar.mjs';
import {createViewportSidebar} from './viewport-sidebar.mjs';
import {bindViewportViewPie} from './viewport-view-pie.mjs';
import {createSurfaceTools} from './paint-tools.mjs';
import {directedProjector} from './chromove-placement.mjs';
import {createSurfacePen,pathSource} from './chromove-surface-pen.mjs';
import {marker,trackPointer} from './chromove-linked-paint.mjs';
import {surfaceProjector} from './chromove-decal-chart.mjs';
import {mountSurface,linkedPaintSlots} from './chromove-surface-workflow.mjs';
import {mountSurfaceDesignSelection} from './surface-design-selection.mjs';
import {mountSurfaceDesignEditor} from './surface-design-editor.mjs';
import {chartThumb,orderedDraftHits} from './surface-design-hit-menu.mjs';
import {decalMembers,decalFrame} from './chromove-decal-group.mjs';
import {createDecalAdjustment,decalShortcut,containsDecal,decalHitMaps} from './chromove-decal-adjustment.mjs';
import {createShaderEditor} from './paint-shader-editor.mjs';
import {createMaterialMapDialog} from './material-map-dialog.mjs';
import {defaultLibraryMaterial,defaultBrushGraph} from './paint-library.mjs';
import {createBrushBinding} from './paint-brush-binding.mjs';
import {enhanceSelectMenu,syncSelectMenu} from './paint-select.mjs';
import {viewIcons} from './viewport-navigation-icons.mjs';
import {sameDeliveryCamera} from './paint-delivery-options.mjs';
import {bindViewDrag,bindAxisDrag,navigationCommand} from './viewport-navigation.mjs';
import {createViewportProjectViews} from './viewport-project-views.mjs';
import {registeredTextureSlots,registerTextureSlots} from './material-focus.mjs';
import {layerIsVisible,layerLockOwner,hasMaterialMask} from './paint-layer-tree.mjs';
import {workspaceIcons,optionIcons,channelMenuIcon} from './workspace-icons.mjs';
import {collectionSwitches,outlineSelectionReady,outlineAncestors,outlineBranches,outlineFoldLevel,outlineNameMatches,outlineRows,outlineStep} from './scene-outline.mjs';
import {regionItems} from './chromove-region-ai.mjs';
import {createSceneContextMenu} from './scene-context-menu.mjs';
import {objectClickSelection} from './paint-object-selection.mjs';
import {createPersonalShelf,personalImageType,readPersonalImage} from './personal-library-client.mjs';
import {startAssetDrag,endAssetDrag,hasAssetDrag,readAssetDrag} from './paint-asset-drag.mjs';
import {createShaderTargets} from './shader-targets.mjs';
import {compositionKey} from './text-input.mjs';
import {canvasDragPan,canvasWheelFactor,zoomCanvasPose} from './uv-selection-geometry.mjs';
import {createRenderSettingsEditor} from './render-settings-editor.mjs';
import {createLiveView,detailProgressText,sampleMaterialFrame} from './paint-live-view.mjs';
import {materialImageSources} from './image-documents.mjs';
import {viewportSamplingDefaults} from './viewport-sampling.mjs';
import {cameraFrameSize,cameraGuideMode,cameraGuideSelect,cameraGuideIcon} from './render-camera-frame.mjs';
import {createCameraPicker,createResolutionPicker} from './camera-hud.mjs';
import {renderObjectVisible,renderVisibilityPatch} from './render-visibility.mjs';
import {createRenderRegionGesture} from './render-region-gesture.mjs';
import {createCameraFocusGesture} from './camera-focus-gesture.mjs';
import {renderOpticsDefaults} from './render-optics.mjs';
import {createRenderResultEditor} from './render-result-editor.mjs';
import {checkRenderLighting,presetRenderLights,renderLightingDefaults,renderLightingLimits,renderLightLimit,resolvedLightKind} from './render-lighting.mjs';
import {renderBookmarkLimit} from './paint-delivery-options.mjs';
import {normalizeSceneCollections,collectionObjectIds,collectionSubtreeIds,collectionEffectiveFlags,objectEffectiveFlags,excludedObjectNames,unselectableObjectNames,holdoutObjectNames} from './scene-collections.mjs';
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e;};
function visible(control,on){control.hidden=!on;(control.closest('.custom-select')||control).hidden=!on;}
function button(text,action,title=text){const b=el('button','',text);b.type='button';b.title=title;b.onclick=action;return b;}
function choice(label,values,value,change){const s=el('select');s.setAttribute('aria-label',label);for(const [id,name] of values)s.append(new Option(name,id));s.value=value;s.onchange=()=>change(s.value);return s;}
async function saveSurfaceStroke(ctx,bridge,signal,valid,origin,operation){
  const {project}=ctx;
  const name=origin.brushSlot,strokes=bridge.materialStrokes;
  const check=()=>{
    const doc=project.document;
    if(signal.aborted||doc?.id!==origin.id||!valid()||project.textureView.hidden.has(name))
      throw Error('绘制目标已变化，笔触未写入');
    return doc;
  };
  if(strokes.size&&!await strokes.flush())throw Error('请先处理上一笔保存失败的问题');
  const doc=check();
  if(origin.modelSource!==doc.source.reviewSource)throw Error('模型已替换，笔触未写入');
  if(origin.linkedId){
    const stack=doc.source.material===name?doc.paint:doc.paint.textureSets?.[name];
    const layer=stack?.layers.find(l=>l.id===origin.linkedId);
    if(layer?.kind!=='paint'||layerLockOwner(stack.layers,layer)||!layerIsVisible(stack.layers,layer))
      throw Error('联合绘画层不可用，请检查锁定与可见性');
    const edit=operation(layer);
    if(!edit.stroke?.uv)throw Error('此处仅接受贴图画笔');
    const saved=await project.commands([{op:'textureSet',name,edit}],project.origin());
    return saved.revision;
  }
  if(doc.source.material!==name){
    let slot;
    if(!Object.hasOwn(doc.paint.textureSets??{},name)){
      let slots=registeredTextureSlots(doc);
      if(!slots){
        const response=await fetch('/api/projects/'+doc.id+'/paint/render-objects',{signal});
        const info=await response.json();
        if(!response.ok)throw Error(info.error);
        slots=info.textureSlots;registerTextureSlots(doc,slots);
      }
      slot=Object.hasOwn(slots??{},name)&&slots[name];
      if(!slot?.base)throw Error('该表面没有可绘制的 UV');
    }
    if(check()!==doc||project.selectTextureSet(name,undefined,'content',slot)===false||
        check().source.material!==name)throw Error('无法切换到落笔的纹理集，请先完成当前编辑');
    ctx.onChange();
  }
  let current=check(),layer=selectedLayer(project);
  // Routing a local brush to another material must never silently
  // promote it to a shared stroke via that material's remembered selection.
  const independent=l=>l?.kind==='paint'&&!l.id.startsWith('surface-');
  if(!independent(layer)){
    layer=current.paint.layers.findLast(independent);
    if(!layer){
      const ids=new Set(current.paint.layers.map(l=>l.id));
      const first=operation({channels:{color:true},values:{}});
      if(first.op!=='stroke'||first.target!=='material'||!first.stroke)throw Error('请使用材质画笔');
      const result=await project.commands([{op:'add',kind:'paint',parentId:null,
        patch:{name:'绘画图层'},initialStroke:first.stroke}],project.origin());
      // The stroke is already durable. A later selection must not replay it.
      current=project.document;
      if(!signal.aborted&&valid()&&current?.id===origin.id&&current.source.material===name&&current.revision===result.revision){
        layer=current.paint.layers.findLast(l=>!ids.has(l.id)&&l.kind==='paint');
        if(layer){
          project.selectLayer(layer.id);
          await bridge.selectSurfaceTarget(layer.id,'paint',{openViewport:false});
        }
      }
      return result.revision;
    }
  }
  if(!layer||layerLockOwner(current.paint.layers,layer)||!layerIsVisible(current.paint.layers,layer))
    throw Error('落点的绘画图层已锁定或隐藏，请先检查图层');
  if(project.layerId!==layer.id)project.selectLayer(layer.id);
  if(!await bridge.selectSurfaceTarget(layer.id,'paint',{openViewport:false})||
      check().source.material!==name||project.layerId!==layer.id||project.document.revision!==current.revision)
    throw Error('落点已更改，笔触未写入');
  const target={id:current.id,revision:current.revision,layerId:layer.id,target:'material'};
  if(!strokes.accepts(ctx.areaId,target))throw Error('该图层暂时无法接收笔触');
  strokes.submit(ctx.areaId,operation(layer),target);
  return await strokes.flush()?project.document.revision:null;
}

function selectedLayer(project){return project.document?.paint.layers.find(l=>l.id===project.layerId);}
function operation(graph,origin,basePatch){
  if(origin?.target)return {op:'library',library:origin.target.library,id:origin.target.id,action:'update',patch:{graph}};
  const edit=basePatch?{op:'base',patch:basePatch}:{op:'shader',graph};
  return origin?.textureSet?{op:'textureSet',name:origin.textureSet,edit}:edit;
}
function getResource(project,state){const t=state.pin||project.resource;if(!t)return null;const entries=project.document?.paint[t.library],item=entries&&Object.hasOwn(entries,t.id)?entries[t.id]:null;return item?{...t,...item}:null;}
function syncInspectionControl(control,inspection,doc){
  control.hidden=!inspection;
  if(!inspection)return;
  control.textContent=inspection.kind==='mask'?'退出蒙版查看':'退出图层独显';
  control.title=doc?.paint.layers.find(layer=>layer.id===inspection.id)?.name||control.textContent;
}
function materialPreviewText(frame,inspection,preview,revision){
  const request=frame?.request,size=request?.size;
  const actual=size?`${size} × ${size}${size===4096?' 4K'+(request.cached?' 缓存':''):''}`:'等待实时预览';
  const pending=inspection&&(inspection.kind==='mask'?request?.inspectMask:request?.isolatedLayer)!==inspection.id;
  const label=pending?'正在准备临时预览…':request?.inspectMask?'蒙版 ':request?.isolatedLayer?'独显 ':'';
  const state=preview?.error||preview?.phase==='error'?'　更新失败':preview?.phase==='retrying'?'　正在重试…':preview?.phase==='refining'?'　'+detailProgressText(preview):
    request&&request.revision!==revision?'　上一修订':'';
  return (pending?label:label+actual)+state;
}

// Scoped controls let the existing surface painter serve independent editor instances.
export function registerAreaEditors(registry,bridge){
  const viewportControllers=new Map();
  registry.register('viewport',ctx=>{
    const {host,project,state,onChange}=ctx,lifecycle=new AbortController(),signal=lifecycle.signal;
    const artworkPreview=ctx.workspaceName==='drawing';
    let mode=artworkPreview?'view':state.mode||'object',disposed=false,shown=true,loading=null,projectId=null,modelSource=null,revision=-1,activeSlot=null,frame=null,modelState=null,lastScene=null,placement=null,lastPointer=null,layerGeneration=0,modeGeneration=0;
    let picking=false,sampledBrush=null,pickerMessage='',navigating=false,wheelTimer=null,display,sidebar,textureMessage='';
    let scopedPlacement=null,scopedPlacementBusy=false;
    const scopedMode='scoped-decal',adjustmentMode='adjust-decal';
    let adjustment,armedAsset=null,dropPending=false;
    function showAdjustmentHint(){
      if(mode!==adjustmentMode||!adjustment?.active())return;
      // finish() syncs the numerical fields after release or cancel.
      if(adjustment.dragging())return;
      adjustBar.hidden=false;
      acceptDecal.disabled=cancelDecal.disabled=adjustment.saving();
      const state=adjustment.state();
      transformOptions.hidden=!!state.count||state.protect||adjustment.tool()!=='free';
      groupOptions.hidden=state.protect||adjustment.tool()!=='free';
      fitMembers.hidden=!state.count;
      fitMembers.setAttribute('aria-pressed',String(state.fitted));
      fitMembers.textContent=state.fitted?'取消逐层贴合':'逐层贴合';
      advancedTransform.hidden=!!state.count;
      if(groupOptions.hidden||state.count)advancedTransform.setAttribute('aria-expanded','false');
      for(const [name,input] of groupInputs){
        const label=name.length===1?'中心 '+name.toUpperCase():(state.count?'整体':'贴花')+(name==='scale'?'缩放':'旋转');
        input.setAttribute('aria-label',label);
        input.parentElement.firstChild.nodeValue=label;
      }
      for(const button of groupOptions.querySelectorAll('button'))button.disabled=adjustment.saving();
      const quick=adjustment.tool()==='move'&&!adjustment.dirty();
      acceptDecal.hidden=quick;
      for(const button of singleTools)button.hidden=(!!state.count||quick)&&!['follow','viewPlane'].includes(button.dataset.decalOption);
      for(const [name,input] of groupInputs){
        input.disabled=adjustment.saving();
        if(document.activeElement!==input)input.value=Number(state[name].toFixed(3));
      }
      for(const [name,node] of transformButtons){
        node.disabled=adjustment.saving();
        if(name!=='reset'){
          const active=name==='horizontal'?state.stretch[0]<0:name==='vertical'?state.stretch[1]<0:state[name];
          node.setAttribute('aria-pressed',String(active));
        }
      }
      zoneControls.hidden=!state.protect;
      if(document.activeElement!==zoneSize)zoneSize.value=state.radius;
      zoneSize.disabled=adjustment.saving();
      zoneInfo.textContent=state.zones+' / 32 处';
      transformButtons.get('clearGuards').disabled=!state.zones||adjustment.saving();
      for(const [i,input] of bendInputs.entries()){
        input.disabled=adjustment.saving();
        if(document.activeElement!==input)input.value=state.bend[i];
      }
      for(const [i,input] of axisInputs.entries()){
        input.disabled=adjustment.saving();
        if(document.activeElement!==input)input.value=Math.round(Math.abs(state.stretch[i])*1000)/10;
      }
      status.textContent=adjustment.saving()?'正在保存贴花…':state.protect?
        (state.truncated?'高密度模型仅显示部分范围 · ':'')+'青色为投射范围 · 单击加保护，点红区移除 · 以实际贴图为准':!adjustment.visible()?
        '转动或缩放视图找回贴花 · Esc 取消':state.count?
        '联合变换 · '+state.count+' 层 · '+(state.follow?'随形移动':state.viewPlane?'视图平移':'投射平面')+' · 四角等比 · 圆点旋转'+(adjustment.tool()==='free'?' · Enter 确认':' · 松手保存'):adjustment.tool()==='move'?
        (state.follow?'随形移动':state.viewPlane?'视图平移':'投射平面')+' · Alt 拖框复制 · 拖动中 Ctrl 暂停吸附 · Ctrl+T 变换':
        (state.crop?'橙色边点裁切 · 向外拖动可恢复':'四角等比 · 边点拉伸 · 圆点旋转')+' · Enter 确认 · Esc 取消';
      status.title=status.textContent;
    }
    function jointSelection(){
      const ids=bridge.layerSelection();
      return ids.length>1||selectedLayer(project)?.kind==='group'?ids:null;
    }
    function syncGroupBar(){
      syncDesignActions();
      const ids=jointSelection();
      view.toggleAttribute('data-group-selection',!!ids);
      groupBar.hidden=true;
      if(!ids||mode!=='view'||artworkPreview||!shown||armedAsset||!project.document)return;
      try{
        const members=decalMembers(project.document,ids);
        groupLabel.textContent=members.length+' 层贴花';
        groupBar.hidden=false;
      }catch{} // Mixed selections retain their normal layer actions.
    }
    function selectHit(layer,event){
      if(event.ctrlKey||event.metaKey){
        bridge.selectMaterialLayer(layer.id,event);
        event.preventDefault();event.stopImmediatePropagation();return false;
      }
      const ids=jointSelection();
      if(ids){
        try{if(decalMembers(project.document,ids).includes(layer))return true;}catch{}
      }
      project.selectLayer(layer.id);bridge.revealPlacedLayer(layer);
      return true;
    }
    function startDecalAdjustment(tool){
      if(artworkPreview)return false;
      const doc=project.document,layer=selectedLayer(project);
      if(!layer||view.dataset.state!=='ready')return false;
      const ids=jointSelection();
      if(!ids&&!layer.projector)return tool==='free'&&!!surfaceWorkflow?.transform();
      if(bridge.busy()||modeler.isDragging()||painter.isEditing())return true;
      let group=null;
      if(ids){
        try{group=decalFrame(decalMembers(doc,ids),doc.paint.assets);}
        catch(error){ctx.error(error);return true;}
      }else if(!layerIsVisible(doc.paint.layers,layer)||layerLockOwner(doc.paint.layers,layer)||!projectionIsCurrent(doc,layer)){
        ctx.error(Error('请选择可见、未锁定且绑定当前模型的贴花层'));return true;
      }
      if(mode!==adjustmentMode){
        advancedTransform.setAttribute('aria-expanded','false');
        setMode(adjustmentMode);
      }
      project.setEditorDomain('material');
      const origin={...project.origin(),layerId:layer.id,selection:JSON.stringify(bridge.layerSelection())};
      adjustment.start(origin,group?.projector??layer.projector,doc.paint.assets[layer.image],tool,group);
      view.querySelector('canvas')?.focus({preventScroll:true});
      return true;
    }
    function armAsset(id,twoPoint=false){
      if(artworkPreview)return false;
      const doc=project.document;
      if(!doc?.paint.assets[id]||view.dataset.state!=='ready')return false;
      if(modeler.isDragging()||painter.isEditing()||adjustment.dirty()||dropPending||scopedPlacementBusy){
        ctx.error(Error('请先确认或取消当前编辑'));return false;
      }
      project.setEditorDomain('material');
      setMode(twoPoint?scopedMode:'place');
      placement=null;scopedPlacement=null;
      armedAsset={id,projectId:doc.id,revision:doc.revision};
      showPlacementHint();
      view.querySelector('canvas')?.focus({preventScroll:true});
      return true;
    }
    function showPlacementHint(){
      if(armedAsset&&!scopedPlacement){
        status.textContent=(paired&&mode!==scopedMode?'点击模型或 UV 放置「':'点击模型放置「')+bridge.assetTitle(armedAsset.id)+'」 · Esc 取消';
        status.title=status.textContent;return;
      }
      if(mode!==scopedMode)return;
      status.textContent=scopedPlacementBusy?'正在放置贴花…':scopedPlacement?
        '点第二点定向 · Alt＋点击标记保护面（'+scopedPlacement.protected.length+'） · Esc 取消':
        '拖入素材确定落点 · Esc 取消';
      status.title=status.textContent;
    }
    async function finishScopedPlacement(second){
      const draft=scopedPlacement;
      if(!draft||scopedPlacementBusy)return;
      const current=project.origin();
      if(current?.id!==draft.origin.id||current?.revision!==draft.origin.revision){
        scopedPlacement=null;showPlacementHint();throw Error('工程已变更，请重新拖入素材');
      }
      const projector=directedProjector(draft.projector,draft.first,second);
      scopedPlacementBusy=true;showPlacementHint();
      try{
        const result=await project.commands([{op:'addScopedDecal',parentId:draft.parentId,
          patch:{name:draft.name,image:draft.image,projector},
          hit:[...draft.first.point,...draft.first.normal],protectedHits:draft.protected}],draft.origin);
        if(disposed||scopedPlacement!==draft||project.document?.id!==draft.origin.id)return;
        const added=result.paint.layers.find(layer=>!draft.existing.has(layer.id));
        if(added&&project.layerId===draft.selectedLayerId&&project.document.paint.layers.some(layer=>layer.id===added.id)){
          project.selectLayer(added.id);bridge.revealPlacedLayer(added);
        }
        setMode('view');
        if(added&&project.layerId===added.id)startDecalAdjustment('move');
      }finally{
        scopedPlacementBusy=false;showPlacementHint();
      }
    }
    const projectViews=createViewportProjectViews(state,bridge.legacyCameraProject);
    let cameraFrame=false,returnCamera=null,renderPaused=false,projectCameraView=false,projectCameraKey='';
    let surfaceToRestore=null,cameraLocked=false,framePan=[0,0],frameZoom=1,frameAspect=null;
    function rememberView(){
      if(projectId&&view.dataset.state==='ready')projectViews.remember(projectId,{
        camera:viewport.readCamera(),cameraFrame,returnCamera,projectCameraView,renderPaused,
        surface:mode==='view'?viewport.pickedSurface():null
      });
    }
    const inModeling=()=>mode==='object'||mode==='edit';
    const toolbar=el('div','editor-toolbar'),view=el('div','editor-viewport'),axis=el('div','vp-axis'),status=el('output','editor-message editor-status-text');axis.dataset.axisSpace='blender';
    const stage=el('div','editor-viewport-stage'),frameCaption=el('span','camera-frame-caption');
    const cameraHud=el('div','camera-frame-hud');cameraHud.hidden=true;
    const cameraHudPrev=button('◀',()=>void cycleCamera(-1).catch(ctx.error),'上一个摄像机 · [');
    cameraHudPrev.className='camera-hud-step';cameraHudPrev.setAttribute('aria-label','上一个摄像机');
    const cameraHudPick=el('select','camera-hud-picker');
    const cameraHudNext=button('▶',()=>void cycleCamera(1).catch(ctx.error),'下一个摄像机 · ]');
    cameraHudNext.className='camera-hud-step';cameraHudNext.setAttribute('aria-label','下一个摄像机');
    const cameraHudLock=button('锁定跟随',()=>{cameraLocked=!cameraLocked;syncCameraFrame();},'拖动视口直接调整此相机视角');
    cameraHudLock.className='camera-hud-lock';
    const cameraHudGuide=cameraGuideSelect(project,'构图参考线',true);
    const cameraHudSize=button('',null);
    cameraHudSize.className='camera-hud-size';
    const cameraHudExit=button('✕',()=>toggleProjectFrame(),'退出相机视图 · 小键盘 0');
    cameraHudExit.className='camera-hud-exit';cameraHudExit.setAttribute('aria-label','退出相机视图');
    cameraHud.append(cameraHudPrev,cameraHudPick,cameraHudNext,el('span','camera-hud-sep'),cameraHudLock,cameraHudGuide,cameraHudSize,cameraHudExit);
    const syncCameraPicker=createCameraPicker(cameraHudPick,id=>activateCamera(id,{enterView:true,toggleIfActive:false}),ctx.error);
    enhanceSelectMenu(cameraHudGuide,{optionIcon:cameraGuideIcon});
    const cameraGuidesOverlay=el('div','camera-frame-guides');
    cameraGuidesOverlay.innerHTML='<svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none"><path vector-effect="non-scaling-stroke" fill="none"/></svg>';
    const guideLines=cameraGuidesOverlay.querySelector('path');
    cameraGuidesOverlay.setAttribute('aria-hidden','true');cameraGuidesOverlay.hidden=true;
    view.append(cameraGuidesOverlay);
    stage.append(view,frameCaption,cameraHud,axis);frameCaption.hidden=true;
    const syncResolutionPicker=createResolutionPicker(cameraHudSize,bridge.renderSettings,signal);
    const controls=surfaceControls(view),elements=controls.elements;elements['brush-uv-radius'].closest('label').hidden=true;
    let surfaceDesign=null,surfaceDesignEditor=null;
    const surfaceWorkflow=ctx.workspaceName==='material'&&mountSurface({
      ctx,bridge,toolbar,stage:view,signal,view:()=>viewport,projector:hit=>painter.projectorAt(hit),
      leavePaint:()=>{if(mode==='paint')setMode('view');},
      paintInView:radius=>{
        if(radius)painter.setSettings({...painter.getSettings(),worldRadius:radius});
        return chooseMode('paint');
      },
      routeLinked:(hit,layer)=>decalAt(hit)?.id===layer.id,
      valid:()=>shown&&!view.hasAttribute('data-model-marquee')&&!artworkPreview&&!dropPending&&!adjustment.dirty()&&!modeler.isDragging()&&
        !painter.isEditing()&&!bridge.materialPreview().inspection&&['view','place',adjustmentMode].includes(mode),
      ink:()=>({...painter.getSettings(),erase:elements['brush-erase'].checked})
    });
    const alphaMaps=decalHitMaps(signal);
    let paired=false;
    const modelMarker=marker(view);
    trackPointer(view,signal,p=>{
      if(!paired)return;
      bridge.linkedHit(p?viewport.pickTargetUV(p.x,p.y):null);
    });
    view.addEventListener('viewport-camera',()=>modelMarker(),{signal});
    function receivesHit(layer,hit){
      if(!hit.sourceMaterial)return true;
      if(!layer?.id.startsWith('surface-'))return false;
      const doc=project.document,stack=doc.paint.textureSets?.[hit.sourceMaterial];
      const other=stack?.layers.find(l=>l.id===layer.id);
      return !!other?.projector&&other.image===layer.image&&other.opacity!==0&&
        layerIsVisible(stack.layers,other)&&!layerLockOwner(stack.layers,other)&&projectionIsCurrent(doc,other);
    }
    function pickMovement(x,y,draft){
      const hit=viewport.pickTargetUV(x,y,true);
      if(!hit?.sourceMaterial)return hit;
      const members=draft.group?.members??[selectedLayer(project)];
      return members.every(l=>receivesHit(l,hit))?hit:null;
    }
    function pickDecal(event){
      const hit=viewport.pickTargetUV(event.clientX,event.clientY,true);
      if(paired)bridge.linkedHit(hit?.sourceMaterial?null:hit,true);
      return decalAt(hit);
    }
    function decalAt(hit){
      const doc=project.document;
      if(!hit||!doc)return null;
      const layers=doc.paint.layers;
      return layers.findLast(layer=>layer.projector&&layer.opacity!==0&&receivesHit(layer,hit)&&
        layerIsVisible(layers,layer)&&!layerLockOwner(layers,layer)&&projectionIsCurrent(doc,layer)&&
        containsDecal(hit,layer.projector,doc.paint.assets[layer.image],alphaMaps.get(layer.image)));
    }
    view.addEventListener('pointerdown',event=>{
      if(mode==='surface-design'||marquee.isArmed()||artworkPreview||event.button!==0||event.target.tagName!=='CANVAS'||event.altKey||
         view.dataset.renderPhase==='paused'||regionGesture.armed()||focusGesture.armed()||picking)return;
      if(armedAsset&&!scopedPlacement){
        event.preventDefault();event.stopImmediatePropagation();
        if(armedAsset.projectId!==project.document?.id||armedAsset.revision!==project.document.revision){
          setMode('view');ctx.error(Error('工程已变化，请重新选择素材'));return;
        }
        placeAsset(armedAsset,event.clientX,event.clientY);
        return;
      }
      if(mode===adjustmentMode&&adjustment.active()){
        if(adjustment.tool()==='free'&&adjustment.visible()){
          adjustment.begin(event,'outside');return;
        }
        if(adjustment.dirty()){
          event.preventDefault();event.stopImmediatePropagation();
          void adjustment.apply();return;
        }
        adjustment.cancel();
      }
      if(mode!=='view'||bridge.busy()||painter.isEditing()||modeler.isDragging()||bridge.materialPreview().inspection)return;
      const layer=pickDecal(event);
      if(!layer)return;
      if(selectHit(layer,event)&&startDecalAdjustment('move'))adjustment.begin(event,'move');
    },{capture:true,signal});
    for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture']){
      view.addEventListener(type,event=>{
        if(mode==='surface-design'||!bridge.textureSetBrush?.pointer(event,view,viewport))return;
        event.preventDefault();event.stopImmediatePropagation();
      },{capture:true,signal});
    }
    view.addEventListener('pointerdown',event=>{
      if(mode!==scopedMode||event.button!==0||event.target.tagName!=='CANVAS')return;
      event.preventDefault();event.stopImmediatePropagation();event.target.focus({preventScroll:true});
      if(scopedPlacementBusy||!scopedPlacement)return;
      const hit=viewport.pickTargetUV(event.clientX,event.clientY);
      if(!hit){ctx.error(Error('请点选目标材质的可见表面'));return;}
      if(event.altKey){
        if(scopedPlacement.protected.length===8){ctx.error(Error('已标记八个保护面；可按 Esc 重新放置'));return;}
        scopedPlacement.protected.push([...hit.point,...hit.normal]);showPlacementHint();return;
      }
      void finishScopedPlacement(hit).catch(ctx.error);
    },{capture:true,signal});
    view.addEventListener('pointermove',event=>{
      if(event.target.tagName==='CANVAS'){
        lastPointer={clientX:event.clientX,clientY:event.clientY};
        if((mode==='object'||mode==='view')&&!navigating&&!modeler.isDragging()&&!marquee.isDragging()&&!painter.isEditing())
          viewport.hoverSceneHelper(event);
      }
    },{signal});
    view.addEventListener('pointerleave',()=>{lastPointer=null;viewport.hoverSceneHelper(null);},{signal});
    view.addEventListener('dragover',event=>{if(hasAssetDrag(event.dataTransfer)||event.dataTransfer.types.includes(personalImageType)||event.dataTransfer.types.includes('Files')){event.preventDefault();event.dataTransfer.dropEffect='copy';}},{signal});
    view.addEventListener('drop',event=>dropAsset(event),{signal});
    function dropAsset(event,uvHit=null){
      if(artworkPreview){event.preventDefault();event.stopPropagation();return;}
      if(event.dataTransfer.files.length){
        event.preventDefault();event.stopPropagation();
        const {clientX,clientY}=event,files=[...event.dataTransfer.files];
        const id=project.document?.id,generation=modeGeneration;
        const hit=uvHit||viewport.pickTargetUV(clientX,clientY,true);
        if(!hit){ctx.error(Error('请拖到可见模型表面'));return;}
        const material=project.document?.source.material,focusEpoch=project.materialFocusEpoch;
        void bridge.importModelImages(files).then(asset=>{
          if(!asset||disposed||project.document?.id!==id||generation!==modeGeneration)return;
          if(files.length===1){
            if(project.document.source.material!==material||focusEpoch!==project.materialFocusEpoch)throw Error('材质已切换，图片已入库，请重新放置');
            placeAsset({id:asset},clientX,clientY,hit);
          }
          else bridge.openAssetLibrary();
        }).catch(ctx.error);
        return;
      }
      if(event.dataTransfer.types.includes(personalImageType)){
        event.preventDefault();event.stopPropagation();
        const drag=readPersonalImage(event.dataTransfer,project.document);
        if(!drag){ctx.error(Error('工程或个人库有变动，请重新拖动'));return;}
        if(dropPending||scopedPlacementBusy||adjustment.dirty()||modeler.isDragging()||painter.isEditing()||bridge.busy()){
          ctx.error(Error('请先确认或取消当前编辑'));return;
        }
        const {clientX:x,clientY:y}=event,hit=uvHit||viewport.pickTargetUV(x,y,true);
        if(!hit){ctx.error(Error('请把图片拖到可见模型表面'));return;}
        if(!hit.sourceMaterial&&!bridge.canAddMaterialLayer()){ctx.error(Error('当前图层组无法新建贴花'));return;}
        const projectId=project.document.id,selected=project.layerId,generation=modeGeneration,focusEpoch=project.materialFocusEpoch;
        dropPending=true;
        void bridge.importShelfImage(drag.item,drag.revision).then(id=>{
          dropPending=false;
          if(disposed||project.document?.id!==projectId)return;
          if(!id)throw Error('无法导入，请确认当前编辑后重试');
          if(!shown||modeGeneration!==generation||project.layerId!==selected||project.materialFocusEpoch!==focusEpoch||!project.document.paint.assets[id])
            throw Error('编辑状态已变化，图片已入库，请重新放置');
          placeAsset({id},x,y,hit);
        }).catch(error=>{dropPending=false;ctx.error(error);});
        return;
      }
      if(!hasAssetDrag(event.dataTransfer))return;event.preventDefault();
      const dragged=readAssetDrag(event.dataTransfer,project.document,true);if(!dragged){ctx.error(Error('素材所属工程或修订已变化，请重新拖动'));return;}
      placeAsset(dragged,event.clientX,event.clientY,uvHit);
    }
    function uvPlacement(u,v){
      if(!paired||!shown||artworkPreview||mode===scopedMode||bridge.materialPreview().inspection){
        ctx.error(Error('请在双视图的当前材质上放置普通贴花'));return null;
      }
      const hits=viewport.traceUV(u,v,true,project.document.source.material);
      if(!hits.length){
        ctx.error(Error('请拖到有映射的 UV 区域'));return null;
      }
      return {...hits[0],u,v,fromUV:true};
    }
    function placeAsset(dragged,clientX,clientY,dropHit=null){
      if(dropPending||scopedPlacementBusy||adjustment.dirty()||modeler.isDragging()||painter.isEditing()||bridge.busy()){
        ctx.error(Error('请先确认或取消当前编辑'));return;
      }
      const hit=dropHit||viewport.pickTargetUV(clientX,clientY,true);if(!hit){ctx.error(Error('请把贴花放在目标材质的可见表面'));return;}
      if(surfaceWorkflow&&mode!==scopedMode&&(surfaceWorkflow.custom()||hit.sourceMaterial)){
        setMode('view');dropPending=true;
        void surfaceWorkflow.place(dragged.id,hit,hit.sourceMaterial||project.document.source.material)
          .catch(ctx.error).finally(()=>{dropPending=false;});return;
      }
      const origin=project.origin(),selected=project.layerId,name=bridge.assetTitle(dragged.id);
      const base=painter.projectorAt(hit),projector=hit.fromUV?surfaceProjector(hit,base):base;
      const parentId=hit.sourceMaterial?null:bridge.materialLayerOperation('decal').parentId;
      if(!hit.sourceMaterial&&!bridge.canAddMaterialLayer()){
        ctx.error(Error('当前图层组无法新建贴花，请解锁或选择其他图层组'));return;
      }
      if(mode===scopedMode){
        if(scopedPlacementBusy)return;
        if(hit.sourceMaterial){ctx.error(Error('请将贴花拖到当前涂装材质'));return;}
        scopedPlacement=null;
        scopedPlacementBusy=true;showPlacementHint();
        const generation=modeGeneration;
        void bridge.validateSurface(hit,origin).then(()=>{
          if(disposed||mode!==scopedMode||generation!==modeGeneration||
            project.document?.id!==origin.id||project.document.revision!==origin.revision)return;
          armedAsset=null;
          scopedPlacement={first:hit,projector,origin,name,image:dragged.id,parentId,selectedLayerId:selected,protected:[],
            existing:new Set(project.document.paint.layers.map(layer=>layer.id))};
          view.querySelector('canvas')?.focus({preventScroll:true});
        }).catch(ctx.error).finally(()=>{scopedPlacementBusy=false;showPlacementHint();});
        return;
      }
      setMode('view');
      if(hit.sourceMaterial){
        if(project.document.textureSetName||Object.hasOwn(project.document.paint.textureSets??{},hit.sourceMaterial)){
          ctx.error(Error('请先在纹理集中选择「'+hit.sourceMaterial+'」'));return;
        }
        void bridge.placeSourceMark(origin,hit.sourceMaterial,dragged.id,projector).catch(ctx.error);return;
      }
      const before=new Set(project.document.paint.layers.map(layer=>layer.id));
      dropPending=true;
      const generation=modeGeneration;
      void bridge.validateSurface(hit,origin).then(()=>project.commands([
        {op:'add',kind:'decal',parentId,patch:{image:dragged.id,name,projector}}
      ],origin)).then(doc=>{
        if(disposed||project.document?.id!==origin.id||project.layerId!==selected)return;
        const added=doc.paint.layers.find(layer=>!before.has(layer.id));
        if(added&&project.document.paint.layers.some(layer=>layer.id===added.id)){
          project.selectLayer(added.id);bridge.revealPlacedLayer(added);
          if(modeGeneration===generation)startDecalAdjustment('move');
        }
      }).catch(ctx.error).finally(()=>{dropPending=false;});
    }
    const modes=choice('交互模式',[['object','物体模式'],['edit','编辑模式'],['paint','画笔'],['mask','蒙版画笔'],['fill','填充蒙版'],['place','放置贴花'],[scopedMode,'两点定位贴花'],[adjustmentMode,'自由变换贴花'],['view','移动']],mode,next=>void chooseMode(next));
    modes.querySelector('option[value="adjust-decal"]').dataset.shortcut='Ctrl+T';
    const elementModes=[['vertex','顶点','1'],['edge','边','2'],['face','面','3']];
    let selectedElement=state.element||'vertex';
    const component=el('div','mesh-element-modes');
    component.setAttribute('role','group');
    component.setAttribute('aria-label','选择类型');
    function chooseElement(value){
      if(mode!=='edit'||view.dataset.state!=='ready'||modeler.isDragging())return;
      modeler.setElement(value);
      if(modelState?.element===value&&selectedElement!==value){selectedElement=value;onChange();}
    }
    for(const [value,label,key] of elementModes){
      const control=button('',()=>{
        chooseElement(value);
        view.querySelector('canvas')?.focus({preventScroll:true});
      },'选择'+label+' · '+key);
      chromeButton(control,value+'Select','选择'+label);
      control.dataset.element=value;
      control.setAttribute('aria-keyshortcuts',key);
      control.setAttribute('aria-pressed',String(value===selectedElement));
      control.disabled=true;
      component.append(control);
    }
    function resetNumeric(){for(const i of axes){formatTransformField(i,tool.value,['glb','gltf'].includes(project.document?.source.format)?' m':'');i.value=tool.value==='scale'?'1':'0';}}
    let viewportTool=state.viewportTool||'select',boxOperation=state.boxOperation||'replace',railHidden=false;
    const isTransformTool=value=>['translate','rotate','scale'].includes(value);
    let toolOverlays=true,transformHandles=true;
    const selectionInfo=el('span','model-selection-readout');
    const shortcutHints=el('span','editor-shortcut-hints');shortcutHints.setAttribute('aria-hidden','true');
    const modelTools=createModelToolbar(activateTool,operation=>{
      boxOperation=operation;syncToolUI();view.querySelector('canvas')?.focus({preventScroll:true});onChange();
    },type=>{
      if(!inModeling()||mode!=='edit'||bridge.busy()||modeler.isDragging())return;
      const op=modeler.meshOperation(type);
      if(op){void openMesh(op).catch(ctx.error);return;}
      const targetElement={extrude:'face',inset:'face',bevel:'edge',loop:'edge',weld:'vertex'}[type];
      const elementLabel={face:'面',edge:'边',vertex:'点'}[targetElement];
      const actionLabel={extrude:'挤出 (E)',inset:'内插 (I)',bevel:'倒角 (Ctrl+B)',loop:'环切 (Ctrl+R)',weld:'合并顶点'}[type];
      if(targetElement&&selectedElement!==targetElement)chooseElement(targetElement);
      status.textContent=`已切到${elementLabel}选择：选中${elementLabel}后即可${actionLabel}`;
      view.querySelector('canvas')?.focus({preventScroll:true});
    });
    stage.append(modelTools.rail,selectionInfo);
    function syncToolUI(){
      const modeling=inModeling(),ready=view.dataset.state==='ready';
      stage.toggleAttribute('data-model-tools',modeling&&ready&&!railHidden);
      modelTools.rail.hidden=!modeling||!ready||railHidden;
      numeric.hidden=!modeling||!ready;
      modelTools.options.hidden=!modeling||viewportTool!=='select';
      view.dataset.modelTool=modeling?viewportTool:'';
      const statusTool=modeling&&viewportTool!=='select'?viewportTool:mode;
      if(ctx.root.dataset.statusTool!==statusTool)ctx.root.dataset.statusTool=statusTool;
      numeric.toggleAttribute('data-selection-tool',modeling&&!isTransformTool(viewportTool));
      markOptions.hidden=!modeling||!['annotate','measure'].includes(viewportTool);
      clearMarks.textContent=viewportTool==='measure'?'清除测量':'清除标注';
      cursorOptions.hidden=!modeling||viewportTool!=='cursor';
      selectionInfo.hidden=!modeling||!ready||!modelState?.selectedIds.length;
      if(!selectionInfo.hidden){
        const name=modelState.sceneItems.find(o=>o.id===modelState.activeId)?.label;
        selectionInfo.textContent='('+modelState.selectedIds.length+') 场景集合'+(name?' | '+(project.document?.paint.objectNames?.[name]||name):'');
      }
      modelTools.sync(viewportTool,boxOperation,ready&&!modelState?.dragging,{
        visible:modeling&&mode==='edit',
        available:type=>!bridge.busy()&&!!modeler?.meshOperation?.(type)
      });
      sidebar?.refresh();
      const toolWrap=tool?.closest('.custom-select');
      if(toolWrap){
        const inactive=modeling&&!isTransformTool(viewportTool);
        toolWrap.toggleAttribute('data-tool-inactive',inactive);
        tool.title=inactive?'默认变换工具 · 当前为'+({select:'框选',cursor:'游标',annotate:'标注',measure:'测量'}[viewportTool]||'其他')+'工具，点击可切回变换':'变换工具 · G / R / S';
        syncSelectMenu(tool);
      }
      if(shortcutHints){
        const hints=modeling
          ?(mode==='edit'
            ?[['1/2/3','点边面'],['E','挤出'],['I','内插'],['Ctrl+B','倒角'],['Ctrl+R','环切'],['Tab','物体']]
            :[['G/R/S','变换'],['Shift+A','添加'],['Tab','编辑']])
          :(mode==='paint'||mode==='mask'
            ?[['X','黑白'],['C','切通道'],['M','材质']]
            :[['C','切通道'],['M','材质']]);
        setShortcutHints(shortcutHints,hints);
      }
    }
    function syncHandles(){
      modeler.setDisplayHelpers({overlays:toolOverlays,transform:transformHandles&&isTransformTool(viewportTool),wire:display?.mode==='wire'});
    }
    function activateTool(value,focusViewport=true){
      if(!inModeling()||modeler.isDragging()||marquee.isDragging())return;
      marquee.cancel();marks.cancel();viewportTool=value;
      if(isTransformTool(value)){
        tool.value=value;syncSelectMenu(tool);modeler.setTool(value);resetNumeric();
      }
      syncHandles();syncToolUI();syncViewportSceneHelpers();
      if(focusViewport)view.querySelector('canvas')?.focus({preventScroll:true});
      onChange();
    }
    const tool=choice('变换工具',[['translate','移动'],['rotate','旋转'],['scale','缩放']],state.tool||'translate',value=>activateTool(value,false));
    for(const option of tool.options)option.dataset.shortcut={translate:'G',rotate:'R',scale:'S'}[option.value];
    const orientation=choice('变换坐标系',[['global','全局'],['local','局部']],state.orientation==='local'?'local':'global',value=>{
      if(!modeler.setOrientation(value)){orientation.value=modelState?.orientation||'global';syncSelectMenu(orientation);return;}
      resetNumeric();onChange();
    });
    const transformPivot=choice('变换枢轴',Object.entries(modelPivotLabels),Object.hasOwn(modelPivotLabels,state.pivot)?state.pivot:'median',value=>{
      if(!modeler.setPivot(value)){transformPivot.value=modelState?.pivotMode||'median';syncSelectMenu(transformPivot);return;}
      resetNumeric();syncSceneCursor();onChange();
    });
    const cursorMenu=createContextActions('三维游标',ctx.error);
    const selectionMenu=createContextActions('建模选择',ctx.error,'model-command-list');
    const viewportMenu=createContextActions('视图操作',ctx.error);
    const meshMenu=createContextActions('建模操作',ctx.error,'model-command-list');
    const viewMenu=createContextActions('视图',ctx.error,'model-command-list');
    const addMenu=createContextActions('添加',ctx.error,'model-command-list');
    function commandHeading(label,menu,items){
      const trigger=button(label,()=>{
        const rect=trigger.getBoundingClientRect();
        menu.open({clientX:rect.left,clientY:rect.bottom},null,items());
      });
      menu.bindTrigger(trigger);
      return trigger;
    }
    function viewItems(){
      const doc=project.document,list=doc?.paint.renderBookmarks||[],mainCam=doc?.paint.renderCamera;
      const activeBm=mainCam?list.find(b=>sameDeliveryCamera(b.camera,mainCam)):null;
      const selCam=project.sceneElement?.kind==='camera'?project.sceneElement.id:null;
      const cameraChildren=[
        {label:cameraFrame?'退出相机视图':'进入活动相机视图',icon:'renderCamera',shortcut:'小键盘 0',enabled:!frameButton.disabled,run:()=>toggleProjectFrame()},
        {label:'将所选相机设为活动摄像机',icon:'renderCamera',shortcut:'Ctrl+0',enabled:!!selCam&&!bridge.busy(),run:()=>activateCamera(selCam,{enterView:true,toggleIfActive:false})},
        {label:'将活动摄像机对齐到当前视角',icon:'focus',shortcut:'Ctrl+Alt+0',enabled:view.dataset.state==='ready'&&!bridge.busy(),run:()=>alignActiveCameraToView()}
      ];
      if(list.length||(mainCam&&!activeBm)){
        cameraChildren.push(null);
        if(mainCam&&!activeBm){
          cameraChildren.push({label:'摄像机（当前活动）',icon:'renderCamera',run:()=>activateCamera('main',{enterView:true,toggleIfActive:false})});
        }
        for(const entry of list){
          cameraChildren.push({
            label:entry.name+(activeBm?.id===entry.id?'（活动）':''),
            icon:'renderCamera',
            run:()=>activateCamera(entry.id,{enterView:true,toggleIfActive:false})
          });
        }
      }
      return [
        {label:'适应整个模型',icon:'fit',run:()=>navigate('fit')},
        {label:'聚焦所选',icon:'focus',shortcut:'.',enabled:!!modelState?.hasTransformTarget,run:()=>navigate('focus')},null,
        {label:'前视图',icon:'axes',run:()=>navigate('front')},{label:'右视图',icon:'axes',run:()=>navigate('right')},{label:'顶视图',icon:'axes',run:()=>navigate('top')},null,
        {label:'透视／正交',icon:'world',run:()=>navigate('projection')},
        {label:'视图朝向',icon:'axes',enabled:!cameraFrame&&!viewport.readViewSettings().orbitLocked,children:[
          {label:'逆时针转 90°',shortcut:'Ctrl + 小键盘 4',run:()=>viewport.rollView(-1)},
          {label:'顺时针转 90°',shortcut:'Ctrl + 小键盘 6',run:()=>viewport.rollView(1)},null,
          {label:'将顶视画面上方记为前方',enabled:view.dataset.cameraView==='top',run:()=>viewport.rollView('remember')},
          {label:'恢复默认前方',run:()=>viewport.rollView('reset')}
        ]},
        {label:'摄像机',icon:'renderCamera',children:cameraChildren},null,
        {label:sidebar?.isOpen()?'隐藏侧边栏':'显示侧边栏',icon:'axes',shortcut:'N',run:()=>sidebar?.toggle()}
      ];
    }
    const viewButton=commandHeading('视图',viewMenu,viewItems);
    viewButton.title='视图 · 按数字 1 左侧的键打开视角轮盘';
    function canAddPrimitive(){
      const doc=project.document;
      return inModeling()&&doc?.source.format==='glb'&&!doc.source.preservedSurface&&view.dataset.state==='ready'&&
        !modelState?.dragging&&(mode==='object'||Number.isInteger(modelState?.activeId)&&modelState.activeId>=0);
    }
    async function addPrimitive(shape){
      await weld.finish();
      const origin=project.origin(),position=project.document.paint.sceneCursor??[0,0,0];
      const node=mode==='edit'?modelState.activeId:null;
      return bridge.editMesh(origin,{operation:{type:'addPrimitive',shape,position,node}},doc=>{
        if(project.document?.id!==origin.id)return;
        modeler.reselectMesh(doc);
        view.querySelector('canvas')?.focus({preventScroll:true});
      });
    }
    const blenderLightTemplates=[
      {kind:'point',label:'点光',icon:'lightPoint',width:.14,height:.14,intensity:4.5,color:'#fffaf2'},
      {kind:'sun',label:'日光',icon:'lightSun',width:.45,height:.45,intensity:5.5,color:'#fff4de',position:[3.2,-2.4,4.8]},
      {kind:'spot',label:'聚光',icon:'lightSpot',width:.35,height:.35,intensity:3.8,color:'#ffffff',position:[1.2,-2.2,2.8]},
      {kind:'area',label:'面光',icon:'lightArea',width:1.6,height:1.2,intensity:1.8,color:'#ffffff'}
    ];
    async function addSceneLight(spec){
      const origin=project.origin();if(!origin||bridge.busy())return;
      const current=project.document?.paint.renderLighting||renderLightingDefaults;
      const base=current.preset==='custom'?[...(current.lights||[])]:(current.preset!=='source'?presetRenderLights(current.preset):[]);
      if(base.length>=renderLightLimit)throw Error('最多可添加 '+renderLightLimit+' 盏灯光');
      const taken=new Set(base.map(l=>l.name));
      let n=1;while(taken.has(spec.label+' '+n))n++;
      const name=spec.label+' '+n;
      const cursor=project.document?.paint.sceneCursor;
      const fallbackPos=[[1.8,-1.6,2.2],[-1.9,-1.2,1.5],[-.8,2.0,2.0],[2.2,1.4,1.8],[-2.2,1.6,2.4],[0,-2.4,2.6],[1.6,2.2,1.4],[-1.4,-2.2,2.4]];
      let position=spec.position?[...spec.position]:[...fallbackPos[base.length%fallbackPos.length]];
      if(Array.isArray(cursor)&&Math.hypot(...cursor)>=.1){
        position=cursor.map(v=>Math.max(-12,Math.min(12,Number(v.toFixed(3)))));
      }
      const nextLight={id:crypto.randomUUID(),name,kind:spec.kind,enabled:true,color:spec.color,position,intensity:spec.intensity,width:spec.width,height:spec.height,
        ...(spec.kind==='spot'?{spotAngle:45,spotBlend:.15}:{})};
      const lighting={...current,preset:'custom',lights:[...base,nextLight]};
      await project.commands([{op:'renderLighting',lighting}],origin);
      project.selectSceneElement?.({kind:'light',id:nextLight.id},'add');
      status.textContent='已添加'+name+'（共 '+lighting.lights.length+' 盏）· 已在3D 视图与属性面板选中';
    }
    async function applyLightPreset(preset,label){
      const origin=project.origin();if(!origin||bridge.busy())return;
      const current=project.document?.paint.renderLighting||renderLightingDefaults;
      await project.commands([{op:'renderLighting',lighting:{...current,preset,lights:undefined}}],origin);
      status.textContent='已切换布光为「'+label+'」';
    }
    async function addOrUpdateCamera(asBookmark=false){
      const origin=project.origin();if(!origin||bridge.busy())return;
      const camera=viewport.readCamera();if(!camera)return;
      if(asBookmark){
        const existing=project.document?.paint.renderBookmarks||[];
        if(existing.length>=renderBookmarkLimit)throw Error('最多可保存 '+renderBookmarkLimit+' 个机位');
        const taken=new Set(existing.map(b=>b.name));
        let n=1;while(taken.has('相机 '+n))n++;
        const name='相机 '+n,id=crypto.randomUUID();
        await project.commands([{op:'renderBookmark',action:'add',id,patch:{name,camera}}],origin);
        project.selectSceneElement?.({kind:'camera',id},'add');
        status.textContent='已新建机位「'+name+'」· 可在3D 视图与属性面板调整';
      }else{
        const had=!!project.document?.paint.renderCamera;
        await project.commands([{op:'renderCamera',camera}],origin);
        project.selectSceneElement?.({kind:'camera',id:'main'},'add');
        status.textContent=had?'已更新主摄像机到当前视角，按小键盘 0 切换':'已创建摄像机，按小键盘 0 进入相机视图';
      }
    }
    const addItems=()=>{
      const hasCam=!!project.document?.paint.renderCamera;
      const currentLights=project.document?.paint.renderLighting?.preset==='custom'?(project.document.paint.renderLighting.lights||[]).length:0;
      const canAddLight=!!project.document&&!bridge.busy()&&currentLights<renderLightLimit;
      const bookmarkCount=project.document?.paint.renderBookmarks?.length||0;
      return [
        {label:'网格',icon:'object',children:Object.entries(modelTemplates).map(([shape,label])=>({
          label,icon:shape==='cube'?'object':shape,
          enabled:canAddPrimitive()&&!bridge.busy(),
          run:()=>addPrimitive(shape)
        }))},
        {label:'灯光',icon:'lightSun',children:[
          ...blenderLightTemplates.map(spec=>({
            label:spec.label,icon:spec.icon,enabled:canAddLight,
            run:()=>addSceneLight(spec)
          })),null,
          {label:'摄影棚三点布光',icon:'lightArea',enabled:!!project.document&&!bridge.busy(),run:()=>applyLightPreset('studio','摄影棚')},
          {label:'柔光箱布光',icon:'lightArea',enabled:!!project.document&&!bridge.busy(),run:()=>applyLightPreset('soft','柔光')},
          {label:'日光环境',icon:'lightSun',enabled:!!project.document&&!bridge.busy(),run:()=>applyLightPreset('daylight','日光')}
        ]},
        {label:'摄像机',icon:'renderCamera',children:[
          {label:hasCam?'更新主摄像机到当前视角':'摄像机（当前视角）',icon:'renderCamera',enabled:!!project.document&&!bridge.busy(),run:()=>addOrUpdateCamera(false)},
          {label:'添加新机位（多相机）',icon:'plus',enabled:!!project.document&&!bridge.busy()&&bookmarkCount<renderBookmarkLimit,run:()=>addOrUpdateCamera(true)},null,
          {label:cameraFrame?'退出相机视图':'进入相机视图',icon:'renderCamera',shortcut:'小键盘 0',enabled:!frameButton.disabled,run:()=>toggleProjectFrame()}
        ]},null,
        {label:'材质绘制层',icon:'layers',enabled:!createPaintLayer.disabled&&!bridge.busy(),run:addPaintLayer},
        {label:'参数化图形…',icon:'marking',enabled:!!project.document&&!bridge.busy(),
          run:()=>bridge.openMarking({slot:project.textureSelection?.name})}
      ];
    };
    const addButton=commandHeading('添加',addMenu,addItems);
    addButton.title='添加网格、灯光与摄像机 · Shift A';addButton.setAttribute('aria-keyshortcuts','Shift+A');
    function openAdd(at){
      if(!inModeling()||addButton.disabled||bridge.busy())return false;
      const anchor=addButton.getBoundingClientRect();
      addMenu.open(at??{clientX:anchor.left,clientY:anchor.bottom},null,addItems());
      return true;
    }
    let previewingMesh=false;
    const meshDialog=createMeshOperationDialog({request:(origin,body)=>bridge.editMesh(origin,body,doc=>modeler.reselectMesh(doc)),
      preview:(op,parts)=>{
        const clear=modeler.previewMesh(op,parts);
        previewingMesh=true;syncRenderPreview();
        return ()=>{clear();previewingMesh=false;syncRenderPreview();};
      },
      focus:()=>view.querySelector('canvas')?.focus({preventScroll:true})});
    const weld=createWeldPanel(stage,{origin:project.origin,preview:(op,parts)=>modeler.previewMesh(op,parts),
      request:(origin,body,ack)=>bridge.editMesh(origin,body,doc=>{ack(doc);modeler.reselectMesh(doc);}),
      undo:direction=>project.travel(direction).catch(ctx.error)});
    const openMesh=async op=>{
      await weld.finish();
      if(op?.type==='weld')weld.open(op);
      else await meshDialog.open(op,project.origin(),modelState?.sceneItems??[]);
    };
    const smoothing=createMeshSmoothingDialog({smooth:options=>modeler.smooth(options),
      focus:()=>view.querySelector('canvas')?.focus({preventScroll:true})});
    function meshActions(types){
      return types.map(type=>{
        const op=modeler.meshOperation(type);
        return {icon:type==='weld'?'vertex':type==='mirror'?'mirrorView':type,label:meshLabels[type]+(type==='weld'?'':'…'),enabled:!!op,
          shortcut:{extrude:'E',inset:'I',bevel:'Ctrl B',loop:'Ctrl R'}[type],run:()=>openMesh(op)};
      });
    }
    function deletionAction(ids){
      const objects=!!ids||mode==='object',count=ids?.length??(objects?modelState?.selectedIds.length:modelState?.elementCount);
      const label=objects?'物体':elementModes.find(([key])=>key===selectedElement)[1];
      const origin=project.origin(),binding=modelState?.binding,key=modelState?.selectionKey,initialMode=mode,element=selectedElement;
      const enabled=!!count&&!!origin&&inModeling()&&!!modelState&&!bridge.busy()&&!modelState.dragging&&view.dataset.state==='ready'&&
        project.document?.source.format==='glb'&&!project.document.source.preservedSurface&&(ids||!project.sceneElement);
      return {label:'删除所选'+label,icon:'trash',shortcut:'Delete',enabled:!!enabled,count,run:async()=>{
        await weld.finish();
        if(!enabled||disposed||bridge.busy()||view.dataset.state!=='ready'||binding!==modelState.binding||
           origin?.id!==project.document?.id||origin.revision!==project.document.revision||
           (mode!==initialMode||!ids&&(key!==modelState.selectionKey||project.sceneElement||element!==selectedElement)))throw Error('删除目标已变化，请重新选择');
        const operation=modeler.deletion(ids);
        if(!operation)throw Error('请先选择可编辑的'+label);
        await bridge.editMesh(origin,{operation},doc=>{
          if(project.document?.id!==origin.id)return;
          if(doc.meshSelection.deleted&&mode==='edit')setMode('object');
          modeler.reselectMesh(doc);
          view.querySelector('canvas')?.focus({preventScroll:true});
        });
      }};
    }
    function requestDeletion(ids,at){
      const action=deletionAction(ids);
      if(!action.enabled)return;
      const dissolve=mode==='edit'&&!ids?objectActions.dissolve():null;
      if(at)viewportMenu.open(at,'删除 · 已选 '+action.count,[action,...(dissolve?[dissolve]:[]),{label:'取消',shortcut:'Esc',run:()=>view.querySelector('canvas')?.focus()}]);
      else return action.run();
    }
    const objectActions=createObjectActions({
      read:()=>({modelState,modeler,mode,selectedElement,weld,disposed,lastPointer}),
      project,bridge,view,menu:viewportMenu,setMode,signal,onError:ctx.error,focus:()=>view.querySelector('canvas')?.focus({preventScroll:true})
    });
    const meshItems=()=>[
      ...objectActions.items(),null,
      ...(mode==='edit'?[...meshActions(['extrude','inset','bevel','loop','weld']),
        {label:'平滑顶点…',icon:'smooth',enabled:modeler.canSmooth(),run:()=>smoothing.open()}]:[
        {label:'隐藏所选物体',icon:'hidden',shortcut:'H',enabled:!!modelState?.selectedIds.length,run:()=>modeler.hideSelection()},
        {label:'隐藏未选物体',icon:'hidden',shortcut:'Shift H',enabled:!!modelState?.selectedIds.length,run:()=>modeler.hideUnselected()},
        {label:'显示全部物体',icon:'eye',shortcut:'Alt H',enabled:!!modelState?.hasHidden,run:()=>modeler.showAll()},null,
        ...meshActions(['mirror','array','difference'])
      ]),null,deletionAction(),null,{label:'建模操作栈…',icon:'layers',enabled:project.document?.source.format==='glb',run:()=>openMesh(null)}
    ];
    const meshButton=commandHeading('物体',meshMenu,meshItems);
    const selectButton=button('选择',openSelectionMenu,'建模选择');
    selectButton.setAttribute('aria-label','建模选择');
    selectionMenu.bindTrigger(selectButton);
    const proportional=createModelProportional({saved:state.proportional,onChange,error:ctx.error,
      focus:()=>view.querySelector('canvas')?.focus({preventScroll:true})});
    const snapping=createModelSnapping({saved:state.transformSnap,onChange,error:ctx.error,
      onTarget:()=>modeler.prepareSnap(),
      focus:()=>view.querySelector('canvas')?.focus({preventScroll:true})});
    const cursorButton=chromeButton(button('三维游标',openCursorMenu),'pivot');
    cursorButton.title='三维游标 · Shift + S · Shift + 右键放置';
    cursorMenu.bindTrigger(cursorButton);
    let cursorPointer=null,cursorKey='';
    const foreground=el('input');foreground.type='color';foreground.value=bridge.foreground();foreground.setAttribute('aria-label','前景色');
    foreground.oninput=()=>{sampledBrush=null;bridge.setForeground(foreground.value);syncPicker();};
    const materialPicker=button('表面取样',()=>setPicking(!picking),'表面取样 · I');
    chromeButton(materialPicker,'eyedropper');materialPicker.setAttribute('aria-keyshortcuts','I');
    const clearSample=button('清除表面取样',()=>{sampledBrush=null;syncPicker();});
    chromeButton(clearSample,'close');
    const maskInk=choice('蒙版画笔颜色',[['0','黑色（遮盖）'],['1','白色（恢复）']],String(Math.round(bridge.maskInk())),value=>bridge.setMaskInk(Number(value)));
    async function addPaintLayer(){
      if(bridge.busy()||!bridge.canAddMaterialLayer())return;
      try{
        const origin=project.origin(),before=new Set(project.document.paint.layers.map(l=>l.id)),selection=layerGeneration,interaction=modeGeneration;
        const result=await project.commands([bridge.materialLayerOperation('paint')],origin),added=result.paint.layers.findLast(l=>!before.has(l.id));
        if(disposed||project.document?.id!==origin?.id||!added||!project.document.paint.layers.some(l=>l.id===added.id))return;
        if(selection!==layerGeneration){status.textContent='已新建绘画图层，保留当前选择';return;}
        project.selectLayer(added.id);if(interaction===modeGeneration)setMode('paint');
      }catch(error){ctx.error(error);}
    }
    const createPaintLayer=button('新建绘画图层',addPaintLayer);
    createPaintLayer.dataset.flow='viewport.paintLayer';
    modes.dataset.flow='viewport.mode';foreground.dataset.flow='viewport.ink';
    for(const key of ['radius','opacity','hardness'])elements['brush-'+key].dataset.flow='viewport.'+key;
    const boxSelect=button('框选',()=>marquee.toggle(),'框选 · B · Shift 或中键减选');
    chromeButton(boxSelect,'marquee','框选');boxSelect.setAttribute('aria-keyshortcuts','B');boxSelect.setAttribute('aria-pressed','false');
    const nav=el('div','viewport-nav');
    nav.setAttribute('role','group');nav.setAttribute('aria-label','视口导航');
    function navButton(icon,label,title,action){
      const control=button('',action,title);
      control.innerHTML=viewIcons[icon];control.setAttribute('aria-label',label);
      nav.append(control);return control;
    }
    const zoomButton=navButton('zoom','缩放视图','上下拖动缩放');
    const panButton=navButton('pan','平移视图','拖动平移 · Alt＋中键');
    const frameButton=navButton('camera_unselected','相机视图','相机视图 · 小键盘 0',toggleProjectFrame);
    const projectionButton=navButton('perspective','正交视图','切换透视／正交 · 小键盘 5\nShift＋中键拖动切换正交视图 · ↑顶 ↓底 ←左 →右 ↖前 ↗后',()=>navigate('projection'));
    const lockButton=navButton('unlocked','锁定相机到视图','导航时移动工程相机',()=>{
      cameraLocked=!cameraLocked;syncCameraFrame();
    });
    stage.append(nav);
    const canDragView=()=>view.dataset.state==='ready'&&!modeler.isDragging()&&!painter.isEditing()&&!marquee.isDragging()&&!focusGesture.armed()&&!regionGesture.armed()&&!viewport.isElementGizmoBusy?.();
    function moveView(command,amount){
      if(cameraFrame&&!cameraLocked){
        if(command==='pan')framePan=framePan.map((v,i)=>v+amount[i]);
        else frameZoom=Math.min(6,Math.max(.1,frameZoom/amount));
        updateFramePlacement();
      }else viewport.navigate(command,amount);
    }
    function updateFramePlacement(){
      view.style.transform=cameraFrame?`translate(${framePan[0]}px,${framePan[1]}px) scale(${frameZoom})`:'';
    }
    const panFrame=event=>event.target.tagName==='CANVAS'&&event.shiftKey&&
      (event.button===1||event.button===0&&event.altKey)&&cameraFrame&&!cameraLocked;
    stage.addEventListener('wheel',event=>{
      if(!cameraFrame||cameraLocked||event.target.tagName!=='CANVAS'||!canDragView())return;
      event.preventDefault();event.stopPropagation();
      moveView('zoom',canvasWheelFactor(-event.deltaY,.0015,event.deltaMode,stage.clientHeight,2));
    },{capture:true,passive:false,signal});
    for(const [control,move,options] of [
      [zoomButton,(_dx,dy)=>moveView('zoom',canvasWheelFactor(-dy,2/stage.clientHeight))],
      [panButton,(dx,dy)=>moveView('pan',[dx,dy])],
      [stage,(dx,dy)=>moveView('pan',[dx,dy]),{capture:true,accept:event=>panFrame(event)||(
        event.target.tagName==='CANVAS'&&view.contains(event.target)&&event.button===1&&event.altKey&&
        !event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!cameraFrame)}]
    ]){
      let initial;
      bindViewDrag(control,{...options,ready:canDragView,start:()=>{
        initial={camera:viewport.readCamera(),pan:[...framePan],zoom:frameZoom};
        navigating=true;syncRenderPreview();
      },move,end:cancelled=>{
        navigating=false;
        if(cancelled){
          if(cameraFrame&&!cameraLocked){framePan=initial.pan;frameZoom=initial.zoom;updateFramePlacement();}
          else viewport.applyCamera(initial.camera);
        }else saveLockedCamera();
        syncRenderPreview();
      }});
      if(control===stage)continue;
      control.addEventListener('keydown',event=>{
        const delta={ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowUp:[0,-16],ArrowDown:[0,16]}[event.key];
        if(!delta||!canDragView()||(control===zoomButton&&!delta[1]))return;
        event.preventDefault();event.stopPropagation();
        move(...delta);saveLockedCamera();
      });
    }
    const bookmarkMenu=createContextActions('查看已存机位',ctx.error);
    const bookmarks=button('查看已存机位',()=>{
      const doc=project.document,rect=bookmarks.getBoundingClientRect();
      bookmarkMenu.open({clientX:rect.left,clientY:rect.bottom},'查看已存机位',(doc?.paint.renderBookmarks||[]).map(entry=>({
        label:entry.name,icon:'renderSettings',run:()=>{
          const camera=project.document?.id===doc.id&&project.document.paint.renderBookmarks?.find(b=>b.id===entry.id)?.camera;
          if(!camera)throw Error('该机位已不可用');
          if(!toggleCameraFrame(camera,true,false))throw Error('请先结束当前视图操作');
          view.querySelector('canvas')?.focus({preventScroll:true});
        }
      })));
    });
    bookmarks.textContent='机位';bookmarks.setAttribute('aria-label','查看已存机位');bookmarkMenu.bindTrigger(bookmarks);
    const modelLayers=button('涂装图层',()=>bridge.openModelLayers(),'打开涂装图层');
    const newTexture=button('新建贴图',()=>bridge.newArtwork(),'创建透明画布，绘制后可直接存入项目库');
    newTexture.classList.add('artwork-start');
    const assetLibrary=button('素材库',()=>bridge.openAssetLibrary(),'打开项目图片和个人素材库');
    const adjustBar=el('div','chromove-transform-actions');
    const acceptDecal=button('确认',()=>void adjustment.apply(),'保存贴花变换 · Enter');
    const cancelDecal=button('取消',()=>adjustment.cancel(),'放弃本次调整 · Esc');
    adjustBar.hidden=true;
    adjustBar.append(button('移动',()=>startDecalAdjustment('move'),'移动 · V'),
      button('自由变换',()=>startDecalAdjustment('free'),'自由变换 · Ctrl+T'),acceptDecal,cancelDecal);
    async function editDecalContents(quick=false){
      const id=project.layerId
      if(adjustment.active()&&!await adjustment.apply())return
      const current=selectedLayer(project)
      if(!current||current.id!==id)return
      if(!quick&&textSource(project.document.paint,current))bridge.editTextLayer(current)
      else bridge.editProjectedArt(quick)
    }
    function artworkAction(quick){
      return button(quick?'快速修图':'分层编辑',async()=>{
        await editDecalContents(quick);
      },quick?'镜像、裁切或单独调整宽高':'绘制分层副本，完成后原位回贴');
    }
    const transformOptions=el('div','chromove-decal-options');
    const transformButtons=new Map(),axisInputs=[];
    function transformButton(name,title,tip){
      const node=button(title,()=>adjustment.option(name),tip);
      node.dataset.decalOption=name;
      transformButtons.set(name,node);
      return node;
    }
    for(const [i,name] of ['宽','高'].entries()){
      const label=el('label'),input=el('input');
      input.type='number';input.min='5';input.max='800';input.step='0.1';
      input.setAttribute('aria-label','贴花'+name+'度百分比');
      const applyAxis=()=>{
        if(input.value&&Number.isFinite(input.valueAsNumber))adjustment.axis(i,input.valueAsNumber/100);
        input.value=Math.round(Math.abs(adjustment.state().stretch[i])*1000)/10;
      };
      input.addEventListener('change',applyAxis,{signal});
      input.addEventListener('keydown',e=>{
        if(e.key==='Enter'){e.preventDefault();input.blur();view.querySelector('canvas')?.focus({preventScroll:true});}
        if(e.key==='Escape'){e.preventDefault();input.value=Math.round(Math.abs(adjustment.state().stretch[i])*1000)/10;input.blur();view.querySelector('canvas')?.focus({preventScroll:true});}
      },{signal});
      label.append(name,input,'%');axisInputs.push(input);transformOptions.append(label);
    }
    const bendInputs=['横向弧度','纵向弧度'].map((title,i)=>{
      const label=el('label'),input=el('input');
      label.title='按圆弧半角校正曲面拉伸，正值补偿边缘，负值反向弯曲。0° 恢复平面';
      input.type='number';input.min='-85';input.max='85';input.step='1';
      input.setAttribute('aria-label',title);
      input.onchange=()=>{
        if(input.value)adjustment.bend(i,input.valueAsNumber);
        input.value=adjustment.state().bend[i];
      };
      input.onkeydown=e=>{
        if(!['Enter','Escape'].includes(e.key))return;
        e.preventDefault();e.stopPropagation();
        if(e.key==='Escape')input.value=adjustment.state().bend[i];
        input.blur();view.querySelector('canvas')?.focus({preventScroll:true});
      };
      label.append(title,input,'°');transformOptions.append(label);return input;
    });
    transformOptions.append(transformButton('horizontal','水平翻转','沿贴花自身的水平轴翻转'),
      transformButton('vertical','垂直翻转','沿贴花自身的垂直轴翻转'),
      transformButton('crop','裁切','拖动橙色边点裁切，向外拖动可以恢复'),
      transformButton('reset','还原','清除弧度，恢复原始比例、朝向和完整图像，保留位置、整体大小和旋转'));
    const zoneControls=el('div','chromove-decal-options'),zoneSize=el('input'),zoneInfo=el('span'),zoneLabel=el('label');
    zoneControls.hidden=true;zoneSize.type='number';zoneSize.min='1';zoneSize.max='100';zoneSize.value='8';
    zoneSize.setAttribute('aria-label','保护半径百分比');
    zoneSize.onchange=()=>{adjustment.guardRadius(zoneSize.valueAsNumber);zoneSize.value=adjustment.state().radius;};
    zoneSize.onkeydown=e=>{
      if(!['Enter','Escape'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      if(e.key==='Escape')zoneSize.value=adjustment.state().radius;
      zoneSize.blur();view.querySelector('canvas')?.focus({preventScroll:true});
    };
    zoneLabel.append('新增半径',zoneSize,'%');
    zoneControls.append(zoneLabel,zoneInfo,transformButton('clearGuards','清空保护','清除当前贴花的局部保护区，取消变换可恢复'));
    const singleTools=[transformButton('protect','保护区','青色为几何投射范围，红色为保护区。半径相对贴花尺寸，位置固定在模型上'),transformButton('viewPlane','视图平移','沿当前视图平面移动，关闭后沿投射平面移动'),transformButton('follow','随形','移动时让贴花沿曲面转向，离开有效表面则回到拖动前的位置'),
      artworkAction(true),artworkAction(false)];
    const groupOptions=el('div','chromove-decal-options'),groupInputs=new Map();
    for(const [key,label,unit] of [['scale','整体缩放','%'],['rotation','整体旋转','°'],['x','中心 X',''],['y','中心 Y',''],['z','中心 Z','']]){
      const wrap=el('label'),input=el('input');input.type='number';input.step='any';
      input.setAttribute('aria-label',label);
      input.title=key.length===1?'输入模型空间中的中心坐标':key==='scale'?'相对进入变换时的大小，100% 为原大小':'输入角度，负值反向旋转';
      input.dataset.decalField=key;
      const refresh=()=>input.value=Number(adjustment.state()[key].toFixed(3));
      input.onchange=()=>{adjustment.groupField(key,input.valueAsNumber);refresh();};
      input.onkeydown=e=>{
        if(!['Enter','Escape'].includes(e.key))return;
        e.preventDefault();e.stopPropagation();
        if(e.key==='Escape')refresh();
        input.blur();view.querySelector('canvas')?.focus({preventScroll:true});
      };
      groupInputs.set(key,input);wrap.append(label,input,unit);groupOptions.append(wrap);
    }
    for(const degrees of [-90,90]){
      const turn=button(degrees>0?'+90°':'−90°',()=>adjustment.groupField('rotation',adjustment.state().rotation+degrees),'相对当前角度旋转 '+degrees+'°');
      turn.dataset.turn=String(degrees);groupOptions.append(turn);
    }
    const fitMembers=button('逐层贴合',()=>{adjustment.fitMembers();view.querySelector('canvas')?.focus({preventScroll:true});},
      '完成组合移动后，沿每张贴花的法线贴合当前贴图。再次变换将退出逐层贴合，Enter 确认');
    fitMembers.dataset.decalFit='members';
    groupOptions.append(fitMembers);
    groupOptions.append(button('重置变换',()=>adjustment.groupField('reset',0),'恢复本次调整前的位置、比例和角度'));
    const advancedTransform=button('形变与裁切',()=>{
      advancedTransform.setAttribute('aria-expanded',String(advancedTransform.getAttribute('aria-expanded')!=='true'));
    },'调整宽高、弧度、翻转和裁切');
    advancedTransform.className='transform-more';
    advancedTransform.setAttribute('aria-expanded','false');
    groupOptions.append(advancedTransform);
    transformOptions.classList.add('decal-shape');
    adjustBar.append(...singleTools,groupOptions,transformOptions,zoneControls);
    const groupBar=el('div','chromove-transform-actions'),groupLabel=el('span');
    groupBar.hidden=true;groupBar.append(groupLabel,button('整组移动',()=>startDecalAdjustment('move'),'移动所选贴花 · V'),
      button('联合变换',()=>startDecalAdjustment('free'),'移动、等比缩放和旋转 · Ctrl+T'));
    const designBar=el('div','chromove-transform-actions chromove-design-actions');
    const designName=el('span'),designButtons=[];
    designName.dataset.userLabel='';
    designBar.hidden=true;designBar.setAttribute('aria-label','当前图层操作');designBar.append(designName);
    function designAction(kind,label,run,title=label){
      const node=button(label,async()=>{
        if(bridge.busy()||adjustment?.dirty()||jointSelection())return;
        const layer=selectedLayer(project);
        if(!layer||layer.id!==designBar.dataset.layer)return;
        try{await run(layer,pathSource(project.document,layer.id,true));}
        catch(e){ctx.error(e);}
      },title);
      if(kind==='decal'&&designButtons.length>=2)node.classList.add('design-extra');
      designButtons.push({kind,node});designBar.append(node);
    }
    designAction('decal','变形与贴合',()=>startDecalAdjustment('free'));
    designAction('decal','编辑内容',()=>bridge.editProjectedArt(false),'建立分层副本并回贴到本层');
    designAction('decal','显示原图',layer=>bridge.revealImage(layer.image));
    designAction('decal','替换原件',layer=>bridge.replaceMaster(layer));
    designButtons.at(-1).node.dataset.master='true';
    designAction('decal','再次放置',layer=>armAsset(layer.image),'用同一原图另建贴花，按 Esc 取消');
    designAction('path','双视图改点',layer=>bridge.editSurfacePath(ctx.areaId,layer.id));
    designButtons.at(-1).requiresPath=true;
    designAction('path','打开路径层',(_,source)=>bridge.refineSurfacePath(source.id,source.layer.id));
    designAction('path','存为素材',(layer,source)=>bridge.stashPath(source.id,layer.id),'保留原路径，将整张透明路径图存入项目图片');
    const moreDesign=button('更多',()=>expandDesign(moreDesign.getAttribute('aria-expanded')!=='true'),
      '移动、自由变换、修图、定向、查看原图、替换高清原件或再次放置');
    function expandDesign(open){
      moreDesign.setAttribute('aria-expanded',String(open));
      moreDesign.textContent=open?'收起':'更多';
    }
    expandDesign(false);
    moreDesign.setAttribute('aria-label','更多贴花操作');
    moreDesign.className='design-more';
    designBar.append(moreDesign);
    designBar.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&moreDesign.getAttribute('aria-expanded')==='true'){
        event.stopPropagation();expandDesign(false);moreDesign.focus();
      }
    });
    function syncDesignActions(){
      designBar.hidden=true;
      if(!shown||artworkPreview||ctx.workspaceName!=='material'||mode!=='view'||!project.document||
        jointSelection()||armedAsset||bridge.materialPreview().inspection)return;
      const layer=selectedLayer(project);
      if(!layer)return;
      const doc=project.document;
      const kind=layer.kind==='decal'&&layer.projector&&!layer.text&&doc.paint.assets[layer.image]&&
        !layerLockOwner(doc.paint.layers,layer)&&layerIsVisible(doc.paint.layers,layer)&&projectionIsCurrent(doc,layer)?
        'decal':pathSource(doc,layer.id,true)?'path':null;
      if(!kind)return;
      if(designBar.dataset.layer!==layer.id||kind!=='decal')expandDesign(false);
      moreDesign.hidden=kind!=='decal';
      designBar.dataset.layer=layer.id;const master=kind==='decal'&&doc.paint.assets[layer.image];
      designName.textContent=layer.name;designName.title=master?layer.name+' · 原件 '+master.width+' × '+master.height:layer.name;
      for(const {node} of designButtons)if(node.dataset.master==='true'&&master)
        node.title='原件 '+master.width+' × '+master.height+' · 选择同宽高比的高清文件，保留当前位置、裁切和变形';
      for(const item of designButtons)item.node.hidden=item.kind!==kind||
        item.requiresPath&&!pathSource(doc,layer.id);
      designBar.hidden=false;
    }
    stage.append(groupBar,adjustBar,designBar);
    const gizmo=elements['projector-gizmo'];
    const aim=gizmo.querySelector('[data-project-tool=aim]');
    aim.textContent='拖动定向';aim.title='拖动调整投射方向';
    gizmo.replaceChildren(button('移动',()=>startDecalAdjustment('move'),'移动 · V'),
      button('自由变换',()=>startDecalAdjustment('free'),'自由变换 · Ctrl+T'),artworkAction(true),artworkAction(false),aim);

    function protectDecalEdit(event){
      if(!adjustment.dirty()||view.contains(event.target)||adjustBar.contains(event.target)||event.target.closest?.('.uv-decal-frame,.cm-transform-shortcuts'))return;
      event.preventDefault();event.stopImmediatePropagation();
      if(!adjustment.saving()){
        status.textContent='贴花调整尚未保存 · Enter 确认 · Esc 取消';
        view.querySelector('canvas')?.focus({preventScroll:true});
      }
    }
    for(const type of ['pointerdown','click','drop'])document.addEventListener(type,protectDecalEdit,{capture:true,signal});
    const linkedUV=button('双视图',()=>bridge.toggleUV(ctx.areaId),'切换模型与 UV 并排绘制');
    linkedUV.className='linked-toggle';
    let framedLink='';
    const localView=button('贴花特写',()=>focusArtwork(true),'对准正在编辑的图案');
    const wholeView=button('全貌',()=>{markCameraFree();viewport.fit();},'显示整个模型');
    localView.hidden=wholeView.hidden=!artworkPreview;
    function focusArtwork(force=false){
      if(!artworkPreview||!shown||view.dataset.state!=='ready')return;
      const layer=bridge.artworkTarget();
      localView.hidden=!layer;
      const key=layer?project.document.id+'/'+layer.id:'';
      const changed=key!==framedLink;
      framedLink=key;
      if(layer&&(force||changed)){
        markCameraFree();viewport.frameDecal(layer.projector);
      }else if(!layer&&changed)viewport.fit();
    }
    const materialLabel=()=>artworkPreview&&bridge.artworkTarget()?'分层预览 · 原位回贴后生效':view.dataset.shading==='original'?'原色 · 无光照':'综合预览';
    const expandModel=button('放大模型',ctx.maximize,'最大化模型 · Ctrl+空格');
    expandModel.hidden=true;
    if(artworkPreview)for(const item of [linkedUV,modes,newTexture,assetLibrary,modelLayers])item.hidden=true;
    if(ctx.workspaceName==='material'){
      for(const b of [linkedUV,newTexture,assetLibrary,modelLayers,createPaintLayer])b.classList.add('studio-rail-action');
      for(const o of modes.options)if(['object','edit'].includes(o.value))o.hidden=true;
    }
    toolbar.append(linkedUV,modes,localView,wholeView,expandModel,newTexture,assetLibrary,modelLayers,component,viewButton,selectButton,addButton,meshButton,tool,orientation,transformPivot,snapping.root,proportional.root,cursorButton,boxSelect,foreground,materialPicker,clearSample,maskInk,createPaintLayer,
      chromeButton(button('适应',()=>{markCameraFree();viewport.fit();}),'fit'),bookmarks);
    const modeIcons={object:'objectMode',edit:'editMode',paint:'brush',mask:'mask',fill:'paintBucket',place:'image',[scopedMode]:'image',view:'eye'};
    enhanceSelectMenu(modes,{menuClass:'viewport-mode-menu',optionIcon:option=>workspaceIcons[modeIcons[option.value]]});
    const transformIcons={translate:workspaceIcons.move,rotate:workspaceIcons.rotate,scale:workspaceIcons.scale};
    enhanceSelectMenu(orientation,{menuIcon:optionIcons({global:'world',local:'axes'})});
    enhanceSelectMenu(tool,{menuClass:'transform-tool-menu',optionIcon:option=>transformIcons[option.value],reselect:true});
    transformPivot.dataset.searchable='false';
    enhanceSelectMenu(transformPivot,{iconOnly:true,triggerIcon:workspaceIcons.transformPivot,
      menuIcon:optionIcons({median:'transformPivot',bounds:'fit',active:'vertex',cursor:'pivot'})});
    const numeric=el('form','model-tool-options');numeric.setAttribute('aria-label','当前工具选项');const markOptions=el('span','model-tool-actions'),clearMarks=button('清除标注',()=>marks.clear(viewportTool));
    markOptions.append(el('span','','仅当前视口'),clearMarks);
    const cursorOptions=el('span','model-tool-actions');
    cursorOptions.append(button('游标到世界原点',()=>void saveSceneCursor(null).catch(ctx.error)));
    numeric.append(modelTools.options,markOptions,cursorOptions);const axes=[];
    for(const axis of ['X','Y','Z']){
      const input=el('input');Object.assign(input,{type:'number',step:'any'});
      input.setAttribute('aria-label','变换 '+axis);axes.push(input);numeric.append(axisField(axis,input));
    }
    resetNumeric();
    const apply=button('应用',()=>{});apply.type='submit';numeric.append(apply);numeric.onsubmit=e=>{e.preventDefault();try{modeler.applyNumeric(axes.map(i=>i.valueAsNumber));view.querySelector('canvas')?.focus({preventScroll:true});}catch(error){ctx.error(error);}};
    const previewBar=el('div','editor-status-bar editor-preview-status'),resolution=el('output','editor-status-value'),retry=button('重试预览',()=>{
      if(display.mode==='path-traced'&&!display.channel)syncRenderPreview(true);else void bridge.retryPreview().catch(ctx.error);
    });
    const pauseRender=button('暂停路径追踪',()=>{
      renderPaused=!renderPaused;
      syncRenderPlayback();syncRenderPreview();onChange();
    });
    pauseRender.classList.add('render-pause-control','viewport-display-button');pauseRender.hidden=true;
    function syncRenderPlayback(){
      const icon=renderPaused?'play':'pause',label=renderPaused?'继续路径追踪':'暂停路径追踪';
      if(pauseRender.getAttribute('aria-label')!==label){chromeButton(pauseRender,icon,label);pauseRender.title=label;}
      pauseRender.hidden=display.mode!=='path-traced'||!!display.channel;
      pauseRender.disabled=view.dataset.state!=='ready';
    }
    const exitInspection=button('',bridge.clearMaterialInspection),pickerStatus=el('span','editor-status-text material-picker-status');
    pickerStatus.setAttribute('role','status');
    exitInspection.hidden=retry.hidden=pickerStatus.hidden=true;
    previewBar.append(status,pickerStatus,shortcutHints,resolution,retry,exitInspection);stage.insertBefore(numeric,modelTools.rail);host.append(controls.bar,stage,previewBar);headerControls(ctx,toolbar);
    function pickSceneOrModel(event){
      if(viewport.isElementGizmoBusy?.())return true;
      if(mode==='object'||mode==='view'){
        const hit=viewport.pickSceneHelper(event);
        if(hit){
          if(mode==='object'&&modelState?.selectedIds?.length)modeler.setObjectSelection([],null);
          project.selectSceneElement?.(hit,'viewport');
          status.textContent=hit.kind==='light'?'已选中灯光，可拖动箭头移动，或按 Shift+D 复制 / Delete 删除':'已选中摄像机，拖动箭头移动，按 R 旋转，双击进入取景视角';
          return true;
        }
        if(project.sceneElement)project.selectSceneElement?.(null,'viewport');
      }
      return false;
    }
    const viewport=createViewport({host:view,clipRange:state.clipRange,orbitLocked:state.orbitLocked===true,axisRoot:axis,onAxisAlign:leaveCameraFrame,selectionCenter:()=>modeler.selectionCenter(),animateAxes:true,localUI:true,onRenderPreviewStatus:syncPreviewStatus,onStatus:(text,kind)=>{
      // Background texture updates must not erase selection or transform feedback.
      textureMessage=text;
      if(kind==='error'||view.dataset.state!=='ready')status.textContent=text;
      else if(!inModeling()&&!placement)status.textContent=frame?materialLabel():text;
    },onSelect:name=>{
      if(surfaceWorkflow&&mode==='view')surfaceWorkflow.followPick(name);
      project.notifyView('surfacePick');onChange();
    },
    onModelingPick:event=>{
      if(pickSceneOrModel(event))return true;
      if(inModeling()){modeler.pick(event);return true;}
      return mode!=='view';
    }});
    let updateSurfacePreview;
    if(['material','drawing'].includes(ctx.workspaceName)&&bridge.surfaceDraftPreview){
      const caption=el('span','surface-design-preview-caption');caption.setAttribute('role','status');
      const exit=button('退出临时试贴',()=>bridge.surfaceDraftPreview.close());
      caption.hidden=exit.hidden=true;toolbar.append(caption,exit);
      updateSurfacePreview=bridge.surfaceDraftPreview.attach({host:view,caption,exit,view:viewport.surfaceDesign,editor:artworkPreview?bridge.surfaceImageEditor:null,
        visible:()=>shown&&view.dataset.state==='ready'},signal);
    }
    if(ctx.workspaceName==='material'&&!artworkPreview){
      surfaceDesignEditor=mountSurfaceDesignEditor({project,uploadWide:bridge.uploadWide,view:()=>viewport.surfaceDesign,stage,signal,
        report:ctx.error,openImage:bridge.openSurfaceDesignImage,applyDraft:bridge.applySurfaceDesign,
        onNewSelection:()=>{if(mode!=='surface-design')surfaceDesign?.toggle.click();},preview:bridge.surfaceDraftPreview,
        onPreview:()=>{if(mode==='surface-design')setMode('view');}});
      surfaceDesign=mountSurfaceDesignSelection({view,stage,signal,project,viewport:()=>viewport.surfaceDesign,
        onMask:bridge.applySurfaceSelectionMask,
        eraseTarget:()=>{
          const layer=selectedLayer(project);
          return bridge.layerSelection().length===1&&['fill','decal'].includes(layer?.kind)&&layerIsVisible(project.document.paint.layers,layer)?layer:null;
        },
        onSpatialEdit:async(original,origin,moves)=>{
          if(!surfaceDesign.active()||bridge.busy()||view.dataset.state!=='ready'||project.document?.id!==origin.id||
             project.document.revision!==origin.revision||project.document.paint?.gameTemplate||project.document.source?.preservedSurface)
            throw Error('当前工程或修订不能应用空间形变');
          setMode('object');
          if(mode!=='object')throw Error('无法进入建模模式');
          await modeler.commitSpatial(original,origin,moves);
        },
        error:ctx.error,enter:()=>{
          if(surfaceWorkflow?.tool()!=='move'||bridge.busy()||adjustment.dirty()||painter.isEditing()||
            placement||armedAsset||dropPending||modeler.isDragging()||regionGesture.armed()||focusGesture.armed()){
            ctx.error(Error('请先完成当前工具的操作再选择表面'));return false;
          }
          setMode('surface-design');return mode==='surface-design';
        },leave:()=>{if(mode==='surface-design')setMode('view');},
        onCreate:(selection,intent,hints)=>surfaceDesignEditor.start(selection,viewport.surfaceDesign,{intent,color:bridge.foreground(),...hints})});
      const agentTools=mountSurfaceAgentPanel({stage,signal,project,viewport:()=>viewport.surfaceDesign,
        selected:()=>surfaceDesign.active()?surfaceDesign.draft():null,capture:()=>viewport.agentFrame(),
        confirm:bridge.confirmSurfaceAgentLayer,error:ctx.error});
      const compare=mountSurfaceDesignCompare({stage,view,signal,project,viewport:()=>viewport.surfaceDesign,
        hints:surfaceDesign.comparisonHints,save:bridge.saveSurfaceComparison,error:ctx.error,
        onTrial:()=>{if(mode==='surface-design')setMode('view');}});
      toolbar.append(surfaceDesign.toggle,surfaceDesign.regionsToggle,surfaceDesignEditor.picks,
        agentTools.toggle,agentTools.stopPreview,compare.toggle,compare.stop);
      if(ctx.workspaceName==='material'&&!artworkPreview){
        mountToolOptions(ctx,toolbar,{stage,signal,toggle:surfaceDesign.toggle,regions:surfaceDesign.regionsToggle,
          picks:surfaceDesignEditor.picks,agent:agentTools.toggle,compare:compare.toggle,viewButton,bookmarks});
      }
      surfaceDesign.toggle.after(surfaceDesign.erase,surfaceDesign.settings,surfaceDesign.pendingAction,surfaceDesign.unwrap);
    }
    const regionGesture=createRenderRegionGesture({host:view,signal,read:()=>project.document?.paint.renderRegion,
      origin:project.origin,commit:(region,origin)=>project.commands([{op:'renderRegion',region}],origin),
      changed:syncCameraFrame,error:ctx.error});
    const focusGesture=createCameraFocusGesture({host:view,signal,origin:project.origin,
      pick:(x,y)=>viewport.focusDistanceAt(x,y,project.document?.paint.renderVisibility),
      commit:(focusDistance,origin)=>project.commands([{op:'renderOptics',optics:{
        ...(project.document?.paint.renderOptics||renderOpticsDefaults),enabled:true,focusMode:'distance',focusDistance
      }}],origin),changed:syncCameraFrame,error:ctx.error});
    function syncNavIcon(control,icon){
      if(control.dataset.icon===icon)return;
      control.dataset.icon=icon;control.innerHTML=viewIcons[icon];
    }
    function syncProjectionControl(){
      const ortho=view.dataset.projection==='orthographic';
      const changed=projectionButton.getAttribute('aria-pressed')!==String(ortho);
      syncNavIcon(projectionButton,ortho?'ortho':'perspective');
      projectionButton.setAttribute('aria-pressed',String(ortho));
      if(changed)sidebar?.refresh();
    }
    function saveLockedCamera(){
      if(!cameraLocked||!projectCameraView)return;
      const pose=viewport.readCamera(),saved=project.document?.paint.renderCamera;
      if(!saved||sameDeliveryCamera(saved,pose))return;
      void project.commands([{op:'renderCamera',camera:pose}],project.origin()).catch(ctx.error);
    }
    function sceneCameraEntries(){
      const doc=project.document;
      if(!doc)return [];
      const mainCam=doc.paint.renderCamera,bms=doc.paint.renderBookmarks||[];
      const activeBm=mainCam?bms.find(b=>sameDeliveryCamera(b.camera,mainCam)):null;
      const list=[];
      if(mainCam&&!activeBm)list.push({id:'main',name:'摄像机',camera:mainCam,active:true});
      for(const b of bms)list.push({id:b.id,name:b.name,camera:b.camera,active:activeBm?.id===b.id});
      return list;
    }
    async function cycleCamera(delta){
      const list=sceneCameraEntries();
      if(list.length<2)return false;
      const curIdx=Math.max(0,list.findIndex(item=>item.active));
      const next=list[(curIdx+delta+list.length)%list.length];
      return activateCamera(next.id,{enterView:cameraFrame,toggleIfActive:false});
    }
    async function commitElementTransform(spec,data){
      const doc=project.document,origin=project.origin();
      if(!doc||!origin)return;
      try{
        if(spec.kind==='light'&&doc.paint.renderLighting?.preset==='custom'&&data.position){
          const nextLights=doc.paint.renderLighting.lights.map(l=>l.id===spec.id?{...l,position:data.position}:l);
          await project.commands([{op:'renderLighting',lighting:{...doc.paint.renderLighting,lights:nextLights}}],origin);
        }else if(spec.kind==='camera'&&data.camera){
          if(spec.id==='main'){
            await project.commands([{op:'renderCamera',camera:data.camera}],origin);
          }else{
            const entry=(doc.paint.renderBookmarks||[]).find(b=>b.id===spec.id);
            const wasActive=entry&&doc.paint.renderCamera&&sameDeliveryCamera(entry.camera,doc.paint.renderCamera);
            const cmds=[{op:'renderBookmark',action:'update',id:spec.id,patch:{camera:data.camera}}];
            if(wasActive)cmds.push({op:'renderCamera',camera:data.camera});
            await project.commands(cmds,origin);
          }
        }
      }catch(error){ctx.error(error);syncViewportSceneHelpers();}
    }
    async function deleteSelectedSceneElement(){
      const sel=project.sceneElement,doc=project.document,origin=project.origin();
      if(!sel||!doc||!origin||bridge.busy())return false;
      if(sel.kind==='light'&&doc.paint.renderLighting?.preset==='custom'){
        const next=doc.paint.renderLighting.lights.filter(l=>l.id!==sel.id);
        project.selectSceneElement?.(null,'delete');
        await project.commands([{op:'renderLighting',lighting:{...doc.paint.renderLighting,lights:next}}],origin);
        status.textContent='已删除灯光，Ctrl+Z 可撤销';
        return true;
      }
      if(sel.kind==='camera'){
        project.selectSceneElement?.(null,'delete');
        if(sel.id==='main')await project.commands([{op:'renderCamera',camera:null}],origin);
        else await project.commands([{op:'renderBookmark',action:'remove',id:sel.id}],origin);
        status.textContent='已删除摄像机，Ctrl+Z 可撤销';
        return true;
      }
      return false;
    }
    async function duplicateSelectedSceneElement(){
      const sel=project.sceneElement,doc=project.document,origin=project.origin();
      if(!sel||!doc||!origin||bridge.busy())return false;
      if(sel.kind==='light'&&doc.paint.renderLighting?.preset==='custom'){
        const list=doc.paint.renderLighting.lights||[];
        const src=list.find(l=>l.id===sel.id);
        if(!src||list.length>=renderLightLimit)return false;
        const id=crypto.randomUUID();
        const copy={...structuredClone(src),id,name:src.name+' 副本',position:[
          Math.max(-12,Math.min(12,Number((src.position[0]+.45).toFixed(3)))),src.position[1],src.position[2]
        ]};
        await project.commands([{op:'renderLighting',lighting:{...doc.paint.renderLighting,lights:[...list,copy]}}],origin);
        project.selectSceneElement?.({kind:'light',id},'duplicate');
        status.textContent='已复制灯光，可直接拖动箭头移动';
        return true;
      }
      if(sel.kind==='camera'){
        const bms=doc.paint.renderBookmarks||[];
        if(bms.length>=renderBookmarkLimit)return false;
        const srcCam=sel.id==='main'?doc.paint.renderCamera:bms.find(b=>b.id===sel.id)?.camera;
        if(!srcCam)return false;
        const srcName=sel.id==='main'?'摄像机':bms.find(b=>b.id===sel.id)?.name||'相机';
        const id=crypto.randomUUID();
        const shifted={...srcCam,eye:[srcCam.eye[0]+.35,srcCam.eye[1],srcCam.eye[2]]};
        await project.commands([{op:'renderBookmark',action:'add',id,patch:{name:srcName+' 副本',camera:shifted}}],origin);
        project.selectSceneElement?.({kind:'camera',id},'duplicate');
        status.textContent='已复制摄像机，可直接拖动箭头移动';
        return true;
      }
      return false;
    }
    function syncViewportSceneHelpers(){
      const doc=project.document;
      if(!doc||view.dataset.state!=='ready')return;
      const {width=1200,height=900}=bridge.renderSettings?.read()||{};
      viewport.syncSceneHelpers({
        lighting:doc.paint?.renderLighting||null,
        renderCamera:doc.paint?.renderCamera||null,
        bookmarks:doc.paint?.renderBookmarks||[],
        activeElement:project.sceneElement||null,
        inCameraView:!!cameraFrame,
        showGizmo:inModeling()&&toolOverlays&&['select','translate','rotate'].includes(viewportTool),
        gizmoMode:viewportTool==='rotate'?'rotate':'translate',
        onCommitElementTransform:commitElementTransform,
        aspect:width/Math.max(height,1)
      });
    }
    function syncCameraGuides(){
      cameraGuidesOverlay.hidden=!(cameraFrame&&project.cameraGuides);
      if(cameraGuidesOverlay.dataset.mode===project.cameraGuideMode)return;
      cameraGuidesOverlay.dataset.mode=project.cameraGuideMode;
      cameraHudGuide.value=project.cameraGuideMode;
      syncSelectMenu(cameraHudGuide);
      guideLines.setAttribute('d',cameraGuideMode(project.cameraGuideMode).path);
    }
    function syncCameraFrame(){
      stage.toggleAttribute('data-camera-frame',cameraFrame);
      stage.toggleAttribute('data-camera-locked',cameraFrame&&cameraLocked);
      syncCameraGuides();
      updateFramePlacement();syncProjectionControl();
      syncNavIcon(frameButton,cameraFrame?'camera':'camera_unselected');
      projectionButton.hidden=cameraFrame;lockButton.hidden=!cameraFrame;
      lockButton.disabled=!projectCameraView;
      lockButton.setAttribute('aria-pressed',String(cameraLocked));
      syncNavIcon(lockButton,cameraLocked?'locked':'unlocked');
      frameButton.setAttribute('aria-pressed',String(cameraFrame));
      const ready=view.dataset.state==='ready';
      frameButton.disabled=!ready||(!cameraFrame&&!project.document?.paint.renderCamera);
      frameButton.title=cameraFrame?'退出相机视图 · 小键盘 0':project.document?.paint.renderCamera?'进入相机视图 · 小键盘 0':'场景中没有相机';
      viewButton.disabled=addButton.disabled=!ready||modeler.isDragging()||painter.isEditing();
      const armedGesture=regionGesture.armed()||focusGesture.armed();
      frameCaption.hidden=!cameraFrame||!armedGesture;
      cameraHud.hidden=!cameraFrame||armedGesture;
      if(cameraHud.hidden)syncResolutionPicker(null);
      if(cameraFrame){
        const {width=1200,height=900}=bridge.renderSettings?.read()||{};
        frameAspect=width/height;
        const fit=cameraFrameSize(stage.clientWidth,stage.clientHeight,width,height);
        if(fit){
          stage.style.setProperty('--camera-frame-w',fit[0]+'px');
          stage.style.setProperty('--camera-frame-h',fit[1]+'px');
        }
        const entries=sceneCameraEntries();
        frameCaption.textContent=regionGesture.armed()?'拖出渲染区域，Esc 取消':
          focusGesture.armed()?(focusGesture.missed()?'未拾取到模型，重新点击或 Esc':'点击模型设置对焦距离，Esc 取消'):'';
        cameraHudPrev.hidden=cameraHudNext.hidden=entries.length<2;
        syncCameraPicker(entries,projectCameraView?'主摄像机':'相机取景框');
        cameraHudLock.disabled=!projectCameraView;
        cameraHudLock.setAttribute('aria-pressed',String(cameraLocked));
        if(!cameraHud.hidden)syncResolutionPicker({width,height});
      }
      regionGesture.sync(cameraFrame);
      syncViewportSceneHelpers();
      sidebar?.sync();
      syncRenderPreview();
    }
    async function activateCamera(id,{enterView=true,toggleIfActive=true}={}){
      const doc=project.document,origin=project.origin();
      if(!doc||!origin||view.dataset.state!=='ready'||bridge.busy())return false;
      if(id==='main'){
        if(!doc.paint.renderCamera)return false;
        project.selectSceneElement?.({kind:'camera',id:'main'},'camera');
        if(enterView)return toggleIfActive?toggleProjectFrame():toggleCameraFrame(doc.paint.renderCamera,true,true);
        return true;
      }
      const entry=(doc.paint.renderBookmarks||[]).find(b=>b.id===id);
      if(!entry?.camera)return false;
      const alreadyActive=!!doc.paint.renderCamera&&sameDeliveryCamera(entry.camera,doc.paint.renderCamera);
      project.selectSceneElement?.({kind:'camera',id:entry.id},'camera');
      if(alreadyActive&&cameraFrame&&enterView&&toggleIfActive){
        return toggleCameraFrame(null,false);
      }
      if(!alreadyActive){
        const cmds=[{op:'renderCamera',camera:entry.camera}];
        if(entry.lighting&&JSON.stringify(entry.lighting)!==JSON.stringify(doc.paint.renderLighting||renderLightingDefaults))
          cmds.push({op:'renderLighting',lighting:entry.lighting});
        if(entry.optics&&JSON.stringify(entry.optics)!==JSON.stringify(doc.paint.renderOptics??'source'))
          cmds.push({op:'renderOptics',optics:entry.optics==='source'?null:entry.optics});
        await project.commands(cmds,origin);
      }
      if(enterView){
        toggleCameraFrame(entry.camera,true,true);
        view.querySelector('canvas')?.focus({preventScroll:true});
      }
      status.textContent='活动摄像机　'+entry.name;
      return true;
    }
    async function alignActiveCameraToView(){
      const doc=project.document,origin=project.origin(),pose=viewport.readCamera();
      if(!doc||!origin||!pose||bridge.busy())return false;
      const activeBm=doc.paint.renderCamera?(doc.paint.renderBookmarks||[]).find(b=>sameDeliveryCamera(b.camera,doc.paint.renderCamera)):null;
      const cmds=[{op:'renderCamera',camera:pose}];
      if(activeBm)cmds.push({op:'renderBookmark',action:'update',id:activeBm.id,patch:{camera:pose}});
      await project.commands(cmds,origin);
      toggleCameraFrame(pose,true,true);
      status.textContent='已将活动摄像机对齐到当前视角';
      return true;
    }
    function toggleProjectFrame(){
      return toggleCameraFrame(cameraFrame?null:project.document?.paint.renderCamera);
    }
    function toggleCameraFrame(camera,enabled=!cameraFrame,followProject=true){
      if(view.dataset.state!=='ready'||modeler.isDragging()||painter.isEditing()||marquee.isDragging()||regionGesture.editing()||focusGesture.editing())return false;
      if(enabled){
        if(!camera)return false;
        if(!returnCamera)returnCamera=viewport.readCamera();
        projectCameraView=followProject;projectCameraKey=followProject?JSON.stringify(camera):'';viewport.applyCamera(camera);
      }
      if(!enabled&&returnCamera){viewport.applyCamera(returnCamera);returnCamera=null;}
      if(!enabled){projectCameraView=false;projectCameraKey='';}
      const changed=cameraFrame!==enabled;
      cameraLocked=false;frameZoom=1;framePan=[0,0];cameraFrame=enabled;syncCameraFrame();
      if(changed)project.notifyView('cameraFrame');
      onChange();return true;
    }
    let stageHovered=false;
    stage.addEventListener('pointerenter',()=>{stageHovered=true;},{signal});
    stage.addEventListener('pointerleave',()=>{stageHovered=false;},{signal});
    const makeSceneSidebar=(state,signal)=>createViewportSidebar({
      stage,project,viewport,state,onChange,signal,
      actions:{
        error:ctx.error,
        commitElementTransform,
        focusCanvas:()=>view.querySelector('canvas')?.focus({preventScroll:true}),
        inspectActiveObject:order=>modelState?.activeId!=null?modeler.inspectObject(modelState.activeId,{rotationOrder:order,includeMaterials:false}):null,
        transformObject:(id,kind,values,space)=>modeler.transformObject(id,kind,values,space),
        readToolState:()=>({viewportTool,boxOperation,orientation:orientation.value,pivot:transformPivot.value}),
        setBoxOperation:op=>{boxOperation=op;syncToolUI();sidebar?.sync();onChange();},
        setOrientation:val=>{if(modeler.setOrientation(val)){orientation.value=val;syncSelectMenu(orientation);resetNumeric();sidebar?.sync();onChange();}},
        setPivot:val=>{if(modeler.setPivot(val)){transformPivot.value=val;syncSelectMenu(transformPivot);resetNumeric();syncSceneCursor();sidebar?.sync();onChange();}},
        readCameraLock:()=>({locked:cameraLocked,available:cameraFrame&&projectCameraView}),
        readFrameAspect:()=>cameraFrame?frameAspect:null,
        setCameraLocked:val=>{if(cameraFrame&&projectCameraView){cameraLocked=!!val;syncCameraFrame();}},
        activateCamera:(id,opts)=>activateCamera(id,opts),
        canEditCursor:()=>canPlaceCursor(),
        saveSceneCursor
      }
    });
    // Blender-style hover-region N shortcut works whenever the pointer is over this 3D viewport.
    window.addEventListener('keydown',event=>{
      if(!shown||!stageHovered||event.defaultPrevented||event.isComposing||event.repeat)return;
      if(event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
      if(event.key.toLowerCase()!=='n')return;
      if(event.target.closest?.('input,select,.custom-select,textarea,[contenteditable]')||document.querySelector('dialog[open]'))return;
      if(host.contains(event.target))return;
      if(view.dataset.state!=='ready'||modeler.isDragging()||painter.isEditing())return;
      sidebar.toggle();
      event.preventDefault();event.stopPropagation();
    },{signal});
    const marks=createViewMarks(view,viewport,()=>inModeling()&&canDragView()&&!marquee.isArmed()?viewportTool:null,signal);
    view.toggleAttribute('data-hide-annotations',state.showMarks===false);
    function markCameraFree(){if(!cameraLocked)leaveCameraFrame();}
    function leaveCameraFrame(){
      if(!cameraFrame)return;
      // Orbit from the current shot. The camera button alone restores the previous view.
      returnCamera=null;toggleCameraFrame(null,false);
    }
    function syncProjectCamera(){
      if(!projectCameraView||view.dataset.state!=='ready')return;
      const camera=project.document?.paint.renderCamera;
      if(!camera){regionGesture.cancel();focusGesture.cancel();toggleCameraFrame(null,false);return;}
      const key=JSON.stringify(camera);
      if(key!==projectCameraKey){regionGesture.cancel();focusGesture.cancel();projectCameraKey=key;viewport.applyCamera(camera);}
    }
    async function armCameraTool(camera,gesture){
      const id=project.document?.id,key=JSON.stringify(camera);
      await Promise.all([regionGesture.settled(),focusGesture.settled()]);
      if(disposed||!shown||id!==project.document?.id||key!==JSON.stringify(project.document?.paint.renderCamera))return false;
      if(!toggleCameraFrame(camera,true))return false;
      return gesture.arm();
    }
    const drawRenderRegion=camera=>armCameraTool(camera,regionGesture);
    const pickRenderFocus=camera=>armCameraTool(camera,focusGesture);
    const cameraFrameObserver=new ResizeObserver(()=>{syncCameraFrame();marks.render();});
    cameraFrameObserver.observe(stage);
    const modeler=createPaintModeling(next=>{
      if(next.modal&&modelState?.modal){modelState=next;status.textContent=next.summary;return;}
      modelState=next;view.dataset.elementCount=String(next.elementCount);view.dataset.objectSelection=JSON.stringify(next.selectedIds);view.dataset.activeObject=String(next.activeId??'');visible(component,mode==='edit');visible(tool,['object','edit'].includes(mode));
      view.dataset.transformOrientation=next.orientation;visible(orientation,['object','edit'].includes(mode));orientation.disabled=next.dragging;syncSelectMenu(orientation);
      snapping.sync(inModeling(),next.dragging||!!project.sceneElement);
      proportional.sync(mode==='edit',next.dragging||!!project.sceneElement);
      view.dataset.transformPivot=next.pivotMode;visible(transformPivot,inModeling());transformPivot.disabled=cursorButton.disabled=next.dragging;syncSelectMenu(transformPivot);
      view.dataset.modalTransform=next.modal?.tool||'';
      previewBar.classList.toggle('is-transforming',!!next.modal);
      if(tool.value!==next.tool){tool.value=next.tool;resetNumeric();}
      for(const control of [tool,modes]){control.disabled=next.dragging;syncSelectMenu(control);}
      for(const control of component.children){
        control.disabled=next.dragging||view.dataset.state!=='ready';
        control.setAttribute('aria-pressed',String(control.dataset.element===next.element));
      }
      for(const field of axes)field.disabled=next.dragging;
      apply.disabled=!next.hasTransformTarget||next.dragging;selectButton.disabled=boxSelect.disabled=!canBoxSelect();
      viewButton.disabled=addButton.disabled=view.dataset.state!=='ready'||next.dragging;
      meshButton.disabled=next.dragging||next.topologyState==='loading';
      view.toggleAttribute('data-local-view',next.localActive);
      syncToolUI();if(inModeling())showModelStatus();
      sidebar?.sync();
      syncRenderPreview();
      if(next.binding){lastScene=next;if(!project.scene||project.scene.owner===ctx.areaId)publishScene();}
    },{signal,snapping:snapping.read,proportional:proportional.read,rememberRadius:proportional.remember,trackPointer:({clientX,clientY})=>{lastPointer={clientX,clientY};},
      read:()=>project.document,rotationOrder:()=>sidebar?.getState().sidebarEulerOrder,save:(modeling,rev,id)=>bridge.saveModel(modeling,{id,revision:rev}),travel:direction=>project.travel(direction)});
    bindGesture(stage,'viewport.transform',async(value,play,signal,issue)=>{
      if(mode!=='object')setMode('object');
      modeler.setObjectSelection(value.ids,value.ids.at(-1));
      await modeler.replayTransform(value,play,signal,issue);
    });
    function canSelectDecals(){
      return mode==='view'&&!artworkPreview&&!armedAsset&&!picking&&view.dataset.state==='ready'&&
        view.dataset.renderPhase!=='paused'&&!focusGesture.armed()&&!regionGesture.armed()&&
        !modeler.isDragging()&&!painter.isEditing()&&!bridge.busy()&&!bridge.materialPreview().inspection&&
        project.document?.paint.layers.some(l=>l.kind==='decal'&&l.projector);
    }
    function selectDecalsInBox([left,bottom,right,top],action){
      if(!canSelectDecals())return;
      const doc=project.document,layers=doc.paint.layers,bounds=view.getBoundingClientRect();
      const selected=new Set(action==='replace'?[]:bridge.layerSelection());
      for(const layer of layers){
        if(layer.kind!=='decal'||!layer.projector||layer.opacity===0||!layerIsVisible(layers,layer)||
           layerLockOwner(layers,layer)||!projectionIsCurrent(doc,layer))continue;
        const point=viewport.screenPoint(layer.projector.center,true,true);
        if(!point)continue;
        const x=2*point[0]/bounds.width-1,y=1-2*point[1]/bounds.height;
        if(x<left||x>right||y<bottom||y>top)continue;
        const hit=viewport.pickTargetUV(bounds.left+point[0],bounds.top+point[1],true);
        if(!hit||!receivesHit(layer,hit)||!containsDecal(hit,layer.projector,doc.paint.assets[layer.image],alphaMaps.get(layer.image)))continue;
        if(action==='subtract')selected.delete(layer.id);else selected.add(layer.id);
      }
      bridge.selectMaterialLayers([...selected]);
      status.textContent='已选 '+selected.size+' 层 · Ctrl+T 变换 · Shift+B 框选';
    }
    function canBoxSelect(){
      return inModeling()&&view.dataset.state==='ready'&&!!modelState&&!modelState.dragging&&!viewport.isElementGizmoBusy?.()&&
        (mode==='object'||modelState.activeId!=null&&modelState.topologyState!=='loading');
    }
    function showModelStatus(){
      if(mode==='view'){
        status.textContent=marquee.isArmed()?'框选贴花中心 · Ctrl 加选 · Shift 减选 · Esc 取消':'';
        return;
      }
      status.textContent=marquee.isArmed()?'拖动框选，Shift 或中键减选，Esc 取消':
        (modelState?.summary||'')+(modelState?.localActive?'　局部视图':'');
    }
    const marquee=createViewportMarquee({host:view,button:boxSelect,canStart:()=>canBoxSelect()||canSelectDecals(),
      armedAction:event=>mode==='view'&&!event.ctrlKey&&!event.metaKey?'replace':'extend',
      activeOperation:()=>inModeling()&&viewportTool==='select'&&view.dataset.renderPhase!=='paused'&&!focusGesture.armed()&&!regionGesture.armed()?boxOperation:null,
      pick:event=>{if(!pickSceneOrModel(event))modeler.pick(event);},select:(rect,action)=>{if(mode==='view')return selectDecalsInBox(rect,action);if(project.sceneElement)project.selectSceneElement?.(null,'viewport');modeler.boxSelect(rect,action);},onChange:showModelStatus,signal});
    function frameSceneObjects(ids){
      if(mode!=='object'&&mode!=='edit')setMode('object');
      return modeler.frameObjects(ids);
    }
    function publishScene(){
      if(!lastScene||disposed)return;
      const {sceneItems,activeId,selectedIds}=lastScene;
      project.publishScene({...lastScene,owner:ctx.areaId,
        activeLabel:sceneItems.find(item=>item.id===activeId)?.label||null,
        selectedLabels:selectedIds.map(id=>sceneItems.find(item=>item.id===id)?.label).filter(Boolean),
        select:(id,extend)=>{if(id!=null)project.selectSceneElement?.(null,'scene');setMode('object');modeler.selectObject(id,extend);},
        readComponents:modeler.readComponents,
        selectComponents:selection=>{
          if(mode!=='edit'||!modeler.selectComponents(selection))return false;
          if(selectedElement!==selection.mode){selectedElement=selection.mode;onChange();}
          project.selectSceneElement?.(null,'uv');return true;
        },
        selectMany:(ids,id)=>{if(ids?.length)project.selectSceneElement?.(null,'scene');setMode('object');modeler.setObjectSelection(ids,id);},
        toggle:id=>{setMode('object');modeler.toggleVisibility(id);},
        frame:id=>frameSceneObjects([id]),
        frameObjects:frameSceneObjects,
        deleteObjects:inModeling()&&project.document?.source.format==='glb'&&!project.document.source.preservedSurface?requestDeletion:null,
        editObjects:inModeling()&&project.document?.source.format==='glb'&&!project.document.source.preservedSurface?objectActions.fromOutline:null,
        setMaterialSlot:modeler.setMaterialSlot,
        assignMaterial:objectActions.assignItem().enabled?slot=>objectActions.assignItem(slot).run():null,
        materialUsers:viewport.materialUsers(),
        inspectObject:id=>{const info=modeler.inspectObject(id);return info?{...info,meshName:viewport.meshName(id),label:project.document?.paint.objectNames?.[info.label]||info.label}:null;},
        setVisibility:(ids,value)=>{setMode('object');return modeler.setObjectVisibility(ids,value);},
        transformObject:(id,kind,values,space)=>modeler.transformObject(id,kind,values,space),
        showAll:()=>{setMode('object');modeler.showAll();},
        toggleCamera:()=>toggleProjectFrame(),
        activateCamera:(id,opts)=>activateCamera(id,opts),
        viewCameraPose:(camera,followProject=false)=>toggleCameraFrame(camera,true,followProject),
        readCamera:()=>viewport.readCamera(),
        inCameraView:()=>!!cameraFrame
      });
    }
    function currentSample(layer){
      if(!sampledBrush||sampledBrush.id!==project.document?.id||sampledBrush.layerId!==layer?.id||
        sampledBrush.foreground!==bridge.foreground()||sampledBrush.layerValues!==JSON.stringify(layer.values))return null;
      return sampledBrush.values;
    }
    function canPickMaterial(layer){
      return shown&&mode==='paint'&&view.dataset.state==='ready'&&!bridge.busy()&&layer?.kind==='paint'&&
        bridge.layerSelection().length===1&&!layerLockOwner(project.document.paint.layers,layer)&&
        layerIsVisible(project.document.paint.layers,layer)&&paintChannels.some(name=>layer.channels[name])&&
        bridge.materialPreview().inspection?.kind!=='mask';
    }
    function currentMaterialFrame(){
      const request=frame?.request,doc=project.document,{inspection}=bridge.materialPreview();
      return !!request&&!!doc&&request.id===doc.id&&request.revision===doc.revision&&!request.operation&&!request.inspectMask&&
        (request.isolatedLayer||null)===(inspection?.id||null);
    }
    function syncPicker(){
      const layer=selectedLayer(project),values=currentSample(layer);
      if(!values)sampledBrush=null;
      const available=canPickMaterial(layer);
      if(picking&&!available){
        picking=false;pickerMessage='';painter.setMode('paint');
      }
      if(picking&&pickerMessage&&currentMaterialFrame())pickerMessage='';
      foreground.value=values?.color||bridge.foreground();
      materialPicker.hidden=mode!=='paint';materialPicker.disabled=!available;
      materialPicker.setAttribute('aria-pressed',String(picking));
      clearSample.hidden=mode!=='paint'||!values||picking;
      const summary=values&&paintChannels.filter(name=>layer.channels[name]).map(name=>
        channelSpecs[name].name+' '+(typeof values[name]==='number'?values[name].toFixed(2):values[name].toUpperCase())).join('　');
      pickerStatus.textContent=picking?pickerMessage||'点击模型表面取样，Esc 取消':mode==='paint'&&summary?'已取样，'+summary:'';
      pickerStatus.title=pickerStatus.textContent;pickerStatus.hidden=!pickerStatus.textContent;status.hidden=!pickerStatus.hidden;
    }
    function setPicking(active){
      if(active===picking||active&&(!canPickMaterial(selectedLayer(project))||painter.isEditing()))return false;
      picking=active;pickerMessage='';painter.setMode(active?'sample':'paint');syncPicker();
      if(active)view.querySelector('canvas')?.focus({preventScroll:true});
      return true;
    }
    function pickMaterial(hit){
      const layer=selectedLayer(project),doc=project.document;
      const values=canPickMaterial(layer)&&currentMaterialFrame()&&sampleMaterialFrame(frame,hit.u,hit.v);
      if(!values){
        pickerMessage='等待当前材质预览 · Esc 取消';syncPicker();return false;
      }
      sampledBrush={id:doc.id,layerId:layer.id,layerValues:JSON.stringify(layer.values),foreground:bridge.foreground(),values};
      setPicking(false);
      return true;
    }
    // Route a foreign stroke only after the previous slot has a save receipt.
    // Pointer samples and GPU feedback are captured before any asynchronous work.
    let routing=null,brushTemplate=null;
    const routeBrush=(op,origin)=>saveSurfaceStroke(ctx,bridge,signal,()=>!disposed&&mode==='paint',
      origin,layer=>({...op,id:layer.id}));
    function enqueueBrush(op,origin){
      // The new slot may briefly have no selected layer while its original
      // maps are being installed. Preserve the pen controls for the next down.
      brushTemplate={...origin,brushSlot:undefined,queuedBrush:true};
      const task=(routing??Promise.resolve()).then(()=>routeBrush(op,origin)).catch(error=>{
        if(!disposed)ctx.error(error);return null;
      }).finally(()=>{if(routing===task){routing=null;brushTemplate=null;void sync().catch(ctx.error);}});
      routing=task;
      return task;
    }
    const painter=createSurfaceTools({viewport,host:view,uvHost:controls.dummy,elements,settingsKey:'arachne-area-brush:'+ctx.areaId,preserveUnavailableMode:true,onIdle:()=>void sync().catch(ctx.error),
      context:()=>{
        const doc=project.document,l=selectedLayer(project),origin={id:doc?.id,revision:doc?.revision,layerId:l?.id,target:mode==='paint'?'material':'mask'};
        const ready=!['object','edit',adjustmentMode].includes(mode)&&view.dataset.state==='ready',brush=['paint','mask','fill'].includes(mode);
        const target=bridge.propertyTarget(),strokeEnabled=ready&&!!l&&target.layerId===l.id&&!target.multiple&&!bridge.uvTransformActive()&&
          (mode==='paint'?target.target==='material'&&l.kind==='paint':target.target==='mask'&&hasMaterialMask(l))&&
          (!bridge.busy()||bridge.materialStrokes.saving)&&bridge.materialStrokes.accepts(ctx.areaId,origin);
        if(ready&&mode==='paint'&&routing&&brushTemplate?.id===doc?.id&&!bridge.uvTransformActive())
          return {...brushTemplate,brushColor:bridge.foreground(),surface:doc.source.material};
        const linkedSlots=mode==='paint'?linkedPaintSlots(doc,l):null;
        if(linkedSlots?.some(n=>project.textureView.hidden.has(n)))return {...origin,enabled:false,strokeEnabled:false};
        return {...origin,linkedSlots,modelSource:doc?.source.reviewSource,surface:surfaceWorkflow&&doc?.source.format==='glb'?doc.source.material:null,
          enabled:ready&&(!bridge.busy()||brush&&strokeEnabled),strokeEnabled,uvEnabled:false,
        brushColor:bridge.foreground(),sampledMaterial:currentSample(l),maskValue:bridge.maskInk(),maskTarget:['mask','fill'].includes(mode),layer:l?{...l,projectionCurrent:projectionIsCurrent(doc,l),visible:layerIsVisible(doc.paint.layers,l),locked:!!layerLockOwner(doc.paint.layers,l)}:null};},
      preview:(op,origin)=>{
        if(origin.brushSlot&&(routing||origin.queuedBrush||origin.brushSlot!==origin.surface))return;
        if(op?.op==='stroke'){bridge.materialStrokes.preview(ctx.areaId,op,origin);return;}
        if(!op&&bridge.materialStrokes.release(ctx.areaId,origin))return;
        if(!bridge.materialStrokes.size&&project.document?.id===origin.id&&project.document.revision===origin.revision)project.draft(op);
      },
      commit:(op,origin)=>{
        if(op.op==='stroke'){
          if(origin.brushSlot&&(routing||origin.queuedBrush||origin.brushSlot!==origin.surface))return enqueueBrush(op,origin);
          bridge.materialStrokes.submit(ctx.areaId,op,origin);
          if(origin.brushSlot)return bridge.materialStrokes.flush().then(ok=>ok?project.document?.revision:null);
          return;
        }
        void project.commands([op],origin).catch(error=>{project.draft(null);ctx.error(error);});
      },
      sample:pickMaterial,
      place:({center,normal,up},hit)=>{
        const origin=placement;
        if(!origin||origin.layerId!==project.layerId)return;
        const previous=project.document.paint.layers.find(l=>l.id===origin.layerId)?.projector;
        if(!previous)return;
        const patch={projector:{...previous,center,normal,up}};
        void bridge.validateSurface(hit,origin)
          .then(()=>project.commands([{op:'update',id:origin.layerId,patch}],origin))
          .then(()=>{placement=null;setMode('view');}).catch(ctx.error);
      },
      isHandHeld:()=>false,uvClip:()=>null
    });
    adjustment=createDecalAdjustment({view,viewport,signal,pickMovement,
      contentAction:()=>{
        const item=selectedLayer(project),source=textSource(project.document.paint,item)
        return {label:item?.text?'编辑文字与字距…':source?'编辑文字副本与字距…':'分层编辑并回贴',icon:source?'text':'image',run:()=>editDecalContents()}
      },
      centers:()=>{
        const doc=project.document,selected=new Set(bridge.layerSelection());
        return doc.paint.layers.filter(l=>l.projector&&l.opacity!==0&&!selected.has(l.id)&&
          layerIsVisible(doc.paint.layers,l)&&projectionIsCurrent(doc,l)).map(l=>l.projector.center);
      },
      getUV:()=>paired&&shown?bridge.decalPane():null,preview:operation=>project.draft(operation),refine:bridge.refineProjection,
      commit:async(operation,origin,hit)=>{
        if(Array.isArray(hit)){
          for(const contact of hit)await bridge.validateSurface(contact,origin);
        }else if(hit)await bridge.validateSurface(hit,origin);
        if(operation.op==='duplicate'){
          const before=new Set(project.document.paint.layers.map(l=>l.id));
          const updated=await project.commands([operation],origin);
          const copy=updated.paint.layers.find(l=>!before.has(l.id));
          if(copy&&project.document?.id===origin.id&&project.layerId===origin.layerId){
            project.selectLayer(copy.id);bridge.revealPlacedLayer(copy);
          }
          return updated;
        }
        return project.commands(Array.isArray(operation)?operation:[operation],origin);
      },exit:()=>{
        const restoreFocus=document.activeElement===document.body||adjustBar.contains(document.activeElement);
        setMode('view');
        if(restoreFocus)view.querySelector('canvas')?.focus({preventScroll:true});
      },
      changed:showAdjustmentHint,error:ctx.error});
    bindGesture(view,'viewport.brush',async(value,play,signal,issue)=>{
      const doc=project.document;
      if(doc.source.material!==value.slot||!doc.paint.layers.some(l=>l.id===value.layer))
        throw Error('材质或目标图层不匹配');
      const tool=value.plane==='mask'?'mask':'paint';
      project.selectLayer(value.layer);
      await chooseMode(tool);
      signal.throwIfAborted();
      if(mode!==tool)throw Error('不能进入所需的绘制模式');
      await painter.replayStroke(value,play,signal,issue);
    });
    const brushBinding=createBrushBinding({project,painter,onApplied:settings=>{elements['brush-mirror-enabled'].checked=settings.mirror;}});
    let channelFrame=null,displayedChannel='';
    function displayModeChanged(){syncRenderPreview();syncPreviewStatus();bridge.viewportDisplayChanged?.();}
    const sidebarChoices=bar=>[...bar.querySelectorAll('button[data-value]')].map(b=>[b.dataset.value,b.title]);
    const tools=sidebarChoices(modelTools.rail),operations=sidebarChoices(modelTools.options);
    const makeMeshSidebar=state=>createModelViewportSidebar({stage,areaId:ctx.areaId,state,onChange,error:ctx.error,
      read:()=>({modeling:inModeling(),edit:mode==='edit',locked:view.dataset.state!=='ready'||bridge.busy()||!!modelState?.dragging,
        tool:viewportTool,operation:boxOperation,tools,operations,projection:view.dataset.projection||'perspective',hasSelection:!!modelState?.hasTransformTarget}),
      readItem:order=>{
        if(mode==='edit'){
          const position=modelState?.hasTransformTarget&&modeler.selectionOrigin();
          return position?{position,label:'所选元素中心',editable:false}:null;
        }
        const id=modelState?.activeId,info=id!=null&&modeler.inspectItem(id,order);
        return info?{...info,key:JSON.stringify([projectId,info.binding,id]),label:project.document?.paint.objectNames?.[info.label]||info.label,editable:true}:null;
      },
      beginField:(target,kind,index,order)=>modeler.beginItemField(target.id,kind,index,order),
      setLock:(target,bit,value)=>project.commands([{op:'sceneCollections',action:'setTransformLock',key:target.lockKey,bit,value}],project.origin(),{rebase:true}),
      readView:()=>({...viewport.readViewSettings(),cameraFrame,cameraLocked,canLockCamera:cameraFrame&&projectCameraView,
        distanceSuffix:['glb','gltf'].includes(project.document?.source.format)?' m':'',
        cursor:project.document?.paint.sceneCursor??[0,0,0],showMarks:!view.hasAttribute('data-hide-annotations')}),
      changeView:(key,value)=>{
        if(key==='cameraLock'){if(cameraFrame&&projectCameraView){cameraLocked=value;syncCameraFrame();}}
        else if(key==='annotations')view.toggleAttribute('data-hide-annotations',!value);
        else viewport.setViewSetting(key,value);
        onChange();
      },
      moveCursor:(axis,value)=>{
        if(!Number.isFinite(value))throw Error('请输入有效坐标');
        const position=[...(project.document?.paint.sceneCursor??[0,0,0])];position[axis]=value;
        return saveSceneCursor(position);
      },
      readCollections:()=>{
        const data=project.document?.paint.sceneCollections;
        return (data?.collections??[]).map(({id,name})=>{
          const ids=collectionObjectIds(data,id,modelState?.sceneItems??[]);
          return {id,name,visible:ids.some(key=>modelState.visibility.get(key)==='visible'),
            disabled:!ids.length||!!modelState?.dragging||collectionEffectiveFlags(data,id).excluded};
        });
      },
      setCollectionVisible:(id,visible)=>modeler.setObjectVisibility(collectionObjectIds(project.document?.paint.sceneCollections,id,modelState?.sceneItems??[]),visible),
      setTool:value=>activateTool(value,false),setOperation:value=>{boxOperation=value;syncToolUI();onChange();},navigate
    });
    // Mesh transforms and scene-element controls share one N-panel and its layout.
    // Only retain N-panel settings across panel swaps. Replaying the entire
    // initial viewport state here would overwrite fresh display and tool choices.
    const sidebarState=Object.fromEntries(Object.entries(state).filter(([key])=>key.startsWith('sidebar')||key==='rotationOrder'));
    let panel,meshPanel,sidebarEvents;
    function syncSidebar(){
      const mesh=inModeling()&&!project.sceneElement;
      if(!panel||mesh!==meshPanel){
        if(panel){
          Object.assign(sidebarState,panel.getState());
          sidebarEvents.abort();panel.dispose();
        }
        meshPanel=mesh;sidebarEvents=new AbortController();
        panel=mesh?makeMeshSidebar(sidebarState):makeSceneSidebar(sidebarState,sidebarEvents.signal);
        for(const select of stage.querySelectorAll('.model-sidebar select,.vp-npanel select'))enhanceSelectMenu(select);
      }else if(mesh)panel.refresh();else panel.sync();
    }
    sidebar={refresh:syncSidebar,sync:syncSidebar,refreshView(){if(meshPanel)panel.refreshView();else syncSidebar();},
      isOpen:()=>panel?.getState().sidebarOpen===true,toggle(){syncSidebar();panel.toggle();},
      getState:()=>({...sidebarState,...panel?.getState()}),dispose(){sidebarEvents?.abort();panel?.dispose();}};
    syncSidebar();
    display=createViewportDisplayControls({ctx,view,viewport,isModeling:inModeling,isEditing:()=>modeler.isDragging()||painter.isEditing(),
      openRenderSettings:()=>bridge.renderSettings?.openSettings(),renderPlayback:pauseRender,
      onMode:displayModeChanged,
      change:({mode,channel,xray,wireCreases,overlays,faceOrientation,axis:showAxis,transform})=>{
        const next=frame&&!frame.request.inspectMask?channel:'';
        if(next!==displayedChannel||next&&channelFrame!==frame){
          displayedChannel=viewport.showChannelPreview(next?frame:null,next)?next:'';
          channelFrame=displayedChannel?frame:null;
          if(displayedChannel)view.dataset.inspectedChannel=displayedChannel;
          else delete view.dataset.inspectedChannel;
        }
        viewport.setDisplay(mode,xray,!!frame?.request.inspectMask||!!displayedChannel,wireCreases,faceOrientation);
        viewport.setOverlays(overlays);
        toolOverlays=overlays;transformHandles=transform;syncHandles();
        axis.hidden=!showAxis;nav.hidden=!showAxis;
      }
    });
    display.refresh();
    function syncRenderPreview(retry=false){
      const doc=project.document;
      const enabled=shown&&!previewingMesh&&display?.mode==='path-traced'&&doc?.id===projectId&&view.dataset.state==='ready';
      const sampling=bridge.renderSettings?.readViewportSampling?.()||viewportSamplingDefaults;
      const suspended=enabled&&(!!display.channel||!!bridge.materialPreview().inspection||modeler.isDragging()||painter.isEditing()||adjustment?.active()||marquee.isDragging());
      const rig=enabled&&display.projectLighting?{
        lighting:doc.paint.renderLighting||null,appearance:doc.paint.renderAppearance||null,
        transparent:bridge.renderSettings?.read().transparent===true,
        ...(projectCameraView&&doc.paint.renderCamera&&doc.paint.renderOptics?.enabled?
          {optics:doc.paint.renderOptics,focusTarget:doc.paint.renderCamera.target}:{})
      }:null;
      if(enabled)view.dataset.renderLighting=rig?'project':'viewport';else delete view.dataset.renderLighting;
      const cols=doc?.paint?.sceneCollections;
      const restrictions={excluded:[...excludedObjectNames(cols)],holdout:[...holdoutObjectNames(cols)]};
      viewport.setRenderPreview({enabled,paused:renderPaused,suspended,interacting:navigating||wheelTimer!==null,
        sampling,project:rig,restrictions},retry);
    }
    const unsubscribeRenderSettings=bridge.renderSettings?.subscribe(syncCameraFrame);
    function syncPreviewStatus(){
      syncRenderPlayback();
      const {inspection,status:preview}=bridge.materialPreview(),trace=viewport.renderPreviewState();
      const rendered=display.mode==='path-traced'&&!display.channel&&trace?.phase!=='off'&&trace;
      const textured=!['solid','wire'].includes(display.mode);
      const inkPending=mode==='paint'&&!inspection&&viewport.brushInk.pending(project.document?.source.material);
      const label=rendered?trace.text:!textured?'':inkPending&&!preview?.error&&preview?.phase!=='error'?
        (routing?'正在切换贴图组':'笔触预览 · 正在合成'):materialPreviewText(frame,inspection,preview,project.document?.revision);
      resolution.textContent=bridge.materialStrokes.size?`${label}${label?' · ':''}${bridge.materialStrokes.size} 笔待保存`:label;
      if(armedAsset||mode===scopedMode)showPlacementHint();
      else if(mode===adjustmentMode)showAdjustmentHint();
      else if(display.channel&&!inspection&&view.dataset.state==='ready')
        status.textContent=(displayedChannel?'单张贴图 · ':'正在加载贴图 · ')+channelSpecs[display.channel].name;
      else if(['paint','mask','fill'].includes(mode)&&view.dataset.state==='ready'&&selectedLayer(project)){
        const layer=selectedLayer(project);
        status.textContent=(mode==='paint'?'画笔':'蒙版')+' · '+layer.name+(mode!=='paint'&&layer.maskEnabled===false?' · 已停用':'');
      }
      else if(!inModeling()&&!placement&&view.dataset.state==='ready')
        status.textContent=rendered?'路径追踪':textured&&frame?materialLabel():textured?textureMessage:'';
      else if(inModeling())showModelStatus();
      status.title=status.textContent;
      if(mode==='paint'&&project.document?.source.format==='glb')status.title+=' · 共享同一 UV 像素的表面会同步着色';
      resolution.title=rendered?trace.text:preview?.message||'';
      retry.hidden=rendered?!trace.retry:!(preview?.error||preview?.phase==='error');
    }
    elements['brush-mirror-enabled'].onchange=()=>{const settings=painter.getSettings();painter.setSettings({...settings,mirror:elements['brush-mirror-enabled'].checked});onChange();};
    function syncSceneCursor(){
      const saved=project.document?.paint.sceneCursor;
      const position=inModeling()?(saved||[0,0,0]):null;
      viewport.setSceneCursor(position);
      const next=JSON.stringify(saved||null);
      if(next!==cursorKey){cursorKey=next;modeler.syncPivot();sidebar?.refreshView();}
    }
    function canPlaceCursor(){
      return inModeling()&&view.dataset.state==='ready'&&!bridge.busy()&&!modeler.isDragging()&&
        !painter.isEditing()&&!marquee.isArmed()&&!focusGesture.armed()&&!regionGesture.armed();
    }
    async function saveSceneCursor(position){
      if(!canPlaceCursor())return;
      const previous=project.document?.paint.sceneCursor||null;
      if(JSON.stringify(previous)===JSON.stringify(position))return;
      await project.commands([{op:'sceneCursor',position}],project.origin());
    }
    function openCursorMenu(){
      if(!canPlaceCursor())return false;
      const anchor=cursorButton.getBoundingClientRect(),selected=modeler.selectionOrigin();
      cursorMenu.open({clientX:anchor.left,clientY:anchor.bottom},'三维游标',[
        {label:'游标到选中项',icon:'focus',enabled:!!selected,run:()=>saveSceneCursor(selected)},
        {label:'游标到世界原点',icon:'pivot',enabled:!!project.document?.paint.sceneCursor,run:()=>saveSceneCursor(null)}
      ]);
      return true;
    }
    function openNameSelection(){
      const doc=project.document,binding=modelState.binding;
      const dialog=el('dialog','paint-form-dialog'),form=el('form'),header=el('header'),body=el('div','paint-form-content'),footer=el('footer');
      dialog.setAttribute('aria-label','按名称选择');
      header.append(el('h2','','按名称选择'));
      const label=el('label','','名称包含'),input=el('input'),count=el('output'),submit=el('button','','选择匹配物体');
      input.type='search';input.autofocus=true;submit.type='submit';
      label.append(input);body.append(label,count);footer.append(button('取消',()=>dialog.close()),submit);
      form.append(header,body,footer);dialog.append(form);document.body.append(dialog);
      const matches=()=>{
        if(!input.value.trim()||!canBoxSelect()||mode!=='object'||project.document?.id!==doc.id||modelState.binding!==binding)return [];
        const visible=modelState.sceneItems.filter(item=>modelState.visibility.get(item.id)==='visible');
        return filterSearch(visible,searchTerms(input.value),item=>project.document.paint.objectNames?.[item.label]||item.label).map(item=>item.id);
      };
      input.oninput=()=>{const n=matches().length;count.textContent='匹配 '+n+' 个可见物体';submit.disabled=!n;};
      form.onsubmit=event=>{
        event.preventDefault();const ids=matches();
        if(ids.length)modeler.setObjectSelection(ids,ids.includes(modelState.activeId)?modelState.activeId:ids[0]);
        dialog.close();
      };
      const close=()=>dialog.close();
      input.onkeydown=event=>{if(event.key==='Escape'&&!compositionKey(event)){event.preventDefault();event.stopPropagation();close();}};
      signal.addEventListener('abort',close,{once:true});
      dialog.addEventListener('close',()=>{signal.removeEventListener('abort',close);dialog.remove();view.querySelector('canvas')?.focus({preventScroll:true});},{once:true});
      input.oninput();dialog.showModal();
    }
    function selectionItems(){
      const edit=mode==='edit';
      const apply=action=>()=>{action();view.querySelector('canvas')?.focus({preventScroll:true});};
      const change=(action,label,keys,shortcut='')=>({label,keys,shortcut,icon:'marquee',
        enabled:(action==='boundary'||!!modelState.elementCount)&&modelState.topologyState==='ready',run:apply(()=>modeler.selectNeighborhood(action))});
      return [
        {label:'全选',icon:'marquee',shortcut:'A',run:apply(()=>modeler.selectAll())},
        {label:'取消选择',icon:'close',shortcut:'Alt A',run:apply(()=>modeler.selectAll(false))},
        {label:'反选',icon:'invert',shortcut:'Ctrl I',run:apply(()=>modeler.invertSelection())},
        null,{label:'框选',icon:'boxTool',shortcut:'B',run:apply(()=>{if(!marquee.isArmed())marquee.toggle();})},null,
        edit?{label:'选择关联',icon:'shader',shortcut:'Ctrl L',enabled:!!modelState.elementCount,run:apply(()=>modeler.selectLinked())}
          :{label:'按名称选择…',icon:'search',run:openNameSelection},
        ...(!edit||selectedElement==='face'?[{label:edit?'选择同材质面':'选择同材质物体',icon:'material',shortcut:'Shift G',
          keys:'select similar material 相同材质 按材质选择',enabled:edit?!!modelState.elementCount:Number.isInteger(modelState.activeId)&&!project.sceneElement,
          run:apply(()=>modeler.selectSameMaterial())}]:[]),
        ...(edit?[null,change('grow','扩大选择','select more 扩选','Ctrl +'),change('shrink','缩小选择','select less 收缩','Ctrl −')]:[]),
        ...(edit&&selectedElement==='edge'?[change('boundary','选择开口边界','select boundary edges 非流形边 开放边'),change('loop','选择循环边','edge loop 边循环'),change('ring','选择并联边','edge ring 边环')]:[])
      ];
    }
    function openSelectionMenu(){
      if(!canBoxSelect())return false;
      const anchor=selectButton.getBoundingClientRect();
      selectionMenu.open({clientX:anchor.left,clientY:anchor.bottom},null,selectionItems());
      return true;
    }
    registerEditorCommands(ctx,signal,()=>view.querySelector('canvas')?.focus({preventScroll:true}),()=>{
      if(disposed||view.dataset.state!=='ready'||bridge.busy()||modeler.isDragging()||painter.isEditing())return [];
      const items=[['视图',viewItems()]];
      if(canSelectDecals())items.push(['选择',[
        {label:'框选贴花中心',icon:'boxTool',shortcut:'Shift+B',run:()=>marquee.toggle()}
      ]]);
      if(inModeling()&&modelState){
        if(!project.sceneElement)items.push([mode==='object'?'物体':'网格',meshItems()]);
        if(mode==='object'&&!project.sceneElement&&modelState.selectedIds.length)
          items.push(['着色',shadingMenu(project,modelState.selectedIds,project.origin())]);
        if(canBoxSelect())items.push(['选择',selectionItems()]);
        if(!project.sceneElement)items.push(['吸附',snapping.items()]);
        if(mode==='edit'&&!project.sceneElement)items.push(['比例编辑',[
          {label:proportional.read().enabled?'关闭比例编辑':'开启比例编辑',icon:'proportional',shortcut:'O',run:proportional.toggle},
          ...proportional.items()
        ]]);
        if(!addButton.disabled)items.push(['添加',addItems()]);
      }
      return items;
    });
    const gestureHud=el('div','viewport-gesture-hud');gestureHud.hidden=true;stage.append(gestureHud);
    let rightGesture=null,suppressContextUntil=0;
    view.addEventListener('pointerdown',event=>{
      if(!inModeling()&&event.button===2&&event.target.matches('canvas')&&view.dataset.state==='ready'&&!painter.isEditing()){
        if(event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
          const startSettings=display.getSceneSettings();
          const startRot=startSettings.rotation??0;
          rightGesture={kind:'env',pointer:event.pointerId,startX:event.clientX,startSettings,startRot,lastRot:startRot};
          event.preventDefault();event.stopImmediatePropagation();
          view.setPointerCapture(event.pointerId);
          gestureHud.textContent='环境光旋转 '+Math.round(startRot)+'°';gestureHud.hidden=false;
          return;
        }
        if((event.ctrlKey||event.metaKey)&&!event.shiftKey&&!event.altKey&&(mode==='paint'||mode==='mask')){
          const start=painter.getSettings();
          const startRadius=Number.isFinite(start.worldRadius)?start.worldRadius:.14;
          const startHardness=Number.isFinite(start.hardness)?start.hardness:1;
          rightGesture={kind:'brush',pointer:event.pointerId,startX:event.clientX,startY:event.clientY,start,startRadius,startHardness,last:start};
          event.preventDefault();event.stopImmediatePropagation();
          view.setPointerCapture(event.pointerId);
          gestureHud.textContent='画笔半径 '+startRadius.toFixed(3)+' · 硬度 '+startHardness.toFixed(2);gestureHud.hidden=false;
          return;
        }
      }
      const place=event.button===2&&event.shiftKey||event.button===0&&!event.altKey&&viewportTool==='cursor';
      if(!place||!event.target.matches('canvas')||!canPlaceCursor())return;
      event.preventDefault();event.stopImmediatePropagation();
      cursorPointer=event.pointerId;view.setPointerCapture(cursorPointer);event.target.focus({preventScroll:true});
      const position=viewport.cursorPointAt(event.clientX,event.clientY);
      if(position)void saveSceneCursor(position).catch(ctx.error);
    },{capture:true,signal});
    view.addEventListener('pointermove',event=>{
      if(!rightGesture||event.pointerId!==rightGesture.pointer)return;
      event.preventDefault();event.stopImmediatePropagation();
      if(rightGesture.kind==='env'){
        const rot=(((rightGesture.startRot+(event.clientX-rightGesture.startX)*0.6)%360)+360)%360;
        const rounded=Math.round(rot);
        rightGesture.lastRot=rounded;
        display.previewSceneSettings({...rightGesture.startSettings,rotation:rounded});
        gestureHud.textContent='环境光旋转 '+rounded+'°';
      }else if(rightGesture.kind==='brush'){
        const dx=event.clientX-rightGesture.startX,dy=event.clientY-rightGesture.startY;
        const worldRadius=Number(Math.max(0.005,Math.min(1.5,rightGesture.startRadius*Math.exp(dx*0.008))).toFixed(3));
        const hardness=Number(Math.max(0,Math.min(1,rightGesture.startHardness-dy*0.004)).toFixed(2));
        rightGesture.last={...rightGesture.start,worldRadius,hardness};
        painter.setSettings(rightGesture.last,{persist:false});
        gestureHud.textContent='画笔半径 '+worldRadius.toFixed(3)+' · 硬度 '+hardness.toFixed(2);
      }
    },{capture:true,signal});
    for(const type of ['pointerup','pointercancel'])view.addEventListener(type,event=>{
      if(rightGesture&&event.pointerId===rightGesture.pointer){
        const done=rightGesture;rightGesture=null;
        if(view.hasPointerCapture(done.pointer))view.releasePointerCapture(done.pointer);
        gestureHud.hidden=true;
        suppressContextUntil=performance.now()+250;
        if(type==='pointerup'){
          if(done.kind==='env')display.setSceneSettings({...done.startSettings,rotation:done.lastRot});
          else if(done.kind==='brush'){painter.setSettings(done.last,{persist:true});onChange();}
        }else if(done.kind==='env'){
          display.previewSceneSettings(done.startSettings);
        }else if(done.kind==='brush'){
          painter.setSettings(done.start,{persist:false});
        }
        event.stopImmediatePropagation();
        return;
      }
      if(event.pointerId!==cursorPointer)return;
      if(view.hasPointerCapture(cursorPointer))view.releasePointerCapture(cursorPointer);cursorPointer=null;event.stopImmediatePropagation();
    },{capture:true,signal});
    view.addEventListener('dblclick',event=>{
      // Pointer capture can retarget the second click to the selection frame.
      const frameHit=adjustment.active()&&(event.target===view||
        event.target.matches('.decal-transform-frame,.decal-transform-frame [data-decal-handle="move"]'));
      // Browser pointer capture can retarget a real viewport double-click
      // to the container. Require an actual canvas under that pointer;
      // do not open a draft when a HUD/tool is atop the model.
      const under=event.target===view&&mode==='view'?
        document.elementFromPoint(event.clientX,event.clientY):null;
      const capturedCanvas=!!under?.matches('canvas')&&view.contains(under);
      if(!(event.target.matches('canvas')||frameHit||capturedCanvas)||artworkPreview||inModeling()||event.button!==0||
         event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||bridge.busy()||picking||
         armedAsset||bridge.materialPreview().inspection||painter.isEditing()||modeler.isDragging()||
         regionGesture.armed()||focusGesture.armed()||view.dataset.renderPhase==='paused')return;
      if(mode!=='view'&&(mode!==adjustmentMode||adjustment.tool()!=='move'||adjustment.dirty()))return;
      if(mode==='view'&&surfaceDesignEditor){
        const matches=viewport.surfaceDesign.draftsAt(event.clientX,event.clientY,project.document?.paint?.surfaceDesigns??[]);
        if(matches?.length){
          event.preventDefault();event.stopImmediatePropagation();
          const ordered=orderedDraftHits(project.document,matches);
          const open=({draft,...trace})=>{try{surfaceDesignEditor.reopen(draft,{trace});}catch(e){ctx.error(e);}};
          if(ordered.length===1)open(ordered[0]);
          else viewportMenu.open(event,'重开表面设计稿 · 从上到下',ordered.map(hit=>({
            label:hit.draft.name+' · v'+hit.draft.version+' · '+(Number.isFinite(hit.rank)?
              (hit.visible?'已回贴':'已回贴（隐藏）')+(hit.locked?' · 锁定':''):'未回贴'),
            iconNode:chartThumb(hit.draft),run:()=>open(hit)
          })));
          return;
        }
      }
      const layer=pickDecal(event);
      if(!layer)return;
      event.preventDefault();event.stopImmediatePropagation();
      if(adjustment.active())adjustment.cancel();
      project.selectLayer(layer.id);
      if(textSource(project.document.paint,layer))bridge.editTextLayer(layer)
      else void bridge.editProjectedArt(false);
    },{capture:true,signal});
    view.addEventListener('dblclick',event=>{
      if(!event.target.matches('canvas')||(mode!=='object'&&mode!=='view')||!canDragView()||bridge.busy())return;
      const hit=viewport.pickSceneHelper(event);
      if(hit?.kind==='camera'){
        event.preventDefault();event.stopPropagation();
        void activateCamera(hit.id,{enterView:true,toggleIfActive:false}).catch(ctx.error);
      }
    },{signal});
    view.addEventListener('contextmenu',event=>{
      if(performance.now()<suppressContextUntil||rightGesture){event.preventDefault();return;}
      if(mode==='surface-design'&&surfaceDesign&&event.target.matches('canvas')){
        event.preventDefault();
        const commands=surfaceDesign.contextItems();
        if(commands.length)viewportMenu.open(event,'表面选择',commands);
        return;
      }
      if(!event.target.matches('canvas')||(!inModeling()&&!['view','paint','mask','fill'].includes(mode)))return;
      event.preventDefault();
      if(event.shiftKey||event.altKey||!canDragView()||bridge.busy()||marquee.isArmed())return;
      const helperHit=(mode==='object'||mode==='view')?viewport.pickSceneHelper(event):null;
      if(helperHit?.kind==='camera'){
        project.selectSceneElement?.(helperHit,'viewport');
        const camLabel=helperHit.id==='main'?'主摄像机':(project.document?.paint.renderBookmarks||[]).find(b=>b.id===helperHit.id)?.name||'摄像机';
        viewportMenu.open(event,'摄像机 · '+camLabel,[
          {label:'设为活动摄像机并查看',icon:'renderCamera',shortcut:'Ctrl+0',run:()=>activateCamera(helperHit.id,{enterView:true,toggleIfActive:false})},
          {label:'对齐活动摄像机到当前视角',icon:'focus',shortcut:'Ctrl+Alt+0',run:()=>alignActiveCameraToView()},null,
          {label:cameraFrame?'退出相机视图':'进入相机视图',icon:'renderCamera',shortcut:'小键盘 0',enabled:!frameButton.disabled,run:()=>toggleProjectFrame()}
        ]);
        return;
      }
      const items=[];
      let title='视口';
      if(!inModeling()&&!artworkPreview&&!bridge.materialPreview().inspection){
        const painting=mode!=='view';
        title=painting?'绘画工具':'涂装设计';
        if(painting)items.push({label:'返回移动工具',icon:'move',run:()=>chooseMode('view')});
        if(surfaceDesign&&!painting){
          const drafts=project.document?.paint?.surfaceDesigns;
          if(drafts?.length&&surfaceDesignEditor){
            const hits=orderedDraftHits(project.document,viewport.surfaceDesign.draftsAt(event.clientX,event.clientY,drafts)??[]);
            const links=hits.map(({draft,...trace})=>({label:draft.name,iconNode:chartThumb(draft),run:()=>surfaceDesignEditor.reopen(draft,{trace})}));
            if(links.length)items.push(links.length===1?{...links[0],label:'重开表面设计稿'}:{label:'重开表面设计稿',icon:'image',children:links});
          }
          items.push(controlAction(surfaceDesign.toggle,'表面选择','polygonLasso'));
        }
        items.push({label:'放置贴花',icon:'image',run:()=>chooseMode('place')},
          {label:'新建绘画图层',icon:'brush',enabled:bridge.canAddMaterialLayer(),run:addPaintLayer});
        if(selectedLayer(project)?.kind==='decal'&&!painting){
          const current=selectedLayer(project)
          const single=bridge.layerSelection().length===1
          const source=single&&textSource(project.document.paint,current)
          if(single)items.push({label:current.text?'编辑文字与字距…':source?'编辑文字副本与字距…':'分层编辑并回贴',icon:source?'text':'image',enabled:!layerLockOwner(project.document.paint.layers,current),run:()=>editDecalContents()})
          items.push({label:'自由变换贴花',icon:'drawTransform',shortcut:'Ctrl+T',run:()=>startDecalAdjustment('free')});
        }
        const region=bridge.surfaceSelection();
        const hit=!region&&viewport.pickTargetUV(event.clientX,event.clientY);
        if(region||hit){
          const {u,v}=hit||{},r=.075;
          const local=region||{rect:[Math.max(0,u-r),Math.max(0,v-r),Math.min(1,u+r),Math.min(1,v+r)]};
          const children=regionItems(local,bridge.regionAI);
          if(!region)children.push({label:'在模型上圈选…',icon:'pen',run:()=>document.querySelector('#studio-tools [data-tool=pen]')?.click()});
          items.push({label:region?'模型选区':'表面局部 · 15% 贴图宽度',icon:'wand',children});
        }
        items.push(null,{label:'素材库',icon:'folder',run:()=>bridge.openAssetLibrary()},
          {label:'涂装图层',icon:'layers',run:()=>bridge.openModelLayers()});
        if(ctx.workspaceName==='material')items.push(controlAction(document.getElementById('open-texture-sets'),'贴图组','material'));
        items.push(null);
      }
      if(mode==='object'){
        if(modeler.pick(event,true)){
          title=modelState.selectedIds.length>1?'已选 '+modelState.selectedIds.length+' 个物体':'物体';
          if(modelState.selectedIds.length){
            const children=shadingMenu(project,modelState.selectedIds,project.origin());
            if(children.length)items.push({label:'物体着色',icon:'material',children});
          }
          items.push({label:'进入编辑模式',icon:'editMode',shortcut:'Tab',run:()=>setMode('edit')},
            ...objectActions.items(true),null,
            {label:'聚焦所选物体',icon:'focus',run:()=>navigate('focus')},
            {label:'隐藏所选物体',icon:'hidden',shortcut:'H',run:()=>modeler.hideSelection()},null,{label:'网格操作',icon:'meshObject',children:meshActions(['mirror','array','difference'])},null,deletionAction(),null);
        }
        items.push({label:'显示全部物体',icon:'eye',shortcut:'Alt H',run:()=>modeler.showAll()});
      }else if(mode==='edit'){
        if(!modelState.elementCount)modeler.pick(event,true);
        const [element,label]=elementModes.find(([value])=>value===selectedElement);
        title=label+' · 已选 '+modelState.elementCount;
        items.push(...objectActions.items(),null,...meshActions({vertex:['weld'],edge:['bevel','loop'],face:['extrude','inset']}[element]),
          {label:'选择关联',icon:'shader',shortcut:'Ctrl L',enabled:!!modelState.elementCount,run:()=>modeler.selectLinked()},
          {label:'聚焦所选元素',icon:'focus',enabled:!!modelState.elementCount,run:()=>navigate('focus')},null,
          deletionAction(),{label:'返回物体模式',icon:'objectMode',shortcut:'Tab',run:()=>setMode('object')});
      }
      items.push({label:'适应整个模型',icon:'fit',run:()=>navigate('fit')},
        {label:'透视／正交',icon:'orthographic',run:()=>navigate('projection')},
        {label:'视图朝向',icon:'axes',children:['front','right','top'].map((dir,i)=>({label:['前视图','右视图','顶视图'][i],icon:'axes',run:()=>navigate(dir)}))});
      view.querySelector('canvas').focus({preventScroll:true});
      viewportMenu.open(event,title,items);
    },{signal});
    let rubberLayer=null;
    async function chooseMode(next){
      if(next!==adjustmentMode&&adjustment.dirty()){
        modes.value=mode;syncSelectMenu(modes);
        if(!await adjustment.apply())return;
      }
      if(surfaceWorkflow&&surfaceWorkflow.tool()!=='move')await surfaceWorkflow.switchTool('move');
      if(next==='polygon'&&surfaceDesign){surfaceDesign.start();return;}
      if(next==='eraser'){
        const l=selectedLayer(project);
        if(!l||bridge.layerSelection().length!==1||!['paint','decal'].includes(l.kind)||layerLockOwner(project.document.paint.layers,l)||!layerIsVisible(project.document.paint.layers,l))
          throw Error('请先选择一个可编辑的贴花或绘画图层');
        const decal=l.kind==='decal';
        if(decal&&l.maskEnabled===false)throw Error('请先在当前贴花的属性中启用已有蒙版');
        const tool=decal?'mask':'paint';
        if(!await bridge.selectSurfaceTarget(l.id,tool,{openViewport:false})||selectedLayer(project)?.id!==l.id)return;
        setMode(tool);
        if(mode!==tool)return;
        rubberLayer=l.id;
        elements['brush-erase'].checked=!decal;
        if(decal){bridge.setMaskInk(0);maskInk.value='0';syncSelectMenu(maskInk);}
        painter.setMode(tool);ctx.root.dataset.studioMode='eraser';
        ctx.root.dispatchEvent(new Event('studio-tool',{bubbles:true}));
        view.querySelector('canvas')?.focus({preventScroll:true});
        return;
      }
      if(next==='place'||next===scopedMode){
        const id=bridge.selectedAsset();
        if(id&&armAsset(id,next===scopedMode))return;
        if(next==='place'){
          modes.value=mode;syncSelectMenu(modes);bridge.openAssetLibrary();
          status.textContent='选中图片后按 Enter，或拖到模型、联动 UV 上';return;
        }
      }
      if(next===adjustmentMode){
        if(!startDecalAdjustment('free'))ctx.error(Error('请先选择一个三维贴花图层'));
        modes.value=mode;syncSelectMenu(modes);return;
      }
      if(!['paint','mask','fill'].includes(next)){setMode(next);return;}
      try{
        if(next==='paint'&&surfaceWorkflow&&selectedLayer(project)?.kind==='fill'&&bridge.layerSelection().length===1){
          await addPaintLayer();return;
        }
        if(await bridge.selectSurfaceTarget(project.layerId,next)){setMode(next);return;}
      }catch(error){ctx.error(error);}
      modes.value=mode;syncSelectMenu(modes);
    }
    function reconcilePaintTarget(){
      if(routing||!['paint','mask','fill'].includes(mode)||painter.isEditing())return;
      const target=bridge.propertyTarget(),layer=!target.multiple&&project.document?.paint.layers.find(item=>item.id===target.layerId);
      const next=target.target==='mask'&&hasMaterialMask(layer)?(mode==='fill'?'fill':'mask'):layer?.kind==='paint'?'paint':'view';
      if(next!==mode)setMode(next);
    }
    function setMode(next){
      if(mode==='surface-design'&&next!=='surface-design')surfaceDesign?.stop(false);
      if(artworkPreview&&next!=='view')return;
      if(mode===adjustmentMode&&mode!==next){
        if(adjustment?.saving()){modes.value=mode;syncSelectMenu(modes);return;}
        adjustment?.cancel(false);
      }
      if(next!==mode&&mode==='view'&&viewport.pickedSurface()){viewport.select(null);project.notifyView('surfacePick');}
      if(modeler.isDragging()||painter.isEditing()){modes.value=mode;syncSelectMenu(modes);return;}
      marks.cancel();marquee.cancel();viewportMenu.close();snapping.close();proportional.close();cursorMenu.close();selectionMenu.close();viewMenu.close();addMenu.close();meshMenu.close();
      if(mode!==next){weld.close();scopedPlacement=null;armedAsset=null;placement=null;}
      adjustBar.hidden=next!==adjustmentMode;groupBar.hidden=true;
      view.toggleAttribute('data-decal-view',!artworkPreview&&next==='view');
      if(rubberLayer){rubberLayer=null;elements['brush-erase'].checked=false;}
      ctx.root.dataset.studioMode=next;
      ctx.root.dispatchEvent(new Event('studio-tool',{bubbles:true}));
      modeGeneration++;mode=next;modes.value=next==='surface-design'?'view':next;picking=false;pickerMessage='';syncSelectMenu(modes);painter.setMode(['paint','mask','fill','place'].includes(mode)?mode:'orbit');
      if(view.dataset.state==='ready'){
        if(['object','edit'].includes(mode)){modeler.open(viewport.modelingContext(),project.document.id);modeler.setMode(mode);modeler.setElement(selectedElement);modeler.setTool(tool.value);modeler.setOrientation(orientation.value);modeler.setPivot(transformPivot.value);}
        else modeler.close();
      }
      foreground.hidden=mode!=='paint';visible(maskInk,['mask','fill'].includes(mode));controls.bar.hidden=!['paint','mask'].includes(mode);visible(component,mode==='edit');visible(tool,inModeling());visible(orientation,inModeling());visible(transformPivot,inModeling());snapping.sync(inModeling(),!!modelState?.dragging||!!project.sceneElement);cursorButton.hidden=selectButton.hidden=boxSelect.hidden=!inModeling();selectButton.disabled=boxSelect.disabled=!canBoxSelect();syncPicker();onChange();
      addButton.hidden=meshButton.hidden=!inModeling();
      meshButton.textContent=meshButton.title=mode==='edit'?'网格':'物体';
      createPaintLayer.hidden=artworkPreview||inModeling();
      display.refresh();syncToolUI();syncHandles();syncSceneCursor();syncRenderPreview();showPlacementHint();syncGroupBar();
      if(paired)bridge.linkedTool(mode==='surface-design'?'view':mode);
    }
    function releaseFrame(){
      if(!frame)return;
      const wasMask=!!frame.request.inspectMask;
      frame=null;delete view.dataset.materialInspection;
      viewport.showLivePaint(null);
      if(wasMask||displayedChannel)display.refresh();
    }
    function applyFrame(current){
      if(view.dataset.state!=='ready'||current===frame)return;
      if(!current){
        if(frame?.request.inspectMask||frame?.request.isolatedLayer)releaseFrame();
        return;
      }
      if(current.request.id!==projectId||current.request.textureSet!==project.document.textureSetName)return;
      viewport.dragProjection.received(current.request.operation,current.request.size);
      const shadeChanged=!!frame?.request.inspectMask!==!!current.request.inspectMask;
      const samePixels=current.pixels===frame?.pixels;
      viewport.showLivePaint(current.pixels,current.request.size,null,{revision:current.request.revision,draft:!!current.request.operation,samePixels});
      frame=current;
      if(shadeChanged||display.channel&&!samePixels)display.refresh();
      const inspectionMode=current.request.inspectMask?'mask':current.request.isolatedLayer?'layer':'';
      if(view.dataset.materialInspection!==inspectionMode)view.dataset.materialInspection=inspectionMode;
    }
    async function sync(reselect=false){
      const doc=project.document;if(disposed||!doc)return;
      if(doc.id!==projectId||doc.revision!==revision)alphaMaps.sync(doc);
      // materialView exposes the active stack and targetMaterialEdit routes its writes.
      createPaintLayer.disabled=!bridge.canAddMaterialLayer();
      const picked=mode==='view'&&viewport.pickedSurface();
      const label='新建绘画图层';
      if(createPaintLayer.textContent!==label)createPaintLayer.textContent=label;
      createPaintLayer.title='为「'+doc.source.material+'」新建绘画图层';
      if(projectId!==doc.id||modelSource!==doc.source.reviewSource){
        if(adjustment.active())adjustment.cancel();
        resetNumeric();
        marks.clear();modelSource=doc.source.reviewSource;
        rememberView();
        const savedView=projectViews.read(doc.id);
        const wasEmpty=projectId===doc.id&&view.dataset.meshes==='0';
        surfaceToRestore=savedView?.surface;
        // A compatible GLB update keeps node and material-slot identities. Carry
        // the live pick through update/undo, and verify its source label on load.
        if(picked&&picked.projectId===doc.id&&doc.source.format==='glb')
          surfaceToRestore={...picked,binding:doc.source.files[doc.source.reviewSource]};
        returnCamera=savedView?.returnCamera||null;
        cameraFrame=savedView?.cameraFrame===true&&!!returnCamera;
        cameraLocked=false;framePan=[0,0];frameZoom=1;
        projectCameraView=cameraFrame&&savedView?.projectCameraView===true;
        projectCameraKey='';renderPaused=savedView?.renderPaused===true;
        marquee.cancel();regionGesture.cancel();focusGesture.cancel();placement=null;
        projectId=doc.id;lastScene=null;frame=null;revision=-1;navigating=false;delete view.dataset.materialInspection;
        displayedChannel='';channelFrame=null;delete view.dataset.inspectedChannel;modeler.close();
        const task=loading=viewport.loadProject(doc);
        syncRenderPreview();
        try{
          await task;
          if(disposed||task!==loading||doc.id!==project.document?.id||view.dataset.state!=='ready')return;
          viewport.setActive(shown);
          if(wasEmpty&&view.dataset.meshes!=='0'&&!cameraFrame)viewport.fit();
          else if(savedView?.camera)viewport.applyCamera(savedView.camera);else if(state.direction)viewport.direction(state.direction);
          syncProjectCamera();
          syncCameraFrame();
          display.refresh();displayModeChanged();revision=doc.revision;
          modeler.open(viewport.modelingContext(),doc.id);
          const surface=surfaceToRestore;surfaceToRestore=null;
          if(mode==='view'&&!viewport.pickedSurface()&&surface&&surface.binding===doc.source.files?.[doc.source.reviewSource]){
            const object=modeler.inspectObject(surface.objectId);
            if(object?.visible&&(surface.sourceLabel===undefined||surface.sourceLabel===object.label)&&object.materials.some(slot=>slot.name===surface.name)){
              viewport.select(surface.name,object.label,object.id);
              project.notifyView('surfacePick');
            }
          }
          setMode(mode);
          await sync(reselect);bridge.syncModelAssets?.();
        }catch(error){ctx.error(error);}
        return;
      }
      if(view.dataset.state!=='ready')return;
      updateSurfacePreview?.();
      if(adjustment.active()&&!adjustment.saving()&&!adjustment.startedFor(doc,project.layerId,JSON.stringify(bridge.layerSelection())))adjustment.cancel();
      reconcilePaintTarget();
      viewport.setTextureView(project.textureView);
      display.setChannels(viewport.inspectionChannels(doc.paint));
      syncSceneCursor();
      {
        const cols=doc.paint.sceneCollections;
        const excluded=[...excludedObjectNames(cols)],unselectable=[...unselectableObjectNames(cols)];
        viewport.setExcludedObjects(excluded);
        modeler.setSceneRestrictions({excluded,unselectable});
      }
      if((doc.revision!==revision||activeSlot!==doc.source.material)&&!modeler.isDragging()&&!painter.isEditing()){
        if(activeSlot!==doc.source.material){releaseFrame();activeSlot=doc.source.material;sampledBrush=null;view.dataset.activeMaterial=activeSlot;}
        marquee.cancel();revision=doc.revision;viewport.syncDocument(doc);modeler.syncDocument();
      }
      syncViewportSceneHelpers();
      brushBinding.sync(reselect);
      maskInk.value=String(Math.round(bridge.maskInk()));elements['brush-ink'].value=maskInk.value;syncSelectMenu(maskInk);
      if(!shown)return;
      const {frame:current,inspection}=bridge.materialPreview();
      focusArtwork();
      applyFrame(current);syncPicker();painter.render();syncGroupBar();syncInspectionControl(exitInspection,inspection,doc);
      syncRenderPreview();syncPreviewStatus();ctx.title.textContent=doc.name;
    }
    function navigate(command){
      if(!command||view.dataset.state!=='ready'||modeler.isDragging()||painter.isEditing())return false;
      if(command==='zoomIn'||command==='zoomOut'){
        moveView('zoom',command==='zoomIn'?.82:1/.82);saveLockedCamera();return true;
      }
      const orbit=['orbitLeft','orbitRight','orbitUp','orbitDown','opposite'].includes(command);
      if(orbit){
        markCameraFree();viewport.navigate(command);saveLockedCamera();return true;
      }
      if(command!=='local')leaveCameraFrame();
      if(['front','back','left','right','top','bottom'].includes(command))viewport.direction(command);
      else if(command==='projection')viewport.projection(!viewport.getState().orthographic);
      else if(command==='fit')viewport.fit();
      else if(command==='focus'){if(!inModeling()||!modeler.frameSelection())viewport.focusSelected();}
      else if(command==='local')return inModeling()&&modeler.toggleLocalView();
      else return false;
      return true;
    }
    // Capture before OrbitControls turns Shift+MMB into a pan. Leave the camera
    // frame and armed selection gestures in charge of their own navigation.
    bindAxisDrag(view,{
      ready:()=>shown&&!cameraFrame&&!navigating&&!picking&&!placement&&!marquee.isArmed()&&
        canDragView()&&!viewport.readViewSettings().orbitLocked,
      read:()=>viewport.readCamera(),restore:pose=>viewport.applyCamera(pose),align:navigate
    });
    bindViewportViewPie(view,{signal,
      ready:()=>shown&&view.dataset.state==='ready'&&!bridge.busy()&&!modeler.isDragging()&&!painter.isEditing()&&
        !navigating&&!picking&&!placement&&!marquee.isArmed()&&!regionGesture.armed()&&!focusGesture.armed(),
      state:()=>({
        direction:cameraFrame?'camera':view.dataset.cameraView==='side'?'right':view.dataset.cameraView,
        orthographic:view.dataset.projection==='orthographic',
        cameraReason:frameButton.disabled?frameButton.title:'',
        focusReason:inModeling()?(modelState?.hasTransformTarget?'':mode==='edit'?'请先选择网格元素':'请先选择物体'):
          viewport.pickedSurface()?'':'请先选择模型表面'
      }),
      run:id=>id==='camera'?toggleProjectFrame():navigate(id)
    });
    function sidebarShortcut(event){
      if(!inModeling()||event.key.toLowerCase()!=='n'||event.defaultPrevented||event.isComposing||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||
        event.target.closest('input,select,textarea,[contenteditable],.custom-select')||document.querySelector('dialog[open],.custom-select-menu')||
        modeler.isDragging()||painter.isEditing()||marquee.isArmed()||regionGesture.armed()||focusGesture.armed())return;
      event.preventDefault();event.stopPropagation();if(!event.repeat)sidebar.toggle();
    }
    stage.addEventListener('keydown',sidebarShortcut,{signal});
    document.addEventListener('keydown',event=>{if(event.target===document.body&&stage.matches(':hover'))sidebarShortcut(event);},{signal});
    host.addEventListener('keydown',event=>{
      if(event.defaultPrevented||event.isComposing||event.target.closest('input,select,.custom-select,textarea,[contenteditable]'))return;
      const key=event.key.toLowerCase(),mod=event.metaKey||event.ctrlKey;
      if(artworkPreview&&key==='b')return;
      if(key==='b'&&event.shiftKey&&!mod&&!event.altKey&&canSelectDecals()){
        if(!event.repeat)marquee.toggle();
        event.preventDefault();event.stopPropagation();return;
      }
      const decal=decalShortcut(event);
      if(decal&&(event.repeat?mode===adjustmentMode:startDecalAdjustment(decal))){
        event.preventDefault();event.stopPropagation();return;
      }
      if(!artworkPreview&&!mod&&!event.altKey&&!event.shiftKey&&/^[0-9]$/.test(key)&&
         (mode==='view'||mode===adjustmentMode)&&event.target.matches('canvas')){
        const layer=selectedLayer(project),layers=project.document.paint.layers;
        if(!jointSelection()&&layer?.projector&&!layerLockOwner(layers,layer)&&layerIsVisible(layers,layer)&&projectionIsCurrent(project.document,layer)){
          event.preventDefault();event.stopPropagation();
          if(event.repeat||bridge.busy()||adjustment.dirty())return;
          const opacity=key==='0'?1:Number(key)/10;
          if(layer.opacity!==opacity)void project.commands([{op:'update',id:layer.id,patch:{opacity}}],project.origin()).catch(ctx.error);
          return;
        }
      }
      if(adjustment.nudge(event)){
        event.preventDefault();event.stopPropagation();return;
      }
      if(adjustment.active()&&(key==='escape'||key==='enter'||mod&&key==='z'&&adjustment.dirty())){
        event.preventDefault();event.stopPropagation();
        if(key==='enter'){if(!event.repeat)void adjustment.apply();}
        else adjustment.cancel();
        return;
      }
      if(mode==='edit'&&event.target.matches('canvas')&&!event.shiftKey&&!event.altKey&&!modeler.isDragging()){
        const type=(mod?{b:'bevel',r:'loop'}:{e:'extrude',i:'inset'})[key];
        const op=type&&modeler.meshOperation(type);
        if(op){event.preventDefault();event.stopPropagation();if(!event.repeat)void openMesh(op);return;}
      }
      if(focusGesture.armed()){
        if(key==='escape')focusGesture.cancel();
        event.preventDefault();event.stopPropagation();return;
      }
      if(regionGesture.armed()){
        if(key==='escape')regionGesture.cancel();
        event.preventDefault();event.stopPropagation();return;
      }
      if(event.ctrlKey&&!event.metaKey&&!event.shiftKey&&key==='b'&&bridge.renderSettings?.drawRegion){
        event.preventDefault();event.stopPropagation();
        const task=event.altKey?bridge.renderSettings.setRegion(null):bridge.renderSettings.drawRegion();
        void Promise.resolve(task).catch(ctx.error);return;
      }
      if((key==='enter'||key===' ')&&event.target.closest('button,summary'))return;
      if((picking&&key==='escape')||(key==='i'&&!mod&&!event.altKey&&!event.shiftKey&&mode==='paint')){
        if(!event.repeat&&setPicking(key!=='escape'&&!picking))event.preventDefault();
        event.stopPropagation();return;
      }
      if(key==='escape'&&(armedAsset||mode==='place'||mode===scopedMode)){event.preventDefault();event.stopPropagation();if(!scopedPlacementBusy)setMode('view');return;}
      if(key==='escape'&&marks.cancel()){event.preventDefault();event.stopPropagation();return;}
      if(marquee.isArmed()){
        if(key==='escape'||key==='b'&&!event.repeat)marquee.cancel();
        event.preventDefault();event.stopPropagation();return;
      }
      if(inModeling()&&key==='t'&&!mod&&!event.altKey&&!event.shiftKey&&!modeler.isDragging()){
        if(!event.repeat){railHidden=!railHidden;syncToolUI();}event.preventDefault();return;
      }
      if(key==='n'&&!mod&&!event.altKey&&!event.shiftKey&&!modeler.isDragging()&&!painter.isEditing()){
        if(!event.repeat)sidebar.toggle();
        event.preventDefault();event.stopPropagation();return;
      }
      if(inModeling()&&!mod&&!event.altKey&&event.shiftKey&&key==='s'&&openCursorMenu()){
        event.preventDefault();event.stopPropagation();return;
      }
      if(inModeling()&&!mod&&!event.altKey&&event.shiftKey&&key==='a'&&!event.repeat&&openAdd(lastPointer)){
        event.preventDefault();event.stopPropagation();return;
      }
      if(inModeling()&&!mod&&!event.altKey&&event.shiftKey&&key==='d'&&project.sceneElement){
        event.preventDefault();event.stopPropagation();
        if(!event.repeat)void duplicateSelectedSceneElement().catch(ctx.error);
        return;
      }
      if(inModeling()&&event.target.matches('canvas')&&!mod&&!event.altKey&&event.shiftKey&&key==='tab'&&!modeler.isDragging()&&!project.sceneElement){
        event.preventDefault();event.stopPropagation();if(!event.repeat)snapping.toggle();return;
      }
      if(mode==='edit'&&event.target.matches('canvas')&&!mod&&!event.altKey&&!event.shiftKey&&event.code==='KeyO'&&!modeler.isDragging()){
        event.preventDefault();event.stopPropagation();if(!event.repeat)proportional.toggle();return;
      }
      if(inModeling()&&objectActions.shortcut(event))return;
      if(inModeling()&&event.target.matches('canvas')&&!project.sceneElement&&!modeler.isDragging()){
        if(!mod&&!event.altKey&&event.shiftKey&&event.code==='KeyG'&&(mode==='object'||selectedElement==='face')){
          event.preventDefault();event.stopPropagation();
          if(!event.repeat)modeler.selectSameMaterial();
          return;
        }
        if(mode==='edit'&&mod&&!event.altKey&&['+','=','-'].includes(key)&&modelState.elementCount){
          event.preventDefault();event.stopPropagation();
          modeler.selectNeighborhood(key==='-'?'shrink':'grow');return;
        }
      }
      if(inModeling()&&!mod&&!event.altKey&&!event.shiftKey&&(key==='x'||key==='delete'||key==='backspace')&&project.sceneElement){
        event.preventDefault();event.stopPropagation();
        if(!event.repeat)void deleteSelectedSceneElement().catch(ctx.error);
        return;
      }
      if(inModeling()&&!mod&&!event.altKey&&!event.shiftKey&&['x','delete','backspace'].includes(key)&&
        !modeler.isDragging()&&event.target.matches('canvas')){
        event.preventDefault();event.stopPropagation();
        if(!event.repeat){
          const rect=view.getBoundingClientRect();
          const at=lastPointer??{clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2};
          void requestDeletion(null,key==='x'?at:null)?.catch(ctx.error);
        }
        return;
      }
      if(!mod&&!event.altKey&&!event.shiftKey&&(key==='['||key===']')&&sceneCameraEntries().length>1){
        event.preventDefault();event.stopPropagation();
        if(!event.repeat)void cycleCamera(key===']'?1:-1).catch(ctx.error);
        return;
      }
      if(['object','edit'].includes(mode)&&!project.sceneElement&&modeler.transformKey(event,lastPointer)){event.preventDefault();event.stopPropagation();resetNumeric();onChange();return;}
      if(mod&&key==='z'){event.preventDefault();if(['object','edit'].includes(mode)){if(!modeler.cancelTransform())modeler.travel(event.shiftKey?'redo':'undo');}else if(!painter.isEditing()||event.shiftKey)void project.travel(event.shiftKey?'redo':'undo').catch(ctx.error);else painter.cancel({preserveMode:true});}
      else if(key==='tab'&&event.target.matches('canvas')&&!mod&&!event.altKey&&!event.shiftKey){event.preventDefault();setMode(mode==='edit'?'object':'edit');}
      else if(key==='escape'){modeler.cancelTransform();painter.cancel({preserveMode:true});if(placement){placement=null;setMode('view');}}
      else if(['x','d'].includes(key)&&['paint','mask','fill'].includes(mode)){sampledBrush=null;bridge.colorKey(key,['mask','fill'].includes(mode)?'mask':'paint');maskInk.value=String(Math.round(bridge.maskInk()));syncPicker();}
      else if(!mod&&!event.altKey&&['g','r','s'].includes(key)&&['object','edit'].includes(mode)){activateTool({g:'translate',r:'rotate',s:'scale'}[key]);event.preventDefault();}
      else if(inModeling()&&!mod&&!event.shiftKey&&event.code==='KeyA'){
        if(event.altKey&&project.sceneElement&&!modeler.isDragging()){
          project.selectSceneElement(null,'viewport');
          event.preventDefault();
        }
        if(modeler.selectAll(!event.altKey))event.preventDefault();
      }
      else if(inModeling()&&mod&&!event.altKey&&!event.shiftKey&&key==='i'){if(modeler.invertSelection())event.preventDefault();}
      else if(mode==='edit'&&!event.altKey&&key==='l'){
        if(!event.repeat&&(mod&&!event.shiftKey?modeler.selectLinked():!mod&&lastPointer&&modeler.selectLinked(lastPointer,event.shiftKey)))event.preventDefault();
      }
      else if(inModeling()&&!mod&&!event.altKey&&!event.shiftKey&&key==='b'){if(!event.repeat&&marquee.toggle())event.preventDefault();}
      else if(mode==='object'&&!mod&&event.code==='KeyH'){
        if(event.altKey?modeler.showAll():event.shiftKey?modeler.hideUnselected():modeler.hideSelection())event.preventDefault();
      }
      else if(!mod&&!event.altKey&&!event.shiftKey&&event.code.startsWith('Digit')&&['1','2','3'].includes(key)&&mode==='edit'){chooseElement(elementModes[Number(key)-1][0]);event.preventDefault();}
      else{
        const plain=!mod&&!event.altKey&&!event.shiftKey;
        const isZero=event.code==='Numpad0'||event.code==='Digit0';
        if(mod&&event.altKey&&!event.shiftKey&&isZero){
          event.preventDefault();event.stopPropagation();
          void alignActiveCameraToView().catch(ctx.error);return;
        }
        if(mod&&!event.altKey&&!event.shiftKey&&isZero&&project.sceneElement?.kind==='camera'){
          event.preventDefault();event.stopPropagation();
          void activateCamera(project.sceneElement.id,{enterView:true,toggleIfActive:false}).catch(ctx.error);return;
        }
        if(plain&&event.code==='Numpad0'){
          if(toggleProjectFrame())event.preventDefault();
          event.stopPropagation();return;
        }
        if(mod&&!event.altKey&&!event.shiftKey&&!cameraFrame&&canDragView()&&
           (event.code==='Numpad4'||event.code==='Numpad6')){
          if(!event.repeat)viewport.rollView(event.code==='Numpad4'?-1:1);
          event.preventDefault();event.stopPropagation();return;
        }
        const command=plain&&key==='/'?'local':plain&&key==='.'?'focus':navigationCommand(event);
        if(navigate(command))event.preventDefault();
      }
      event.stopPropagation();
    },{signal});
    window.addEventListener('blur',()=>{painter.cancel({preserveMode:true});navigating=false;syncRenderPreview();},{signal});
    // A paused image can outlive the current pose. Allow orbiting, but never pick through the old image.
    for(const type of ['pointerdown','pointerup'])view.addEventListener(type,event=>{
      if(view.dataset.renderPhase!=='paused'||event.target.tagName!=='CANVAS'||event.button!==0||event.altKey)return;
      event.preventDefault();event.stopPropagation();
    },{capture:true,signal});
    view.addEventListener('wheel',()=>{
      if(display.mode!=='path-traced')return;
      clearTimeout(wheelTimer);
      wheelTimer=setTimeout(()=>{wheelTimer=null;syncRenderPreview();},110);
      syncRenderPreview();
    },{capture:true,passive:true,signal});
    view.addEventListener('viewport-interaction',event=>{navigating=event.detail.active;if(navigating)markCameraFree();else saveLockedCamera();syncRenderPreview();},{signal});
    view.addEventListener('viewport-camera',()=>{marks.render();syncProjectionControl();modeler.syncCamera();if(cameraFrame)syncViewportSceneHelpers();sidebar?.sync();syncRenderPreview();bridge.cameraChanged?.();onChange();},{signal});
    const subscription=project.subscribe(event=>{
      if(!shown&&(event.kind==='frame'||event.kind==='preview'))return;
      if(event.kind==='view'&&event.source==='cameraFrame')return;
      // A projected preview changes pixels only. Keep the normal full sync
      // for project changes, inspections, channel and render-mode switches.
      if((event.kind==='frame'||event.kind==='preview')&&adjustment?.dragging()&&
          project.document?.id===projectId&&project.document.revision===revision&&
          view.dataset.state==='ready'&&display.mode!=='path-traced'&&!display.channel){
        const live=bridge.materialPreview();
        if(!live.inspection&&live.frame?.request?.operation&&live.frame.request.size<=2048){
          try{
            if(event.kind==='frame')applyFrame(live.frame);
            if(event.kind==='preview')syncPreviewStatus();
          }catch(error){ctx.error(error);}
          return;
        }
      }
      if(event.kind==='view'&&event.source==='materialStrokeSave'){syncPreviewStatus();painter.render();return;}
      if(rubberLayer&&selectedLayer(project)?.id!==rubberLayer&&!painter.isEditing())setMode('view');
      if(event.kind==='project'&&armedAsset&&armedAsset.revision!==project.document?.revision)setMode('view');
      if(event.kind==='view'&&event.source==='cameraGuides'){syncCameraGuides();sidebar?.sync();return;}
      if(event.kind==='sceneElement'){syncViewportSceneHelpers();sidebar?.sync();return;}
      if(event.kind==='project'){viewportMenu.close();weld.sync();syncProjectCamera();syncCameraFrame();sidebar?.sync();}
      if(event.kind==='selection'){layerGeneration++;setPicking(false);}
      if(event.kind==='scene'&&project.scene?.owner&&project.scene.owner!==ctx.areaId&&['object','edit'].includes(mode)){
        const ids=(project.scene.selectedLabels||[]).map(label=>modelState?.sceneItems.find(item=>item.label===label)?.id).filter(id=>id!==undefined);
        const activeId=modelState?.sceneItems.find(item=>item.label===project.scene.activeLabel)?.id;
        if(JSON.stringify(modelState?.selectedIds||[])!==JSON.stringify(ids)||modelState?.activeId!==activeId)modeler.setObjectSelection(ids,activeId);
      }
      void sync(event.kind==='resource').catch(ctx.error);
    });
    setMode(mode);viewportControllers.set(ctx.areaId,publishScene);
    viewport.setActive(true);void sync().catch(ctx.error);
    return {kind:'viewport',viewport,flowSurface:view,
      studio(options,valid,signal){
        return studioViewport(this,options,{modeler,chooseElement,setMode,project,valid,signal,bridge,painter,elements,
          read:()=>({model:lastScene,mode,cameraLocked,ready:shown&&!disposed&&!artworkPreview&&!painter.isEditing()&&!modeler.isDragging()})});
      },
      flowView(value){
        if(cameraLocked)throw Error('请先解除相机锁定');
        if(typeof value==='string'&&value!=='oblique')return navigate(value==='selection'?'focus':value);
        leaveCameraFrame();
        if(value==='oblique')viewport.direction(value);else viewport.applyCamera(value);
        return true;
      },surfacePenHost:view,
      chooseMode,currentTool:()=>mode,
      async reopenSurfaceDesign(id){
        if(!surfaceDesignEditor)return false;
        const start=project.document?.id;
        if(view.dataset.state!=='ready')await (loading??sync());
        if(!start||project.document?.id!==start||view.dataset.state!=='ready')throw Error('请等待原工程模型载入');
        const found=project.document.paint.surfaceDesigns?.find(d=>d.id===id);
        if(!found)throw Error('表面设计稿不再存在');
        surfaceDesignEditor.reopen(found);return true;
      },
      artworkPreview,
      setLinked(active){
        paired=active;modelMarker();expandModel.hidden=!active&&!artworkPreview;
        linkedUV.setAttribute('aria-pressed',String(active));
        linkedUV.textContent=active?'收起 UV':'双视图';
      },
      refreshDecal:()=>adjustment?.render(),
      grabUV(event,u,v){
        if(!paired||!shown||artworkPreview||!['view',adjustmentMode].includes(mode)||adjustment.dirty()||
          adjustment.tool()==='free'||bridge.busy()||painter.isEditing()||modeler.isDragging()||bridge.materialPreview().inspection)return;
        const hits=viewport.traceUV(u,v,true);
        const layer=hits.map(hit=>decalAt(hit)).find(Boolean);
        if(!layer)return;
        if(selectHit(layer,event)&&startDecalAdjustment('move'))adjustment.beginUV(event);
      },
      dropUV(event,u,v){
        const hit=uvPlacement(u,v);
        if(hit){bridge.linkedHit(hit,true);dropAsset(event,hit);}
      },
      uvDecalKey(event){
        const key=event.key.toLowerCase(),command=decalShortcut(event);
        if(command)return event.repeat||startDecalAdjustment(command);
        if(!adjustment.active())return false;
        if(adjustment.nudge(event))return true;
        if(key==='enter'){if(!event.repeat)void adjustment.apply();return true;}
        if(key==='escape'||(event.ctrlKey||event.metaKey)&&key==='z'&&adjustment.dirty()){adjustment.cancel();return true;}
        return false;
      },
      locateUV(u,v,select){
        modelMarker();
        if(!paired||!shown||u==null)return null;
        if(select&&armedAsset&&mode==='place'){
          const at=uvPlacement(u,v);
          if(at&&armedAsset.projectId===project.document?.id&&armedAsset.revision===project.document.revision)
            placeAsset(armedAsset,null,null,at);
          return null;
        }
        const hits=viewport.traceUV(u,v),hit=hits.find(h=>h.pixel)||hits[0];
        if(hit?.pixel)modelMarker(...hit.pixel);
        if(select&&hits.length>1){ctx.error(Error('此处有多处映射，请在模型上选择贴花'));return null;}
        if(select&&hit&&!bridge.busy()&&!adjustment.dirty()&&!painter.isEditing()&&!modeler.isDragging()){
          const layer=decalAt(hit);
          if(layer){
            project.selectLayer(layer.id);bridge.revealPlacedLayer(layer);
            startDecalAdjustment('move');
          }
        }
        return {count:hits.length,visible:!!hit?.pixel};
      },
      pickedSurface:()=>!disposed&&shown&&mode==='view'?viewport.pickedSurface():null,
      inspectModelSurface(name,label,id){
        if(mode!=='view')return false;
        surfaceToRestore=null;viewport.select(name,label,id);return true;
      },
      startTemplate(key){
        setMode(key==='texture'?'paint':key==='material'?'view':'object');
        if(key!=='product')return;
        const task=loading,id=project.document.id;
        void Promise.resolve(task).then(()=>{
          if(!disposed&&shown&&task===loading&&id===project.document?.id)
            toggleCameraFrame(project.document.paint.renderCamera,true);
        }).catch(ctx.error);
      },
      async followObjects(nodes,current){
        // Reloading a registered GLB replaces all of its scene objects.
        // A new command or manual input can supersede this one during the load.
        const task=loading;
        await task;
        if(disposed||!shown||task!==loading||!current()||view.dataset.state!=='ready'||
           !inModeling()||cameraLocked||!canDragView())return false;
        if(mode!=='object')setMode('object');
        const ids=nodes.filter(id=>modelState?.visibility.get(id)==='visible');
        if(!ids.length)return false;
        project.selectSceneElement?.(null,'scene');
        modeler.setObjectSelection(ids,ids.at(-1));
        const selected=modelState.selectedIds.filter(id=>ids.includes(id));
        if(!selected.length)return false;
        leaveCameraFrame();
        if(!modeler.frameObjects(selected))return false;
        const name=project.scene?.inspectObject(selected.at(-1))?.label;
        return selected.length===1?name||'已定位物体':'已定位 '+selected.length+' 个物体';
      },
      async selectPickedObject(surface){
        const task=loading;
        await task;
        if(disposed||!shown||task!==loading||mode!=='object'||view.dataset.state!=='ready')return;
        const doc=project.document;
        if(doc?.id===surface.projectId&&doc.source.files?.[doc.source.reviewSource]===surface.binding){
          modeler.setObjectSelection([surface.objectId],surface.objectId,surface.name);
        }
      },
      clearSurfacePick(explicit){
        if(explicit)surfaceToRestore=null;
        if(!disposed&&viewport.pickedSurface())viewport.select(null);
      },
      setSceneSettings:display.setSceneSettings,showRenderCamera:(camera,followProject=true)=>toggleCameraFrame(camera,true,followProject),drawRenderRegion,pickRenderFocus,wantsLiveDetail:()=>true,preferencesChanged:()=>syncRenderPreview(),getBrushSettings:()=>painter.getSettings(),setBrushSettings:settings=>painter.setSettings(settings),isReady:()=>view.dataset.state==='ready',setPaintMode:setMode,reproject(layerId){setMode('place');armedAsset=null;placement={...project.origin(),layerId};status.textContent='点击模型表面重新放置贴花，Esc 取消';},sync:()=>void sync().catch(ctx.error),activate(){publishScene();},
      allowsDecalDelete:()=>!artworkPreview&&(mode==='view'||mode===adjustmentMode),
      focusModel:()=>view.querySelector('canvas')?.focus({preventScroll:true}),
      finishWeld:weld.finish,startDecalAdjustment,armAsset,hasDecalDraft:()=>adjustment.dirty(),
      editCommand(name){if(name==='undo'){if(adjustment.dirty())return adjustment.cancel();if(painter.isEditing())return painter.cancel({preserveMode:true});}},
      getState(){rememberView();return {mode:[adjustmentMode,'surface-design'].includes(mode)?'view':mode,element:selectedElement,tool:tool.value,viewportTool,boxOperation,orientation:orientation.value,pivot:transformPivot.value,transformSnap:snapping.read(),proportional:proportional.read(),
        ...display.getState(),...sidebar.getState(),clipRange:viewport.readViewSettings().manualClip,orbitLocked:viewport.readViewSettings().orbitLocked,showMarks:!view.hasAttribute('data-hide-annotations'),projectViews:projectViews.snapshot()};},
      isEditing:()=>!!routing||!!surfaceDesign?.isEditing()||!!surfaceDesignEditor?.busy()||surfaceWorkflow&&surfaceWorkflow.editing()||meshDialog.isOpen()||smoothing.isOpen()||modeler.isDragging()||painter.isEditing()||adjustment.dirty()||marquee.isDragging()||regionGesture.editing()||focusGesture.editing(),
      setVisible(visible){
        if(shown===visible)return;
        shown=visible;viewport.setActive(visible);updateSurfacePreview?.();
        if(visible)void sync().catch(ctx.error);
        else{adjustment.cancel();display.close();navigating=false;marquee.cancel();regionGesture.cancel();focusGesture.cancel();setPicking(false);releaseFrame();syncRenderPreview();}
      },
      dispose(){disposed=true;clearTimeout(wheelTimer);viewportMenu.dispose();snapping.dispose();proportional.dispose();cursorMenu.dispose();selectionMenu.dispose();viewMenu.dispose();addMenu.dispose();meshMenu.dispose();bookmarkMenu.dispose();meshDialog.dispose();weld.dispose();smoothing.dispose();adjustment.cancel(false);marquee.cancel();subscription();lifecycle.abort();regionGesture.dispose();focusGesture.dispose();cameraFrameObserver.disconnect();unsubscribeRenderSettings?.();sidebar.dispose();display.dispose();painter.dispose();brushBinding.dispose();bridge.materialStrokes.release(ctx.areaId);modeler.close();viewport.dispose();viewportControllers.delete(ctx.areaId);if(project.scene?.owner===ctx.areaId){project.publishScene(null);viewportControllers.values().next().value?.();}}};
  });

  registry.register('shader',ctx=>{
    const {host,project,state}=ctx;const chooser=el('div','editor-toolbar'),canvas=el('section','shader-editor');canvas.id='area-shader-'+ctx.areaId;
    let disposed=false,followResource=!!project.resource,previousSlot=null;
    let shaderType=state.shaderType==='world'?'world':'object';
    const targetState=createShaderTargets(state);
    const type=choice('着色器类型',[['object','物体'],['world','世界环境']],shaderType,setShaderType);
    const types=el('optgroup');types.label='着色器类型';types.append(...type.options);type.append(types);type.value=shaderType;
    let manual=null;
    function activateSlot(selection,name){
      manual=null;followResource=false;
      if(selection.picked)bridge.selectShaderSurface(selection.picked,name);
      else project.scene.setMaterialSlot(selection.objectId,name);
    }
    const slotPicker=choice('节点编辑器材质槽',[],'',name=>{
      const selected=selectedSlot(project.document);
      if(!locked()&&!pin(project.document)&&selected?.object?.materials.some(slot=>slot.name===name))activateSlot(selected,name);
      sync();
    });
    const target=choice('节点编辑材质',[],'',value=>{
      if(locked()||pin(project.document)){sync();return;}
      const ref=JSON.parse(value),doc=project.document,selection=selectedSlot(doc);
      if(ref.library==='slots'&&selection?.object?.materials.some(slot=>slot.name===ref.id))activateSlot(selection,ref.id);
      else manual=ref;
      followResource=false;sync();ctx.onChange();
    });
    const pinButton=chromeButton(button('',()=>{
      if(locked())return;
      const doc=project.document;
      if(pin(doc)){targetState.set(doc,null);manual=null;followResource=!!project.resource&&!selectedSlot(doc);}
      else targetState.set(doc,currentRef(doc));
      sync();ctx.onChange();
    }),'pin','固定节点编辑目标');
    const materialTools=el('div','editor-toolbar shader-target-controls');
    materialTools.setAttribute('role','group');materialTools.setAttribute('aria-label','节点材质目标');
    const materialField=el('div','shader-material-field'),usage=el('span','shader-material-users');
    const nameField=el('input','shader-material-name');
    nameField.setAttribute('aria-label','节点资源名称');nameField.maxLength=100;
    const sourceLink=el('span','shader-source-link');
    sourceLink.innerHTML=workspaceIcons.chain;sourceLink.title='模型材质槽按源名称绑定';
    const duplicate=chromeButton(button('',()=>void writeResource(true)),'copy','在工程素材库创建独立副本');
    materialField.append(target,nameField,usage,sourceLink,duplicate);
    let editingName=null,savingResource=false;
    nameField.onfocus=()=>{
      if(!nameField.readOnly)editingName={value:target.value,origin:project.origin(),name:nameField.value};
    };
    nameField.onblur=()=>{if(editingName)void writeResource(false);};
    nameField.onkeydown=event=>{
      if(compositionKey(event))return;
      if(event.key==='Escape'){editingName=null;nameField.blur();sync();}
      else if(event.key==='Enter')nameField.blur();
    };
    async function writeResource(copy){
      const doc=project.document,ref=currentRef(doc),item=doc.paint[ref.library]?.[ref.id];
      const edit=editingName;editingName=null;
      if(!item||locked()||(!copy&&(!edit||edit.value!==target.value||edit.origin.id!==doc.id)))return sync();
      const name=copy?item.name.slice(0,95)+' · 副本':nameField.value.trim();
      if(!name||(!copy&&name===edit.name))return sync();
      const id=copy?crypto.randomUUID():ref.id,origin=copy?project.origin():edit.origin;
      savingResource=true;sync();
      try{
        await project.commands([{op:'library',library:ref.library,id,action:copy?'create':'update',patch:copy?{name,graph:item.graph}:{name}}],origin);
        if(copy&&!disposed&&project.document?.id===origin.id&&target.value===JSON.stringify({library:ref.library,id:ref.id})){
          const next={library:ref.library,id};
          if(pin(project.document))targetState.set(project.document,next);
          else{manual=next;followResource=false;}
          ctx.onChange();
        }
      }catch(error){ctx.error(error);}
      finally{savingResource=false;if(!disposed)sync();}
    }
    chooser.append(type);materialTools.append(slotPicker,materialField,pinButton);host.append(canvas);
    enhanceSelectMenu(type,{menuClass:'shader-type-menu',optionIcon:option=>workspaceIcons[option.value]});
    enhanceSelectMenu(slotPicker,{menuClass:'shader-slot-menu',optionIcon:()=>workspaceIcons.material});
    target.dataset.searchable='true';
    enhanceSelectMenu(target,{menuClass:'shader-target-menu',iconOnly:true,optionIcon:option=>workspaceIcons[JSON.parse(option.value).library==='brushes'?'brush':'material'],optionDetail:option=>option.dataset.detail?{text:option.dataset.detail}:null});
    function locked(){return savingResource||editor.isEditing()||bridge.busy()||!!project.scene?.dragging;}
    function pin(doc){
      const stored=targetState.current(doc);
      return stored?.library==='output'?null:stored;
    }
    function setShaderType(value){
      if(!editor.isEditing()&&!bridge.busy()){shaderType=value;sync();ctx.onChange();}
      type.value=shaderType;syncSelectMenu(type);
    }
    function selectedSlot(doc){
      const picked=bridge.pickedSurface(),scene=project.scene;
      const pickedSlot=picked?.projectId===doc.id;
      const id=pickedSlot?picked.objectId:scene?.activeId;
      const object=id!=null&&scene?.projectId===doc.id?scene.inspectObject(id):null;
      const slot=object?.materials.find(material=>material.name===object.materialSlot)||object?.materials[0];
      return pickedSlot?{name:picked.name,objectId:picked.objectId,picked,object}:object?{name:slot?.name,objectId:object.id,slot,object}:null;
    }
    function currentRef(doc){
      const fixed=pin(doc)||manual;
      if(fixed)return fixed;
      const selection=selectedSlot(doc),item=(followResource||!selection)&&getResource(project,{});
      return item?{library:item.library,id:item.id}:{library:'slots',id:selection?selection.name:doc.source.material};
    }
    function resource(){
      const doc=project.document;
      if(!doc)return null;
      if(shaderType==='world')return {world:true};
      const ref=currentRef(doc);
      if(ref.library!=='slots')return getResource(project,{pin:ref})||{...ref,name:ref.name||'资源不可用',missing:true};
      const name=ref.id;
      if(!name)return {missing:true};
      if(name===doc.source.material)return null;
      if(Object.hasOwn(doc.paint.textureSets??{},name))
        return {slot:true,name,graph:doc.paint.textureSets[name].materialGraph};
      const identity={name,projectId:doc.id,binding:doc.source.files?.[doc.source.reviewSource]};
      const source=bridge.inspectSource(identity)||selectedSlot(doc)?.object?.materials.find(slot=>slot.name===name);
      return source?{slot:true,name,source:{...source,...identity}}:{slot:true,name,missing:true};
    }
    function mountEnvironment(fields){
      const color=el('input'),strength=el('input'),message=el('output','editor-message');
      color.type='color';strength.type='number';strength.step='any';
      [strength.min,strength.max]=renderLightingLimits.environmentStrength.map(String);
      let saving=false;
      const values=()=>project.document?.paint.renderLighting||renderLightingDefaults;
      function sync(){
        const {environmentColor,environmentStrength}=values();
        color.disabled=strength.disabled=saving||bridge.busy();
        if(document.activeElement!==color)color.value=environmentColor;
        if(document.activeElement!==strength)strength.value=String(environmentStrength);
      }
      async function edit(key,value){
        if(saving||bridge.busy()||shaderType!=='world'||values()[key]===value)return;
        saving=true;message.textContent='';
        try{
          const lighting=checkRenderLighting({...values(),[key]:value});
          await project.commands([{op:'renderLighting',lighting}],project.origin());
        }catch(error){message.textContent=error.message;ctx.error(error);}
        finally{saving=false;sync();}
      }
      for(const [label,input] of [['环境颜色',color],['环境强度',strength]]){
        input.setAttribute('aria-label',label);
        const row=el('label','shader-parameter-row');row.append(el('span','shader-param-name',label),input);fields.append(row);
      }
      color.onchange=()=>void edit('environmentColor',color.value);
      function saveStrength(){
        if(strength.value&&strength.checkValidity())void edit('environmentStrength',strength.valueAsNumber);
        else strength.value=String(values().environmentStrength);
      }
      strength.onchange=saveStrength;
      strength.onkeydown=event=>{
        if(event.key!=='Enter')return;
        event.preventDefault();saveStrength();strength.blur();
      };
      fields.append(message);
      return {sync};
    }
    const editor=createShaderEditor({host:canvas,read:()=>project.document,readTarget:resource,busy:()=>bridge.busy(),viewKey:ctx.areaId,initialView:state.view,onViewChange:ctx.onChange,onIdle:()=>sync(),
      mountEnvironment,
      mountSource:(fields,name)=>createSourceMaterialFields(fields,project,()=>{
        const current=resource();
        return current?.name===name&&current.source?{...current.source,locked:bridge.busy()}:null;
      },ctx.error,bridge.beginSourcePreview,bridge.viewAsset),
      draft:(graph,origin)=>{if(disposed)return;if(origin?.target?.library==='brushes')project.setBrushDraft(ctx.areaId,origin,graph);else project.setNodeDraft(ctx.areaId,origin,graph?operation(graph,origin):null);},
      save:async(graph,origin,basePatch)=>{await project.commands([operation(graph,origin,basePatch)],origin);return true;},
      importImage:(file,nodeId,origin)=>bridge.importNode(file,nodeId,origin),viewAsset:bridge.viewAsset});
    const path=el('ol','shader-context-path');
    path.setAttribute('aria-label','节点编辑路径');
    canvas.querySelector('.shader-stage').append(path);
    let lastPath='';
    function showPath(parts){
      const key=JSON.stringify(parts);
      if(lastPath===key)return;
      lastPath=key;
      path.replaceChildren(...parts.map(([icon,kind,name],i)=>{
        const item=el('li'),symbol=el('span','shader-path-icon');
        if(i){
          const arrow=el('span','shader-path-separator');
          arrow.innerHTML=workspaceIcons.chevron;arrow.setAttribute('aria-hidden','true');item.append(arrow);
        }
        symbol.innerHTML=workspaceIcons[icon];symbol.setAttribute('aria-hidden','true');
        item.append(symbol,el('span','shader-path-name',name));
        item.setAttribute('aria-label',kind+' · '+name);
        return item;
      }));
    }
    const nodeTools=canvas.querySelector('.shader-toolbar');
    nodeTools.querySelector('[aria-label="最大化着色器编辑器"]').onclick=ctx.maximize;
    chooser.append(...nodeTools.querySelectorAll('.shader-add,.custom-select'));
    headerControls(ctx,chooser,materialTools,nodeTools);
    let targets='',slotsKey='';
    function sync(event){
      if(disposed)return;
      const doc=project.document;if(!doc)return;
      const selection=selectedSlot(doc),slotKey=JSON.stringify([doc.id,selection?.objectId,selection?.name]);
      if(event?.kind==='resource'){manual=null;followResource=!!project.resource;}
      else if(slotKey!==previousSlot||event?.source==='surfacePick'){manual=null;if(selection)followResource=false;}
      previousSlot=slotKey;
      const fixed=pin(doc),ref=currentRef(doc),objectMode=shaderType==='object';
      const objectSlots=selection?.object?.materials||[],slotNames=objectSlots.map(slot=>slot.name);
      const nextSlots=JSON.stringify(slotNames);
      if(slotsKey!==nextSlots){
        slotsKey=nextSlots;
        slotPicker.replaceChildren(...slotNames.map((name,i)=>{
          const number='槽 '+(i+1),option=new Option(number+'　'+name,name);
          option.dataset.triggerLabel=number;return option;
        }));
      }
      slotPicker.value=selection?.name||'';
      const showSlots=objectMode&&slotNames.length>0;
      if(slotPicker.hidden===showSlots)visible(slotPicker,showSlots);
      const slotLocked=locked()||!!fixed;
      if(slotPicker.disabled!==slotLocked)slotPicker.disabled=slotLocked;
      syncSelectMenu(slotPicker);
      const users=project.scene?.projectId===doc.id?project.scene.materialUsers:null;
      const names=new Set([doc.source.material,...(users?.keys()||[]),...slotNames,...Object.keys(doc.paint.textureSets||{})]);
      if(ref.library==='slots'&&ref.id)names.add(ref.id);
      const options=Array.from(names,name=>{
        const used=users?.get(name)||[];
        const detail=used.length>1?used.length+' 个物体共用　'+used.map(label=>doc.paint.objectNames?.[label]||label).join('、'):'';
        return [name,JSON.stringify({library:'slots',id:name}),detail];
      });
      for(const library of ['materials','brushes'])for(const [id,item] of Object.entries(doc.paint[library]||{}))
        options.push([(library==='materials'?'材质 · ':'画笔 · ')+item.name,JSON.stringify({library,id}),'']);
      const value=JSON.stringify({library:ref.library,id:ref.id});
      if(!options.some(option=>option[1]===value))options.push([(ref.name||ref.id||'无材质')+'（不可用）',value,'']);
      const next=JSON.stringify(options);
      if(next!==targets){
        targets=next;
        target.replaceChildren(...options.map(([label,id,detail])=>{const option=new Option(label,id);option.dataset.detail=detail;return option;}));
      }
      target.value=value;
      const entry=ref.library==='slots'?null:doc.paint[ref.library]?.[ref.id];
      if(!objectMode)showPath([['world','环境','世界环境']]);
      else if(ref.library!=='slots'){
        const brush=ref.library==='brushes';
        showPath([[brush?'brush':'material',brush?'画笔':'材质',entry?.name||'资源不可用']]);
      }else{
        const parts=[];
        if(!fixed&&!manual&&selection?.name===ref.id){
          const objectName=selection.object?.label||selection.picked?.objectName;
          const meshName=selection.object?.meshName||selection.picked?.meshName;
          if(objectName)parts.push(['object','物体',objectName]);
          if(meshName)parts.push(['meshObject','网格',meshName]);
        }
        if(ref.id)parts.push(['material','材质',ref.id]);
        showPath(parts);
      }
      if(editingName&&(editingName.value!==value||editingName.origin.id!==doc.id))editingName=null;
      if(!editingName)nameField.value=entry?.name??target.selectedOptions[0]?.label??'';
      nameField.readOnly=!entry||locked();
      nameField.title=entry?'编辑工程资源名称':nameField.value+' · 模型材质槽按源名称绑定';
      nameField.tabIndex=entry?0:-1;
      sourceLink.hidden=ref.library!=='slots';
      duplicate.hidden=!entry;duplicate.disabled=locked();
      const shared=ref.library==='slots'?users?.get(ref.id):null;
      usage.hidden=!(shared?.length>1);
      if(!usage.hidden){
        usage.textContent=String(shared.length);
        usage.title=target.selectedOptions[0].dataset.detail;
        usage.setAttribute('aria-label',usage.title);
      }
      const unavailable=locked()||!!fixed||options.length===1;
      if(target.disabled!==unavailable)target.disabled=unavailable;
      if(target.hidden===objectMode)visible(target,objectMode);
      syncSelectMenu(target);
      materialTools.hidden=!objectMode;pinButton.disabled=locked()||!ref.id;
      pinButton.setAttribute('aria-pressed',String(!!fixed));pinButton.title=fixed?'取消固定，跟随当前选择':'固定节点编辑目标';
      editor.sync();ctx.title.textContent=objectMode?target.selectedOptions[0]?.label:'世界环境';
    }
    const unsub=project.subscribe(sync);sync();return {kind:'shader',sync,editCommand:editor.editCommand,
      showResource(){manual=null;targetState.set(project.document,null);followResource=true;setShaderType('object');},
      getState:()=>({...targetState.snapshot(),view:editor.getViewState(),shaderType}),isEditing:editor.isEditing,
      dispose(){disposed=true;unsub();project.setBrushDraft(ctx.areaId,null,null);project.setNodeDraft(ctx.areaId,null,null);editor.dispose();targetState.dispose();}};
  });

  const leased=new Set();
  function legacy(type,ctx){
    if(leased.has(type)||!bridge.legacy[type])return null;
    leased.add(type);const mount=bridge.legacy[type](ctx);ctx.host.append(...mount.nodes);
    return {...mount,legacy:true,sync(){mount.sync?.();},dispose(){mount.dispose?.();for(const node of mount.nodes)bridge.parking.append(node);leased.delete(type);}};
  }
  registry.register('image',ctx=>createDocumentEditor(ctx,bridge));
  registry.register('uv',ctx=>{
    const editor=ctx.workspaceName==='modeling'||ctx.uvLayout?createImageEditor(ctx,bridge,true):createTextureCanvas(ctx,bridge,true);
    if(ctx.toggleLayout){
      const action=button(ctx.uvLayout?'返回绘制':'修整 UV',ctx.toggleLayout,
        ctx.uvLayout?'返回贴图制作':'UV 切缝、缝合、对齐和拉伸检查');
      action.dataset.uvLayout=ctx.uvLayout?'edit':'paint';ctx.tools.prepend(action);
    }
    return editor;
  });
  function materialProperties(ctx,scopeTarget=null){
    const form=el('form','editor-properties editor-scroll');
    form.tabIndex=-1;
    form.propertySections={...ctx.state.sections};
    form.onsubmit=e=>e.preventDefault();
    form.addEventListener('pointerdown',event=>{
      if(!event.target.closest('input,select,button,summary,.custom-select'))form.focus({preventScroll:true});
    },true);
    form.addEventListener('click',event=>{
      // A numeric label is a scrub handle, not native input activation.
      if(event.target.closest('.studio-scrub-label')){event.preventDefault();form.focus({preventScroll:true});}
    });
    form.addEventListener('keydown',event=>{
      if(!event.target.matches('.workspace-number-input')||!(event.metaKey||event.ctrlKey)||event.key.toLowerCase()!=='z')return;
      event.preventDefault();event.stopPropagation();
      void ctx.project.travel(event.shiftKey?'redo':'undo').catch(ctx.error);
    });
    form.addEventListener('property-section-change',ctx.onChange);
    const sourcePanel=el('div','surface-properties editor-scroll'),section=el('details','render-settings-section property-section');
    section.open=true;section.append(el('summary','','模型原始材质'));
    const sourceBody=el('div','render-settings-body'),fields=el('div');
    function nameRow(label){
      const row=el('div','render-settings-row'),value=el('span','render-settings-readout');
      row.append(el('span','',label),value);sourceBody.append(row);return value;
    }
    const objectName=nameRow('物体'),materialName=nameRow('材质'),unavailable=el('p','object-property-hint','模型原始材质参数当前不可用');
    sourceBody.append(fields,unavailable);section.append(sourceBody);sourcePanel.append(section);sourcePanel.hidden=true;
    function picked(){
      if(scopeTarget){const target=scopeTarget();return target?.kind==='source'?target:null;}
      const target=bridge.pickedSurface();return target&&!target.painted&&target.projectId===ctx.project.document?.id?target:null;
    }
    const sourceEditor=createSourceMaterialFields(fields,ctx.project,()=>{
      const target=picked();return target&&bridge.inspectSource(target);
    },ctx.error,bridge.beginSourcePreview,bridge.viewAsset);
    ctx.host.append(form,sourcePanel);let key='',first=true;
    const sync=()=>{
      if(!ctx.project.document)return;
      const surface=picked();form.hidden=!!surface;sourcePanel.hidden=!surface;
      sourceEditor.sync();
      if(surface){
        objectName.textContent=surface.objectName;objectName.parentElement.hidden=!surface.objectName||surface.objectName===surface.name;
        materialName.parentElement.firstChild.textContent=surface.name===surface.objectName?'物体 / 材质':'材质';
        materialName.textContent=surface.name;unavailable.hidden=!!bridge.inspectSource(surface);fields.hidden=!unavailable.hidden;
        return;
      }
      const scope=scopeTarget?.();if(scopeTarget&&!scope){if(key){form.replaceChildren();key='';}return;}
      const next=JSON.stringify(scopeTarget?[ctx.project.document.id,ctx.project.document.revision,scope]:bridge.propertyKey());if(next===key)return;key=next;
      const scroll=first?ctx.state.scroll||0:form.scrollTop,focused=form.contains(document.activeElement);first=false;
      bridge.renderProperties(form,scopeTarget?scope:null);
      for(const input of form.querySelectorAll('input[type=number]'))input.dataset.scrubNumber='';
      form.scrollTop=scroll;
      if(focused)form.focus({preventScroll:true});
    };
    // Incoming material pixels have no effect on selected object properties.
    const unsub=ctx.project.subscribe(({kind})=>{if(kind!=='frame')sync();});sync();
    return {sync,getState:()=>({scroll:form.scrollTop,sections:{...form.propertySections}}),dispose(){unsub();sourceEditor.dispose();}};
  }
  function materialPanel(ctx,factory){
    ctx.root.dataset.layerDomain='material';const host=el('div','domain-material-pane');ctx.host.append(host);
    const editor=factory({...ctx,host});return {...editor,domain:'material',activate(){ctx.project.setEditorDomain('material');}};
  }
  registry.register('properties',ctx=>materialPanel(ctx,inner=>{
    const panel=materialProperties(inner),properties=mountTextureLayerProperties(inner,bridge);
    return {...panel,...properties,
      dispose(){properties.dispose();panel.dispose();}};
  }));
  registry.register('layers',ctx=>materialPanel(ctx,inner=>{
    const panel=legacy('layers',inner)||createMaterialLayerEditor(inner,bridge);
    const owner=el('div','layer-stack-owner'),name=el('span');
    owner.append(el('span','','当前材质'),name);inner.host.prepend(owner);
    function syncOwner(){
      const picked=bridge.pickedSurface(),doc=ctx.project.document;
      const layer=selectedLayer(ctx.project);
      if(layer?.id.startsWith('surface-')){
        const slots=[doc.source.material,...Object.keys(doc.paint.textureSets??{}).filter(n=>
          doc.paint.textureSets[n].layers.some(l=>l.id===layer.id))];
        owner.hidden=false;
        owner.firstChild.textContent=layer.projector?'联动投射':'联合绘画';
        name.textContent=slots.length+' 张贴图';
        name.title=slots.join(' / ');
        return;
      }
      owner.firstChild.textContent='当前材质';
      owner.hidden=!doc||!doc.textureSetName&&(!picked||picked.painted||picked.projectId!==doc.id);
      if(!owner.hidden)name.textContent=name.title=doc.source.material;
    }
    const unsub=ctx.project.subscribe(({kind})=>{if(kind!=='frame')syncOwner();});syncOwner();
    const unregister=registerEditorCommands(ctx,null,null,()=>bridge.materialLayerCommands(panel.beginRename,panel.placementView));
    return {...panel,dispose(){unregister();unsub();panel.dispose?.();}};
  }));
  registry.register('textureSets',ctx=>mountTextureSets(ctx,bridge));
  registry.register('imageLayers',ctx=>createImagePanel('layers',{...ctx,placeElement:bridge.placeElement,busy:bridge.busy,openImageText:bridge.openImageText,
    imageAdjustment:bridge.imageAdjustment,imageSelection:bridge.imageSelection,sampleLayerSelection:bridge.sampleLayerSelection}));
  registry.register('imageProperties',ctx=>createImagePanel('properties',{...ctx,openImagePath:bridge.openImagePath,busy:bridge.busy,openMaterial:bridge.openMaterial,openImageText:bridge.openImageText,imageAdjustment:bridge.imageAdjustment,pickAdjustmentColor:bridge.pickAdjustmentColor}));
  registry.register('library',ctx=>legacy('library',ctx)||createLibraryEditor(ctx,bridge));
  registry.register('scene',ctx=>createSceneEditor(ctx));
  registry.register('renderResult',ctx=>createRenderResultEditor(ctx,bridge.renderResults));
  registry.register('renderSettings',ctx=>createRenderSettingsEditor(ctx,bridge.renderSettings,{
    propertyTarget:bridge.propertyTarget,pickedSurface:bridge.pickedSurface,inspectSource:bridge.inspectSource,beginSourcePreview:bridge.beginSourcePreview,viewAsset:bridge.viewAsset,busy:bridge.busy,openMaterial:bridge.openMaterial,
    material:(host,state,scope)=>materialProperties({...ctx,host,state},scope),
    drawing:(host,tools,root,project)=>createImagePanel('properties',{...ctx,openImagePath:bridge.openImagePath,host,tools,root,project,busy:bridge.busy,openMaterial:bridge.openMaterial,openImageText:bridge.openImageText,imageAdjustment:bridge.imageAdjustment,pickAdjustmentColor:bridge.pickAdjustmentColor})
  }));
  registry.register('console',ctx=>createConsoleEditor(ctx));
}

// UV editors paint synchronously into their own canvases. Share only a small
// scratch buffer, so visiting another channel cannot retain a second 4K image.
let uvRasterStrip;
function drawPreviewChannel(canvas,frame,channel,guide){
  const {pixels,request:{size}}=frame,stripHeight=Math.min(128,size);
  if(canvas.width!==size||canvas.height!==size)canvas.width=canvas.height=size;
  const context=canvas.getContext('2d');
  if(uvRasterStrip?.width!==size)uvRasterStrip=context.createImageData(size,stripHeight);
  const {data}=uvRasterStrip;
  for(let top=0;top<size;top+=stripHeight){
    const bottom=Math.min(top+stripHeight,size);
    renderChannel(pixels,size,channel,data,top*size,guide);
    context.putImageData(uvRasterStrip,0,top,0,0,size,bottom-top);
  }
}
function createTextureCanvas(ctx,bridge,uv){
  const {host,project,state}=ctx,lifecycle=new AbortController(),signal=lifecycle.signal;
  let disposed=false,shown=true,space=false,nav=null,zoom=state.zoom||1,pan=state.pan||[0,0],mode=state.tool||'orbit',channel=state.channel||'color',frame=null,drawnChannel=null;
  const toolbar=el('div','editor-toolbar'),stage=el('div','editor-image-stage'),canvas=el('canvas');
  const footer=el('div','editor-status-bar'),status=el('output','editor-message editor-status-text');
  const uvShortcutHints=el('span','editor-shortcut-hints');uvShortcutHints.setAttribute('aria-hidden','true');
  setShortcutHints(uvShortcutHints,[['空格','平移'],['滚轮','缩放'],['Home','适应']]);
  canvas.setAttribute('aria-label',uv?'UV 画布':'图像画布');stage.tabIndex=0;stage.append(canvas);footer.append(status,uvShortcutHints);
  host.append(toolbar,stage,footer);
  const controls=surfaceControls(controlsHost()),elements=controls.elements;elements['brush-radius'].closest('label').hidden=true;elements['uv-brush-cursor'].className='area-uv-cursor';stage.append(elements['uv-brush-cursor']);elements['live-uv']=canvas;elements['viewport']=controls.dummy;
  function controlsHost(){const dummy=el('div');return dummy;}
    let paired=false,anchor=null,selection=null,seam=false,fillColor=null;
    if(uv&&mode==='select')mode='orbit';
    let surfacePen;
    const uvFlow=uv&&mountSurface({ctx,bridge,toolbar,stage,canvas,signal,slot:()=>slot,
      selectSlot:name=>{
        if(slot===name)return;
        slot=name;slotPicker.value=slot;syncSelectMenu(slotPicker);resetSlot();sync();bridge.viewportDisplayChanged();
      },
      valid:()=>shown&&!space&&!nav&&(mode==='orbit'||!!slot||uvFlow.tool()!=='move')&&!painter.isEditing()&&!selection?.isTransforming()&&!selection?.hasSelection()&&
        !surfacePen?.active()&&!bridge.materialPreview().inspection,
      ink:()=>({...painter.getSettings(),erase:elements['brush-erase'].checked})});
    const uvMark=marker(stage),position=el('output','linked-uv-position');
    const tools=el('div','editor-toolbar linked-brush'),layerLabel=el('span','linked-layer-name');
    const ink=el('input');ink.type='color';ink.setAttribute('aria-label','UV 前景色');ink.dataset.paintForeground='';
    ink.oninput=()=>{bridge.setForeground(ink.value);project.notifyView('linkedColor');};
    const brush=button('画笔',()=>tool('paint'),'绘制 B · Alt 单击取色 · 非绘画图层会自动新建绘画图层');
    const hand=button('定位',()=>tool('view'),'拖动平移，点击图案选择贴花 · H');
    const add=button('新建绘画图层',()=>tool('new'),'新建一层，模型和 UV 共用');
    const expand=button('放大 UV',ctx.maximize,'最大化 UV · Ctrl+空格');
    const guide=button('线框',()=>{wire=!wire;guide.setAttribute('aria-pressed',String(wire));if(frame)drawPreviewChannel(canvas,frame,drawnChannel,wire&&!frame.request.inspectMask);},'显示 UV 辅助线');
    let wire=true;guide.setAttribute('aria-pressed','true');
    // UV erasing is local to this pane. Keep the layer and its source selected,
    // and let the first stroke create the mask in the same undo operation.
    let eraserLayer=null,restore=false;
    const eraser=button('橡皮擦',()=>tool('eraser'),'擦除当前贴花或绘画图层 · E');
    const erase=button('擦除',()=>tool(mode==='eraser'?'paint':'eraser'),'擦除当前绘画图层的笔触');
    const eraseActions=['擦除','恢复'].map((label,index)=>button(label,()=>{
      restore=!!index;syncBrush();stage.focus({preventScroll:true});
    },index?'在当前贴花的原始范围内恢复':'擦掉当前贴花，露出下方图层'));
    const select=button('选区',()=>{surfacePen?.cancel();selection.choose();},'矩形 M · 套索 L · 选区变换 V');
    const maskBrush=button('蒙版',()=>tool('mask'),'在当前图层上遮盖或恢复，首次使用会创建蒙版');
    const inspectRegion=button('选区指令',()=>bridge.regionAssistant(stage,selection.clip()?.clip),'打开创作助手 · Alt+Enter');
    const deselect=button('取消选区',()=>{selection.clear();stage.focus({preventScroll:true});},'取消选区 · Ctrl+D');
    deselect.className='selection-dismiss';deselect.hidden=true;
    if(uv)stage.append(deselect);
    const clipped=button('取消选区',()=>selection.clear(),'取消选区限制 · Ctrl+D');
    const surface=button('跨缝',()=>{seam=!seam;syncBrush();},'从 UV 映射到模型表面绘制，重叠 UV 共享笔触，跳过无映射区域');
    const maskButtons=['遮盖','恢复'].map((label,i)=>button(label,()=>{bridge.setMaskInk(i);syncBrush();}));
    function syncBrush(){
      if(!uv)return;
      const l=selectedLayer(project),paint=mode==='paint',mask=mode==='mask';
      for(const [b,active] of [[brush,paint],[maskBrush,mask],[hand,mode==='orbit'&&!surfacePen?.active()],[select,mode==='select']])
        b.setAttribute('aria-pressed',String(active));
      const rubber=mode==='eraser',decal=rubber&&l?.kind==='decal';
      eraser.setAttribute('aria-pressed',String(rubber));
      erase.setAttribute('aria-pressed',String(rubber));
      eraseActions.forEach((b,i)=>{b.hidden=!decal;b.setAttribute('aria-pressed',String(i===Number(restore)));});
      const blocked=!!slot||!!bridge.materialPreview().inspection||!!selection?.isTransforming();
      surfacePen?.sync();
      ctx.root.dispatchEvent(new Event('studio-tool',{bubbles:true}));
      select.disabled=blocked;
      brush.disabled=add.disabled=!project.document||!!bridge.materialPreview().inspection||!!selection?.isTransforming();
      hand.disabled=!!selection?.isTransforming();
      maskBrush.disabled=slot?brush.disabled||!project.document?.paint.textureSets?.[slot]?.layers.length:
        blocked||!l||!!layerLockOwner(project.document.paint.layers,l);
      ink.value=bridge.foreground();if(fillColor)fillColor.value=ink.value;
      ink.hidden=!paint;
      erase.hidden=!paint&&!(rubber&&!decal);
      maskButtons.forEach((b,i)=>{b.hidden=!mask;b.setAttribute('aria-pressed',String(i===bridge.maskInk()));});
      clipped.hidden=!selection?.hasSelection();
      if(uv)deselect.hidden=clipped.hidden||!!selection?.isTransforming();
      inspectRegion.hidden=clipped.hidden||!bridge.assistantVisible?.();
      surface.hidden=rubber;
      surface.disabled=rubber||!paired||!clipped.hidden;
      if(surface.disabled)seam=false;
      surface.setAttribute('aria-pressed',String(seam));
      surface.title=!paired?'在双视图中使用':!clipped.hidden?'取消选区后可以沿模型跨缝绘制':'在同一物体的相邻表面跨 UV 接缝绘制 · 跳过无映射及多处映射区域';
      layerLabel.textContent=slot?slot+' · 表面工具':l?.name||'点选贴花或新建绘画图层';
      layerLabel.title=layerLabel.textContent;
      if(seam)layerLabel.textContent='跨缝 · 同一物体';
      else if(paint&&clipped.hidden)layerLabel.textContent+=' · Alt 取色';
      if(rubber)layerLabel.textContent+=' · '+(decal&&restore?'恢复贴花':'橡皮擦');
      tools.hidden=(!paint&&!mask&&!rubber)||!!slot;
    }
    async function tool(next){
      if(selection?.isTransforming()||surfacePen?.busy())return;
      if(next==='eraser'){
        try{
          const doc=project.document,l=selectedLayer(project),target=bridge.propertyTarget();
          if(!l||target.multiple||target.layerId!==l.id||!['decal','paint'].includes(l.kind))
            throw Error('请在图层面板中选中一张贴花或一个绘画图层');
          if(layerLockOwner(doc.paint.layers,l)||!layerIsVisible(doc.paint.layers,l))
            throw Error('请先显示并解锁当前图层');
          if(l.kind==='decal'&&l.maskEnabled===false)throw Error('请先在当前贴花的属性中启用已有蒙版');
          if(slot||bridge.materialPreview().inspection)throw Error('请先切回所选图层的 2D 贴图');
          if(uvFlow.tool()!=='move')await uvFlow.switchTool('move');
          surfacePen?.cancel();
          if(!await bridge.pairedBrush('view')||disposed||selectedLayer(project)?.id!==l.id)return;
          selection.stop();seam=false;restore=false;eraserLayer=l.id;mode='eraser';
          elements['brush-erase'].checked=l.kind==='paint';
          painter.setMode(l.kind==='paint'?'paint':'mask');
          syncBrush();layout();stage.focus({preventScroll:true});
        }catch(error){ctx.error(error);}
        return;
      }
      if(slot)return uvFlow.switchTool(next==='view'?'move':next).catch(ctx.error);
      if(uvFlow&&uvFlow.tool()!=='move')await uvFlow.switchTool('move');
      surfacePen?.cancel();
      try{
        if(await bridge.pairedBrush(next)){
          followTool(next==='view'?'view':next==='mask'?'mask':'paint');
          stage.focus({preventScroll:true});
        }
      }catch(error){ctx.error(error);}
    }
    function followTool(next,layoutChange=false){
      if(layoutChange&&mode==='select')return;
      if(next!=='view')surfacePen?.cancel();
      if(!uv||painter.isEditing()||selection?.isTransforming()||selection?.isDragging())return;
      const active=!slot&&['paint','mask'].includes(next)?next:'orbit';
      if(mode!==active){
        if(mode==='eraser')elements['brush-erase'].checked=false;
        mode=active;selection?.stop();painter.setMode(mode);syncBrush();layout();
      }else syncBrush();
    }
    function locateSurface(hit,pin=false){
      if(!uv||slot||!shown)return;
      if(pin)anchor=hit;
      const at=hit||anchor;
      if(!at){uvMark();position.hidden=true;return;}
      const r=canvas.getBoundingClientRect(),s=stage.getBoundingClientRect();
      uvMark(r.left-s.left+at.u*r.width,r.top-s.top+at.v*r.height);
      readPoint(at.u,at.v);
    }
    function readPoint(u,v,extra=''){
      position.hidden=false;position.textContent='U '+u.toFixed(3)+'   V '+v.toFixed(3)+extra;
    }
    function uvAt(p){
      if(!p||slot)return null;
      const rect=canvas.getBoundingClientRect();
      const u=(p.x-rect.left)/rect.width,v=(p.y-rect.top)/rect.height;
      return u>=0&&u<=1&&v>=0&&v<=1?[u,v]:null;
    }
    if(uv){
      position.hidden=true;stage.append(position);
      // A solo UV canvas accepts ordinary images without a surface hit.
      async function placeOnCanvas(transfer,[x,y]){
        if(bridge.busy()||!bridge.canAddMaterialLayer()||bridge.materialPreview().inspection)
          throw Error('请结束当前编辑，选择未锁定的图层组');
        const projectId=project.document.id,files=[...transfer.files];
        let image;
        if(files.length){
          image=await bridge.importModelImages(files);
          if(files.length>1){if(image)bridge.openAssetLibrary();return;}
        }else if(transfer.types.includes(personalImageType)){
          const drag=readPersonalImage(transfer,project.document);
          if(drag)image=await bridge.importShelfImage(drag.item,drag.revision);
        }else image=readAssetDrag(transfer,project.document)?.id;
        if(disposed||!shown||slot||project.document?.id!==projectId)return;
        if(!image||!project.document.paint.assets[image])throw Error('素材已变化，请重新拖放');
        await bridge.placeUVImage(image,x,y);
        if(!disposed&&shown)stage.focus({preventScroll:true});
      }
      const canDrop=e=>hasAssetDrag(e.dataTransfer)||e.dataTransfer.types.includes(personalImageType)||e.dataTransfer.types.includes('Files');
      stage.addEventListener('dragover',e=>{
        if(!canDrop(e))return;
        e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='copy';
      },{signal});
      stage.addEventListener('drop',e=>{
        if(!canDrop(e))return;
        e.preventDefault();e.stopPropagation();
        if(slot||selection?.isTransforming()||painter.isEditing()||selection?.hasSelection()||surfacePen?.active()){
          ctx.error(Error('请结束当前编辑或选区后再放置图片'));return;
        }
        const at=uvAt({x:e.clientX,y:e.clientY});
        if(!at){ctx.error(Error('请拖到 UV 画布内'));return;}
        void placeOnCanvas(e.dataTransfer,at).catch(ctx.error);
      },{signal});
      const regionMenu=createContextActions('贴图选区快捷菜单',ctx.error);
      signal.addEventListener('abort',()=>regionMenu.dispose(),{once:true});
      stage.addEventListener('contextmenu',event=>{
        if(event.defaultPrevented||event.altKey||event.shiftKey||event.ctrlKey||nav||surfacePen?.active()||selection?.isTransforming()||
           selection?.isDragging()||painter.isEditing()||bridge.busy()||event.target.closest('input,button,textarea,select,.cm-float,.decal-transform-frame'))return;
        const region=!slot&&selection?.hasSelection()?selection.snapshot():null;
        event.preventDefault();event.stopImmediatePropagation();
        const choices=region?[
          controlAction(elements['uv-transform-start'],'自由变换','drawTransform'),
          controlAction(elements['uv-selection-erase'],'擦除选区','eraser','Delete'),
          controlAction(elements['uv-selection-fill-material'],'填充材质','fillLayer'),
          controlAction(elements['uv-selection-fill-mask'],'填充蒙版','mask'),
          controlAction(elements['uv-selection-clear'],'取消选区','close'),
          {label:'选区指令',icon:'wand',children:regionItems(region,bridge.regionAI)}
        ]:[
          controlAction(hand,'抓手','hand','H'),controlAction(brush,'画笔','brush','B'),
          controlAction(eraser,'橡皮','eraser'),controlAction(select,'选区','marquee'),
          controlAction(surfacePen.toggle,'钢笔工具','pen'),controlAction(maskBrush,'蒙版画笔','mask')
        ];
        regionMenu.open(event,region?'模型选区':'2D 贴图',[...choices,null,
          {label:'适合屏幕',icon:'fit',shortcut:'Home',run:()=>{zoom=1;pan=[0,0];layout();}},
          {label:'实际像素',icon:'focus',run:()=>{zoom=textureLayout(project.document,slot||project.document.source.material).size/Math.max(1,extent());layout();}}
        ]);
      },{signal});
      selectionControls(elements,toolbar,stage);
      fillColor=retouchControls(elements,ink);
      surfacePen=createSurfacePen({stage,canvas,project,bridge,signal,hand,selectRegion:region=>selection.loadSelection(region),
        canStart:()=>!!project.document&&shown&&!slot&&!bridge.materialPreview().inspection&&
          !selection?.hasSelection()&&!selection?.isTransforming()&&!selection?.isDragging(),
        getModel:()=>paired?bridge.surfacePenModel():null,handHeld:()=>space||!!nav,report:ctx.error});
      for(const [key,b] of Object.entries({view:hand,paint:brush,eraser,pen:surfacePen.toggle,select,mask:maskBrush}))b.dataset.studioUv=key;
      const polygon=button('多边形',()=>{surfacePen?.cancel();selection.choose('polygon');stage.focus({preventScroll:true});},'多边形套索 · Shift+L');
      polygon.dataset.studioUv='polygon';
      toolbar.append(hand,brush,eraser,polygon,surfacePen.toggle,surfacePen.edit,surfacePen.refine,select,maskBrush,add,expand,guide);
      elements['uv-selection-options'].append(inspectRegion);
      tools.append(clipped,ink,erase,...eraseActions,...maskButtons,surface,...['brush-uv-radius','brush-hardness','brush-opacity'].map(id=>elements[id].closest('label')));
      host.insertBefore(tools,stage);canvas.tabIndex=0;
      footer.replaceChild(layerLabel,uvShortcutHints);
      trackPointer(stage,signal,p=>{
        const at=uvAt(p);
        if(!at){bridge.traceUV(null);locateSurface(null);return;}
        uvMark();
        const result=paired&&bridge.traceUV(...at);
        readPoint(...at,!result?'':!result.count?' · 无映射':result.count>1?' · 多处映射':result.visible?'':' · 视野外或遮挡');
      });
      stage.addEventListener('pointerdown',e=>{
        if(!paired||mode!=='orbit'||space||e.altKey||e.button!==0||selection?.hasSelection()||e.target.closest('.decal-transform-frame'))return;
        const at=uvAt({x:e.clientX,y:e.clientY});
        if(at)bridge.grabUV(e,...at);
      },{capture:true,signal});
      stage.addEventListener('pointerup',e=>{
        if(!nav||space||e.button!==0||mode!=='orbit'||Math.hypot(e.clientX-nav.x,e.clientY-nav.y)>3)return;
        const at=uvAt({x:e.clientX,y:e.clientY});if(!at)return;
        anchor={u:at[0],v:at[1]};bridge.traceUV(...at,true);
      },{capture:true,signal});
    }
  toolbar.append(button('适应',()=>{zoom=1;pan=[0,0];layout();}),button('100%',()=>{zoom=4096/Math.max(1,extent());layout();}));
  const channels=choice('显示贴图',paintChannels.map(k=>[k,channelSpecs[k].name]),channel,value=>{channel=value;sync();ctx.onChange();});toolbar.append(channels);
  enhanceSelectMenu(channels,{menuIcon:channelMenuIcon});
  let slot=state.textureSet||'',slotNames='',slotDocument,slotSources={},slotDraft=null,slotFrame=null,slotStatus=null;
  const slotPicker=choice('UV 贴图组',[],slot,value=>{
    slot=value;project.selectTextureSet(slot||project.document.source.material);resetSlot();sync();bridge.viewportDisplayChanged();ctx.onChange();
  });
  if(uv){toolbar.append(slotPicker);enhanceSelectMenu(slotPicker,{menuIcon:()=>workspaceIcons.material});}
  const slotView=uv&&createLiveView({canvas:el('canvas'),guide:el('canvas'),renderCanvas:false,viewport:{showLivePaint(){}},
    context:()=>{
      const doc=project.document;
      if(!shown||!slot||!Object.hasOwn(doc?.paint.textureSets??{},slot))return null;
      const prefs=bridge.preferences();
      return {id:doc.id,revision:doc.revision,textureSet:slot,key:JSON.stringify([doc.id,doc.revision,slot]),
        textureLimit:textureLayout(doc,slot).size,nativeMaterial:true,detail:false};
    },
    onFrame(next){slotFrame=next;displayFrame(next,channel);updateStatus();},
    onStatus(message,error,detail){slotStatus={...detail,error,message};updateStatus();}
  });
  function resetSlot(){
    slotFrame=null;slotDraft=null;slotDocument=null;releaseRaster();slotView.clear();
  }
  function updateSlot(doc){
    if(!uv||!doc)return;
    const names=Object.keys(doc.paint.textureSets??{}),key=JSON.stringify([doc.source.material,names]);
    if(slotNames!==key){
      slotNames=key;
      if(slot&&!names.includes(slot)){slot='';resetSlot();}
      slotPicker.replaceChildren(new Option(doc.source.material,''),...names.map(n=>new Option(n,n)));
      slotPicker.value=slot;visible(slotPicker,!!names.length);syncSelectMenu(slotPicker);
    }
    if(slot&&slotDocument!==doc){
      slotSources=materialImageSources(doc.paint.imageDocuments,doc.paint.textureSets[slot].layers);
      slotDocument=doc;slotDraft=null;slotView.refresh();
    }
  }
  function uvMaterial(){return slot?{frame:slotFrame,status:slotStatus}:bridge.materialPreview();}
  const exitInspection=button('',bridge.clearMaterialInspection),retry=button('重试预览',()=>slot?slotView.retryDetail():void bridge.retryPreview().catch(ctx.error));
  exitInspection.hidden=retry.hidden=true;if(uv)toolbar.append(exitInspection,retry);
  if(!uv){for(const [id,label] of [['orbit','抓手'],['paint','画笔'],['mask','蒙版']])toolbar.append(button(label,()=>{selection.stop();mode=id;painter.setMode(id);layout();}));toolbar.append(button('新建绘画图层',async()=>{try{const before=new Set(project.document.paint.layers.map(l=>l.id));await project.commands([{op:'add',kind:'paint'}]);const added=project.document.paint.layers.find(l=>!before.has(l.id));if(added)project.selectLayer(added.id);mode='paint';painter.setMode('paint');}catch(error){ctx.error(error);}}));host.insertBefore(controls.bar,stage);}
  function extent(){return Math.max(1,Math.min(stage.clientWidth,stage.clientHeight)-32);}
  function updateStatus(size=extent()){
    const {inspection,status:preview}=uv?uvMaterial():{};
    status.textContent=`${Math.round(size*zoom/4096*1000)/10}% · ${materialPreviewText(frame,inspection,preview,project.document?.revision)}`;
  }
  function layout(){
    if(!shown)return;
    const size=extent();
    canvas.style.width=canvas.style.height=size+'px';
    canvas.style.transform=`translate(-50%,-50%) translate(${pan[0]}px,${pan[1]}px) scale(${zoom})`;
    controls.bar.hidden=uv||!['paint','mask'].includes(mode);
    if(uv&&anchor)locateSurface(null);
    if(uv)uvFlow.refreshPin();
    surfacePen?.refresh();
    updateStatus(size);
    selection?.sync();if(uv&&paired)bridge.refreshDecal();ctx.onChange();
  }
  stage.addEventListener('pointerdown',event=>{if(event.button===1||event.button===0&&(space||mode==='orbit'&&!event.target.closest('svg,.decal-transform-frame,.selection-dismiss'))){nav={pointer:event.pointerId,x:event.clientX,y:event.clientY,pan:[...pan]};stage.setPointerCapture(event.pointerId);event.preventDefault();event.stopImmediatePropagation();}},{capture:true,signal});
  stage.addEventListener('pointermove',event=>{if(nav?.pointer!==event.pointerId)return;pan=canvasDragPan(nav,event);layout();},{signal});
  const end=event=>{if(nav?.pointer!==event.pointerId)return;nav=null;if(stage.hasPointerCapture(event.pointerId))stage.releasePointerCapture(event.pointerId);};
  for(const name of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(name,end,{signal});
  stage.addEventListener('wheel',event=>{
    event.preventDefault();
    const r=stage.getBoundingClientRect();
    [zoom,pan]=zoomCanvasPose(zoom,pan,zoom*canvasWheelFactor(event.deltaY,.001),.03,40,
      event.clientX-r.left-r.width/2,event.clientY-r.top-r.height/2);
    layout();
  },{passive:false,signal});
  const painter=createSurfaceTools({viewport:{},host:controls.dummy,uvHost:stage,elements,settingsKey:'arachne-area-brush:'+ctx.areaId,isHandHeld:()=>space||!!nav,uvClip:()=>selection?.clip(),onIdle:()=>sync(),
    context:()=>{const doc=project.document,l=selectedLayer(project),target=bridge.propertyTarget();
      const rubber=mode==='eraser',mask=mode==='mask'||rubber&&l?.kind==='decal';
      const origin={id:doc?.id,revision:doc?.revision,layerId:l?.id,target:mask?'mask':'material'};
      const usable=shown&&!slot&&!bridge.materialPreview().inspection&&!target.multiple&&target.layerId===l?.id&&
        (rubber?l?.id===eraserLayer:mode==='select'||target.target===origin.target&&(mask?hasMaterialMask(l):l?.kind==='paint'))&&
        (!bridge.busy()||bridge.materialStrokes.saving)&&bridge.materialStrokes.accepts(ctx.areaId,origin);
      return {...origin,enabled:false,uvEnabled:uv?!!usable:!bridge.busy(),
        surfaceAtUV:uv&&seam&&paired&&!selection?.hasSelection()?bridge.surfaceAtUV:null,
        brushColor:bridge.foreground(),maskValue:rubber?Number(restore):bridge.maskInk(),maskTarget:mask,layer:l?{...l,visible:layerIsVisible(doc.paint.layers,l),locked:!!layerLockOwner(doc.paint.layers,l)}:null};},
    preview:(op,origin)=>uv?bridge.materialStrokes.preview(ctx.areaId,op,origin):project.draft(op),
    commit:(op,origin)=>uv?bridge.materialStrokes.submit(ctx.areaId,op,origin):
      void project.commands([op],origin).catch(error=>{project.draft(null);ctx.error(error);}),
    sample:hit=>{
      const doc=project.document,r=frame?.request;
      if(!uv||!doc||r?.id!==doc.id||r.revision!==doc.revision||r.isolatedLayer)return false;
      const values=sampleMaterialFrame(frame,hit.u,hit.v);
      if(!values?.color)return false;
      bridge.setForeground(values.color);project.notifyView('linkedColor');syncBrush();return true;
    },place:()=>{}});
  const brushBinding=createBrushBinding({project,painter});
  const board=uv&&mountTextureBoard({ctx,bridge,signal,stage,uvFlow,draw:drawPreviewChannel,
    canOpen:()=>!painter.isEditing()&&!selection?.isTransforming()&&!selection?.hasSelection()&&
      !surfacePen?.active()&&!bridge.materialPreview().inspection&&!bridge.busy(),
    save:(origin,operation)=>saveSurfaceStroke(ctx,bridge,signal,()=>!disposed,origin,operation),
    refresh:()=>{sync();layout();}});
  const companion=uv&&ctx.workspaceName==='material'&&mountSurfaceDesignCompanion({
    ctx,bridge,stage,board,signal,refresh:()=>{sync();layout();bridge.viewportDisplayChanged();},
    canSwitch:()=>!painter.isEditing()&&!selection?.isTransforming()&&!selection?.hasSelection()&&
      !surfacePen?.active()&&!uvFlow.editing()&&!bridge.materialPreview().inspection&&!bridge.busy()
  });
  if(!uv)selectionControls(elements,toolbar,stage);
  selection=bridge.createSelection({pane:stage,canvas,elements,isHandHeld:()=>space||!!nav,
    context:()=>{
      const doc=project.document,l=selectedLayer(project),target=bridge.propertyTarget();
      const active=!!doc&&shown&&!slot&&!companion?.active()&&(!uv||!bridge.materialPreview().inspection);
      const interactive=active&&!painter.isEditing()&&!nav&&!bridge.busy()&&(!uv||!bridge.materialStrokes.size);
      const editable=interactive&&!!l&&!layerLockOwner(doc.paint.layers,l)&&
        (!uv||!target.multiple&&target.layerId===l.id&&layerIsVisible(doc.paint.layers,l));
      const paint=editable&&l.kind==='paint',pixels=paint&&!!l.strokes?.length;
      const image=editable&&l.space==='uv'&&target.target!=='mask'?bridge.canvasImageState(l):null;
      return {active,interactive,id:l?.id,projectId:doc?.id,revision:doc?.revision,image,
        canTransform:pixels||!!image,canClear:pixels&&mode!=='mask'||editable&&l.kind==='decal'&&l.maskEnabled!==false,
        eraseViaMask:l?.kind==='decal',canFillMaterial:paint,canFillMask:editable};
    },
    activate:()=>{elements['brush-erase'].checked=false;mode='select';seam=false;painter.setMode('orbit');syncBrush();bridge.refreshDecal();return true;},
    onError:ctx.error,onSelectionDisplay:syncBrush,preview:op=>project.draft(op),
    commit:async(op,owner)=>{
      try{await project.commands([op],{id:owner.projectId,revision:owner.revision});return true;}
      catch(error){project.draft(null);ctx.error(error);return false;}
    },
    fillOperation:(rect,target,value,shape)=>painter.fillUV(rect,target,value,shape,{opacity:1})});
  host.addEventListener('keydown',event=>{if(companion?.active()||event.target.closest('input,textarea,select,.custom-select'))return;const key=event.key.toLowerCase(),mod=event.ctrlKey||event.metaKey;
    if(uv&&surfacePen?.active()&&![' ','home','b','h'].includes(key)){event.stopPropagation();return;}
    if(uv&&!slot&&!event.isComposing&&mod&&key==='t'&&selectedLayer(project)?.space==='uv'){
      event.preventDefault();event.stopPropagation();selection.start();return;
    }
    if(uv&&paired&&!slot&&mode==='orbit'&&!selection?.hasSelection()&&!event.isComposing&&bridge.uvDecalKey(event)){
      event.preventDefault();event.stopPropagation();return;
    }
    if(uv&&!slot&&!painter.isEditing()&&retouchKey(event,selection))return;
    if(uv&&!mod&&!event.altKey&&['b','h','home'].includes(key)){
      event.preventDefault();event.stopPropagation();
      if(key==='home'){pan=[0,0];zoom=1;layout();}else if(!event.repeat)void tool(key==='b'?'paint':'view');return;
    }
    if(key===' '){space=true;event.preventDefault();}else if(mod&&key==='z'){event.preventDefault();void project.travel(event.shiftKey?'redo':'undo').catch(ctx.error);}else if(key==='escape'){nav=null;painter.cancel({preserveMode:true});selection?.cancel();}else if(!uv&&key==='m')elements['uv-select-tool'].click();else if(!uv&&key==='v')selection.start();else if(!uv&&key==='enter'&&selection.isTransforming())void selection.apply();else if(!uv&&key==='b'){mode='paint';selection.stop();painter.setMode('paint');}else if(key==='h'){mode='orbit';selection?.stop();painter.setMode('orbit');}else if(key==='x'||key==='d')bridge.colorKey(key,mode==='mask'?'mask':'paint');event.stopPropagation();},{signal});
  host.addEventListener('keyup',event=>{if(event.key===' ')space=false;},{signal});window.addEventListener('blur',()=>{space=false;nav=null;painter.cancel({preserveMode:true});},{signal});
  const resize=new ResizeObserver(layout);resize.observe(stage);
  function displayFrame(current,nextChannel){
    if(!current||current.request.id!==project.document?.id||current===frame&&nextChannel===drawnChannel)return;
    drawPreviewChannel(canvas,current,nextChannel,uv&&wire&&!current.request.inspectMask);
    frame=current;drawnChannel=nextChannel;
    canvas.dataset.materialInspection=current.request.inspectMask?'mask':current.request.isolatedLayer?'layer':'';
  }
  function releaseRaster(){
    frame=null;canvas.width=canvas.height=1;delete canvas.dataset.materialInspection;
  }
  function sync(reselect=false){
    if(disposed||!shown)return;
    if(uv)board.sync();
    companion?.prime();
    updateSlot(project.document);
    if(uv){
      if(paired)bridge.refreshDecal();
      const layer=selectedLayer(project);
      if(mode==='eraser'&&(layer?.id!==eraserLayer||layer?.kind==='decal'&&layer.maskEnabled===false||
          layerLockOwner(project.document.paint.layers,layer)||!layerIsVisible(project.document.paint.layers,layer)))followTool('view');
      if(slot||mode==='paint'&&selectedLayer(project)?.kind!=='paint'||
          mode==='mask'&&(!selectedLayer(project)||!hasMaterialMask(selectedLayer(project))))followTool('view');
      syncBrush();
    }
    const material=uv?uvMaterial():null,current=material?material.frame:project.frame;
    if(frame&&(frame.request.id!==project.document?.id||frame.request.textureSet!==(slot||project.document?.textureSetName)||!current&&(frame.request.inspectMask||frame.request.isolatedLayer))){
      releaseRaster();
    }
    const mask=!!current?.request.inspectMask,nextChannel=mask?'color':channel;
    displayFrame(current,nextChannel);
    if(uv){
      syncInspectionControl(exitInspection,material.inspection,project.document);
      const disabled=material.inspection?.kind==='mask';
      if(channels.disabled!==disabled){channels.disabled=disabled;syncSelectMenu(channels);}
      retry.hidden=!(material.status?.error||material.status?.phase==='error');
    }
    updateStatus();
    brushBinding.sync(reselect);
    painter.render();selection?.sync();ctx.title.textContent=project.document?.name||'';}
  const unsub=project.subscribe(event=>sync(event.kind==='resource'));sync();painter.setMode(mode);layout();
  headerControls(ctx,toolbar);
  return {kind:uv?'uv':'image',sync,followTool,locateSurface,
    regionShape:()=>uv&&shown&&!slot&&!companion?.active()&&!selection?.isTransforming()?selection?.snapshot():null,
    assistantPane:()=>uv&&shown&&!slot&&!companion?.active()?{stage,canvas}:null,
    assistantClip:()=>uv&&shown&&!slot&&!companion?.active()&&!selection?.isTransforming()?selection?.clip()?.clip:null,
    transformImage:()=>!slot&&!surfacePen?.active()&&selectedLayer(project)?.space==='uv'&&selection.start(),
    editSurfacePath:()=>surfacePen?.editSelected(),
    decalPane:()=>!companion?.active()&&!board?.open?.()&&!surfacePen?.active()&&shown&&paired&&!slot&&mode==='orbit'&&!selection?.hasSelection()&&!bridge.materialPreview().inspection?{stage,canvas}:null,
    setLinked(active){if(paired!==active)surfacePen?.cancel();paired=active;expand.hidden=!active;syncBrush();bridge.refreshDecal();if(!active){anchor=null;uvMark();position.hidden=true;}},
    transformActive:()=>!!selection?.isTransforming(),
    wantsMainMaterial:()=>!slot&&!companion?.active(),
    preferencesChanged(){if(slot)slotView.preferencesChanged();},
    previewSlotEdit(op){
      if(!slot)return;
      const edit=Array.isArray(op)?op[0]:op;
      const next=edit?.op==='textureSet'&&edit.name===slot?edit.edit:edit&&Object.hasOwn(slotSources,edit.documentId)?op:null;
      if(next!==slotDraft){slotDraft=next;slotView.update(next);}
    },getBrushSettings:()=>painter.getSettings(),setBrushSettings:settings=>painter.setSettings(settings),setPaintMode(next){selection?.stop();mode=next;painter.setMode(next);layout();},getState:()=>({zoom,pan,channel,tool:mode==='select'||mode==='eraser'?'orbit':mode,...(slot?{textureSet:slot}:{})}),isEditing:()=>uv&&board.busy()||uvFlow&&uvFlow.editing()||!!nav||!!surfacePen?.busy()||!!surfacePen?.hasDraft()||painter.isEditing()||selection?.isTransforming()||selection?.isDragging(),
    setVisible(visible){
      if(shown===visible)return;
      shown=visible;
      if(uv)board.visible(visible);
      companion?.visible(visible);
      if(!visible)surfacePen?.cancel();
      if(uv)slotView.setVisible(visible);
      if(visible){sync();if(slot)slotView.refresh();}
      else if(slot)resetSlot();
      else releaseRaster();
    },
    dispose(){disposed=true;unsub();if(uv){bridge.materialStrokes.release(ctx.areaId);slotView.dispose();}lifecycle.abort();resize.disconnect();painter.dispose();brushBinding.dispose();selection?.dispose();releaseRaster();}};
}

function createImageEditor(ctx,bridge,uv){
  const {host,project,state}=ctx,lifecycle=new AbortController(),signal=lifecycle.signal;
  let disposed=false,shown=true,space=false,nav=null,zoom=state.zoom||1,pan=state.pan||[0,0],mode=state.tool||'orbit',channel=state.channel||'color',frame=null,drawnChannel=null;
  const toolbar=el('div','editor-toolbar'),stage=el('div','editor-image-stage'),canvas=el('canvas');
  const footer=el('div','editor-status-bar'),status=el('output','editor-message editor-status-text');
  const uvShortcutHints=el('span','editor-shortcut-hints');uvShortcutHints.setAttribute('aria-hidden','true');
  setShortcutHints(uvShortcutHints,[['空格','平移'],['滚轮','缩放'],['Home','适应']]);
  canvas.setAttribute('aria-label',uv?'UV 画布':'图像画布');stage.tabIndex=0;stage.append(canvas);footer.append(status,uvShortcutHints);
  host.append(toolbar,stage,footer);
  const controls=surfaceControls(controlsHost()),elements=controls.elements;elements['brush-radius'].closest('label').hidden=true;elements['uv-brush-cursor'].className='area-uv-cursor';stage.append(elements['uv-brush-cursor']);elements['live-uv']=canvas;elements['viewport']=controls.dummy;
  function controlsHost(){const dummy=el('div');return dummy;}
  if(!uv)toolbar.append(button('适应',()=>{zoom=1;pan=[0,0];layout();}),button('100%',()=>{zoom=textureLayout(project.document,slot||project.document?.source.material).size/Math.max(1,extent());layout();}));
  const channels=choice('图像通道',paintChannels.map(k=>[k,channelSpecs[k].name]),channel,value=>{channel=value;sync();ctx.onChange();});toolbar.append(channels);
  enhanceSelectMenu(channels,{menuIcon:channelMenuIcon});
  let slot=state.textureSet||'',slotNames='',slotDocument,slotSources={},slotDraft=null,slotFrame=null,slotStatus=null;
  const slotPicker=choice('UV 贴图组',[],slot,value=>{
    slot=value;resetSlot();sync();bridge.viewportDisplayChanged();ctx.onChange();
  });
  if(uv){toolbar.append(slotPicker);enhanceSelectMenu(slotPicker,{menuIcon:()=>workspaceIcons.material});}
  const slotView=uv&&createLiveView({canvas:el('canvas'),guide:el('canvas'),renderCanvas:false,viewport:{showLivePaint(){}},
    context:()=>{
      const doc=project.document;
      if(!shown||!slot||!Object.hasOwn(doc?.paint.textureSets??{},slot))return null;
      const prefs=bridge.preferences();
      return {id:doc.id,revision:doc.revision,textureSet:slot,key:JSON.stringify([doc.id,doc.revision,slot]),
        textureLimit:textureLayout(doc,slot).size,nativeMaterial:true,detail:false};
    },
    onFrame(next){
      const size=textureLayout(project.document,slot).size;
      slotFrame=next.request.size<=size?next:{...next,pixels:reduceMaterial(next.pixels,next.request.size,size),request:{...next.request,size}};
      updateTextureUsage(slotView,{sources:[next.pixels,slotFrame.pixels],textures:[]});
      displayFrame(slotFrame,channel);updateStatus();
    },
    onStatus(message,error,detail){
      if(detail?.phase==='hidden')updateTextureUsage(slotView,null);
      slotStatus={...detail,error,message};updateStatus();
    }
  });
  function resetSlot(){
    slotFrame=null;slotDraft=null;slotDocument=null;releaseRaster();slotView.clear();
  }
  function updateSlot(doc){
    if(!uv||!doc)return;
    const names=Object.keys(doc.paint.textureSets??{}),key=JSON.stringify([doc.source.material,names]);
    if(slotNames!==key){
      slotNames=key;
      if(slot&&!names.includes(slot)){slot='';resetSlot();}
      slotPicker.replaceChildren(new Option(doc.source.material,''),...names.map(n=>new Option(n,n)));
      slotPicker.value=slot;visible(slotPicker,!!names.length);syncSelectMenu(slotPicker);
    }
    if(slot&&slotDocument!==doc){
      slotSources=materialImageSources(doc.paint.imageDocuments,doc.paint.textureSets[slot].layers);
      slotDocument=doc;slotDraft=null;slotView.refresh();
    }
  }
  function uvMaterial(){return slot?{frame:slotFrame,status:slotStatus}:bridge.materialPreview();}
  const exitInspection=button('',bridge.clearMaterialInspection),retry=button('重试预览',()=>slot?slotView.retryDetail():void bridge.retryPreview().catch(ctx.error));
  exitInspection.hidden=retry.hidden=true;if(uv)toolbar.append(exitInspection,retry);
  if(!uv){for(const [id,label] of [['orbit','抓手'],['paint','画笔'],['mask','蒙版']])toolbar.append(button(label,()=>{selection.stop();mode=id;painter.setMode(id);layout();}));toolbar.append(button('新建绘画图层',async()=>{try{const before=new Set(project.document.paint.layers.map(l=>l.id));await project.commands([{op:'add',kind:'paint'}]);const added=project.document.paint.layers.find(l=>!before.has(l.id));if(added)project.selectLayer(added.id);mode='paint';painter.setMode('paint');}catch(error){ctx.error(error);}}));host.insertBefore(controls.bar,stage);}
  let uvEditor;
  function extent(){
    if(!uv)return Math.max(1,Math.min(stage.clientWidth,stage.clientHeight)-32);
    // Sidebar and tool rails float above the same full-stage UV coordinates.
    const width=stage.clientWidth;
    return Math.max(1,Math.min(Math.max(width-108,width*.68),stage.clientHeight-40));
  }
  const horizontalCenter=()=>stage.clientWidth/2;
  if(uv)uvEditor=createUVEditor({ctx,bridge,stage,canvas,toolbar,footer,hints:uvShortcutHints,signal,
    followMaterial:name=>{
      const doc=project.document;
      if(!name||!doc||name===(slot||doc.source.material))return false;
      if(name!==doc.source.material&&!Object.hasOwn(doc.paint.textureSets??{},name))return false;
      slotPicker.value=name===doc.source.material?'':name;
      syncSelectMenu(slotPicker);slotPicker.onchange();return true;
    },
    material:()=>slot||project.document?.source.material,handHeld:()=>space||!!nav,
    showTiles:()=>!uvMaterial().inspection&&channel,
    view:()=>{
      const width=stage.clientWidth,height=stage.clientHeight,base=extent(),size=base*zoom;
      return {width,height,size,zoom,pan,extent:base,left:horizontalCenter()-size/2+pan[0],top:(height-size)/2+pan[1]};
    },
    setView:(next,offset)=>{zoom=next;pan=offset;layout();stage.focus({preventScroll:true});}
  });
  function updateStatus(size=extent()){
    const {inspection,status:preview}=uv?uvMaterial():{};
    status.textContent=`${Math.round(size*zoom/textureLayout(project.document,slot||project.document?.source.material).size*1000)/10}%　${materialPreviewText(frame,inspection,preview,project.document?.revision)}`;
  }
  function layout(){
    if(!shown)return;
    const size=extent();
    if(uv)canvas.style.left=horizontalCenter()+'px';
    canvas.style.width=canvas.style.height=size+'px';
    canvas.style.transform=`translate(-50%,-50%) translate(${pan[0]}px,${pan[1]}px) scale(${zoom})`;
    controls.bar.hidden=uv||!['paint','mask'].includes(mode);
    updateStatus(size);
    if(uv)uvEditor.schedule();
    selection?.sync();ctx.onChange();
  }
  stage.addEventListener('pointerdown',event=>{if(uv&&((event.target!==stage&&event.target!==canvas)||uvEditor.busy()))return;
    if(event.button===1||event.button===0&&(space||(uv?uvEditor.pan():mode==='orbit'&&!event.target.closest('svg')))){nav={pointer:event.pointerId,x:event.clientX,y:event.clientY,pan:[...pan]};stage.setPointerCapture(event.pointerId);event.preventDefault();event.stopImmediatePropagation();}},{capture:true,signal});
  stage.addEventListener('pointermove',event=>{if(nav?.pointer!==event.pointerId)return;pan=canvasDragPan(nav,event);layout();},{signal});
  const end=event=>{if(nav?.pointer!==event.pointerId)return;nav=null;if(stage.hasPointerCapture(event.pointerId))stage.releasePointerCapture(event.pointerId);};
  for(const name of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(name,end,{signal});
  stage.addEventListener('wheel',event=>{
    if(uv&&(uvEditor.busy()||event.target.closest('.uv-details,.uv-tool-rail')))return;
    event.preventDefault();
    const r=stage.getBoundingClientRect();
    [zoom,pan]=zoomCanvasPose(zoom,pan,zoom*canvasWheelFactor(event.deltaY,.001),.03,40,
      event.clientX-r.left-horizontalCenter(),event.clientY-r.top-r.height/2);
    layout();
  },{passive:false,signal});
  const painter=createSurfaceTools({viewport:{},host:controls.dummy,uvHost:stage,elements,settingsKey:'arachne-area-brush:'+ctx.areaId,isHandHeld:()=>space||!!nav,uvClip:()=>selection?.clip(),onIdle:()=>sync(),
    context:()=>{const doc=project.document,l=selectedLayer(project);return {id:doc?.id,revision:doc?.revision,enabled:false,uvEnabled:!uv&&!bridge.busy(),brushColor:bridge.foreground(),maskValue:bridge.maskInk(),maskTarget:mode==='mask',layer:l?{...l,visible:layerIsVisible(doc.paint.layers,l),locked:!!layerLockOwner(doc.paint.layers,l)}:null};},
    preview:(op,origin)=>project.draft(op),commit:(op,origin)=>void project.commands([op],origin).catch(error=>{project.draft(null);ctx.error(error);}),sample:()=>false,place:()=>{}});
  const brushBinding=createBrushBinding({project,painter});
  let selection=null;
  if(!uv){selectionControls(elements,toolbar,stage);selection=bridge.createSelection({pane:stage,canvas,elements,isHandHeld:()=>space||!!nav,
    context:()=>{const doc=project.document,l=selectedLayer(project),editable=!!l&&!layerLockOwner(doc.paint.layers,l)&&!bridge.busy();return {active:true,interactive:!painter.isEditing()&&!nav,id:l?.id,projectId:doc?.id,revision:doc?.revision,canTransform:editable&&l.kind==='paint'&&!!l.strokes?.length,canClear:editable&&l.kind==='paint'&&!!l.strokes?.length,canFillMaterial:editable&&l.kind==='paint',canFillMask:editable};},
    activate:()=>{mode='select';painter.setMode('orbit');return true;},preview:op=>project.draft(op),commit:(op,owner)=>project.commands([op],{id:owner.projectId,revision:owner.revision}).then(()=>true,error=>{ctx.error(error);return false;}),fillOperation:(rect,target,value,polygon)=>painter.fillUV(rect,target,value,polygon)});}
  host.addEventListener('keydown',event=>{if(event.target.closest('input,textarea,select,.custom-select'))return;const key=event.key.toLowerCase(),mod=event.ctrlKey||event.metaKey;
    if(uv&&uvEditor.keydown(event)){event.preventDefault();event.stopPropagation();return;}
    if(key===' '){space=true;event.preventDefault();}else if(mod&&key==='z'){event.preventDefault();void project.travel(event.shiftKey?'redo':'undo').catch(ctx.error);}else if(key==='escape'){nav=null;painter.cancel({preserveMode:true});selection?.cancel();}else if(!uv&&key==='m')elements['uv-select-tool'].click();else if(!uv&&key==='v')selection.start();else if(!uv&&key==='enter'&&selection.isTransforming())void selection.apply();else if(!uv&&key==='b'){mode='paint';selection.stop();painter.setMode('paint');}else if(key==='h'){mode='orbit';selection?.stop();painter.setMode('orbit');}else if(key==='x'||key==='d')bridge.colorKey(key,mode==='mask'?'mask':'paint');event.stopPropagation();},{signal});
  host.addEventListener('keyup',event=>{if(event.key===' ')space=false;},{signal});window.addEventListener('blur',()=>{space=false;nav=null;painter.cancel({preserveMode:true});},{signal});
  const resize=new ResizeObserver(layout);resize.observe(stage);
  function displayFrame(current,nextChannel){
    if(!current||current.request.id!==project.document?.id||current===frame&&nextChannel===drawnChannel)return;
    const legacyUV=uv&&(project.document.source.format!=='glb'||project.document.source.preservedSurface);
    drawPreviewChannel(canvas,current,nextChannel,legacyUV&&!current.request.inspectMask);
    frame=current;drawnChannel=nextChannel;
    canvas.dataset.materialInspection=current.request.inspectMask?'mask':current.request.isolatedLayer?'layer':'';
  }
  function releaseRaster(){
    frame=null;canvas.width=canvas.height=1;delete canvas.dataset.materialInspection;
  }
  function sync(reselect=false){
    if(disposed||!shown)return;
    updateSlot(project.document);
    if(uv)uvEditor.sync();
    const material=uv?uvMaterial():null,current=material?material.frame:project.frame;
    if(frame&&(frame.request.id!==project.document?.id||frame.request.textureSet!==(slot||project.document?.textureSetName)||!current&&(frame.request.inspectMask||frame.request.isolatedLayer))){
      releaseRaster();
    }
    const mask=!!current?.request.inspectMask,nextChannel=mask?'color':channel;
    displayFrame(current,nextChannel);
    if(uv){
      syncInspectionControl(exitInspection,material.inspection,project.document);
      const disabled=material.inspection?.kind==='mask';
      if(channels.disabled!==disabled){channels.disabled=disabled;syncSelectMenu(channels);}
      retry.hidden=!(material.status?.error||material.status?.phase==='error');
    }
    updateStatus();
    brushBinding.sync(reselect);
    painter.render();selection?.sync();ctx.title.textContent=project.document?.name||'';}
  const unsub=project.subscribe(event=>sync(event.kind==='resource'));sync();painter.setMode(mode);layout();
  headerControls(ctx,toolbar);
  return {kind:uv?'uv':'image',sync,wantsMainMaterial:()=>!slot,
    preferencesChanged(){if(slot)slotView.preferencesChanged();},
    previewSlotEdit(op){
      if(!slot)return;
      const edit=Array.isArray(op)?op[0]:op;
      const next=edit?.op==='textureSet'&&edit.name===slot?edit.edit:edit&&Object.hasOwn(slotSources,edit.documentId)?op:null;
      if(next!==slotDraft){slotDraft=next;slotView.update(next);}
    },getBrushSettings:()=>painter.getSettings(),setBrushSettings:settings=>painter.setSettings(settings),setPaintMode(next){selection?.stop();mode=next;painter.setMode(next);layout();},getState:()=>({zoom,pan,channel,tool:mode,...(uv?uvEditor.state():{}),...(slot?{textureSet:slot}:{})}),isEditing:()=>!!nav||uv&&uvEditor.busy()||painter.isEditing()||selection?.isTransforming()||selection?.isDragging(),
    setVisible(visible){
      if(shown===visible)return;
      shown=visible;
      if(uv)slotView.setVisible(visible);
      if(visible){sync();if(slot)slotView.refresh();}
      else if(slot)resetSlot();
      else releaseRaster();
    },
    dispose(){disposed=true;unsub();if(uv)slotView.dispose();lifecycle.abort();resize.disconnect();painter.dispose();brushBinding.dispose();selection?.dispose();releaseRaster();}};
}

function createLibraryEditor(ctx,bridge){
  const {host,project,state}=ctx,toolbar=el('div','editor-toolbar'),body=el('div','editor-scroll'),status=el('output','editor-message');host.append(toolbar,body,status);
  let key='',kind=state.kind||'materials',query=state.query||'',scope=state.scope==='personal'?'personal':'project',pickedAsset=null,personal,scopeSelect,createResource,savePersonal,selectionGeneration=0,viewGeneration=0,disposed=false;
  enableResourceGridKeys(body);
  const search=el('input','editor-search-field');search.type='search';search.placeholder='搜索素材';search.setAttribute('aria-label','搜索素材');search.value=query;search.oninput=()=>{query=search.value;key='';sync();ctx.onChange();};toolbar.append(search);
  enableResourceSearchKeys(search);
  function execute(ops,origin){return project.commands(ops,origin).catch(error=>{status.textContent=error.message;ctx.error(error);return false;});}
  function matching(doc,terms=searchTerms(query)){
    const entries=Object.entries(doc.paint[kind]||{}).filter(([,item])=>!isSelectionAsset(item));
    return filterSearch(entries,terms,([,item])=>item.name);
  }
  const personalHost=el('div','editor-scroll personal-editor-host');host.insertBefore(personalHost,status);
  personal=createPersonalShelf({
    host:personalHost,searchInput:search,read:()=>project.document,canEdit:()=>!bridge.busy(),fillDestination:bridge.fillDestination,
    importResource:async(item,revision,placement)=>{
      const view=viewGeneration,selection=selectionGeneration;
      const showSmart=item.kind==='smartMaterials'?bridge.prepareSmartApply():null;
      const result=await bridge.importPersonal(item,revision,placement);
      return result===false?false:{result,view,selection,showSmart};
    },
    onImported:(packet,projectId,projectQuery,focus)=>{
      if(disposed||project.document?.id!==projectId||packet.view!==viewGeneration||packet.selection!==selectionGeneration)return false;
      const result=packet.result;
      if(result.resource.kind==='smartMasks')return true;
      if(result.resource.kind==='smartMaterials'){packet.showSmart(result.resource.id);return true;}
      query=search.value=projectQuery;
      scope='project';scopeSelect.value=scope;syncSelectMenu(scopeSelect);
      kind=result.resource.kind==='images'?'assets':result.resource.kind;tabs.value=kind;syncSelectMenu(tabs);
      if(kind==='assets')pickedAsset=result.resource.id;else project.selectResource({library:kind,id:result.resource.id});
      key='';sync();ctx.onChange();
      revealSelectedResource(body,focus);
    }
  });
  personal.restoreSelection(state.personalId);
  scopeSelect=choice('素材库范围',[['project','当前工程'],['personal','个人']],scope,value=>{
    scope=value;
    if(scope==='project'&&['smartMaterials','smartMasks'].includes(kind))kind='materials';
    viewGeneration++;key='';sync();ctx.onChange();
  });toolbar.prepend(scopeSelect);enhanceSelectMenu(scopeSelect,{menuIcon:optionIcons({project:'folder',personal:'star'})});
  if(scope==='project'&&['smartMaterials','smartMasks'].includes(kind))kind='materials';
  const tabs=choice('资源类型',[['materials','材质'],['brushes','笔刷'],['assets','图片'],['smartMaterials','智能材质'],['smartMasks','智能蒙版']],kind,value=>{kind=value;viewGeneration++;key='';sync();ctx.onChange();});toolbar.prepend(tabs);
  enhanceSelectMenu(tabs,{menuIcon:optionIcons({materials:'material',brushes:'brush',assets:'image',smartMaterials:'fillLayer',smartMasks:'mask'})});
  createResource=button('＋ 新建',async()=>{
    if(kind==='assets'){file.click();return;}
    const id=crypto.randomUUID(),library=kind,origin=project.origin(),selection=selectionGeneration,view=viewGeneration;
    const patch={name:library==='materials'?'新材质':'新画笔',graph:library==='materials'?defaultLibraryMaterial():defaultBrushGraph()};
    const result=await execute([{op:'library',library,id,action:'create',patch}],origin);
    if(result===false||disposed)return;
    if(project.document?.id===origin?.id&&scope==='project'&&kind===library&&view===viewGeneration&&selection===selectionGeneration&&Object.hasOwn(project.document.paint[library]||{},id))project.selectResource({library,id});
    else status.textContent='资源已新建，保留当前选择。';
  });toolbar.append(createResource);
  const mapDialog=createMaterialMapDialog({
    read:()=>project.document,origin:()=>project.origin(),upload:bridge.importProjectMaps,
    save:async(patch,origin)=>{
      const id=crypto.randomUUID(),view=viewGeneration,selection=selectionGeneration;
      await project.commands([{op:'library',library:'materials',id,action:'create',patch}],origin);
      if(!disposed&&project.document?.id===origin.id&&scope==='project'&&kind==='materials'&&
        view===viewGeneration&&selection===selectionGeneration){
        search.value=query='';key='';project.selectResource({library:'materials',id});ctx.onChange();
      }
    }
  });
  const fromMaps=chromeButton(button('从贴图创建材质预设',()=>mapDialog.open()),'image');
  toolbar.append(fromMaps);
  savePersonal=button('保存到个人库',()=>void personal.save(kind==='assets'?'images':kind,kind==='assets'?pickedAsset:project.resource?.library===kind?project.resource.id:null));toolbar.append(savePersonal);
  const selectedMaterial=()=>project.resource?.library==='materials'?project.resource.id:null;
  function applyMaterial(id){
    const material=project.document?.paint.materials?.[id];
    if(!material||bridge.busy())return;
    void bridge.applyLibraryFill(id);
  }
  const fill=button('创建填充图层',()=>applyMaterial(selectedMaterial()));
  const preview=button('查看大图',()=>viewAsset(pickedAsset,preview));
  const browse=libraryBrowseControls(ctx,search,fill,preview);
  function viewAsset(id,from){
    if(id&&project.document?.paint.assets[id])bridge.viewAsset(id,from,matching(project.document).map(([asset])=>asset));
  }
  const file=el('input');file.type='file';file.accept='image/png';file.hidden=true;file.onchange=()=>{if(file.files[0])void bridge.importAsset(file.files[0]);file.value='';};host.append(file);
  function sync(){
    const doc=project.document;if(!doc)return;
    if(pickedAsset&&!doc.paint.assets[pickedAsset])pickedAsset=null;
    const projectScope=scope==='project',image=kind==='assets';
    const smartOption=tabs.querySelector('option[value=smartMaterials]');
    if(smartOption.hidden!==projectScope||tabs.value!==kind){
      smartOption.hidden=projectScope;tabs.querySelector('option[value=smartMasks]').hidden=projectScope;tabs.value=kind;syncSelectMenu(tabs);
    }
    personal.set({kind:image?'images':kind,query,active:!projectScope});
    body.hidden=!projectScope;
    createResource.hidden=savePersonal.hidden=!projectScope;
    fromMaps.hidden=!projectScope||kind!=='materials';
    fromMaps.disabled=bridge.busy();
    const terms=projectScope?searchTerms(query):[];
    const entries=projectScope?matching(doc,terms):[];
    const selected=image?pickedAsset:project.resource?.library===kind?project.resource.id:null;
    const visibleSelection=entries.some(([id])=>id===selected);
    savePersonal.disabled=bridge.busy()||!visibleSelection;
    fill.hidden=!projectScope||kind!=='materials';syncFillAction(fill,bridge.fillDestination(),!bridge.busy()&&visibleSelection);
    preview.hidden=!projectScope||!image;preview.disabled=!visibleSelection;
    ctx.title.textContent=doc.name;
    if(!projectScope)return;

    const next=JSON.stringify([doc.id,kind,entries,terms]);
    if(next!==key){
      key=next;
      const focused=body.contains(document.activeElement)?document.activeElement.dataset.resourceId:null;
      body.classList.add('library-grid');
      body.replaceChildren(...entries.map(([id,item])=>{
        const card=button('',()=>{
          if(image){pickedAsset=id;bridge.selectAsset(id);sync();}
          else project.selectResource({library:kind,id});
        },item.name);
        card.className='library-tile';card.dataset.resourceId=id;card.setAttribute('aria-label',item.name);
        card.append(resourcePreview(image?'images':kind,item,asset=>'/api/projects/'+doc.id+'/paint/assets/'+asset),el('span','library-name',item.name));
        if(image){
          card.ondblclick=()=>{if(!bridge.armModelAsset(id))viewAsset(id,card);};
          card.draggable=true;
          card.dataset.assetId=id;
          card.ondragstart=event=>{
            const current=project.document;
            if(current?.id!==doc.id||!Object.hasOwn(current.paint.assets,id)){
              event.preventDefault();ctx.error(Error('素材已变化，请重新拖动'));return;
            }
            startAssetDrag(event.dataTransfer,{id,projectId:current.id,revision:current.revision,asset:current.paint.assets[id]});
          };
          card.ondragend=endAssetDrag;
        }else if(kind==='materials'){
          bindMaterialTile(card,id,()=>project.document,()=>!bridge.busy());
          card.ondblclick=()=>applyMaterial(id);
        }
        return card;
      }));
      if(!entries.length)body.append(el('p','library-empty',terms.length?'没有匹配的资源':'当前工程还没有这类素材'));
      if(focused)body.querySelector('[data-resource-id="'+CSS.escape(focused)+'"]')?.focus({preventScroll:true});
    }
    for(const tile of body.querySelectorAll('.library-tile'))tile.setAttribute('aria-pressed',String(tile.dataset.resourceId===selected));
  }
  const unsub=project.subscribe(event=>{if(event.kind==='resource')selectionGeneration++;sync();});sync();headerControls(ctx,toolbar);return {sync,getState:()=>({query,kind,scope,personalId:personal.selectedId,scroll:body.scrollTop}),dispose(){disposed=true;unsub();browse.remove();mapDialog.dispose();personal.dispose();}};
}
function createSceneEditor(ctx){
  const {host,project,state}=ctx,toolbar=el('div','editor-toolbar editor-scene-tools'),search=el('input'),searchField=el('div','editor-search-field editor-scene-search'),list=el('div','editor-scroll editor-list editor-scene-list'),status=el('output','editor-status-text editor-scene-status');
  const closed=new Set(Array.isArray(state.collapsed)?state.collapsed.slice(0,1000):[]);
  const colClosed=new Set(Array.isArray(state.collapsedCollections)?state.collapsedCollections.slice(0,500):[]);
  let rootClosed=state.rootCollapsed===true,structureKey='',treeSelection=null,treeActive=null,restoredScroll=false;
  const empty=[],rowViews=new Map();let sourceItems=null,names=null,items=empty,itemKey='',itemVersion=0,lastScene=null,lastTree=null,lastActive=null,sceneRoot=null;
  let matches=0,totalObjects=0,collectionMatches=0,activeExtra=null;
  let renderFlags=null,renderSource=null,renderPending=false,renderDisposed=false,lastRenderKey='',renderRetryAt=0;
  const arrow='<svg class="chrome-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="m7 5 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
  search.dataset.flow='scene.search';search.type='search';search.placeholder='搜索物体';search.setAttribute('aria-label','搜索物体');search.value=state.query||'';
  const clear=button('清除物体搜索',clearSearch);
  chromeButton(clear,'close','清除物体搜索');clear.classList.add('outline-search-clear');
  searchField.append(search,clear);
  const show=button('显示全部',()=>project.scene?.showAll?.());chromeButton(show,'eye','显示全部');show.title='显示全部物体';
  const locate=button('定位活动物体',locateActive);chromeButton(locate,'focus','定位活动物体');locate.title='定位活动物体 · .';
  locate.dataset.flow='scene.locate';clear.dataset.flow='scene.clear';show.dataset.flow='scene.showAll';
  const defaultOpts={
    showExclude:true,showSelectable:true,showEye:true,showRender:true,showHoldout:true,
    sortAlpha:false,syncSelection:true,
    exactMatch:false,caseSensitive:false,
    showCollections:true,showObjects:true,showChildren:true,
    showMeshes:true,showLights:true,showCameras:true,
    objectFilter:'all',invertFilter:false
  };
  const filters=[['all','全部'],['visible','可见'],['hidden','隐藏'],['selected','已选'],['active','活动'],['rendered','可渲染'],['excluded','已排除渲染']];
  const opts={
    ...defaultOpts,
    ...(state.outlineOptions&&typeof state.outlineOptions==='object'?state.outlineOptions:{}),
    objectFilter:filters.some(([id])=>id===(state.outlineOptions?.objectFilter??state.objectFilter))?(state.outlineOptions?.objectFilter??state.objectFilter):'all'
  };
  const filterDetails=el('details','outline-filter-details');
  const filterSummary=el('summary','outline-filter-trigger');
  filterSummary.setAttribute('aria-label','大纲筛选与限制开关');
  filterSummary.title='筛选器与限制开关';
  filterSummary.setAttribute('aria-expanded','false');
  const downCaret='<svg class="outline-filter-caret" viewBox="0 0 12 12" aria-hidden="true"><path d="m3 4.5 3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  filterSummary.innerHTML=workspaceIcons.filter+downCaret;
  const filterPopover=el('div','outline-filter-popover');
  filterPopover.setAttribute('role','group');
  filterPopover.setAttribute('aria-label','模型结构筛选');
  filterDetails.append(filterSummary,filterPopover);
  chromeMenu(filterDetails,filterPopover);
  filterDetails.addEventListener('toggle',()=>filterSummary.setAttribute('aria-expanded',String(filterDetails.open)));

  const filterSection=(title)=>{
    const head=el('div','outline-filter-heading',title);
    filterPopover.append(head);
    return head;
  };
  const filterCheck=(parent,key,labelText,iconHtml='')=>{
    const row=el('label','outline-filter-check');
    if(iconHtml){
      const glyph=el('span','outline-filter-row-icon');
      glyph.innerHTML=iconHtml;
      row.append(glyph);
    }
    const input=document.createElement('input');
    input.type='checkbox';input.checked=!!opts[key];
    input.onchange=()=>{opts[key]=input.checked;syncFilterControls();changed();};
    row.append(input,el('span','',labelText));
    parent.append(row);
    return {row,input};
  };

  // 1. 限制开关
  filterSection('限制开关');
  const restrictionBar=el('div','outline-restriction-bar');
  restrictionBar.setAttribute('role','group');restrictionBar.setAttribute('aria-label','限制开关');
  const restrictionButtons={};
  for(const [key,icon,title] of [
    ['showExclude','excludeToggle','显示「集合启用/排除」勾选框'],
    ['showSelectable','selectable','显示「可选性（防误选）」开关'],
    ['showEye','eye','显示「在视图中隐藏」开关'],
    ['showRender','renderCamera','显示「在渲染中禁用」开关'],
    ['showHoldout','holdout','显示「阻隔（Holdout 抠洞）」开关']
  ]){
    const btn=button('',()=>{opts[key]=!opts[key];syncFilterControls();changed();},title);
    btn.className='outline-restriction-btn';
    btn.innerHTML=workspaceIcons[icon];
    btn.setAttribute('aria-pressed',String(opts[key]));
    restrictionButtons[key]=btn;
    restrictionBar.append(btn);
  }
  filterPopover.append(restrictionBar);

  // 2. 排序与选区同步
  const generalGroup=el('div','outline-filter-group');
  filterCheck(generalGroup,'sortAlpha','按首字母排序');
  filterCheck(generalGroup,'syncSelection','选区同步');
  filterPopover.append(generalGroup);

  // 3. 搜索选项
  filterSection('搜索');
  const searchGroup=el('div','outline-filter-group');
  filterCheck(searchGroup,'exactMatch','完全匹配');
  filterCheck(searchGroup,'caseSensitive','区分大小写');
  filterPopover.append(searchGroup);

  // 4. 滤镜(过滤)
  filterSection('滤镜(过滤)');
  const typeGroup=el('div','outline-filter-group');
  filterCheck(typeGroup,'showCollections','集合',areaIcons.collection);
  const objectCheck=filterCheck(typeGroup,'showObjects','物体',workspaceIcons.objectMode);

  const objectSub=el('div','outline-filter-sub');
  const stateRow=el('div','outline-filter-state-row');
  const filter=choice('物体状态筛选',filters,opts.objectFilter,()=>{opts.objectFilter=filter.value;syncFilterControls();changed();});
  filter.className='outline-filter-select';
  const invertBtn=button('',()=>{opts.invertFilter=!opts.invertFilter;syncFilterControls();changed();},'反转物体筛选条件');
  invertBtn.className='outline-filter-invert';
  invertBtn.setAttribute('aria-label','反转物体筛选条件');
  invertBtn.innerHTML='<svg class="chrome-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10h12M7 7l-3 3 3 3M13 7l3 3-3 3"/></svg>';
  stateRow.append(filter,invertBtn);
  objectSub.append(stateRow);
  const childrenCheck=filterCheck(objectSub,'showChildren','物体子级');
  typeGroup.append(objectSub);

  const meshCheck=filterCheck(typeGroup,'showMeshes','网格',workspaceIcons.meshObject);
  const lightCheck=filterCheck(typeGroup,'showLights','灯光',workspaceIcons.lightSun);
  const camCheck=filterCheck(typeGroup,'showCameras','摄像机',workspaceIcons.renderCamera);
  filterPopover.append(typeGroup);

  function syncFilterControls(){
    objectCheck.input.checked=opts.showObjects;
    meshCheck.input.checked=opts.showMeshes;
    lightCheck.input.checked=opts.showLights;
    camCheck.input.checked=opts.showCameras;
    childrenCheck.input.checked=opts.showChildren;
    for(const [key,btn] of Object.entries(restrictionButtons))btn.setAttribute('aria-pressed',String(opts[key]));
    invertBtn.setAttribute('aria-pressed',String(opts.invertFilter));
    invertBtn.disabled=!opts.showObjects||opts.objectFilter==='all';
    if(filter.value!==opts.objectFilter||filter.disabled!==!opts.showObjects){
      filter.value=opts.objectFilter;
      filter.disabled=!opts.showObjects;
      syncSelectMenu(filter);
    }
    childrenCheck.input.disabled=!opts.showObjects;
    objectSub.toggleAttribute('data-disabled',!opts.showObjects);
    for(const item of [meshCheck,lightCheck,camCheck]){
      item.input.disabled=!opts.showObjects;
      item.row.toggleAttribute('data-disabled',!opts.showObjects);
    }
    const active=opts.objectFilter!=='all'||opts.invertFilter||opts.exactMatch||opts.caseSensitive||
      !opts.showCollections||!opts.showObjects||!opts.showChildren||!opts.showMeshes||!opts.showLights||!opts.showCameras;
    filterDetails.toggleAttribute('data-filter-active',active);
    list.toggleAttribute('data-hide-exclude',!opts.showExclude);
    list.toggleAttribute('data-hide-selectable',!opts.showSelectable);
    list.toggleAttribute('data-hide-eye',!opts.showEye);
    list.toggleAttribute('data-hide-render',!opts.showRender);
    list.toggleAttribute('data-hide-holdout',!opts.showHoldout);
  }
  syncFilterControls();

  const filterControl=filterDetails;
  const addCollectionBtn=button('新建集合',()=>{
    const origin=project.origin();if(!origin)return;
    void project.commands([{op:'sceneCollections',action:'add',parentId:null}],origin,{rebase:true}).catch(ctx.error);
  },'新建集合');
  chromeButton(addCollectionBtn,'collectionNew','新建集合');addCollectionBtn.classList.add('outline-add-collection');
  const hasTypeOrStateFilter=()=>opts.objectFilter!=='all'||!opts.showObjects||!opts.showMeshes||!opts.showChildren||!opts.showLights||!opts.showCameras;
  const filtering=()=>!!search.value.trim()||hasTypeOrStateFilter();
  const footer=el('div','editor-status-bar editor-scene-footer');
  footer.append(status,locate,show);
  searchField.addEventListener('click',event=>{if(!clear.contains(event.target))search.focus();});
  list.tabIndex=0;list.setAttribute('aria-label','场景物体列表');toolbar.append(searchField,filterControl,addCollectionBtn);host.append(toolbar,list,footer);
  const renderSources=()=>({source:renderFlags,overrides:project.document?.paint.renderVisibility});
  const renderState=name=>renderObjectVisible(renderFlags,project.document?.paint.renderVisibility,name);
  async function changeRendered(ids,visible,origin=project.origin()){
    if(!origin)return;
    const visibility=renderVisibilityPatch(project.scene?.sceneItems||[],ids,visible,renderSources());
    if(!Object.keys(visibility).length)return;
    await project.commands([{op:'renderVisibility',visibility}],origin,{rebase:true});
  }
  function loadRenderFlags(){
    const doc=project.document,sha=doc?.source?.files?.[doc.source.reviewSource];
    if(!doc||!sha||!project.scene||renderSource===sha||Date.now()<renderRetryAt)return;
    renderFlags=null;renderSource=sha;
    const unavailable=()=>{if(renderSource===sha){renderSource=null;renderRetryAt=Date.now()+5000;}};
    void fetch('/api/projects/'+doc.id+'/paint/render-objects').then(async response=>{
      if(!response.ok){unavailable();return;}
      const payload=await response.json();
      if(payload.sourceSha256!==sha){unavailable();return;}
      if(!renderDisposed&&renderSource===sha){renderFlags=payload.visibility;sync();}
    }).catch(unavailable);
  }
  const contextMenu=createSceneContextMenu({host,project,ctx,renderFlags:renderSources,changeRendered});
  list.addEventListener('contextmenu',event=>{
    const colRow=event.target.closest('[data-scene-collection-id]');
    if(colRow){contextMenu.open(event,{kind:'collection',id:colRow.dataset.sceneCollectionId},treeSelection);return;}
    const camRow=event.target.closest('[data-scene-camera]');
    if(camRow){contextMenu.open(event,{kind:'camera'},treeSelection);return;}
    const bookmarkRow=event.target.closest('[data-scene-camera-bookmark]');
    if(bookmarkRow){contextMenu.open(event,{kind:'bookmarkCamera',id:bookmarkRow.dataset.sceneCameraBookmark},treeSelection);return;}
    const lightRow=event.target.closest('[data-scene-light-id]');
    if(lightRow){contextMenu.open(event,{kind:'light',id:lightRow.dataset.sceneLightId},treeSelection);return;}
    const row=event.target.closest('[data-scene-object-id]');
    contextMenu.open(event,row?Number(row.dataset.sceneObjectId):null,treeSelection);
  });
  const rowFor=id=>rowViews.get(id)?.row;
  const rowIds=()=>[...rowViews.keys()];
  const extraRows=new Map(),collectionViews=[];
  const activeId=()=>treeSelection?treeActive:project.scene?.activeId;
  const selectedExtra=()=>treeSelection?null:project.sceneElement;
  function textMatches(candidate,query){
    if(!query)return true;
    const raw=String(candidate||'').normalize('NFKC'),q=query.normalize('NFKC');
    const a=opts.caseSensitive?raw:raw.toLocaleLowerCase();
    const b=opts.caseSensitive?q:q.toLocaleLowerCase();
    return opts.exactMatch?a===b:a.includes(b);
  }
  const matchesCameraType=query=>textMatches('摄像机',query)||textMatches('camera',query);
  const matchesLightType=query=>textMatches('灯光',query)||textMatches('light',query);
  function matchesObjectName(item,query){
    if(opts.caseSensitive||opts.exactMatch)return textMatches(item.label,query)||textMatches(item.sourceLabel,query);
    return outlineNameMatches(item,query);
  }
  function passesExtraFilter(selected,light=null){
    const visible=light?light.enabled:true;
    let matchesState;
    switch(opts.objectFilter){
      case 'selected':case 'active':matchesState=selected;break;
      case 'visible':matchesState=visible;break;
      case 'hidden':matchesState=!visible;break;
      case 'rendered':case 'excluded':
        // Cameras define views and have no render inclusion switch.
        if(!light)return false;
        matchesState=opts.objectFilter==='rendered'?light.enabled:!light.enabled;
        break;
      default:return true;
    }
    return matchesState!==opts.invertFilter;
  }
  function passesFilter(id,scene,selection){
    const item=items.find(x=>x.id===id);
    if(!opts.showObjects||!opts.showMeshes)return false;
    if(!opts.showChildren&&item?.parentId!=null)return false;
    const visibility=scene?.visibility.get(id);
    const rendered=item?renderState(item.sourceLabel):null;
    let ok=true;
    switch(opts.objectFilter){
      case 'visible':ok=visibility==='visible';break;
      case 'hidden':ok=visibility==='hidden'||visibility==='inherited';break;
      case 'selected':ok=selection.has(id);break;
      case 'active':ok=id===activeId();break;
      case 'rendered':ok=rendered!==false;break;
      case 'excluded':ok=rendered===false;break;
      default:ok=true;
    }
    if(opts.objectFilter!=='all'&&opts.invertFilter)ok=!ok;
    return ok;
  }
  const activeExtraRow=()=>list.querySelector('.editor-scene-extra-row[data-active-object]');
  function focusOutlineRow(row,center=false){
    if(!row){list.focus({preventScroll:true});return;}
    row.querySelector('.editor-layer-name')?.focus({preventScroll:true});
    row.scrollIntoView({block:center?'center':'nearest',inline:'nearest'});
  }
  function focusRow(id,{center=false}={}){focusOutlineRow(rowFor(id),center);}
  function locateActive(){
    const scene=project.scene;
    if(!scene||scene.dragging)return;
    if(activeExtra){
      if(!activeExtraRow()){
        const {name,light}=activeExtra,query=search.value.trim();
        if(!textMatches(name,query)&&!(light?matchesLightType(query):matchesCameraType(query)))search.value='';
        opts.showObjects=true;
        if(light)opts.showLights=true;
        else opts.showCameras=true;
        if(!passesExtraFilter(true,light))opts.objectFilter='all';
        rootClosed=false;
        changed();
      }
      focusOutlineRow(activeExtraRow(),true);
      return;
    }
    const id=activeId();
    const target=items.find(item=>item.id===id);
    if(!target)return;
    if(rowFor(id)){focusRow(id,{center:true});return;}
    for(const parent of outlineAncestors(items,id))closed.delete(parent);
    const {collections,members}=normalizeSceneCollections(project.document?.paint.sceneCollections);
    for(let owner=members[target.sourceLabel];owner;owner=collections.find(col=>col.id===owner)?.parentId)colClosed.delete(owner);
    if(!matchesObjectName(target,search.value.trim()))search.value='';
    opts.showObjects=true;
    opts.showMeshes=true;
    if(target.parentId!=null)opts.showChildren=true;
    if(!passesFilter(id,scene,new Set(treeSelection||scene.selectedIds)))opts.objectFilter='all';
    rootClosed=false;changed();focusRow(id,{center:true});
  }
  function selectTreeRows(ids,id){
    const scene=project.scene;
    // A hidden row cannot become the viewport target yet. Do not leave
    // properties pointing at a different object while waiting for it.
    if(opts.syncSelection&&ids.some(key=>scene.visibility.get(key)!=='visible')){
      if(project.sceneElement)project.selectSceneElement(null,'outline');
      const visible=ids.filter(key=>scene.visibility.get(key)==='visible');
      if(scene.selectedIds.length||visible.length)scene.selectMany(visible,visible.includes(id)?id:visible.at(-1)??null);
    }
    treeSelection=ids;treeActive=id;sync();
  }
  function selectRows(ids,id){
    const scene=project.scene;if(!scene||scene.dragging)return;
    if(ids.some(item=>scene.visibility.get(item)!=='visible'))selectTreeRows(ids,id);
    else{treeSelection=null;treeActive=null;scene.selectMany(ids,id);}
    focusRow(id);
  }
  function selectExtra(next){
    if(project.scene?.dragging)return;
    treeSelection=null;treeActive=null;
    if(project.scene?.selectedIds?.length)project.scene.selectMany([],null);
    project.selectSceneElement?.(next,'outline');
    sync();
    focusOutlineRow(activeExtraRow());
  }
  function extraNameButton(row,element,title){
    const key=element.kind+':'+element.id;
    row.dataset.outlineKey=key;
    extraRows.set(key,element);
    return button('',()=>selectExtra(element),title);
  }
  function setFold(id,collapse,recursive=false){
    if(id===null)rootClosed=collapse;
    if(id===null&&recursive){
      colClosed.clear();
      if(collapse)for(const col of project.document?.paint.sceneCollections?.collections??[])colClosed.add(col.id);
    }
    const branches=recursive?outlineBranches(items,id):id===null?[]:[id];
    for(const branch of branches){if(collapse)closed.add(branch);else closed.delete(branch);}
    changed();
  }
  function foldLevel(expand){
    if(rootClosed){if(expand)setFold(null,false);return;}
    const {rootCollapsed,branches}=outlineFoldLevel(items,closed,expand);
    if(rootCollapsed){setFold(null,true);return;}
    for(const id of branches){if(expand)closed.delete(id);else closed.add(id);}
    changed();
  }
  list.addEventListener('keydown',event=>{
    const scene=project.scene;if(!scene||scene.dragging||event.metaKey||event.ctrlKey||event.isComposing)return;
    const row=event.target.closest('[data-scene-object-id]'),colRow=event.target.closest('[data-scene-collection-id]'),lightRow=event.target.closest('[data-scene-light-id]'),bookmarkRow=event.target.closest('[data-scene-camera-bookmark]');
    const id=row?Number(row.dataset.sceneObjectId):activeId(),keyName=event.key;
    const stop=()=>{event.preventDefault();event.stopPropagation();};
    if(!event.altKey&&event.shiftKey&&event.code==='KeyD'&&row&&!colRow&&!lightRow&&!bookmarkRow&&scene.editObjects&&
      !event.target.closest('input,textarea,select,[contenteditable]')&&!project.sceneElement){
      const ids=treeSelection??scene.selectedIds;
      if(!ids.includes(id))return;
      stop();
      if(!event.repeat)void Promise.resolve().then(()=>scene.editObjects('duplicateObjects',ids)).catch(ctx.error);
      return;
    }
    if(!event.altKey&&!event.shiftKey&&['Delete','Backspace','x','X'].includes(keyName)&&
      !event.target.closest('input,textarea,select,[contenteditable]')&&row&&!colRow&&!lightRow&&!bookmarkRow){
      const ids=treeSelection??scene.selectedIds;
      if(!ids.includes(id)||project.sceneElement)return;
      stop();
      if(!event.repeat){
        const rect=row.getBoundingClientRect();
        void scene.deleteObjects?.(ids,keyName.toLowerCase()==='x'?{clientX:rect.left+30,clientY:rect.bottom}:null)?.catch(ctx.error);
      }
      return;
    }
    if(keyName==='F2'&&!event.altKey){
      stop();
      const anchor=colRow||lightRow||bookmarkRow||row||list,rect=anchor.getBoundingClientRect();
      const target=colRow?{kind:'collection',id:colRow.dataset.sceneCollectionId}:lightRow?{kind:'light',id:lightRow.dataset.sceneLightId}:bookmarkRow?{kind:'bookmarkCamera',id:bookmarkRow.dataset.sceneCameraBookmark}:id;
      contextMenu.open({preventDefault(){},stopPropagation(){},clientX:rect.x+30,clientY:rect.y+24},target,treeSelection);
      const renameBtn=host.querySelector('.scene-context-menu [aria-keyshortcuts="F2"]')||host.querySelector('.scene-context-menu [role=menuitem]');
      renameBtn?.click();
      return;
    }
    if(!event.altKey&&(keyName==='Home'||event.shiftKey&&keyName.toLowerCase()==='a'||['NumpadAdd','NumpadSubtract'].includes(event.code))){
      stop();
      if(filtering())return;
      if(keyName==='Home')setFold(null,false,true);
      else if(event.code==='NumpadAdd'||event.code==='NumpadSubtract')foldLevel(event.code==='NumpadAdd');
      else setFold(null,!rootClosed&&!colClosed.size&&![...outlineBranches(items)].some(branch=>closed.has(branch)),true);
      return;
    }
    if(event.altKey&&event.code==='KeyA'||keyName.toLowerCase()==='a'){
      stop();
      if(event.altKey)project.selectSceneElement?.(null,'outline');
      const ids=event.altKey?[]:rowIds().filter(item=>scene.visibility.get(item)==='visible');
      selectRows(ids,ids.includes(id)?id:ids[0]??null);
      return;
    }
    if(event.altKey)return;
    if(keyName==='.'||event.code==='NumpadDecimal'){stop();locateActive();return;}
    if(['ArrowUp','ArrowDown'].includes(keyName)){
      stop();
      const extra=row?null:event.target.closest('[data-outline-key]')||activeExtraRow();
      const current=extra?.dataset.outlineKey??id;
      // Cameras and lights are single-select. Keep Shift ranges within the mesh list.
      const extend=event.shiftKey&&!extra;
      const rows=rowIds();
      if(!extend)rows.push(...extraRows.keys());
      const next=outlineStep(rows,current,keyName==='ArrowDown',treeSelection||scene.selectedIds,extend);
      if(!next)return;
      if(extraRows.has(next.active))selectExtra(extraRows.get(next.active));
      else selectRows(next.selected,next.active);
      return;
    }
    if(!['ArrowLeft','ArrowRight'].includes(keyName))return;
    const item=scene.sceneItems.find(item=>item.id===id);if(!item)return;stop();
    const children=scene.sceneItems.filter(entry=>entry.parentId===id),fold=rowFor(id)?.querySelector('.outline-disclosure'),opened=fold?.matches('[aria-expanded=true],[data-expanded]');
    if(keyName==='ArrowLeft'&&opened&&!filtering()){closed.add(id);changed();focusRow(id);}
    else if(keyName==='ArrowRight'&&children.length&&!opened){closed.delete(id);changed();focusRow(id);}
    else{const next=keyName==='ArrowLeft'?item.parentId:children.find(entry=>rowFor(entry.id))?.id;if(next!=null&&rowFor(next))selectRows([next],next);}
  });
  function changed(){sync();ctx.onChange();}
  function clearSearch(){
    search.value='';changed();search.focus({preventScroll:true});
  }
  function lightIconFor(light){
    const kind=resolvedLightKind(light);
    return {point:'lightPoint',sun:'lightSun',spot:'lightSpot',area:'lightArea'}[kind]||'lightArea';
  }
  let outlineDrag=null,outlineDropTarget=null;
  function clearOutlineDrop(){
    outlineDropTarget?.removeAttribute('data-outline-drop');
    outlineDropTarget=null;
  }
  function clearOutlineDrag(){
    if(outlineDrag){
      for(const node of outlineDrag.nodes||[])node.removeAttribute('data-outline-dragging');
    }
    outlineDrag=null;
    clearOutlineDrop();
  }
  function canDropOutlineTo(targetCollectionId){
    if(!outlineDrag||!project.document||project.scene?.dragging)return false;
    const colData=normalizeSceneCollections(project.document.paint.sceneCollections);
    if(outlineDrag.kind==='objects'){
      return outlineDrag.sourceLabels.some(src=>(colData.members[src]??null)!==targetCollectionId);
    }
    if(outlineDrag.kind==='collection'){
      const col=colData.collections.find(c=>c.id===outlineDrag.id);
      if(!col||(col.parentId??null)===targetCollectionId)return false;
      if(targetCollectionId&&collectionSubtreeIds(colData.collections,col.id).has(targetCollectionId))return false;
      return true;
    }
    return false;
  }
  function commitOutlineDrop(targetCollectionId){
    if(!canDropOutlineTo(targetCollectionId))return;
    const drag=outlineDrag,origin=project.origin();
    clearOutlineDrag();
    if(!origin)return;
    if(targetCollectionId)colClosed.delete(targetCollectionId);
    const op=drag.kind==='objects'
      ?{op:'sceneCollections',action:'assign',objects:drag.sourceLabels,collectionId:targetCollectionId}
      :{op:'sceneCollections',action:'move',id:drag.id,parentId:targetCollectionId};
    void project.commands([op],origin,{rebase:true}).catch(ctx.error);
  }
  function bindOutlineDrop(node,targetCollectionId,{highlight=node}={}){
    node.ondragenter=node.ondragover=event=>{
      if(!canDropOutlineTo(targetCollectionId))return;
      event.preventDefault();event.stopPropagation();
      event.dataTransfer.dropEffect='move';
      if(outlineDropTarget!==highlight){
        clearOutlineDrop();
        outlineDropTarget=highlight;
        highlight.setAttribute('data-outline-drop','');
      }
    };
    node.ondragleave=event=>{
      if(outlineDropTarget===highlight&&!node.contains(event.relatedTarget))clearOutlineDrop();
    };
    node.ondrop=event=>{
      if(!canDropOutlineTo(targetCollectionId))return;
      event.preventDefault();event.stopPropagation();
      commitOutlineDrop(targetCollectionId);
    };
  }
  list.ondragover=event=>{
    if(event.target!==list||!canDropOutlineTo(null))return;
    event.preventDefault();event.dataTransfer.dropEffect='move';
    if(sceneRoot&&outlineDropTarget!==sceneRoot){
      clearOutlineDrop();outlineDropTarget=sceneRoot;sceneRoot.setAttribute('data-outline-drop','');
    }
  };
  list.ondrop=event=>{
    if(event.target!==list||!canDropOutlineTo(null))return;
    event.preventDefault();commitOutlineDrop(null);
  };
  function makeGuideIndent(guides,hasNext){
    const indent=el('span','outline-indent');indent.setAttribute('aria-hidden','true');
    const clipped=guides.slice(-19);
    indent.style.setProperty('--outline-depth',String(clipped.length+1));
    for(const continues of clipped)indent.append(el('span',continues?'outline-guide continues':'outline-guide'));
    indent.append(el('span',hasNext?'outline-guide branch continues':'outline-guide branch'));
    return indent;
  }
  function toggleObjectRestriction(item,flag,nextValue){
    const origin=project.origin(),scene=project.scene;
    if(!origin||scene?.dragging)return;
    const selected=treeSelection||scene?.selectedIds||[];
    const ids=selected.includes(item.id)?selected:[item.id];
    const objects=ids.map(id=>items.find(x=>x.id===id)?.sourceLabel).filter(Boolean);
    if(!objects.length)return;
    void project.commands([{op:'sceneCollections',action:'setObjectFlag',objects,flag,value:nextValue}],origin,{rebase:true}).catch(ctx.error);
  }
  function appendObjectRow({item,depth,ancestorGuides,hasNext,hasChildren,expanded:open,matched},filtered){
    const colData=normalizeSceneCollections(project.document?.paint.sceneCollections);
    const objFlags=objectEffectiveFlags(colData,item.sourceLabel);
    const row=el('div','editor-layer-row'),name=button('',event=>{
      const scene=project.scene;if(!scene||scene.dragging)return;
      const extend=event?.shiftKey||event?.metaKey||event?.ctrlKey;
      if(opts.syncSelection&&objFlags.selectable&&!objFlags.excluded&&scene.visibility.get(item.id)==='visible'&&(!extend||treeSelection===null)){treeSelection=null;scene.select(item.id,extend);}
      else{const next=objectClickSelection(treeSelection||scene.selectedIds,treeSelection?treeActive:scene.activeId,item.id,extend);selectTreeRows(next.selected,next.active);}
      rowFor(item.id)?.querySelector('.editor-layer-name')?.focus({preventScroll:true});
    }),selectableBtn=button('',()=>toggleObjectRestriction(item,'selectable',!objFlags.selectable)),
    eye=button('',()=>project.scene?.toggle(item.id)),render=button('',()=>{
      const scene=project.scene,value=renderState(item.sourceLabel),selected=treeSelection||scene?.selectedIds||[];
      if(scene&&value!==null)void changeRendered(selected.includes(item.id)?selected:[item.id],!value).catch(ctx.error);
    }),holdoutBtn=button('',()=>toggleObjectRestriction(item,'holdout',!objFlags.holdout));
    row.toggleAttribute('data-ancestor-match',!matched);
    row.toggleAttribute('data-collection-excluded',objFlags.excluded);
    row.toggleAttribute('data-object-unselectable',!objFlags.selectable);
    row.toggleAttribute('data-object-holdout',objFlags.holdout);
    row.dataset.outlineDepth=String(depth);row.dataset.sceneObjectId=String(item.id);
    row.append(makeGuideIndent(ancestorGuides,hasNext));
    if(hasChildren&&!filtered){const fold=button('',event=>setFold(item.id,open,event.shiftKey));fold.className='outline-disclosure';fold.innerHTML=arrow;fold.setAttribute('aria-expanded',String(open));fold.setAttribute('aria-label',(open?'折叠 ':'展开 ')+item.label);fold.title='Shift + 单击递归展开或折叠';row.append(fold);}
    else{const slot=el('span','outline-disclosure-space');if(hasChildren){slot.classList.add('outline-disclosure');slot.dataset.expanded='';slot.innerHTML=arrow;}row.append(slot);}
    name.classList.add('editor-layer-name');name.setAttribute('aria-label',item.label);const icon=el('span','editor-object-icon');icon.innerHTML=workspaceIcons.meshObject;name.append(icon,el('span','editor-object-label',item.label));name.ondblclick=()=>project.scene?.frame(item.id);
    selectableBtn.classList.add('editor-visibility','editor-selectable');
    selectableBtn.innerHTML=workspaceIcons[objFlags.selectable?'selectable':'selectableOff'];
    selectableBtn.disabled=objFlags.inheritedUnselectable||!!project.scene?.dragging;
    selectableBtn.setAttribute('aria-pressed',String(objFlags.selectable));
    selectableBtn.title=objFlags.inheritedUnselectable?'由所属集合锁定不可选':(objFlags.selectable?'锁定防误选 ':'允许选中 ')+item.label;
    selectableBtn.setAttribute('aria-label',selectableBtn.title);
    eye.classList.add('editor-visibility','editor-eye-visibility');
    render.classList.add('editor-visibility','editor-render-visibility');
    holdoutBtn.classList.add('editor-visibility','editor-holdout-visibility');
    holdoutBtn.innerHTML=workspaceIcons[objFlags.holdout?'holdout':'holdoutOff'];
    holdoutBtn.disabled=objFlags.inheritedHoldout||!!project.scene?.dragging;
    holdoutBtn.setAttribute('aria-pressed',String(objFlags.holdout));
    holdoutBtn.title=objFlags.inheritedHoldout?'由所属集合启用阻隔':(objFlags.holdout?'关闭阻隔 ':'启用阻隔（路径追踪抠透明洞） ')+item.label;
    holdoutBtn.setAttribute('aria-label',holdoutBtn.title);
    row.append(name,selectableBtn,eye,render,holdoutBtn);list.append(row);rowViews.set(item.id,{row,name,eye,render,label:item.label,sourceLabel:item.sourceLabel,visibility:null,rendered:undefined,signature:''});
    row.draggable=true;
    row.ondragstart=event=>{
      const scene=project.scene;
      if(!scene||scene.dragging||event.target.closest('.editor-visibility,.outline-disclosure,input')){event.preventDefault();return;}
      const currentSel=treeSelection||scene.selectedIds||[];
      const ids=currentSel.includes(item.id)?currentSel:[item.id];
      const sourceLabels=ids.map(id=>items.find(x=>x.id===id)?.sourceLabel).filter(Boolean);
      if(!sourceLabels.length){event.preventDefault();return;}
      const nodes=ids.map(id=>rowFor(id)).filter(Boolean);
      outlineDrag={kind:'objects',ids,sourceLabels,nodes};
      for(const n of nodes)n.setAttribute('data-outline-dragging','');
      event.dataTransfer.effectAllowed='move';
      event.dataTransfer.setData('application/x-arachne-scene-objects',JSON.stringify(sourceLabels));
    };
    row.ondragend=clearOutlineDrag;
    const ownerCol=normalizeSceneCollections(project.document?.paint.sceneCollections).members[item.sourceLabel]??null;
    bindOutlineDrop(row,ownerCol,{highlight:ownerCol?(list.querySelector(`[data-scene-collection-id="${CSS.escape(ownerCol)}"]`)||row):(sceneRoot||row)});
  }
  function rebuildRows(query,filterIds){
    const focus=document.activeElement,rootFocused=!!sceneRoot&&focus===sceneRoot,previousRow=focus?.closest('[data-scene-object-id]'),focused=previousRow?.parentElement===list?Number(previousRow.dataset.sceneObjectId):null;
    const focusSelector=focus?.matches('button.outline-disclosure')?'button.outline-disclosure':focus?.matches('.editor-render-visibility')?'.editor-render-visibility':focus?.matches('.editor-visibility')?'.editor-visibility:not(.editor-render-visibility)':'.editor-layer-name';
    const scroll=restoredScroll?list.scrollTop:state.scroll||0;restoredScroll||=items.length>0;list.replaceChildren();rowViews.clear();extraRows.clear();sceneRoot=null;
    collectionViews.length=0;
    const customSearch=!!query&&(opts.exactMatch||opts.caseSensitive);
    const filtered=filtering(),rows=outlineRows(items,{query:customSearch?'':query,collapsed:[...closed],filterIds}),expanded=!rootClosed||filtered;
    const colData=normalizeSceneCollections(project.document?.paint.sceneCollections);
    const paint=project.document?.paint,activeEl=selectedExtra();
    const bookmarks=paint?.renderBookmarks||[],lights=paint?.renderLighting?.preset==='custom'?paint.renderLighting.lights:[];
    const activeBookmark=paint?.renderCamera?bookmarks.find(entry=>sameDeliveryCamera(entry.camera,paint.renderCamera)):null;
    const standaloneCamera=!!paint?.renderCamera&&!activeBookmark;
    const cameraSelected=id=>activeEl?.kind==='camera'&&(activeEl.id===id||(id===activeBookmark?.id&&activeEl.id==='main'));
    const lightSelected=id=>activeEl?.kind==='light'&&activeEl.id===id;
    const showCamera=opts.showObjects&&opts.showCameras;
    const cameraQuery=matchesCameraType(query);
    const hasCamera=standaloneCamera&&showCamera&&passesExtraFilter(cameraSelected('main'))&&cameraQuery;
    const bookmarkCameras=showCamera?bookmarks.filter(entry=>passesExtraFilter(cameraSelected(entry.id))&&(cameraQuery||textMatches(entry.name,query))):[];
    const lightQuery=matchesLightType(query);
    const customLights=opts.showObjects&&opts.showLights?lights.filter(light=>passesExtraFilter(lightSelected(light.id),light)&&(lightQuery||textMatches(light.name,query))):[];
    totalObjects=items.length+Number(standaloneCamera)+bookmarks.length+lights.length;
    const selectedLight=lights.find(light=>lightSelected(light.id));
    const selectedCamera=standaloneCamera&&cameraSelected('main')?{name:'摄像机'}:bookmarks.find(entry=>cameraSelected(entry.id));
    activeExtra=selectedLight?{name:selectedLight.name,light:selectedLight}:selectedCamera;
    matches=filtered?rows.filter(row=>row.matched).length+Number(hasCamera)+bookmarkCameras.length+customLights.length:totalObjects;
    const sortByName=(a,b)=>String(a).localeCompare(String(b),'zh-CN',{numeric:true});
    const sortedCols=cols=>opts.sortAlpha?[...cols].sort((a,b)=>sortByName(a.name,b.name)):cols;
    const sortedRows=entries=>opts.sortAlpha?[...entries].sort((a,b)=>sortByName(a.item.label,b.item.label)):entries;
    const shownCols=opts.showCollections?colData.collections:[];
    const namedCols=query?shownCols.filter(col=>textMatches(col.name,query)):[];
    collectionMatches=namedCols.length;
    if(totalObjects||shownCols.length){
      const root=sceneRoot=filtered?el('div'):button('',event=>setFold(null,expanded,event.shiftKey));root.className='editor-outline-root';root.toggleAttribute('data-expanded',expanded);
      if(!filtered){root.setAttribute('aria-expanded',String(expanded));root.setAttribute('aria-label',expanded?'折叠场景':'展开场景');root.title='Shift + 单击递归展开或折叠 · 右键新建集合';}
      const disclosure=el('span','outline-disclosure');disclosure.innerHTML=arrow;
      const icon=el('span','editor-object-icon');icon.innerHTML=areaIcons.collection;
      const count=el('span','outline-fold-count',totalObjects+' 个物体');
      root.append(disclosure,icon,el('span','','场景集合'),count);list.append(root);
      bindOutlineDrop(root,null);
    }
    if(expanded){
      const scene=project.scene;
      const byCol=new Map();
      const rootObjects=[];
      for(const r of rows){
        const assigned=opts.showCollections?(colData.members[r.item.sourceLabel]??null):null;
        if(assigned&&shownCols.some(c=>c.id===assigned)){
          if(!byCol.has(assigned))byCol.set(assigned,[]);
          byCol.get(assigned).push(r);
        }else rootObjects.push(r);
      }
      const includedColIds=new Set([...byCol.keys(),...namedCols.map(col=>col.id)]);
      const visibleCols=filtered&&shownCols.length
        ?outlineRows(shownCols,{filterIds:includedColIds}).map(row=>row.item):shownCols;
      const itemsById=new Map(items.map(item=>[item.id,item]));
      const childColsOf=parentId=>sortedCols(visibleCols.filter(c=>(c.parentId??null)===parentId));
      const topCols=childColsOf(null);
      const sortedRootObjects=sortedRows(rootObjects);
      const sortedBookmarks=opts.sortAlpha?[...bookmarkCameras].sort((a,b)=>sortByName(a.name,b.name)):bookmarkCameras;
      const sortedLights=opts.sortAlpha?[...customLights].sort((a,b)=>sortByName(a.name,b.name)):customLights;
      const extraSceneRows=(hasCamera?1:0)+sortedBookmarks.length+sortedLights.length;

      function renderCollection(col,guides,hasNextSibling){
        const childCols=childColsOf(col.id);
        const colRows=sortedRows(byCol.get(col.id)||[]);
        const memberIds=collectionObjectIds(colData,col.id,items);
        const colFlags=collectionEffectiveFlags(colData,col.id);
        const isOpen=filtered||!colClosed.has(col.id);
        const hasKids=childCols.length>0||colRows.length>0;
        const row=el('div','editor-layer-row editor-collection-row');
        row.dataset.sceneCollectionId=col.id;
        row.toggleAttribute('data-collection-excluded',colFlags.excluded);
        row.toggleAttribute('data-object-unselectable',!colFlags.selectable);
        row.toggleAttribute('data-object-holdout',colFlags.holdout);
        row.append(makeGuideIndent(guides,hasNextSibling));
        if(hasKids&&!filtered){
          const fold=button('',event=>{
            const ids=event.shiftKey?collectionSubtreeIds(colData.collections,col.id):[col.id];
            for(const id of ids){if(isOpen)colClosed.add(id);else colClosed.delete(id);}
            if(event.shiftKey)for(const id of outlineBranches(memberIds.map(id=>itemsById.get(id)))){
              if(isOpen)closed.add(id);else closed.delete(id);
            }
            changed();
          },'Shift + 单击递归展开或折叠');
          fold.className='outline-disclosure';fold.innerHTML=arrow;
          fold.setAttribute('aria-expanded',String(isOpen));fold.setAttribute('aria-label',(isOpen?'折叠 ':'展开 ')+col.name);
          row.append(fold);
        }else{
          const slot=el('span','outline-disclosure-space');
          if(hasKids){slot.classList.add('outline-disclosure');slot.dataset.expanded='';slot.innerHTML=arrow;}
          row.append(slot);
        }
        const excludeInput=document.createElement('input');
        excludeInput.type='checkbox';excludeInput.className='outline-col-exclude';
        excludeInput.checked=!colFlags.excluded;
        excludeInput.disabled=colFlags.inheritedExcluded||!!scene?.dragging;
        excludeInput.title=colFlags.inheritedExcluded?'由父级集合排除':(colFlags.excluded?'启用集合 ':'从视图与渲染排除集合 ')+col.name;
        excludeInput.setAttribute('aria-label',excludeInput.title);
        excludeInput.onclick=event=>event.stopPropagation();
        excludeInput.onchange=()=>{
          const origin=project.origin();if(!origin)return;
          void project.commands([{op:'sceneCollections',action:'setFlag',id:col.id,flag:'excluded',value:!excludeInput.checked}],origin,{rebase:true}).catch(ctx.error);
        };
        row.append(excludeInput);
        const nameBtn=button('',()=>{
          const current=project.scene;
          if(!current||current.dragging||!memberIds.length||colFlags.excluded)return;
          const visibleIds=memberIds.filter(id=>current.visibility.get(id)==='visible');
          const sel=visibleIds.length?visibleIds:memberIds;
          selectRows(sel,sel[0]);
        },col.name+' · 点击选中集合内物体，右键管理集合');
        nameBtn.classList.add('editor-layer-name');nameBtn.setAttribute('aria-label',col.name);
        const icon=el('span','editor-object-icon');icon.innerHTML=areaIcons.collection;
        nameBtn.append(icon,el('span','editor-object-label',col.name));
        if(!isOpen&&memberIds.length)nameBtn.append(el('span','outline-fold-count',String(memberIds.length)));
        const selBtn=button('',()=>{
          const origin=project.origin();if(!origin||scene?.dragging)return;
          void project.commands([{op:'sceneCollections',action:'setFlag',id:col.id,flag:'selectable',value:!colFlags.selectable}],origin,{rebase:true}).catch(ctx.error);
        },colFlags.inheritedUnselectable?'由父级集合锁定不可选':(colFlags.selectable?'锁定集合内物体防误选 ':'允许选中集合内物体 ')+col.name);
        selBtn.className='editor-visibility editor-selectable';
        selBtn.innerHTML=workspaceIcons[colFlags.selectable?'selectable':'selectableOff'];
        selBtn.setAttribute('aria-pressed',String(colFlags.selectable));
        selBtn.disabled=colFlags.inheritedUnselectable||!!scene?.dragging;
        const members=memberIds.map(id=>itemsById.get(id));
        const eye=button('',()=>project.scene?.setVisibility(memberIds,!switches.visible));
        eye.className='editor-visibility editor-eye-visibility';
        const renderBtn=button('',()=>void changeRendered(memberIds,!switches.rendered).catch(ctx.error));
        renderBtn.className='editor-visibility editor-render-visibility';
        const switches={members,name:col.name,eye,renderBtn};
        collectionViews.push(switches);
        const holdBtn=button('',()=>{
          const origin=project.origin();if(!origin||scene?.dragging)return;
          void project.commands([{op:'sceneCollections',action:'setFlag',id:col.id,flag:'holdout',value:!colFlags.holdout}],origin,{rebase:true}).catch(ctx.error);
        },colFlags.inheritedHoldout?'由父级集合启用阻隔':(colFlags.holdout?'关闭集合阻隔 ':'启用集合阻隔（Holdout 抠洞） ')+col.name);
        holdBtn.className='editor-visibility editor-holdout-visibility';
        holdBtn.innerHTML=workspaceIcons[colFlags.holdout?'holdout':'holdoutOff'];
        holdBtn.setAttribute('aria-pressed',String(colFlags.holdout));
        holdBtn.disabled=colFlags.inheritedHoldout||!!scene?.dragging;
        row.append(nameBtn,selBtn,eye,renderBtn,holdBtn);
        list.append(row);
        row.draggable=true;
        row.ondragstart=event=>{
          if(project.scene?.dragging||event.target.closest('.editor-visibility,.outline-disclosure,input')){event.preventDefault();return;}
          outlineDrag={kind:'collection',id:col.id,nodes:[row]};
          row.setAttribute('data-outline-dragging','');
          event.dataTransfer.effectAllowed='move';
          event.dataTransfer.setData('application/x-arachne-scene-collection',col.id);
        };
        row.ondragend=clearOutlineDrag;
        bindOutlineDrop(row,col.id);
        if(isOpen){
          const nextGuides=[...guides,hasNextSibling];
          const totalKids=childCols.length+colRows.length;
          let idx=0;
          for(const child of childCols){renderCollection(child,nextGuides,++idx<totalKids);}
          for(const entry of colRows){
            appendObjectRow({...entry,ancestorGuides:[...nextGuides,...entry.ancestorGuides],hasNext:++idx<totalKids},filtered);
          }
        }
      }

      const topTotal=topCols.length+sortedRootObjects.length+extraSceneRows;
      let topIndex=0;
      for(const col of topCols){renderCollection(col,[],++topIndex<topTotal);}
      for(const entry of sortedRootObjects){
        appendObjectRow({...entry,hasNext:++topIndex<topTotal},filtered);
      }
      if(hasCamera){
        const inCam=!!scene?.inCameraView?.();
        const isSelected=cameraSelected('main');
        const row=el('div','editor-layer-row editor-scene-extra-row editor-scene-camera-row');
        row.dataset.sceneCamera='main';
        row.setAttribute('data-active-camera','');
        row.toggleAttribute('data-active-object',isSelected);
        row.toggleAttribute('data-camera-viewing',inCam);
        row.append(makeGuideIndent([],++topIndex<topTotal),el('span','outline-disclosure-space'));
        const nameBtn=extraNameButton(row,{kind:'camera',id:'main'},'活动摄像机 · 单击选中调整属性，双击进入相机视图');
        nameBtn.classList.add('editor-layer-name');nameBtn.setAttribute('aria-label','摄像机');
        nameBtn.ondblclick=()=>void project.scene?.activateCamera?.('main',{enterView:true,toggleIfActive:false});
        const icon=el('span','editor-object-icon');icon.innerHTML=workspaceIcons.renderCamera;
        nameBtn.append(icon,el('span','editor-object-label','摄像机'));
        const camBtn=button('',()=>void project.scene?.activateCamera?.('main',{enterView:true,toggleIfActive:true}),inCam?'退出相机视图（小键盘 0）':'活动摄像机 · 单击进入相机视图');
        camBtn.className='editor-visibility editor-camera-view-toggle';camBtn.setAttribute('aria-pressed',String(inCam));camBtn.innerHTML=workspaceIcons.renderCamera;
        const holdoutSpacer=el('span','editor-visibility editor-holdout-visibility');holdoutSpacer.setAttribute('aria-hidden','true');
        row.append(nameBtn,camBtn,holdoutSpacer);list.append(row);
      }
      for(const entry of sortedBookmarks){
        const isActiveCam=activeBookmark?.id===entry.id;
        const inCam=isActiveCam&&!!scene?.inCameraView?.();
        const isSelected=cameraSelected(entry.id);
        const row=el('div','editor-layer-row editor-scene-extra-row editor-scene-camera-row');
        row.dataset.sceneCameraBookmark=entry.id;
        row.toggleAttribute('data-active-camera',isActiveCam);
        row.toggleAttribute('data-active-object',isSelected);
        row.toggleAttribute('data-camera-viewing',inCam);
        row.append(makeGuideIndent([],++topIndex<topTotal),el('span','outline-disclosure-space'));
        const nameBtn=extraNameButton(row,{kind:'camera',id:entry.id},entry.name+(isActiveCam?' · 当前活动摄像机':'')+' · 单击选中，双击切换进入视角');
        nameBtn.classList.add('editor-layer-name');nameBtn.setAttribute('aria-label',entry.name);
        nameBtn.ondblclick=()=>void project.scene?.activateCamera?.(entry.id,{enterView:true,toggleIfActive:false});
        const icon=el('span','editor-object-icon');icon.innerHTML=workspaceIcons.renderCamera;
        nameBtn.append(icon,el('span','editor-object-label',entry.name));
        const camBtn=button('',()=>void project.scene?.activateCamera?.(entry.id,{enterView:true,toggleIfActive:true}),isActiveCam?(inCam?'退出相机视图（小键盘 0）':'当前活动摄像机 · 单击进入视图'):'设为活动摄像机并进入视图 · '+entry.name);
        camBtn.className='editor-visibility editor-camera-view-toggle';camBtn.setAttribute('aria-pressed',String(inCam));camBtn.innerHTML=workspaceIcons.renderCamera;
        const holdoutSpacer=el('span','editor-visibility editor-holdout-visibility');holdoutSpacer.setAttribute('aria-hidden','true');
        row.append(nameBtn,camBtn,holdoutSpacer);list.append(row);
      }
      for(const light of sortedLights){
        const isSelected=lightSelected(light.id);
        const row=el('div','editor-layer-row editor-scene-extra-row editor-scene-light-row');
        row.dataset.sceneLightId=light.id;
        row.toggleAttribute('data-active-object',isSelected);
        row.toggleAttribute('data-light-disabled',!light.enabled);
        row.append(makeGuideIndent([],++topIndex<topTotal),el('span','outline-disclosure-space'));
        const toggleLight=()=>{
          const origin=project.origin(),lighting=project.document?.paint.renderLighting;
          if(!origin||lighting?.preset!=='custom')return;
          const nextLights=lighting.lights.map(l=>l.id===light.id?{...l,enabled:!l.enabled}:l);
          void project.commands([{op:'renderLighting',lighting:{...lighting,lights:nextLights}}],origin).catch(ctx.error);
        };
        const nameBtn=extraNameButton(row,{kind:'light',id:light.id},light.name+' · 单击选中调整灯光属性，右键重命名或删除');
        nameBtn.classList.add('editor-layer-name');nameBtn.setAttribute('aria-label',light.name);
        const icon=el('span','editor-object-icon');icon.innerHTML=workspaceIcons[lightIconFor(light)];
        nameBtn.append(icon,el('span','editor-object-label',light.name));
        const eye=button('',toggleLight,light.enabled?'停用灯光':'启用灯光');
        eye.className='editor-visibility editor-eye-visibility';eye.innerHTML=workspaceIcons[light.enabled?'eye':'hidden'];
        const renderSpacer=el('span','editor-visibility editor-render-visibility');renderSpacer.setAttribute('aria-hidden','true');
        const holdoutSpacer=el('span','editor-visibility editor-holdout-visibility');holdoutSpacer.setAttribute('aria-hidden','true');
        row.append(nameBtn,eye,renderSpacer,holdoutSpacer);list.append(row);
      }
    }
    if(!matches&&!(filtered?collectionMatches:shownCols.length))list.append(el('p','editor-message',project.scene?'没有匹配的物体':'3D 视图载入后显示场景物体'));
    list.scrollTop=scroll;ctx.title.textContent=totalObjects+' 个物体';
    if(rootFocused||focused!==null){
      const nextFocus=focused!==null?rowFor(focused)?.querySelector(focusSelector):null;
      (nextFocus||(sceneRoot?.matches('button')?sceneRoot:list)).focus({preventScroll:true});
    }
  }
  function sync(){
    const scene=project.scene,source=scene?.sceneItems||empty,aliases=project.document?.paint.objectNames,query=search.value.trim();
    loadRenderFlags();
    clear.hidden=!search.value;
    if(sourceItems!==source||names!==aliases){
      sourceItems=source;names=aliases;const next=source.map(item=>({...item,sourceLabel:item.label,label:aliases?.[item.label]||item.label})),serialized=JSON.stringify(next);
      if(serialized!==itemKey){items=next;itemKey=serialized;itemVersion++;}
    }
    // Selection and visibility updates should keep row identity, scroll and keyboard focus.
    const selection=new Set(treeSelection||scene?.selectedIds||empty),active=activeId();
    const customSearch=!!query&&(opts.exactMatch||opts.caseSensitive);
    const needIds=hasTypeOrStateFilter()||customSearch;
    const filterIds=!needIds?null:items.filter(item=>passesFilter(item.id,scene,selection)&&(!customSearch||matchesObjectName(item,query))).map(item=>item.id);
    const colKey=JSON.stringify(project.document?.paint.sceneCollections||null);
    const extraKey=JSON.stringify([project.document?.paint.renderCamera||null,!!scene?.inCameraView?.(),selectedExtra()||null,project.document?.paint.renderBookmarks||[],project.document?.paint.renderLighting?.preset==='custom'?project.document.paint.renderLighting.lights:null]);
    const optsKey=JSON.stringify(opts);
    const structure=JSON.stringify([scene?.projectId,scene?.binding,!!scene,itemVersion,query,rootClosed,[...closed],[...colClosed],filterIds,colKey,extraKey,optsKey]),rebuilt=structure!==structureKey;
    addCollectionBtn.disabled=!project.document||!!scene?.dragging;
    syncFilterControls();
    if(rebuilt){structureKey=structure;rebuildRows(query,filterIds===null?null:new Set(filterIds));}
    const renderKey=JSON.stringify([renderSource,!!renderFlags,renderPending,project.document?.paint.renderVisibility]);
    if(!rebuilt&&lastScene===scene&&lastTree===treeSelection&&lastActive===treeActive&&lastRenderKey===renderKey)return;
    lastRenderKey=renderKey;
    lastScene=scene;lastTree=treeSelection;lastActive=treeActive;
    show.disabled=!scene||scene.dragging||!scene.hasHidden;locate.disabled=!scene||scene.dragging||(active==null&&!activeExtra);
    for(const view of collectionViews){
      const {members,name,eye,renderBtn}=view;
      const {visible,rendered}=collectionSwitches(members,scene?.visibility,renderState);
      if(view.visible!==visible){
        view.visible=visible;
        eye.innerHTML=workspaceIcons[visible||!members.length?'eye':'hidden'];
        eye.title=(visible?'隐藏集合 ':'显示集合 ')+name;
        eye.setAttribute('aria-label',eye.title);
      }
      if(view.rendered!==rendered){
        view.rendered=rendered;
        renderBtn.innerHTML=workspaceIcons[rendered===false?'renderCameraOff':'renderCamera'];
        renderBtn.title=(rendered===null?'渲染显隐集合 ':rendered?'从渲染排除集合 ':'加入渲染集合 ')+name;
        renderBtn.setAttribute('aria-label',renderBtn.title);
      }
      eye.disabled=!members.length||!scene||scene.dragging;
      renderBtn.disabled=eye.disabled||renderPending||rendered===null;
    }
    for(const [id,view] of rowViews){
      const selected=selection.has(id),current=selected&&id===active,visibility=scene.visibility.get(id),visible=visibility==='visible',dragging=!!scene.dragging;
      const rendered=renderState(view.sourceLabel),signature=String(selected)+current+visibility+dragging+rendered+renderPending;
      if(signature===view.signature)continue;view.signature=signature;
      const {row,name,eye,render,label}=view;row.toggleAttribute('data-active-object',current);row.toggleAttribute('data-selected-object',selected);row.toggleAttribute('data-object-hidden',!visible);
      if(current)name.setAttribute('aria-current','true');else name.removeAttribute('aria-current');name.setAttribute('aria-pressed',String(selected));name.disabled=dragging;name.title=label;
      if(view.visibility!==visibility){view.visibility=visibility;eye.innerHTML=workspaceIcons[visible?'eye':'hidden'];eye.setAttribute('aria-label',(visible?'隐藏 ':'显示 ')+label);eye.title=(visibility==='inherited'?'父级已隐藏 · ':visibility==='outside'?'局部视图外 · ':visible?'隐藏 ':'显示 ')+label;}
      eye.disabled=dragging||visibility==='inherited'||visibility==='outside';
      if(view.rendered!==rendered){
        view.rendered=rendered;row.toggleAttribute('data-render-excluded',rendered===false);
        render.innerHTML=workspaceIcons[rendered===false?'renderCameraOff':'renderCamera'];
        render.setAttribute('aria-label',(rendered===true?'从渲染排除 ':rendered===false?'加入渲染 ':'渲染显隐 ')+label);
        render.setAttribute('aria-pressed',String(rendered===true));
        render.title=render.getAttribute('aria-label');
      }
      render.disabled=dragging||renderPending||rendered===null;
    }
    status.textContent=scene?(filtering()?matches+' / '+totalObjects:totalObjects)+' 个物体'+(collectionMatches?' · '+collectionMatches+' 个集合':'')+' · '+(selection.size+Number(!!activeExtra))+' 已选':'等待3D 视图';
  }
  search.oninput=changed;
  search.onkeydown=event=>{if(event.key==='Escape'&&search.value){event.preventDefault();event.stopPropagation();clearSearch();}};
  const unsub=project.subscribe(event=>{
    const scene=project.scene;
    const sceneChanged=event.kind==='scene'&&(scene?.owner!==lastScene?.owner||scene?.binding!==lastScene?.binding||scene?.selectionKey!==lastScene?.selectionKey);
    if(sceneChanged||(event.kind==='sceneElement'&&project.sceneElement&&opts.syncSelection)){
      treeSelection=null;treeActive=null;
    }else if(event.kind==='scene'&&scene&&!scene.dragging&&opts.syncSelection&&outlineSelectionReady(treeSelection,lastScene?.visibility,scene.visibility)){
      const ids=treeSelection,id=treeActive;
      treeSelection=null;treeActive=null;
      scene.selectMany(ids,id);
      return;
    }
    sync();
  });
  sync();headerControls(ctx,toolbar);
  return {sync,getState:()=>({query:search.value,objectFilter:opts.objectFilter,outlineOptions:{...opts},scroll:list.scrollTop,rootCollapsed:rootClosed,collapsed:[...closed],collapsedCollections:[...colClosed]}),dispose(){renderDisposed=true;unsub();contextMenu.dispose();}};
}
function createConsoleEditor(ctx){
  const {host,project,state}=ctx,toolbar=el('div','editor-toolbar'),input=el('textarea','editor-console-input'),log=el('div','editor-console-log');host.classList.add('editor-console');input.setAttribute('aria-label','工程命令 JSON');input.spellcheck=false;input.value=state.text||JSON.stringify([{op:'base',patch:{color:'#637e89',metallic:.15,roughness:.62}}],null,2);
  // Layouts persisted by other builds may contain a plain log string.
  const history=typeof state.records==='string'?state.records.split('\n'):state.records;
  let records=Array.isArray(history)?history.filter(row=>typeof row==='string').slice(-40):[],pending=false;
  function record(text){records.push(new Date().toLocaleTimeString()+' '+text);records=records.slice(-40);log.textContent=records.join('\n');ctx.onChange();}
  const run=button('执行命令',async()=>{if(pending)return;const origin=project.origin();try{const ops=JSON.parse(input.value);if(!Array.isArray(ops))throw Error('请输入制作命令数组');pending=true;run.disabled=true;const doc=await project.commands(ops,origin);record(`已保存 ${ops.length} 条命令 · r${doc?.revision??project.document.revision}`);}catch(error){record('失败：'+error.message);}finally{pending=false;run.disabled=false;}});
  toolbar.append(button('读取工程',()=>record(JSON.stringify({id:project.document?.id,revision:project.document?.revision,layers:project.document?.paint.layers.length,materials:Object.keys(project.document?.paint.materials||{}),brushes:Object.keys(project.document?.paint.brushes||{})},null,2))),run,button('撤销',()=>project.travel('undo').catch(error=>record(error.message))),button('清空日志',()=>{records=[];log.textContent='';ctx.onChange();}));
  const hint=el('p','editor-message','本机工程命令与 MCP 共用修订和撤销。输入制作命令数组后执行。');host.append(toolbar,hint,input,log);input.oninput=ctx.onChange;log.textContent=records.join('\n');
  function sync(){ctx.title.textContent=project.document?'r'+project.document.revision+'　本机命令':'未打开工程';}
  const unsub=project.subscribe(sync);sync();headerControls(ctx,toolbar);return {sync,isEditing:()=>pending,getState:()=>({text:input.value,records}),dispose:unsub};
}
