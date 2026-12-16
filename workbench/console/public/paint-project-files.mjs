import {archiveEntries,fileEntries,modelNames,unpackModel} from './chromove-model-bundle.mjs';
import {setupImportCheck,inspect} from './chromove-model-review.mjs';
import {syncSelectMenu} from './paint-select.mjs';
import {projectTemplates} from './project-templates.mjs';
import {fillWorkingSpaces} from './image-color-spaces.mjs';
import {inspectGltf,inspectObj,modelUploadLimit} from './uv-selection-geometry.mjs';
import {createModelFileBrowser} from './model-file-browser.mjs';

const MiB=1024*1024;

async function checkGlb(file){
  if(file.size>modelUploadLimit())throw Error('GLB 文件读取：'+file.size+' 字节，格式上限 '+modelUploadLimit()+' 字节');
  if(file.size<20)throw Error('请选择有效的 GLB 2.0 模型');
  const header=new DataView(await file.slice(0,20).arrayBuffer()),jsonEnd=20+header.getUint32(12,true);
  if(header.getUint32(0,true)!==0x46546c67||header.getUint32(4,true)!==2||header.getUint32(8,true)!==file.size||
     header.getUint32(16,true)!==0x4e4f534a||jsonEnd>file.size)
    throw Error('请选择有效的 GLB 2.0 模型');
  return inspectGltf(new Uint8Array(await file.slice(20,jsonEnd).arrayBuffer()),null);
}

async function checkArchive(file){
  if(file.size>1024*MiB)throw Error('工程文件不能超过 1 GiB');
  if(file.size<22||new DataView(await file.slice(0,4).arrayBuffer()).getUint32(0,true)!==0x04034b50)
    throw Error('请选择有效的工程文件');
}

const modelExtension=/\.(glb|gltf|obj|svg)$/i;
const imageSidecars='.png,.jpg,.jpeg,.webp';
const modelPickers={
  glb:{label:'GLB',accept:'.glb',multiple:false},
  gltf:{label:'glTF',accept:'.gltf,.bin,'+imageSidecars,multiple:true},
  obj:{label:'OBJ',accept:'.obj,.mtl,'+imageSidecars,multiple:true},
  svg:{label:'SVG',accept:'.svg',multiple:false}
};
const fileNameKey=name=>name.normalize('NFC').toLowerCase();

async function checkModel(files,selectedFormat){
  const models=files.filter(file=>modelExtension.test(file.name));
  if(models.length!==1)throw Error('请选择一个 GLB、glTF、OBJ 模型或 SVG 轮廓');
  const [file]=models;
  if(selectedFormat&&!file.name.toLowerCase().endsWith('.'+selectedFormat))
    throw Error('请选择 '+modelPickers[selectedFormat].label+' 文件');
  if(/\.svg$/i.test(file.name)){
    if(files.length!==1)throw Error('SVG 轮廓请单独选择');
    const {readProfiles}=await import('./profile-model.mjs');
    const parts=readProfiles(await file.text());
    return {file,format:'svg',parts,entries:parts.map((part,i)=>[String(i),part.name]),attachments:[],size:file.size};
  }
  if(/\.glb$/i.test(file.name)){
    if(files.length!==1)throw Error('GLB 请单独选择，模型已包含配套文件');
    let entries,invalid;
    try{entries=await checkGlb(file);}
    catch(error){
      if(file.size>modelUploadLimit()||file.size<20)throw error;
      // Keep the repair action reachable if the native picker rejects missing UVs.
      const report=await inspect(file).catch(()=>null);
      if(!report?.issues.length)throw error;
      entries=[];invalid=error.message;
      return {file,format:'glb',entries,invalid,report,attachments:[],size:file.size};
    }
    let warning;
    const report=await inspect(file).catch(e=>{warning=e.message;return null;});
    return {file,format:'glb',entries,report,warning,attachments:[],size:file.size};
  }
  const format=/\.gltf$/i.test(file.name)?'gltf':'obj',label=format==='obj'?'OBJ':'glTF';
  const sidecarExtension=format==='obj'?/\.(mtl|png|jpe?g|webp)$/i:/\.(bin|png|jpe?g|webp)$/i;
  const attachments=files.filter(item=>item!==file);
  if(attachments.length>24||attachments.some(item=>!sidecarExtension.test(item.name)))
    throw Error(label+' 可同时选择最多 24 个 '+(format==='obj'?'MTL':'BIN')+'、PNG、JPEG 或 WebP 文件');
  if(new Set(attachments.map(item=>fileNameKey(item.name))).size!==attachments.length)
    throw Error('配套文件不能重名');
  const size=files.reduce((bytes,item)=>bytes+item.size,0);
  if(size>modelUploadLimit())throw Error(label+' 输入合计 '+size+' 字节，传输上限 '+modelUploadLimit()+' 字节');
  if(format==='obj'){
    const model={file,format,attachments,size};
    try{return {...model,entries:await inspectObj(file)};}
    catch(error){
      if(!/没有可用的 UV/.test(error.message))throw error;
      return {...model,invalid:error.message,missingUV:true,entries:[]};
    }
  }
  const entries=inspectGltf(new Uint8Array(await file.arrayBuffer()),attachments.map(item=>item.name));
  return {file,format,entries,attachments,size};
}

function fileSize(bytes){
  if(bytes<1024)return bytes+' B';
  if(bytes<MiB)return (bytes/1024).toFixed(1)+' KiB';
  return (bytes/MiB).toFixed(1)+' MiB';
}

function acceptFileDrop(host,enabled,receive){
  const hasFiles=event=>Array.from(event.dataTransfer?.types||[]).includes('Files');
  host.addEventListener('dragover',event=>{
    if(!hasFiles(event))return;
    event.preventDefault();
    const accepts=enabled();
    host.toggleAttribute('data-file-drop',accepts);
    event.dataTransfer.dropEffect=accepts?'copy':'none';
  });
  host.addEventListener('dragleave',event=>{
    if(!host.contains(event.relatedTarget))host.removeAttribute('data-file-drop');
  });
  host.addEventListener('drop',event=>{
    host.removeAttribute('data-file-drop');
    if(!hasFiles(event))return;
    event.preventDefault();
    if(enabled())receive([...event.dataTransfer.files]);
  });
}

function fileDialog({dialog,input,drop,label,size,choose,clear,close,submit,error,check,defaultLabel,defaultHint,optional,modelKind=()=>'',requiresFile=()=>!optional,onFile,onExternalSelection,commit,afterClose}){
  let selected=null,request=0,validating=false,working=false,invalid=false,staged=[];
  const chooseLabel=choose.textContent;
  function sync(){
    const pending=working||validating;
    close.disabled=working;
    choose.disabled=working;
    if(clear){clear.hidden=!selected&&!invalid;clear.disabled=working;}
    submit.disabled=pending||invalid||!!selected?.invalid||selected?.preview?.supported===false||requiresFile()&&!selected;
    const file=selected?.file||(!validating&&staged.find(item=>modelExtension.test(item.name)));
    label.textContent=file?.name||(optional&&requiresFile()?'尚未选择模型':defaultLabel);
    label.title=file?.name||'';
    if(optional)choose.textContent=file&&!/\.(glb|svg)$/i.test(file.name)?'添加文件…':chooseLabel;
    size.textContent=validating?'正在检查文件…':selected?
      [fileSize(selected.size),selected.attachments?.length?selected.attachments.length+' 个配套文件':''].filter(Boolean).join(' · '):
      optional&&requiresFile()?(modelKind()==='svg'?'拖入 SVG 轮廓':'拖入模型或 ZIP，也可选择文件夹'):defaultHint;
    size.title=selected?.attachments?.map(file=>file.name).join('\n')||'';
    if(optional){
      const note=document.getElementById('new-paint-state');
      note.textContent=working||invalid||error.textContent?'':validating?'正在检查模型…':selected?.missingUV?'请展开 UV 或更换模型':
        selected?.invalid?selected.invalid:selected?.file?'模型已就绪':requiresFile()?'请选择模型文件':'';
      submit.title=submit.disabled?error.textContent||note.textContent:'';
    }
    drop.setAttribute('aria-busy',String(pending));
  }

  function reset(){
    request++;selected=null;staged=[];input.value='';
    validating=false;invalid=false;error.textContent='';
    onFile?.(null);sync();
  }

  async function receive(source){
    if(working||!dialog.open||Array.isArray(source)&&!source.length)return;
    const token=++request;
    validating=true;invalid=false;error.textContent='';
    if(!optional){selected=null;onFile?.(null);}
    sync();
    try{
      let files=typeof source==='function'?await source():source;
      if(token!==request||!dialog.open)return;
      if(optional){
        if(Array.isArray(source)&&files.length===1&&/\.obj$/i.test(files[0].name)&&window.arachneDesktop?.droppedModelBundle){
          const linked=await window.arachneDesktop.droppedModelBundle(files[0]);
          if(token!==request||!dialog.open)return;
          if(linked?.length)files=linked.map(({name,data})=>new File([data],name));
        }
        if(files.length===1&&/\.zip$/i.test(files[0].name)){
          files=await unpackModel(await archiveEntries(files[0]),modelKind());
          if(token!==request||!dialog.open)return;
        }
        const adding=staged.some(file=>modelExtension.test(file.name)&&!/\.(glb|svg)$/i.test(file.name))&&
          !files.some(file=>modelExtension.test(file.name));
        const keys=new Set(files.map(file=>fileNameKey(file.name)));
        staged=adding?[...staged.filter(file=>!keys.has(fileNameKey(file.name))),...files]:files;
        files=staged;
      }
      const next=await check(files);
      if(token!==request||!dialog.open)return;
      selected=next;onFile?.(next);return true;
    }catch(failure){
      if(token===request&&dialog.open){selected=null;onFile?.(null);invalid=true;error.textContent=failure.message;}
    }finally{
      if(token===request&&dialog.open){validating=false;sync();}
    }
  }

  choose.onclick=async()=>{
    const desktop=window.arachneDesktop;
    if(!optional||!desktop?.chooseModelBundle||!['','obj'].includes(modelKind())||selected||staged.length)return input.click();
    try{
      const picked=await desktop.chooseModelBundle(modelKind());
      if(picked&&dialog.open)receiveExternal(picked.map(({name,data})=>new File([data],name)));
    }catch(e){error.textContent=e.message;}
  };
  function receiveExternal(files){
    if(files.length){onExternalSelection?.();void receive(files);}
  }
  input.onchange=()=>{const files=[...input.files];input.value='';receiveExternal(files);};
  if(clear)clear.onclick=reset;
  close.onclick=()=>dialog.close();
  dialog.addEventListener('cancel',event=>{if(working)event.preventDefault();});
  dialog.addEventListener('close',()=>{
    if(!dialog.open){request++;selected=null;staged=[];input.value='';drop.removeAttribute('data-file-drop');}
  });
  acceptFileDrop(drop,()=>dialog.open&&!working,receiveExternal);
  dialog.querySelector('form').onsubmit=async event=>{
    event.preventDefault();
    if(submit.disabled||working)return;
    working=true;error.textContent='';
    const title=submit.textContent;
    submit.textContent=optional?(requiresFile()?'正在导入…':'正在创建…'):'正在恢复…';sync();
    const browser=dialog.querySelector('#model-file-browser');if(browser)browser.inert=true;
    try{
      const result=await commit(selected,error);
      if(result){dialog.close();afterClose?.(result);}
    }
    finally{working=false;if(browser)browser.inert=false;submit.textContent=title;sync();}
  };
  const open=files=>{
    reset();dialog.showModal();
    if(files?.length)void receive(files);
  };
  return {open,receive,reset,confirm(){if(!submit.disabled)submit.click();}};
}

export function setupProjectFiles({canOpen,create,restore,notice,activateTemplate}){
  const byId=id=>document.getElementById(id);
  const name=byId('new-paint-name'),material=byId('new-paint-material'),sourceTextures=byId('new-paint-source-textures');
  const workingSpace=byId('new-paint-working-space');
  fillWorkingSpaces(workingSpace,'srgb',space=>space!=='linear');
  syncSelectMenu(workingSpace);
  const template=byId('new-paint-template'),templateRow=template.closest('label'),materialRow=material.closest('label');
  const upAxis=byId('new-paint-up-axis'),upAxisRow=upAxis.closest('label'),modelHint=byId('new-paint-sidecar-hint');
  template.replaceChildren(...Object.entries(projectTemplates).map(([id,{label}])=>new Option(label,id)));
  syncSelectMenu(template);
  const profileOptions=byId('new-profile-options'),partPicker=byId('new-profile-part');
  const profileFields=[...profileOptions.querySelectorAll('[data-profile]')];
  const isolate=byId('profile-isolate');
  let previewCanvas=byId('profile-preview');
  let profile=null,preview=null;
  function clearProfile(){
    profile=null;
    if(preview){
      preview.dispose();preview=null;
      // dispose() releases the WebGL context. A second file needs a fresh canvas.
      const next=previewCanvas.cloneNode(false);
      next.removeAttribute('width');
      next.removeAttribute('height');
      previewCanvas.replaceWith(next);
      previewCanvas=next;
    }
  }
  function redraw(fit=false){
    if(!preview)return;
    const error=byId('new-paint-error');
    try{preview.update(Number(partPicker.value),isolate.checked,fit);error.textContent='';}
    catch(failure){error.textContent=failure.message;}
  }
  byId('new-paint-dialog').addEventListener('close',clearProfile);
  isolate.onchange=()=>redraw(true);
  const formPicker=byId('new-profile-form');
  function showPart(){
    const part=profile?.parts[Number(partPicker.value)];
    if(!part)return;
    formPicker.value=part.form;
    syncSelectMenu(formPicker);
    for(const input of profileFields){
      input.value=part[input.dataset.profile];
      input.disabled=input.dataset.profile==='bevel'&&part.form==='dome';
    }
  }
  formPicker.onchange=()=>{
    profile.parts[Number(partPicker.value)].form=formPicker.value;
    showPart();redraw();
  };
  partPicker.onchange=()=>{showPart();redraw(isolate.checked);};
  for(const input of profileFields)input.onchange=()=>redraw();
  for(const input of profileFields)input.oninput=()=>{
    profile.parts[Number(partPicker.value)][input.dataset.profile]=input.valueAsNumber;
  };
  byId('save-profile-source').onclick=async()=>{
    const error=byId('new-paint-error');
    try{
      const {profileSource}=await import('./profile-model.mjs');
      const url=URL.createObjectURL(new Blob([profileSource(profile.parts)],{type:'image/svg+xml'}));
      const link=document.createElement('a');link.href=url;link.download=profile.file.name;link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);error.textContent='';
    }catch(failure){error.textContent=failure.message;}
  };
  let suggested='';
  const width=byId('new-canvas-width'),height=byId('new-canvas-height'),hint=byId('new-template-hint');
  function suggest(next){
    if(!name.value.trim()||name.value===suggested)name.value=next;
    suggested=next;
  }
  function templateName(){
    return projectTemplates[template.value].label+'工程';
  }
  function syncTemplate(model){
    const key=template.value;
    if(!modelFormat){
      byId('new-paint-title').textContent=model||key==='texture'?'从模型新建贴图工程':'新建工程';
      byId('new-paint-submit').textContent=model||key==='texture'?'创建贴图工程':'创建';
    }
    hint.textContent=key==='texture'?'选择模型或拖入文件。OBJ 可同时添加 MTL 和图片。':projectTemplates[key].hint;
    byId('clear-new-paint-model').textContent=key==='texture'?'清除':'使用模板';
    hint.hidden=!!modelFormat||!!model;
    for(const input of [width,height])input.closest('label').hidden=input.disabled=key!=='drawing'||!!model;
    drop.hidden=!model&&!modelFormat&&!['texture','product'].includes(key);
    templateRow.hidden=!!model||!!modelFormat;
  }
  template.onchange=()=>newDialog.reset();
  const modelInput=byId('new-paint-model'),defaultModelAccept=modelInput.accept;
  const dialog=byId('new-paint-dialog'),drop=byId('new-paint-model-drop'),close=byId('new-paint-close');
  const originalDrop=drop.previousElementSibling,header=dialog.querySelector('header'),footer=dialog.querySelector('.paint-form-footer');
  const checkImport=setupImportCheck(byId,file=>newDialog.receive([file]));
  let modelFormat,generatedUV;
  const newDialog=fileDialog({
    dialog:byId('new-paint-dialog'),input:modelInput,drop:byId('new-paint-model-drop'),
    label:byId('new-paint-model-label'),size:byId('new-paint-model-size'),
    choose:byId('choose-new-paint-model'),clear:byId('clear-new-paint-model'),
    close:byId('new-paint-close'),submit:byId('new-paint-submit'),error:byId('new-paint-error'),
    onExternalSelection:()=>browser.clear(),afterClose:activateTemplate,
    modelKind:()=>modelFormat||'',check:files=>checkModel(files,modelFormat),requiresFile:()=>!!modelFormat||template.value==='texture',
    defaultLabel:'导入自有模型',defaultHint:'拖入 GLB、glTF、OBJ 或 SVG 轮廓',optional:true,
    onFile(model){
      if(generatedUV&&generatedUV!==model?.file){sourceTextures.checked=true;generatedUV=null;}
      checkImport(model);
      byId('obj-repair').hidden=!model?.missingUV;
      const repair=byId('obj-unwrap');
      repair.disabled=false;
      repair.onclick=model?.missingUV?()=>{
        repair.disabled=true;
        return newDialog.receive(async()=>{
          const {objWithUV}=await import('./chromove-obj-uv.mjs');
          const copy=await objWithUV(model.file);
          if(!dialog.open||byId('obj-repair').hidden||!repair.disabled)throw Error('已退出导入');
          generatedUV=copy;sourceTextures.checked=false;
          return [copy,...model.attachments];
        });
      }:null;
      clearProfile();
      profile=model?.format==='svg'?model:null;
      profileOptions.hidden=!profile;
      if(profile){
        partPicker.replaceChildren(...profile.parts.map((part,i)=>new Option(part.name,i)));
        syncSelectMenu(partPicker);showPart();isolate.checked=false;
        const current=profile;
        import('./profile-preview.mjs').then(({profilePreview})=>{
          if(profile!==current||!byId('new-paint-dialog').open)return;
          preview=profilePreview(previewCanvas,current.parts);redraw(true);
        }).catch(failure=>{
          if(profile===current)byId('new-paint-error').textContent='无法显示试装预览：'+failure.message;
        });
      }
      materialRow.hidden=!model;
      const format=model?.format??modelFormat;
      upAxisRow.hidden=format!=='obj';
      const shift=byId('new-paint-shift-v');
      shift.closest('label').hidden=model?.format!=='obj'||!!model?.missingUV;
      shift.value='0';syncSelectMenu(shift);
      modelHint.hidden=!['obj','gltf'].includes(format);
      modelHint.textContent=model?.attachments?.length?'配套文件　'+model.attachments.map(file=>file.name).join('、'):
        format==='obj'?'可选择文件夹或 ZIP 自动匹配 MTL 和贴图。仅绘制时可关闭「保留源贴图」。':'请一并选择 glTF 引用的 BIN 和图片。';
      sourceTextures.closest('label').hidden=!format||format==='svg';
      syncTemplate(model);
      material.replaceChildren(new Option('自动选择',''),...(model?.entries||[]).map(([id,title])=>new Option(title,id)));
      syncSelectMenu(material);
      suggest(model?.file.name.replace(modelExtension,'').trim().slice(0,100)||(modelFormat?'':templateName()));
    },
    async commit(model,error){
      if(model?.invalid){error.textContent=model.invalid;return false;}
      const value=name.value.trim();
      if(!value){error.textContent='请输入工程名称';name.focus();return false;}
      const chosen=model&&material.value!==''?material.value:null;
      const key=model&&template.value!=='product'?'texture':template.value;
      const canvas=key==='drawing'?{width:width.valueAsNumber,height:height.valueAsNumber}:undefined;
      name.disabled=material.disabled=template.disabled=sourceTextures.disabled=upAxis.disabled=workingSpace.disabled=true;
      syncSelectMenu(material);syncSelectMenu(template);syncSelectMenu(upAxis);syncSelectMenu(workingSpace);
      profileOptions.disabled=true;
      try{
        if(profile){
          const {profileFile}=await import('./profile-model.mjs');
          model={format:'glb',file:await profileFile(profile.parts,profile.file.name)};
        }
        const offset=Number(byId('new-paint-shift-v').value);
        if(model?.format==='obj'&&offset){
          const {shiftObjV}=await import('./chromove-obj-uv.mjs');
          model={...model,file:await shiftObjV(model.file,offset)};
        }
        const ok=await create(value,model,error,chosen,key,sourceTextures.checked,upAxis.value,workingSpace.value,canvas);
        return ok&&key;
      }catch(failure){error.textContent=failure.message;return false;}
      finally{
        profileOptions.disabled=false;
        name.disabled=material.disabled=template.disabled=sourceTextures.disabled=upAxis.disabled=workingSpace.disabled=false;
        syncSelectMenu(material);syncSelectMenu(template);syncSelectMenu(upAxis);syncSelectMenu(workingSpace);
      }
    }
  });
  const directory=byId('model-folder-input');
  byId('model-folder-pick').onclick=()=>directory.click();
  directory.onchange=()=>{
    const entries=fileEntries(directory.files);directory.value='';
    if(entries.length){browser.clear();void newDialog.receive(()=>unpackModel(entries,modelFormat));}
  };
  const browser=createModelFileBrowser(byId('model-file-browser'),newDialog);
  acceptFileDrop(byId('model-file-browser'),()=>dialog.open&&!byId('model-file-browser').inert,files=>{browser.clear();void newDialog.receive(files);});
  dialog.addEventListener('close',()=>{if(!dialog.open)browser.close();});
  byId('clear-new-paint-model').addEventListener('click',()=>browser.clear());
  const importDialog=fileDialog({
    dialog:byId('paint-import-dialog'),input:byId('paint-import-file'),drop:byId('paint-import-drop'),
    label:byId('paint-import-label'),size:byId('paint-import-size'),choose:byId('choose-paint-import'),
    close:byId('paint-import-close'),submit:byId('paint-import-submit'),error:byId('paint-import-error'),
    async check(files){
      if(files.length!==1)throw Error('一次请选择一个工程文件');
      const [file]=files;
      await checkArchive(file);
      const response=await fetch('/api/archive-inspect',{method:'POST',headers:{'Content-Type':'application/zip'},body:file});
      const preview=await response.json();
      if(!response.ok)throw Error(preview.error||'无法检查工程');
      return {file,size:file.size,preview};
    },
    onFile(archive){
      const area=byId('archive-preview'),p=archive?.preview,img=area.querySelector('img');
      area.hidden=!p;img.removeAttribute('src');
      if(!p)return;
      img.hidden=!p.thumbnail;if(p.thumbnail)img.src='data:image/png;base64,'+p.thumbnail;
      area.querySelector('strong').textContent='只读预览 · '+p.name;
      area.querySelector('p').textContent='格式 v'+p.version+' · '+(p.environment?.application?'工作台版本 '+p.environment.application:'未记录环境')+
        ' · '+p.layers+' 个主贴图组图层 · '+p.cameras+' 个机位';
      area.querySelector('small').textContent=p.supported?'打开时创建独立副本，原文件保持不变。':'仅可查看摘要，请使用匹配的版本打开。';
    },
    defaultLabel:'拖入 .arcd 或 .zip 文件',defaultHint:'工程副本、个人迁移包或交付包',commit:(archive,error)=>restore(archive.file,error)
  });

  function show(which,files,format,initialTemplate='general'){
    if(!canOpen())return;
    const menu=document.querySelector('.paint-menu[open]');
    if(menu){menu.open=false;menu.querySelector('summary')?.focus();}
    if(which==='model'){
      template.value=format||files?.length?'texture':initialTemplate;syncSelectMenu(template);
      width.value=height.value='2048';
      name.value=suggested=templateName();
      sourceTextures.checked=true;upAxis.value='y';syncSelectMenu(upAxis);
      modelFormat=format||files?.find(file=>modelExtension.test(file.name))?.name.match(modelExtension)?.[1].toLowerCase();
      const picker=modelPickers[modelFormat];
      name.placeholder=picker?'使用模型文件名':'';
      byId('model-folder-pick').hidden=modelFormat==='svg';
      modelInput.accept=picker?picker.accept+(modelFormat==='svg'?'':',.zip'):defaultModelAccept;
      modelInput.multiple=picker?.multiple??true;
      dialog.classList.toggle('model-import',!!picker);
      dialog.querySelector('.model-options-title').hidden=!picker;
      byId('new-paint-title').textContent=picker?'导入模型 · '+picker.label:'新建工程';
      byId('new-paint-submit').textContent=picker?'导入 '+picker.label:'创建';
      close.textContent=picker?'取消':'关闭';
      if(picker){footer.prepend(drop);footer.append(close);browser.open(modelFormat,picker.accept);}
      else{originalDrop.after(drop);header.append(close);browser.close();}
      newDialog.open(files);
      if(picker)byId('model-file-browser').querySelector('input[type=search]').focus();else name.select();
    }else importDialog.open(files);
  }

  async function start(key){
    if(!canOpen()){notice?.('请结束当前操作后再新建工程');return;}
    if(await create('',null,null,null,key,true,'y','srgb'))activateTemplate(key);
  }
  const options=byId('file-new-options');
  for(const [key,{label,hint}] of Object.entries(projectTemplates)){
    const button=document.createElement('button');
    button.id='file-new-'+key;button.type='button';button.setAttribute('role','menuitem');
    button.textContent=label;button.title=hint;
    button.onclick=()=>start(key);
    options.insertBefore(button,options.querySelector('hr'));
  }
  byId('new').onclick=()=>show('model');
  for(const button of byId('file-import-options').querySelectorAll('[data-model-format]'))
    button.onclick=()=>show('model',undefined,button.dataset.modelFormat);
  byId('open-paint-import').onclick=()=>show('zip');
  const welcome=byId('empty'),error=byId('welcome-error'),workspace=byId('workspace');
  const importType=files=>files.some(file=>modelExtension.test(file.name))?'model':
    files.some(file=>/\.(arcd|zip)$/i.test(file.name))?'zip':'';
  const splash=byId('welcome-dialog');
  async function openDrop(type,files){
    if(type==='zip'&&files.length===1&&/\.zip$/i.test(files[0].name)){
      try{
        const index=await archiveEntries(files[0],true);
        if(modelNames(index).length&&!index.project)type='model';
      }catch{/* Project archive validation still reports unreadable files. */}
    }
    if(!document.querySelector('dialog[open]'))show(type,files);
  }
  function welcomeDrop(files){
    const type=importType(files);
    if(!type){error.textContent='请拖入 GLB、glTF、OBJ、SVG 轮廓或工程文件（.arcd、.zip）';return;}
    if(splash.open)splash.close();
    error.textContent='';void openDrop(type,files);
  }
  acceptFileDrop(welcome,canOpen,welcomeDrop);
  acceptFileDrop(splash,()=>splash.open,welcomeDrop);
  workspace.addEventListener('dragover',event=>{
    if(!event.defaultPrevented&&event.dataTransfer?.types.includes('Files')){
      event.preventDefault();event.dataTransfer.dropEffect=canOpen()?'copy':'none';
    }
  });
  workspace.addEventListener('drop',event=>{
    const files=[...(event.dataTransfer?.files||[])],type=importType(files);
    if(!type)return;
    event.preventDefault();event.stopPropagation();
    if(!canOpen()){notice?.('请结束当前操作后再导入工程或模型');return;}
    void openDrop(type,files);
  },{capture:true});
  return {configure:key=>show('model',undefined,undefined,key),start};
}
