import {createSurfaceDraftPreview} from './surface-draft-preview.mjs';
import {artworkLink} from './chromove-artwork.mjs';
import {updateTextureUsage} from './texture-resources.mjs';
import {textureLayout} from './texture-layout.mjs';
import {reduceMaterial} from './uv-selection-geometry.mjs';
import {setupWorkbenchStatus} from './workbench-status.mjs';
import {leaseHeader,leaseLibraryHeader,chromeButton} from './area-chrome.mjs';
import {compositionKey} from './text-input.mjs';
import {decalShortcut} from './chromove-decal-adjustment.mjs';
import {enhanceSelectMenu} from './paint-select.mjs';
import {createPaintColors,maskGray} from './paint-colors.mjs';
import {createProjectState} from './project-state.mjs';
import {createEditorRegistry} from './editor-registry.mjs';
import {createAreaWorkspace} from './area-workspace.mjs';
import {registerAreaEditors} from './area-editors.mjs';
import {materialImageSources} from './image-documents.mjs';
import {createLiveView} from './paint-live-view.mjs';
import {createUVSelection} from './paint-uv-selection.mjs';
import {createMaterialStrokeSave} from './material-stroke-save.mjs';
import {addImageAsset as addImageAssetToDocument,imageSelectionOrigin} from './image-document-editors.mjs';
import {imageCombineLabels} from './image-layer-combine.mjs';
const $=id=>document.getElementById(id);
import {markTransform} from './chromove-assistant-frame.mjs';
import {installStudio} from './chromove-studio.mjs';

export function setupPaintAreas(hooks){
  const workspace=$('workspace'),parking=document.createElement('div');parking.id='editor-parking';parking.setAttribute('aria-hidden','true');
  const panels=Object.fromEntries([...workspace.querySelectorAll('[data-panel]')].map(p=>[p.dataset.panel,p]));
  const rail=workspace.querySelector('.tool-rail'),viewTools=workspace.querySelector('.view-tools'),surfaceTools=$('surface-tools'),status=workspace.querySelector('.view-status');
  const uv=$('uv-view');
  for(const id of ['drawing-layer-settings','drawing-layer-actions','uv-add-image'])$(id).removeAttribute('data-drawing-only');
  const layerActions=$('drawing-layer-actions');
  const channelControl=$('layer-channel').closest('.custom-select')||$('layer-channel');
  layerActions.prepend(channelControl);
  for(const id of ['paint-layer','fill','marking','add-folder'])layerActions.append($(id));
  chromeButton($('add-folder'),'folder','新建图层组');
  $('add-folder').title='新建图层组 · Ctrl+G';
  $('apply-asset').textContent='应用到涂装图层';
  for(const child of [...workspace.children])parking.append(child);workspace.append(parking);
  let applying=false,lastProject=null,preferredViewport=null,preferredCanvas=null,preferredLayers=null;
  let materialVisible=false,materialDetail=false,visibleEditors=[],inspection=null,inspectionFrame=null,inspectionStatus=null;
  let adjustmentPreview=null;
  let materialStrokes,sourcePaint,mainSources,mainDraft=false;
  const write=async(action,errorOutput,options)=>{
    let value,failure;const ok=await hooks.run(async()=>{try{value=await action();return value;}catch(error){failure=error;throw error;}},errorOutput,options);
    if(ok!==true)throw failure||Error('操作未完成，请结束当前编辑后重试');return value;
  };
  const project=createProjectState({
    focusMaterial:(...args)=>hooks.focusMaterial?.(...args),
    pendingImageStrokes:()=>{
      const pending=areas.editors().map(editor=>editor.pendingStrokeWrite?.()).filter(Boolean);
      if(pending.length)return {ids:pending.flatMap(write=>write.ids),
        saved:Promise.all(pending.map(write=>write.saved)).then(results=>results.every(Boolean))};
    },
    write:(operations,origin,assertScope)=>{
      const operation=operations.length===1?operations[0]:null;
      const isBake=operation?.op==='image'&&Object.hasOwn(imageCombineLabels,operation.action);
      const isBgStroke=!!origin.strokeRequestId&&operations.every(op=>op.op==='image');
      return write(()=>{
        assertScope();
        const endpoint='/api/projects/'+origin.id+'/paint/';
        if(isBake){
          const {documentId,action,layerIds,newLayerId}=operation;
          return hooks.api(endpoint+'image-layer-bake',{revision:origin.revision,documentId,action,layerIds,newLayerId});
        }
        return hooks.api(endpoint+'commands',{revision:origin.revision,operations,
          ...(origin.strokeRequestId?{strokeRequestId:origin.strokeRequestId}:{})});
      },origin.strokeRequestId?false:undefined,{backgroundStroke:isBgStroke,lightweight:!isBake&&!isBgStroke,
        imageLayout:operation?.op==='image'&&operation.action==='layoutLayers'});
    },
    beforeTravel:async()=>{
      await Promise.all(areas.editors().map(editor=>editor.finishWeld?.()));
      await Promise.all(areas.editors().map(editor=>editor.flushUdim?.()));
      if(materialStrokes.editing)throw Error('请先完成当前材质笔触');
      if(materialStrokes.size&&!await materialStrokes.flush())throw Error('请先保存或放弃待保存的材质笔触');
    },
    travel:async(direction,origin)=>{
      const until=Date.now()+30000;
      while(hooks.busy()&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,25));
      const doc=hooks.read();
      if(doc?.id!==origin?.id)throw Error('工程已切换，撤销未执行');
      return hooks.travelWithLayerSelection(()=>write(()=>hooks.api('/api/projects/'+doc.id+'/paint/'+direction,{revision:doc.revision})));
    },
    draft:op=>{
      surfaceDraftPreview.edit(op);
      const edit=Array.isArray(op)?op[0]:op,doc=project.document;
      if(!doc)return;
      if(sourcePaint!==doc.paint){
        sourcePaint=doc.paint;mainSources=materialImageSources(sourcePaint.imageDocuments,sourcePaint.layers);
      }
      const projected=edit?.op==='update'&&edit.id?.startsWith('surface-')&&edit.patch?.projector;
      const slotDraft=['image','textureSet'].includes(edit?.op)||projected?op:null;
      for(const editor of visibleEditors){
        if(editor.kind==='viewport'&&editor.isReady())editor.viewport.previewSlotEdit(slotDraft);
        if(editor.kind==='uv')editor.previewSlotEdit?.(slotDraft);
      }
      if(edit?.op==='textureSet'||edit?.op==='image'&&!Object.hasOwn(mainSources,edit.documentId)){
        if(!mainDraft)return;
        op=null;
      }
      if(!op&&!mainDraft)return;
      mainDraft=!!op;activePreview().update(op);hooks.draft(op);
    },
    selectLayer:id=>{if(applying)return;applying=true;try{hooks.selectLayer(id);}finally{applying=false;}},
    selectResource:t=>{if(applying)return;applying=true;try{if(t?.library==='materials'||t?.library==='brushes')hooks.selectResource(t);}finally{applying=false;}}
  });
  project.subscribe(event=>{if(['editorDomain','imageSelection'].includes(event.kind))hooks.contextChanged?.();});
  let renderEdit=null;
  function linkedArtwork(doc){
    if(!visibleEditors.some(e=>e.kind==='viewport'&&e.artworkPreview)||!doc)return;
    const documentId=project.imageContext?.documentId;
    if(!documentId||!Object.hasOwn(doc.paint.imageDocuments??{},documentId))return;
    const target=artworkLink(doc.id,documentId)?.target;
    const layer=target&&doc.paint.layers.find(l=>l.id===target.id);
    if((layer?.projector||layer?.space==='uv')&&!layer.text&&layer.image===target.image)return {documentId,id:target.id,image:target.image};
  }
  function sizedFrame(frame,owner){
    updateTextureUsage(owner,frame?.pixels?{sources:[frame.pixels],textures:[]}:null);
    const doc=project.document;
    if(!doc||frame?.request.size!==4096)return frame;
    const size=textureLayout(doc,doc.source.material).size;
    if(size>=4096)return frame;
    return {...frame,pixels:reduceMaterial(frame.pixels,4096,size),request:{...frame.request,size}};
  }
  function previewContext(target=null){
    const doc=project.document;if(!doc)return null;
    const prefs=hooks.preferences(),inspectMask=target?.kind==='mask'?target.id:undefined,isolatedLayer=target?.kind==='layer'?target.id:undefined;
    const artwork=!target?linkedArtwork(doc):undefined;
    const key=[doc.id,doc.revision,doc.source.material,inspectMask,isolatedLayer];
    if(artwork)key.push(artwork);
    return {id:doc.id,revision:doc.revision,textureSet:doc.textureSetName,tileBase:doc.pendingTextureSet||undefined,textureLimit:textureLayout(doc,doc.source.material).size,sizedMaterial:textureLayout(doc,doc.source.material).size===512,inspectMask,isolatedLayer,artwork,modeling:!!doc.modeling?.steps?.length,
      projectedDecals:!inspectMask&&doc.paint.layers.some(layer=>layer.projector),
      // Keep cut edges registered to the same atlas used by the game's final bake.
      exactProjection:!target&&doc.paint.layers.some(l=>l.visible!==false&&l.projector&&
        (l.maskEnabled||l.mask||l.maskStrokes?.length||l.maskEffects?.length||l.projector.guards?.length||l.projector.bend?.some(Boolean))),
      nativeMaterial:true,interactive:!target,detail:!target&&textureLayout(doc,doc.source.material).size>512,detailDelay:680,key:JSON.stringify(key),
      reuseKey:!artwork&&renderEdit?.id===doc.id&&renderEdit.to===doc.revision?JSON.stringify([doc.id,renderEdit.from,doc.source.material,inspectMask,isolatedLayer]):undefined};
  }
  const offscreen=()=>({viewport:{showLivePaint(){}},canvas:document.createElement('canvas'),guide:document.createElement('canvas'),renderCanvas:false});
  const sharedPreview=createLiveView({...offscreen(),context:previewContext,
    onFrame:frame=>project.publishFrame(sizedFrame(frame,sharedPreview)),onStatus:(text,error,detail)=>{if(detail?.phase==='hidden')updateTextureUsage(sharedPreview,null);if(detail&&workspace.dataset.previewResolution!==String(detail.size||0))workspace.dataset.previewResolution=String(detail.size||0);project.publishPreviewStatus({...detail,error:!!error,message:detail?.message||text});}
  });
  project.subscribe(event=>{
    if(event.kind==='imageSelection'&&materialVisible&&!inspection)sharedPreview.refresh();
  });
  const inspectionPreview=createLiveView({...offscreen(),context:()=>inspection&&previewContext(inspection),
    onFrame(frame){inspectionFrame=sizedFrame(frame,inspectionPreview);project.notifyView('materialInspection');},
    onStatus(text,error,detail){
      if(detail?.phase==='hidden')updateTextureUsage(inspectionPreview,null);
      if(!inspection||!detail||detail.phase==='hidden')return;
      inspectionStatus={...detail,error:!!error,message:detail.message||text};
      project.notifyView('materialInspection');
    }
  });
  let temporary;
  const composite=()=>{
    const frame=project.frame;
    if(!temporary||!frame||inspection||frame.request.id!==temporary.id||
       frame.request.revision!==temporary.revision||frame.request.textureSet!==temporary.textureSet)return frame;
    return temporary.render(frame);
  };
  const activePreview=()=>inspection?inspectionPreview:sharedPreview;
  materialStrokes=createMaterialStrokeSave({workspace,project,readLatest:hooks.readStrokeProject,
    onSettled:hooks.strokeSaveSettled,onChange:()=>{hooks.saveStateChanged();project.notifyView('materialStrokeSave');},onError:error=>hooks.error(error.message),
    updatePreview:operation=>project.draft(operation)});
  let releaseTimer;
  function syncPreviews(detailChanged=false){
    const next=hooks.materialInspection();
    const changed=next?.kind!==inspection?.kind||next?.id!==inspection?.id||next?.projectId!==inspection?.projectId;
    if(changed){
      inspection=next;inspectionFrame=null;inspectionStatus=null;inspectionPreview.clear();
    }
    if(materialVisible&&!inspection){clearTimeout(releaseTimer);releaseTimer=null;}
    else if(!releaseTimer&&sharedPreview.getFrame()){
      releaseTimer=setTimeout(()=>{
        releaseTimer=null;
        if(materialVisible&&!inspection||materialStrokes.size)return;
        sharedPreview.clear();project.releasePreview();
      },3000);
    }
    sharedPreview.setVisible(materialVisible&&!inspection);
    inspectionPreview.setVisible(materialVisible&&!!inspection);
    if(changed)materialStrokes.syncPreview();
    if(changed)project.notifyView('materialInspection');
    if(detailChanged&&!inspection)sharedPreview.preferencesChanged();
    activePreview().refresh();
  }
  function updateMaterialDemand(){
    materialVisible=visibleEditors.some(editor=>editor.kind==='viewport'||editor.kind==='uv'&&editor.wantsMainMaterial?.()!==false);
    const detail=visibleEditors.some(editor=>editor.kind==='uv'&&editor.wantsMainMaterial?.()!==false||editor.kind==='viewport'&&editor.wantsLiveDetail?.()!==false);
    const changed=detail!==materialDetail;materialDetail=detail;syncPreviews(changed);
  }
  let savedColors;try{savedColors=JSON.parse(localStorage.getItem('arachne-image-colors-v1'));}catch{}
  const imagePalette=createPaintColors(savedColors);
  function changeImageColors(change){change();try{localStorage.setItem('arachne-image-colors-v1',JSON.stringify(imagePalette.snapshot()));}catch{}project.notifyView('imageColors');}
  const imageColors={foreground:()=>imagePalette.pair('paint').foreground,maskInk:()=>maskGray(imagePalette.pair('mask').foreground),colorPair:target=>imagePalette.pair(target),
    setForeground:value=>changeImageColors(()=>imagePalette.set('paint','foreground',value)),setColor:(target,slot,value)=>changeImageColors(()=>imagePalette.set(target,slot,value)),
    colorKey:(key,target)=>changeImageColors(()=>key==='x'?imagePalette.swap(target):imagePalette.reset(target))};
  const registry=createEditorRegistry({decorate:ctx=>{ctx.root.querySelectorAll('select').forEach(select=>{enhanceSelectMenu(select);const wrapper=select.parentElement;
    if(select.hidden&&wrapper?.classList.contains('custom-select'))wrapper.hidden=true;});for(const input of ctx.root.querySelectorAll('input[type=number]')){input.dataset.scrubNumber='';input.dataset.scrubSpeed??=input.max==='1'?'.01':'1';}}});
  const surfaceDraftPreview=createSurfaceDraftPreview(project);
  const bridge={surfaceDraftPreview,surfaceImageEditor:imageEditor,imageColors,materialStrokes,readStrokeProject:hooks.readStrokeProject,strokeSaveSettled:hooks.strokeSaveSettled,
    pickedSurface:()=>preferredViewport?.pickedSurface()||null,
    beginSourcePreview:name=>{
      const previews=visibleEditors.filter(editor=>editor.kind==='viewport'&&editor.isReady())
        .map(editor=>editor.viewport.beginSourcePreview(name));
      return patch=>{for(const preview of previews)preview(patch);};
    },
    selectShaderSurface:(picked,name)=>{
      if(preferredViewport?.inspectModelSurface(name,picked.sourceLabel,picked.objectId))project.notifyView('surfacePick');
    },
    inspectSource:target=>{
      const view=preferredViewport&&visibleEditors.includes(preferredViewport)&&preferredViewport.isReady()?preferredViewport:
        visibleEditors.find(editor=>editor.kind==='viewport'&&editor.isReady());
      return view?.viewport.sourceMaterial(target)||null;
    },
    saveStateChanged:hooks.saveStateChanged,legacyCameraProject:hooks.legacyCameraProject,renderSettings:hooks.renderSettings,renderResults:hooks.renderResults,
    openMaterial(layerId){
      if(layerId==null){switchWorkspace('material');return;}
      if(areas.switchWorkspace('material'))project.selectLayer(layerId);
    },
    renderProperties:hooks.renderProperties,propertyKey:hooks.propertyKey,propertyTarget:hooks.propertyTarget,parking,busy:hooks.busy,foreground:hooks.foreground,setForeground:hooks.setForeground,maskInk:hooks.maskInk,setMaskInk:hooks.setMaskInk,colorKey:hooks.colorKey,colorPair:hooks.colorPair,setColor:hooks.setColor,preferences:hooks.preferences,viewAsset:hooks.viewAsset,
    importPersonal:async(item,libraryRevision,placement,textureSet)=>{const origin=project.origin();if(!origin)throw Error('请先打开工程');const result=await write(()=>hooks.api('/api/projects/'+origin.id+'/paint/library-import',{revision:origin.revision,libraryRevision,id:item.id,ids:item.ids,placement,textureSet,maskTarget:item.kind==='smartMasks'&&hooks.layerSelection().length===1?hooks.layerId():undefined}));if(project.document?.id!==origin.id)throw Error('资源已导入原工程，请打开原工程查看');project.publish(result.document);return result;},
    openImagePath:()=>imageEditor()?.editPath(),
    revealImage:hooks.revealImage,replaceMaster:hooks.replaceMaster,
    async stashPath(id,materialId){
      if(bridge.busy()||visibleEditors.some(e=>e.isEditing?.()))throw Error('请先确认当前编辑');
      const asset=await hooks.stashPath(id,materialId);
      if(asset&&project.layerId===materialId)hooks.revealImage(asset);
    },
    async editSurfacePath(areaId,materialId){
      if(bridge.busy()||visibleEditors.some(e=>e.isEditing?.()))throw Error('请先确认当前编辑');
      const origin=project.document.id;
      const uv=()=>visibleEditors.find(e=>e.kind==='uv');
      if(!uv())areas.toggleCompanion(areaId,'uv');
      await new Promise(resolve=>requestAnimationFrame(resolve));
      if(project.document?.id!==origin||project.layerId!==materialId)return;
      if(!uv()?.editSurfacePath?.())throw Error('请先结束选区，再编辑当前贴图组的路径');
    },
    refineSurfacePath(documentId,layerId){
      if(!areas.switchWorkspace('drawing')){hooks.error('请先确认当前编辑');return;}
      areas.openEditor('image');
      project.selectImage({documentId,layerId,target:'pixels'},null,{force:true,reveal:true});
      project.setEditorDomain('image');
      imageEditor()?.editPath();
    },
    assistantVisible:hooks.assistantVisible,regionAssistant:hooks.regionAssistant,regionAI:hooks.regionAI,
    surfaceSelection:()=>visibleEditors.find(e=>e.kind==='uv'&&e.regionShape?.())?.regionShape(),
    createSelection:createUVSelection,openImageText:hooks.openImageText,
    async saveImageText(origin,layer,placement,text){
      const result=await write(()=>hooks.api('/api/projects/'+origin.id+'/paint/text',{
        revision:origin.revision,documentId:origin.documentId,layerId:layer?.id,placement,text
      }));
      project.publish(result.document);
      return result;
    },
    imageSelection(origin){
      const editors=areas.editors();
      const editor=preferredCanvas?.kind==='image'&&editors.includes(preferredCanvas)?preferredCanvas:editors.find(item=>item.kind==='image');
      return editor?.getSelection?.(origin)||null;
    },
    sampleLayerSelection(origin,layerId,source,operation){
      const editors=areas.editors();
      const editor=preferredCanvas?.kind==='image'&&editors.includes(preferredCanvas)?preferredCanvas:editors.find(item=>item.kind==='image');
      if(!editor)throw Error('请先打开图像编辑器');
      return editor.sampleLayerSelection(origin,layerId,source,operation);
    },
    pickAdjustmentColor(origin,apply){
      if(!imageEditor()?.pickAdjustmentColor(origin,apply))
        throw Error('请打开同一贴图的图像编辑器，并结束当前操作');
    },
    imageAdjustment(owner,origin,operation){
      if(operation){
        if(project.document?.id!==origin.id||project.document.revision!==origin.revision)return;
        adjustmentPreview={owner,origin};
      }else{
        if(adjustmentPreview?.owner!==owner)return;
        origin=adjustmentPreview.origin;
        adjustmentPreview=null;
      }
      for(const editor of areas.editors())editor.previewAdjustment?.(origin,operation);
      project.draft(operation);
    },
    layerSelection:hooks.layerSelection,selectMaterialLayer:hooks.selectMaterialLayer,selectMaterialLayers:hooks.selectMaterialLayers,openMaterialLayerMenu:hooks.openMaterialLayerMenu,materialLayerCommands:hooks.materialLayerCommands,bindMaterialLayerDrag:hooks.bindMaterialLayerDrag,bindMaterialStackEnd:hooks.bindMaterialStackEnd,cameraChanged:hooks.cameraChanged,viewportDisplayChanged:updateMaterialDemand,
    selectSurfaceTarget:hooks.selectSurfaceTarget,
    selectedAsset:hooks.selectedAsset,importModelImages:hooks.importModelImages,
    placeUVImage:hooks.placeUVImage,canvasImageState:hooks.canvasImageState,
    selectAsset:hooks.selectAsset,editTextLayer:hooks.editTextLayer,editProjectedArt:hooks.editProjectedArt,manageInstances:hooks.manageInstances,finishArtwork:hooks.finishArtwork,syncModelAssets:hooks.syncModelAssets,
    openSurfaceDesignImage:hooks.openSurfaceDesignImage,applySurfaceDesign:hooks.applySurfaceDesign,
    applySurfaceSelectionMask:hooks.applySurfaceSelectionMask,confirmSurfaceAgentLayer:hooks.confirmSurfaceAgentLayer,
    saveSurfaceComparison:hooks.saveSurfaceComparison,
    async commitSurfaceReferenceLayer(origin,body){
      let receipt;
      await write(async()=>{
        if(project.document?.id!==origin.id||project.document.revision!==origin.revision)
          throw Object.assign(Error('工程已变化，请重新打开设计稿再回读'),{status:409});
        const response=await fetch('/api/projects/'+encodeURIComponent(origin.id)+'/surface-design/reference-restore',{
          method:'POST',headers:{'Content-Type':'application/json','X-Chromove-Reference':'confirm-layer'},
          body:JSON.stringify(body),signal:AbortSignal.timeout(75000),
        });
        receipt=await response.json();
        if(!response.ok)throw Object.assign(Error(receipt.error||'新增回读图层失败'),{status:response.status});
        return receipt.document;
      });
      return receipt;
    },
    surfaceVisibilityPose(draft){
      const view=areas.editors().find(e=>e.kind==='viewport')?.viewport?.surfaceDesign;
      if(!view)throw Error('请先打开双视图并显示原模型');
      const frozen=view.frozenSnapshot({revision:project.document?.revision,selection:null});
      if(frozen.modelSha256!==draft.modelSha256)throw Error('当前视口不是稿件登记的原模型');
      return view.regionOptions();
    },
    locateSurfaceVisibilityFace(id){
      const view=areas.editors().find(e=>e.kind==='viewport')?.viewport?.surfaceDesign;
      if(view)view.locateRegion([{id}]);
    },
    async reopenSurfaceDesign(id){
      if(!areas.switchWorkspace('material'))throw Error('请先完成当前画布编辑');
      let view=areas.editors().find(e=>e.kind==='viewport');
      if(!view){areas.designView('both');view=areas.editors().find(e=>e.kind==='viewport');}
      if(!view||!await view.reopenSurfaceDesign?.(id))throw Error('请在贴图制作工作区打开设计稿');
    },
    saveElementImage:hooks.saveElementImage,placeElement:hooks.placeElement,importShelfImage:hooks.importShelfImage,assetTitle:hooks.assetTitle,
    armModelAsset:(id,twoPoint)=>targetViewport()?.armAsset(id,twoPoint)??false,
    toggleUV:id=>areas.toggleCompanion(id,'uv'),
    toggleModel:id=>areas.toggleCompanion(id,'viewport'),
    artworkTarget(){
      const doc=project.document,link=linkedArtwork(doc);
      return link&&doc.paint.layers.find(l=>l.id===link.id);
    },
    linkedTool(next){
      for(const e of visibleEditors)if(e.kind==='uv')e.followTool?.(next);
    },
    linkedHit(hit,pin=false){
      for(const e of visibleEditors)if(e.kind==='uv')e.locateSurface?.(hit,pin);
    },
    decalPane:()=>visibleEditors.find(e=>e.kind==='uv'&&e.decalPane?.())?.decalPane(),
    refreshDecal:()=>visibleEditors.find(e=>e.kind==='viewport'&&!e.artworkPreview)?.refreshDecal?.(),
    grabUV:(event,u,v)=>visibleEditors.find(e=>e.kind==='viewport'&&!e.artworkPreview)?.grabUV?.(event,u,v),
    dropUV:(event,u,v)=>visibleEditors.find(e=>e.kind==='viewport'&&!e.artworkPreview)?.dropUV?.(event,u,v),
    uvDecalKey(event){
      const model=visibleEditors.find(e=>e.kind==='viewport'&&!e.artworkPreview);
      const picked=project.document?.paint.layers.find(layer=>layer.id===project.layerId);
      if(!model||(!picked?.projector&&picked?.kind!=='group'))return false;
      const key=event.key.toLowerCase(),mod=event.ctrlKey||event.metaKey;
      if(!event.repeat&&!event.shiftKey&&!event.altKey&&(mod&&key==='j'||!mod&&key==='delete'&&model.allowsDecalDelete?.()))
        return hooks.modelLayerShortcut(key,model.isEditing?.());
      return model.uvDecalKey?.(event);
    },
    traceUV(u,v,select=false){
      const view=visibleEditors.includes(preferredViewport)?preferredViewport:visibleEditors.find(e=>e.kind==='viewport');
      return view?.locateUV?.(u,v,select);
    },
    uvTransformActive:()=>visibleEditors.some(e=>e.kind==='uv'&&e.transformActive?.()),
    surfacePenModel(){
      const model=visibleEditors.find(e=>e.kind==='viewport'&&!e.artworkPreview);
      return model&&{host:model.surfacePenHost,viewport:model.viewport};
    },
    surfaceAtUV(u,v){
      const view=materialViewport();
      if(!view?.isReady())return null;
      const hits=view.viewport.traceUV(u,v,true);
      return hits[0]??null;
    },
    async pairedBrush(tool){
      if(bridge.busy()||visibleEditors.some(e=>e.isEditing?.()))return false;
      const view=visibleEditors.find(e=>e.kind==='viewport');
      if(tool==='view'){view?.setPaintMode('view');bridge.linkedTool('view');return true;}
      const current=project.document?.paint.layers.find(l=>l.id===project.layerId);
      if(tool==='mask'){
        if(!current||!await bridge.selectSurfaceTarget(current.id,'mask',{openViewport:false}))return false;
        bridge.linkedTool('mask');return true;
      }
      if(tool==='new'||!current||current.kind!=='paint'){
        if(!bridge.canAddMaterialLayer())throw Error('请先选择未锁定的图层组');
        const before=new Set(project.document.paint.layers.map(l=>l.id));
        const result=await project.commands([bridge.materialLayerOperation('paint')],project.origin());
        const layer=result.paint.layers.find(l=>!before.has(l.id)&&l.kind==='paint');
        if(!layer||project.document?.id!==result.id)return false;
        project.selectLayer(layer.id);
      }
      if(!await bridge.selectSurfaceTarget(project.layerId,'paint'))return false;
      view?.setPaintMode('paint');bridge.linkedTool('paint');return true;
    },
    newArtwork(){
      if(!areas.switchWorkspace('drawing')){hooks.error('请先确认当前操作');return;}
      areas.openEditor('image');
      project.setEditorDomain('image');
      imageEditor()?.newArtwork?.();
    },
    openAssetLibrary(){
      areas.openEditor('library',{reuse:'shader'});
      hooks.showAssetLibrary();
    },
    openModelLayers(){
      areas.openEditor('layers',{placement:'sidebar'});
      const layer=project.document?.paint.layers.find(item=>item.id===project.layerId);
      if(layer)revealPlacedLayer(layer);
    },
    revealPlacedLayer,
    materialPreview:()=>({inspection,frame:inspectionFrame||composite(),status:inspection?inspectionStatus:project.previewStatus}),
    clearMaterialInspection:hooks.clearMaterialInspection,toggleMaterialIsolation:hooks.toggleMaterialIsolation,
    clearLayerIsolation:hooks.clearLayerIsolation,
    retryPreview:async()=>{const doc=project.document;if(doc.modeling?.steps?.length)await write(()=>hooks.api('/api/projects/'+doc.id+'/paint/model-prepare',{revision:doc.revision}));activePreview().retryDetail();},
    applyLibraryFill:hooks.applyLibraryFill,fillDestination:hooks.fillDestination,prepareSmartApply:hooks.prepareSmartApply,materialLayerOperation:hooks.materialLayerOperation,canAddMaterialLayer:hooks.canAddMaterialLayer,
    openMarking:hooks.openMarking,
    placeSourceMark:(origin,name,image,projector)=>write(()=>hooks.api('/api/projects/'+origin.id+'/paint/source-mark',{revision:origin.revision,name,image,projector})),
    refineProjection:()=>activePreview().refineProjection(),
    validateSurface:async(hit,origin)=>{const material=project.document.source.material;const r=await fetch('/api/projects/'+origin.id+'/paint/live',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:origin.revision,textureSet:hit.sourceMaterial||project.document.textureSetName,pickUv:[hit.u,hit.v]})});if(!r.ok)throw Error('工程表面已变化，请重新放置贴花');const [code]=new Uint8Array(await r.arrayBuffer());if(code!==0&&code!==2)throw Error('此落点属于保护区或不可写区域');if(material!==project.document?.source.material)throw Error('材质已切换，请重新放置贴花');},
    saveModel:(modeling,origin)=>write(()=>hooks.api('/api/projects/'+origin.id+'/paint/model',{revision:origin.revision,modeling})),
    editMesh:(origin,body,committed)=>{
      const action=async()=>{
        const result=await hooks.api('/api/projects/'+origin.id+'/paint/mesh-edit',{...body,previewEncoding:body.preview?'binary32':undefined,revision:origin.revision});
        if(result.meshSelection)committed?.(result);
        return result;
      };
      return body.preview||body.history?action():write(action);
    },
    importNode:async(file,nodeId,origin)=>{
      await write(()=>hooks.api('/api/projects/'+origin.id+'/paint/assets',{revision:origin.revision,nodeId,...(origin.target?{materialId:origin.target.id}:{}),textureSet:origin.textureSet,name:file.name,data:file}));return true;
    },
    uploadWide:async(blob,name,origin)=>{
      let uploaded;
      await write(async()=>{uploaded=await hooks.api('/api/projects/'+origin.id+'/paint/assets',{revision:origin.revision,name,data:blob});return uploaded.document;});
      return uploaded;
    },
    importAsset:file=>write(()=>hooks.importAsset(file,file.name)),
    async importBrushImage(file,origin){
      const result=await write(()=>hooks.api('/api/projects/'+origin.id+'/paint/assets',{revision:origin.revision,name:file.name,data:file}));
      if(project.document?.id===origin.id)project.publish(result.document);
      return result.asset;
    },
    importProjectMaps:hooks.importProjectMaps,
    openDocumentAsset:async(file,origin,inputFormat,{openWorkingSpace,sourceSpace,profile})=>{
      const [data,sourceProfile]=await Promise.all([hooks.pngData(file),profile?hooks.pngData(profile):undefined]);
      return write(()=>{
        if(project.document?.id!==origin.id||project.document.revision!==origin.revision)throw Error('工程已变化，请重新打开图片');
        return hooks.api('/api/projects/'+origin.id+'/paint/assets',{revision:origin.revision,name:file.name,data,inputFormat,openWorkingSpace,sourceSpace,sourceProfile});
      });
    },
    importDocumentAsset:async(file,origin,layerId,position,inputFormat,pixelSize)=>{
      const data=inputFormat?await hooks.pngData(file):file;
      const check=()=>{
        if(project.document?.id!==origin.id)throw Error('工程已切换，未导入图片');
        if(project.document.revision!==origin.revision)throw Error('工程修订已变化，请重新导入图片');
      };
      check();return write(()=>{check();return hooks.api('/api/projects/'+origin.id+'/paint/assets',{revision:origin.revision,name:file.name||'粘贴图像',data,...(inputFormat?{inputFormat,pixelSize}:{}),imageLayer:{documentId:origin.documentId,layerId,...position}});});
    },
    legacy:{
      image:ctx=>{
        const top=document.createElement('div');top.className='legacy-editor-tools';top.dataset.legacyImage='';parking.append(top);top.append(viewTools,surfaceTools);
        const restore=leaseHeader(ctx,viewTools);ctx.host.dataset.legacyCanvas='';const nodes=[top,rail,uv,status];uv.hidden=false;
        let restoredProject=null;return {nodes,kind:'image',activate:()=>{hooks.activateImage();uv.hidden=false;},sync(){uv.hidden=false;if(uv.isConnected&&hooks.read()?.id&&restoredProject!==hooks.read().id){if(hooks.activateImage()){restoredProject=hooks.read().id;hooks.restoreImageState(ctx.state);}}},
          isEditing:hooks.imageEditing,getState:hooks.getImageState,
          dispose(){restore();hooks.releaseImage();for(const node of [viewTools,surfaceTools])parking.append(node);top.remove();},
          restored:false,
          setVisible(visible){uv.hidden=!visible;}
        };
      },
      properties:()=>({nodes:[panels.properties],kind:'properties'}),
      layers:ctx=>{
        const controls=panels.layers.querySelector('.layer-heading'),restore=leaseHeader(ctx,controls);
        return {nodes:[panels.layers],kind:'layers',placementView:hooks.layerPlacementView,
          ...hooks.mountLayerList(ctx.state),dispose:restore};
      },
      library:ctx=>{
        const restore=leaseLibraryHeader(ctx,panels.assets);
        const release=hooks.mountLibraryView(ctx.state,ctx.workspaceName==='modeling'?'materials':'assets',ctx.onChange);
        return {nodes:[panels.assets],kind:'library',getState:hooks.libraryView,dispose(){release();restore();}};
      }
    }
  };
  project.subscribe(event=>{
    if(event.kind==='selection'||event.kind==='resource')preferredViewport?.clearSurfacePick(event.force);
  });
  registerAreaEditors(registry,bridge);
  const studio=installStudio(workspace,hooks,bridge,()=>areas);
  const activateStatus=setupWorkbenchStatus(workspace,project);
  const areas=createAreaWorkspace({host:workspace,registry,project,initial:hooks.initial,restoreActive:hooks.restoreActive!==false,desktopWorkspace:hooks.desktopWorkspace,
    onSaveState:hooks.saveStateChanged,
    // A mode change initiated inside the welcome dialog must work while that
    // dialog is open. All other modals and pending edits still take priority.
    canChange:(fromWelcome=false)=>!hooks.busy()&&!materialStrokes.size&&!document.querySelector(
      fromWelcome?'dialog[open]:not(.candidate-bar,#welcome-dialog)':'dialog[open]:not(.candidate-bar)')&&!hooks.imageEditing(),
    onVisibleEditors:editors=>{
      visibleEditors=editors;
      const uv=editors.some(e=>e.kind==='uv');
      const model=editors.find(e=>e.kind==='viewport');
      for(const e of editors){e.setLinked?.(uv&&!!model);e.setModelPreview?.(!!model);}
      if(uv&&model)for(const e of editors)if(e.kind==='uv')e.followTool?.(model.currentTool?.(),true);
      if(!editors.includes(preferredLayers))preferredLayers=null;
      updateMaterialDemand();
    },
    onActivate:instance=>{
      activateStatus();
      if(instance?.kind==='layers')preferredLayers=instance;
      if(instance?.domain)project.setEditorDomain(instance.domain);
      if(instance?.kind==='viewport'){
        const changed=preferredViewport!==instance;
        preferredViewport=instance;project.setEditorDomain(instance.artworkPreview?'image':'material');
        if(changed)project.notifyView('surfacePick');
      }
      if(['viewport','image','uv'].includes(instance?.kind))preferredCanvas=instance;
      syncWorkspaceButtons();hooks.cameraChanged?.();
    },onWorkspace:()=>{project.setEditorDomain(areas.name==='drawing'?'image':'material');syncWorkspaceButtons();hooks.workspaceChanged?.(areas.name);hooks.remember();}
  });
  function syncWorkspaceButtons(){for(const b of document.querySelectorAll('[data-area-mode]'))b.setAttribute('aria-pressed',String(b.dataset.areaMode===areas.name));}
  function switchWorkspace(next){
    const scene=project.scene;
    const surface=areas.name==='material'&&next==='modeling'?bridge.pickedSurface():null;
    let material=null;
    if(areas.name==='modeling'&&next==='material'&&scene?.mode==='object'&&scene.selectedIds.length===1){
      const object=scene.inspectObject(scene.activeId);
      material=object?.materialSlot||(object?.materials.length===1?object.materials[0].name:null);
    }
    if(!areas.switchWorkspace(next))return;

    const view=areas.active?.kind==='viewport'?areas.active:visibleEditors.find(editor=>editor.kind==='viewport');
    if(material&&view?.inspectModelSurface(material,scene.activeLabel,scene.activeId)){preferredViewport=view;project.notifyView('surfacePick');}
    if(surface?.objectId!=null)void view?.selectPickedObject(surface);
    syncWorkspaceButtons();hooks.remember();
  }
  // Modeling keeps its saved editor layout but is entered from the Model menu.
  for(const button of document.querySelectorAll('[data-area-mode]'))
    button.onclick=()=>switchWorkspace(button.dataset.areaMode);
  const buttons=[...document.querySelectorAll('.area-switch [data-area-mode]')];
  buttons.forEach((button,index)=>{
    button.onkeydown=event=>{
      if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
      const target={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:buttons.length-1}[event.key];
      if(target==null)return;
      event.preventDefault();event.stopPropagation();
      const next=buttons[(target+buttons.length)%buttons.length];
      if(!next.disabled&&!event.repeat){next.click();buttons.find(b=>b.dataset.areaMode===areas.name)?.focus({preventScroll:true});}
    };
  });
  $('open-render-settings').onclick=()=>areas.openEditor('renderSettings',{placement:'sidebar'});
  $('open-render-results').onclick=()=>areas.openEditor('renderResult');
  $('open-texture-sets').onclick=()=>{if(!areas.togglePanel('textureSets'))areas.openEditor('textureSets',{placement:'sidebar'});$('window-menu').open=false;};
  $('reset-docks').onclick=()=>areas.reset();for(const label of $('window-menu').querySelectorAll('label'))label.hidden=true;
  const imageMenuActions=[
    [$('cut-image-selection'),'canCut','cutSelection'],
    [$('copy-merged-image'),'canCopyMerged','copyMerged'],
    [$('paste-image-in-place'),'canPasteInPlace','pasteInPlace']
  ];
  function imageEditor(){
    const editors=areas.editors();
    return preferredCanvas?.kind==='image'&&editors.includes(preferredCanvas)?preferredCanvas:editors.find(item=>item.kind==='image');
  }
  $('open-image-file').onclick=()=>{
    if(!project.document)return;
    if(areas.name!=='drawing')switchWorkspace('drawing');
    if(areas.name!=='drawing')return;
    if(!imageEditor())areas.openEditor('image');
    imageEditor()?.openPhotoFile?.();
  };
  function focusedImageEditor(focused){
    if(project.editorDomain!=='image')return null;
    const editor=areas.editorFor(focused)??areas.active;
    if(editor?.kind==='image')return editor;
    return !editor||['imageLayers','imageProperties'].includes(editor.kind)?imageEditor():null;
  }
  for(const [control,,action] of imageMenuActions)control.onclick=()=>{
    focusedImageEditor()?.[action]?.();
  };
  imageMenuActions[0][0].closest('details').addEventListener('toggle',event=>{
    if(!event.currentTarget.open)return;
    const editor=focusedImageEditor();
    for(const [control,enabled,action] of imageMenuActions){
      control.hidden=!editor?.[action];
      control.disabled=!editor?.[enabled]?.();
    }
  });
  workspace.addEventListener('keydown',event=>{
    if(project.editorDomain==='image'||event.defaultPrevented||compositionKey(event)||
      event.target.closest('input,textarea,select,.custom-select,[contenteditable]'))return;
    if(event.repeat)return;
    const editor=areas.editorFor(event.target),decal=editor?.kind==='uv'?null:decalShortcut(event);
    if(decal==='free'&&visibleEditors.some(e=>e.transformImage?.())){
      event.preventDefault();event.stopPropagation();return;
    }
    if(decal&&(editor?.kind==='viewport'?editor:targetViewport())?.startDecalAdjustment(decal)){
      event.preventDefault();event.stopPropagation();return;
    }
    const inLayerTree=event.target.closest('.editor-material-tree,#layers');
    const picked=project.document?.paint.layers.find(layer=>layer.id===project.layerId);
    const key=event.key.toLowerCase(),mod=event.ctrlKey||event.metaKey;
    if(!event.shiftKey&&!event.altKey&&(
      mod&&key==='g'&&(inLayerTree||areas.name==='material'&&editor?.kind==='viewport'&&!!picked?.projector&&!editor.isEditing?.())||
      mod&&key==='j'&&(inLayerTree||editor?.kind==='viewport'&&picked?.projector)||
      !mod&&key==='delete'&&((inLayerTree?.id!=='layers'&&inLayerTree)||editor?.kind==='viewport'&&picked?.projector&&editor.allowsDecalDelete?.())
    )&&hooks.modelLayerShortcut(key,editor?.isEditing?.())){
      event.preventDefault();event.stopPropagation();
    }
  },true);
  workspace.addEventListener('keydown',event=>{
    if(event.defaultPrevented||compositionKey(event)||event.target.closest('input,textarea,select,[contenteditable]')||areas.active?.legacy&&areas.active.kind==='image')return;
    if(project.editorDomain==='image'&&imageEditor()?.handleKey?.(event))return;
    if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='z'){event.preventDefault();event.stopPropagation();void project.travel(event.shiftKey?'redo':'undo').catch(error=>hooks.error(error.message));}
  });
  syncWorkspaceButtons();hooks.workspaceChanged?.(areas.name,false);
  function revealPlacedLayer(layer){
    const stack=(areas.active?.kind==='layers'?areas.active:visibleEditors.find(editor=>editor.kind==='layers'))?.placementView;
    if(!stack)return;
    const layers=project.document.paint.layers;
    for(let parentId=layer.parentId;parentId;parentId=layers.find(item=>item.id===parentId)?.parentId)
      stack.openFolder(parentId);
    stack.revealPlaced(layer.id);
  }
  function materialViewport(){const editors=areas.editors();return preferredViewport&&editors.includes(preferredViewport)?preferredViewport:editors.find(e=>e.kind==='viewport');}
  function targetViewport(){const target=materialViewport();return target?.isReady()?target:areas.editors().find(e=>e.kind==='viewport'&&e.isReady());}
  function brushEditor(){
    const editors=areas.editors();
    return editors.includes(preferredCanvas)&&preferredCanvas.getBrushSettings?preferredCanvas:editors.find(editor=>editor.getBrushSettings);
  }
  return {project,areas,candidate(render){
      const doc=project.document;
      temporary=render&&doc&&!inspection?{render,id:doc.id,revision:doc.revision,textureSet:doc.textureSetName}:null;
      project.notifyView('materialInspection');
      return !!temporary&&materialVisible;
    },previewPending:()=>activePreview().pendingFrame(),
    assistantClip:()=>areas.name==='drawing'?bridge.imageSelection(imageSelectionOrigin(project))?.clip:
      visibleEditors.find(e=>e.assistantClip?.())?.assistantClip(),
    markAssistant(id){
      if(areas.name==='material'&&!inspection)markTransform(visibleEditors,project.document,project.document.paint.layers.find(l=>l.id===id));
    },
    followAssistant(id,select,frame){
      if(areas.name!=='material')return;
      if(select)project.selectLayer(id);
      const layer=project.document?.paint.layers.find(l=>l.id===id);
      if(layer?.projector&&frame)targetViewport()?.viewport.frameDecal(layer.projector);
    },
    showArtworkModel(){if(!materialViewport())imageEditor()?.toggleArtworkModel?.();},
    layerPlacementView:()=>(preferredLayers??visibleEditors.find(editor=>editor.kind==='layers'))?.placementView,
    editorCommand(action,focused){
      const editor=areas.editorFor(focused)??areas.active;
      const handled=editor?.editCommand?.(action);
      if(handled!==undefined)return handled;
      if(editor?.kind==='imageLayers'&&action==='selectAll')return false;
      if(!['image','imageLayers','imageProperties'].includes(editor?.kind))return undefined;
      return imageEditor()?.editCommand?.(action);
    },
    imageCommand(action,focused){
      return focusedImageEditor(focused)?.[action]?.()??false;
    },
    travelHistory(direction){
      const editor=project.editorDomain==='image'&&imageEditor();
      if(editor?.travelHistory)return editor.travelHistory(direction);
      void project.travel(direction).catch(error=>hooks.error(error.message));
      return true;
    },
    materialSelectionChanged(){project.noteMaterialIntent();project.selectedLayer(hooks.layerId(),undefined,{force:true});},
    brushSettings:()=>brushEditor()?.getBrushSettings()||null,
    importToolSettings(tools){
      if(tools.brush)brushEditor()?.setBrushSettings?.(tools.brush);
      if(tools.display)materialViewport()?.setSceneSettings?.(tools.display);
    },
    maskTarget({openViewport=true,mode='mask'}={}){if(openViewport&&!materialViewport())areas.openEditor('viewport');materialViewport()?.setPaintMode(mode);project.setEditorDomain('material');},
    armModelAsset:bridge.armModelAsset,
    frameAssetLayer(layer){
      revealPlacedLayer(layer);
      const view=targetViewport();
      if(view&&!view.artworkPreview){
        view.setPaintMode('view');
        view.viewport.frameDecal(layer.projector);
        view.focusModel();
      }
    },
    focusModel:()=>targetViewport()?.focusModel(),
    hasModelView:()=>visibleEditors.some(e=>e.kind==='viewport'&&e.isReady?.()),
    hasDecalDraft:()=>areas.editors().some(editor=>editor.hasDecalDraft?.()),
    adjustSelectedDecal(){return targetViewport()?.startDecalAdjustment('free')??false;},
    reproject(layerId){const target=targetViewport();if(!target)throw Error('请先打开三维视口');target.reproject(layerId);},
    reopenSurfaceDesign:bridge.reopenSurfaceDesign,
    openImage(documentId,layerId=null){if(documentId&&!areas.switchWorkspace('drawing'))return;areas.openEditor('image');if(documentId)project.selectImage({documentId,layerId,target:'pixels'});project.setEditorDomain('image');},
    async followCli(target,current,automatic){
      if(!current()||!areas.switchWorkspace(target.area))return false;
      if(target.area==='modeling'){
        const view=areas.active?.kind==='viewport'?areas.active:areas.editors().find(e=>e.followObjects);
        return view?.followObjects(target.nodes,current);
      }
      if(target.area==='drawing'){
        const {documentId,layerId}=target;
        const image=project.document.paint.imageDocuments?.[documentId];
        const layer=image?.layers.find(l=>l.id===layerId);
        if(!image||!imageEditor()||layerId&&!layer)return false;
        project.selectImage({documentId,layerId:layerId??null,layerIds:layerId?[layerId]:[],target:'pixels'},
          undefined,{force:true,reveal:true});
        project.setEditorDomain('image');
        return image.name+(layer?' / '+layer.name:'');
      }
      const {slot,layerId}=target,doc=project.document;
      const stack=slot===doc.source.material?doc.paint:doc.paint.textureSets?.[slot];
      const layer=stack?.layers?.find(item=>item.id===layerId);
      if(!stack||layerId&&!layer)return false;
      if(!automatic){
        if(!this.revealMaterialLayer(slot,layerId))return false;
      }else{
        if(project.selectTextureSet(slot,layerId)===false)return false;
        if(layerId)project.selectLayer(layerId);
      }
      return slot+(layer?' / '+layer.name:'');
    },
    revealMaterialLayer(slot,id){
      if(!areas.switchWorkspace('material'))return false;
      areas.openEditor('properties',{placement:'sidebar'});
      const editor=areas.active?.revealMaterialLayer?areas.active:areas.editors().find(e=>e.revealMaterialLayer);
      if(!editor?.revealMaterialLayer(slot,id))return false;
      if(slot===project.document.source.material)project.selectLayer(id);
      return true;
    },
    observeMaterialFrame(receipt,update){
      const editor=visibleEditors.find(e=>e===preferredViewport&&e.isReady?.())??visibleEditors.find(e=>e.kind==='viewport'&&e.isReady());
      if(!editor){update('');return;}
      editor.viewport.observeMaterialFrame(receipt,update);
    },
    openMaterialPainting(){areas.openEditor('viewport');materialViewport()?.setPaintMode('paint');project.setEditorDomain('material');},
    async addImageAsset(asset){const origin=imageSelectionOrigin(project),item=project.document?.paint.assets?.[asset];if(!project.document?.paint.imageDocuments?.[origin.documentId])throw Error('请先新建或打开图像文档');if(!item)throw Error('图片素材不存在');await addImageAssetToDocument(project,origin,asset,item.name);},
    sync(){const doc=hooks.read();if(!doc)return;const opening=lastProject!==doc.id;if(opening||doc.source.material!==project.document?.source.material){lastProject=doc.id;sharedPreview.clear();inspectionFrame=null;inspectionPreview.clear();mainDraft=false;}project.publish(doc);if(opening&&(areas.active?.kind==='image'||areas.name==='drawing'))project.setEditorDomain('image');project.selectedLayer(hooks.layerId());const t=hooks.resource();project.selectedResource(t?{library:t.library,id:t.id}:null);syncPreviews();areas.sync();},
    syncImageLayout(doc){
      project.publishImageLayout(doc);
      syncPreviews();
    },
    retainMaterialForRenderEdit(id,from,to){renderEdit={id,from,to};},
    materialDraftContext:()=>materialVisible?previewContext(inspection):null,
    acceptExternalDraft:operation=>project.acceptExternalDraft(operation),draftPreview:operation=>activePreview().update(operation),
    busyChanged(){
      for(const editor of areas.editors()){
        if(['imageLayers','imageProperties','shader','layers'].includes(editor.kind))editor.sync?.();
      }
    },
    resourceChanged(options){if(applying)return;const t=hooks.resource();project.selectedResource(t?{library:t.library,id:t.id}:null,undefined,options);},
    preferencesChanged(){activePreview().preferencesChanged();for(const editor of areas.editors())editor.preferencesChanged?.();},
    imageActivate(){hooks.activateImage();syncWorkspaceButtons();},
    isEditing:()=>hooks.imageEditing()||areas.editors().some(editor=>editor.isEditing?.()),
    strokeSaveStatus:()=>[materialStrokes.status(),...areas.editors().flatMap(editor=>editor.strokeSaveStatus?[editor.strokeSaveStatus()]:[])],
    async saveStrokes({retry}){
      if(materialStrokes.size&&!await (retry&&materialStrokes.status().failure?materialStrokes.retrySave():materialStrokes.flush()))
        return false;
      for(const editor of areas.editors()){
        const state=editor.strokeSaveStatus?.();
        if(state?.pending&&!await (retry&&state.failure?editor.retryStrokeSave():editor.flushStrokeSave()))return false;
      }
      return true;
    },
    deliveryViewport:()=>targetViewport()?.viewport,
    showRenderCamera:(camera,followProject=true)=>targetViewport()?.showRenderCamera(camera,followProject)??false,
    drawRenderRegion:camera=>targetViewport()?.drawRenderRegion(camera)??false,
    pickRenderFocus:camera=>targetViewport()?.pickRenderFocus(camera)??false,
    get workspace(){return areas.name;},
    legacyKeyboard:event=>!!event.target.closest('#uv-view,#uv-transform-options,#surface-tools,.tool-rail')&&!!areas.active?.legacy,
    dispose(){studio.dispose();clearTimeout(releaseTimer);areas.dispose();materialStrokes.dispose();registry.dispose();sharedPreview.dispose();inspectionPreview.dispose();}
  };
}
