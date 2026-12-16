// SPDX-License-Identifier: GPL-3.0-only
import {sourceWarnings} from './chromove-master.mjs';
import {buildSkinPlan,parseBLK,templateConflicts} from './chromove-wt-plan.mjs';

export function installSkinExport(root,getState){
  const find=id=>root.closest('dialog').querySelector('[data-wt="'+id+'"]');
  const name=find('name'),output=find('status'),tiles=find('tiles'),material=find('material');
  const inspect=find('inspect'),save=find('save'),cancel=find('cancel'),reference=find('base');
  const dialog=root.closest('dialog'),all=find('all'),list=find('list'),template=find('template');
  const choices=new Map(),summary=find('summary'),manifest=find('manifest'),bundle=find('bundle');
  const flags=['material','flip','normal','metal','smooth','fixed','damage'];
  const texts=['name','height','colorFrom','normalFrom'];
  const inputs=root.querySelectorAll('input,textarea');
  let work=null,key='',project='',slot='',configs=new Map(),slots=[],loading=0;
  const config=id=>configs.get(id);
  let pending=null,last=null;
  const storageKey=()=> 'chromove-game-export-v1:'+project;
  function snapshot(){
    return JSON.stringify({slots,slot,all:all.checked,bundle:bundle.value,omit:find('omit').checked,
      configs:slots.map(id=>Object.fromEntries([...texts,...flags,'included'].map(k=>[k,config(id)[k]]))),
      template:template.value,choices:[...choices]});
  }
  function remember(){
    const files=slots.some(id=>config(id).base)||find('extras').files.length;
    last=files?null:snapshot();
    try{
      if(files||template.value.length>65536)localStorage.removeItem(storageKey());
      else localStorage.setItem(storageKey(),last);
    }catch{}
  }
  function restoreLast(){
    try{
      const raw=localStorage.getItem(storageKey()),saved=JSON.parse(raw);
      if(!saved||JSON.stringify(slots)!==JSON.stringify(saved.slots)||saved.configs.length!==slots.length)return;
      slots.forEach((id,i)=>{
        for(const k of [...texts,...flags,'included']){
          const value=saved.configs[i][k];
          if(typeof value===typeof config(id)[k])config(id)[k]=value;
        }
      });
      all.checked=saved.all;bundle.value=saved.bundle;find('omit').checked=saved.omit;
      template.value=saved.template;hints(new Map(saved.choices));
      last=raw;
    }catch{}
  }
  function storeFields(){
    const item=config(slot);if(!item)return;
    for(const k of flags)item[k]=find(k).checked;
    for(const k of texts)item[k]=find(k).value;
  }
  function restore(){
    const item=config(slot);if(!item)return;
    for(const k of flags)find(k).checked=item[k];
    for(const k of texts)find(k).value=item[k];
    reference.value='';
    find('original').textContent=item.base?.name||'';
  }
  function controls(){
    for(const el of inputs)el.disabled=!!work;
    for(const el of root.querySelectorAll('[data-wt=list] input,[data-wt=list] button,[data-wt=conflicts] button'))el.disabled=!!work;
    find('options').hidden=!material.checked;
    find('normalLine').hidden=!material.checked;
    find('height').disabled=find('flip').disabled=!!work||!find('normal').checked;
    find('keep').hidden=['normal','smooth','metal'].every(k=>find(k).checked);
    const waiting=!!pending;
    save.disabled=!!work||waiting||!project||!key&&getState().active;
    inspect.disabled=save.disabled;
    inspect.textContent=key?'预览 DDS 通道':'生成 4K 并预览';
    cancel.hidden=!work&&!waiting;
    root.toggleAttribute('inert',waiting);
    if(work||waiting)root.dataset.working='yes';else delete root.dataset.working;
    for(const b of dialog.querySelectorAll('#export-types button'))b.disabled=!!work||waiting;
    find('scope').hidden=slots.length<2;
    list.hidden=!all.checked||slots.length<2;
    if(waiting)output.textContent=pending.exporting?'正在生成当前修订的 4K 预览，完成后自动导出…':'正在生成当前修订的 4K 通道预览，不会导出文件…';
    save.textContent=!key?'生成 4K 并导出':all.checked&&slots.length>1?'分组导出 DDS + BLK':material.checked?'导出 DDS + BLK':'只导出颜色 DDS + BLK';
  }
  function stop(message=''){
    work?.terminate();work=null;output.textContent=message;controls();
  }
  function selected(){
    return all.checked&&slots.length>1?slots.filter(id=>config(id).included):[slot];
  }
  function planFor(items){
    return buildSkinPlan(items,{choices,bundle:bundle.value,template:template.value,omit:find('omit').checked,
      extras:Array.from(find('extras').files)});
  }
  function describe(){
    storeFields();
    for(const node of list.querySelectorAll('button')){
      const item=config(node.dataset.slot);
      node.textContent=item.slot+' · '+(item.name||'待命名')+(item.material?' · C + N':' · C');
      node.setAttribute('aria-pressed',String(item.slot===slot));
    }
    manifest.textContent='';
    try{
      const plan=planFor(selected().map(config));
      summary.textContent=plan.groups.length+' 个贴图组 · '+plan.files.length+' 张 DDS · '+plan.name+'.blk';
      const text=plan.maps.map(m=>m.from+' → '+m.to+' · '+m.type);
      const small=sourceWarnings(getState().doc,selected());
      if(small.length)text.push('检查小尺寸投影原件（可继续导出）',...small);
      manifest.textContent=[...text,...plan.warnings].join('\n');
      if(small.length)summary.textContent+=' · '+small.length+' 张原件不超过 1024 px';
      summary.dataset.warn=String(!!plan.warnings.length||!!small.length);
      if(plan.warnings.length)summary.textContent+=' · '+plan.warnings.length+' 条提示';
    }catch(error){summary.dataset.warn='true';summary.textContent=error.message;}
  }
  function renderList(){
    list.replaceChildren();
    for(const id of slots){
      const row=document.createElement('div'),check=document.createElement('input'),button=document.createElement('button');
      check.type='checkbox';check.checked=config(id).included;check.setAttribute('aria-label','包含 '+id);
      check.oninput=()=>{config(id).included=check.checked;};
      button.type='button';button.dataset.slot=id;
      button.onclick=()=>{if(!work)getState().choose(id);};
      row.append(check,button);list.append(row);
    }
  }
  function hints(previous){
    const options=root.querySelector('#wt-sources');options.replaceChildren();
    const conflicts=find('conflicts');
    conflicts.replaceChildren();choices.clear();
    if(!template.value.trim())return;
    try{
      for(const [id,items] of templateConflicts(template.value)){
        const row=document.createElement('div');row.className='wt-row';
        row.append(items[0].from+' 存在冲突，请选择要保留的映射');
        items.forEach((entry,index)=>{
          const button=document.createElement('button');
          const selected=previous?.get(id)===index;
          if(selected)choices.set(id,index);
          button.type='button';button.setAttribute('aria-pressed',String(selected));
          button.textContent=[entry.to,entry.type,entry.param].filter(Boolean).join(' · ');
          button.onclick=()=>{
            if(work)return;
            choices.set(id,index);
            row.querySelectorAll('button').forEach(n=>n.setAttribute('aria-pressed',String(n===button)));
            output.textContent='';describe();
          };
          row.append(button);
        });
        conflicts.append(row);
      }
      for(const e of parseBLK(template.value)){
        const option=document.createElement('option');option.value=e.from;option.label=e.to;
        options.append(option);
      }
    }catch{} // The complete parser diagnostic is shown in the summary.
  }
  function sync(){
    const state=getState();
    const next=state.ready?JSON.stringify([state.id,state.ready.id,state.slot]):'';
    const ids=[state.main,...state.slots].filter(Boolean);
    const changed=state.id!==project||state.slot!==slot||JSON.stringify(ids)!==JSON.stringify(slots);
    if(changed||key!==next){
      storeFields();
      const opening=state.id!==project;
      if(opening){
        last=pending=null;
        configs.clear();loading++;all.checked=ids.length>1;find('omit').checked=false;
        bundle.value=template.value=find('extras').value=find('import').value='';hints();
      }
      if(!opening&&slots.length<2&&ids.length>1)all.checked=true;
      project=state.id;slot=state.slot;slots=ids;key=next;
      for(const id of ids)if(!config(id))configs.set(id,{slot:id,name:'',normalFrom:'',colorFrom:'',
        material:true,normal:true,smooth:true,metal:true,flip:false,height:'0',included:true});
      if(opening)restoreLast();
      restore();renderList();tiles.replaceChildren();stop();if(config(slot))describe();
    }else controls();
    if(pending&&!pending.posting){
      const request=pending;
      if(request.id!==state.id||request.revision!==state.revision||request.config!==snapshot()){
        pending=null;stop('工程、贴图组或设置已变化，请重新核对');
      }else if(key){
        pending=null;controls();launch(request.exporting);
      }else if(!state.active){
        pending=null;stop('4K 预览未完成，请检查任务状态');
      }
    }
  }
  function prepare(state,id){
    const item=config(id),job=state.ready;
    const other=id===state.main?null:job.textureSetBakes?.[id];
    const report=id===state.main?job.paintReport:other?.report;
    if(!report||report.draft||report.revision!==job.revision||report.protectedTexelsWritten||report.uv_unchanged===false)
      throw Error(id+' · 请检查 UV 和保护区后重新生成预览');
    const [width,height]=report.resolution;
    const urls=other?Object.fromEntries(Object.entries(state.specs).map(([k,s])=>[k,
      '/api/projects/'+state.id+'/jobs/'+job.id+'/files/paint/'+other.directory+'/'+s.file])):
      {...job.materialUrls,color:job.colorUrl};
    const strength=item.height===''?NaN:Number(item.height);
    if(item.material&&item.normal&&(!Number.isFinite(strength)||Math.abs(strength)>16))
      throw Error(id+' · 高度强度应在 -16 到 16 之间');
    if(item.material&&!(item.smooth&&item.metal&&item.normal)&&item.base?.size===0)
      throw Error(id+' · '+item.base.name+' 是空文件，请换用完整 DDS');
    if(item.material&&!(item.smooth&&item.metal&&item.normal)&&!item.base)
      throw Error(id+' · 请先选择同尺寸的原 _n.dds');
    return {...item,width,height,urls,hashes:report.files,strength,flipY:item.flip,
      write:{smooth:item.smooth,metal:item.metal,normal:item.normal}};
  }
  function launch(exporting){
    sync();if(work||!key)return;
    try{
      storeFields();
      const state=getState(),job=state.ready;
      const sets=(exporting?selected():[slot]).map(id=>prepare(state,id));
      const plan=exporting?planFor(sets):null;
      const {width,height}=sets[0];
      tiles.replaceChildren();
      const active=work=new Worker(new URL('./chromove-wt-worker.mjs',import.meta.url),{type:'module'});
      controls();output.textContent='正在准备 '+slot+'…';
      active.onerror=()=>stop('无法启动 DDS 导出，请检查本地渲染组件');
      active.onmessage=({data})=>{
        if(work!==active)return;
        if(data.error){stop(data.error);return;}
        if(data.status){output.textContent=data.status;return;}
        if(data.bitmap){
          const box=document.createElement('figure'),canvas=document.createElement('canvas'),label=document.createElement('figcaption');
          canvas.width=data.bitmap.width;canvas.height=data.bitmap.height;
          canvas.getContext('2d').drawImage(data.bitmap,0,0);data.bitmap.close();
          label.textContent=data.name;box.append(canvas,label);tiles.append(box);return;
        }
        if(!data.done)return;
        const latest=getState();
        if(latest.id!==state.id||latest.ready?.id!==job.id||latest.slot!==state.slot){
          tiles.replaceChildren();stop('当前修订或贴图组已变，请重新生成');return;
        }
        if(!data.archive){stop(slot+' · '+width+' × '+height+' · 通道预览完成');return;}
        const a=document.createElement('a');a.href=URL.createObjectURL(data.archive);a.download=data.file;
        document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
        remember();
        stop('DDS 与 ZIP 回读通过 · '+data.file+' · '+(data.archive.size/1048576).toFixed(1)+' MiB');
      };
      active.postMessage({sets,plan,selected:slot});
    }catch(error){stop(error.message);}
  }
  root.addEventListener('input',e=>{
    if(!config(slot)||work)return;
    if(e.target===reference){config(slot).base=reference.files[0];find('original').textContent='';}
    if(e.target===template){loading++;hints();}
    if(![name,bundle].includes(e.target))tiles.replaceChildren();
    output.textContent='';controls();describe();
  });
  find('readback').onchange=async e=>{
    const file=e.target.files[0],origin=getState(),ticket=++loading;
    e.target.value='';
    if(!file||work||pending)return;
    try{
      storeFields();
      const before=snapshot();
      const {colorFiles}=await import('./chromove-readback.mjs');
      output.textContent='正在检查 DDS 和当前贴图组…';
      const files=await colorFiles(file,config(slot),template.value,choices);
      if(!dialog.open||work||pending||loading!==ticket||origin.slot!==slot||origin.id!==project||snapshot()!==before)
        throw Error('目标已变化，请重新选择 DDS');
      await origin.readbackDDS(files,origin);
      output.textContent='已回贴到 '+origin.slot+' · 新建颜色与透明度填充层，可撤销';
    }catch(error){output.textContent=error.message;}
  };
  find('import').onchange=async e=>{
    const file=e.target.files[0],ticket=++loading;
    if(!file)return;
    e.target.value='';
    try{
      if(file.size>1048576)throw Error('BLK 超过 1 MiB');
      const text=await file.text();
      if(ticket!==loading||work)return;
      template.value=text;
      if(!bundle.value)bundle.value=file.name.replace(/\.blk$/i,'');
      find('advanced').open=true;hints();describe();
      output.textContent='已读入 '+file.name+'，请核对源名和输出清单';
    }catch(error){output.textContent=error.message;}
  };
  async function exportGame(exporting=true){
    sync();if(work||pending)return;
    storeFields();
    if(key)return launch(exporting);
    const state=getState();
    try{
      if(exporting)planFor(selected().map(config));
      if(state.active)throw Error('请等待当前任务完成');
      const request=pending={id:state.id,revision:state.revision,config:snapshot(),posting:true,exporting};
      controls();
      const ok=await state.preview();
      if(request!==pending)return;
      request.posting=false;
      if(!ok){pending=null;stop('无法生成 4K 预览');return;}
      sync();
    }catch(e){pending=null;stop(e.message);}
  }
  sync.quick=()=>{
    sync();storeFields();
    if(!last){output.textContent='请先确认本工程的 DDS 设置。外部文件需重新核对。';return;}
    const saved=JSON.parse(last);
    if(saved.slot!==slot&&slots.includes(saved.slot))getState().choose(saved.slot);
    if(snapshot()!==last||find('extras').files.length||slots.some(id=>config(id).base)){
      output.textContent='设置已变更，请核对后导出';return;
    }
    void exportGame();
  };
  inspect.onclick=()=>exportGame(false);save.onclick=()=>exportGame(true);
  cancel.onclick=()=>{const preview=pending&&!pending.exporting;pending=null;stop(preview?'已取消通道预览':'已取消导出');};
  dialog.addEventListener('close',()=>{loading++;pending=null;stop();tiles.replaceChildren();});
  return sync;
}
