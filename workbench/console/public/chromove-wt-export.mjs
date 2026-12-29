// SPDX-License-Identifier: GPL-3.0-only
import {sourceMessage} from './chromove-wt-status.mjs';
import {sourceWarnings} from './chromove-master.mjs';
import {buildSkinPlan,parseBLK,templateConflicts} from './chromove-wt-plan.mjs';

export function installSkinExport(root,getState){
  const find=id=>root.closest('dialog').querySelector('[data-wt="'+id+'"]');
  const name=find('name'),output=find('status'),tiles=find('tiles'),material=find('material');
  const inspect=find('inspect'),save=find('save'),cancel=find('cancel'),reference=find('base');
  const dialog=root.closest('dialog'),all=find('all'),list=find('list'),template=find('template');
  const choices=new Map(),summary=find('summary'),manifest=find('manifest'),bundle=find('bundle');
  const install=find('install'),direct=find('direct');
  const templateZip=find('templateZip');
  let installing=false;
  async function installation(){
    const local=window.arachneDesktop.wtLocal;
    let hit=await local('check');
    if(!hit)throw Error('请先将 Chromove 切换到前台，等待目录检测完成后重试');
    if(hit.status!=='installed')hit=await local('choose');
    if(!hit)throw Error('已取消安装');
    if(hit.status!=='installed')throw Error(sourceMessage(hit.status));
    return hit.searchId;
  }
  let saved;
  function discard(){saved=null;if(install)install.hidden=true;}
  if(install)install.onclick=async()=>{
    const copy=saved;
    if(!copy||install.disabled)return;
    const same=()=>saved===copy&&dialog.open&&copy.settings===snapshot()&&copy.job===getState().previewFor(copy.names)?.id&&copy.id===getState().id;
    install.disabled=true;
    try{
      if(!same())throw Error('工程或设置已变化，请重新导出');
      output.textContent='正在核对本机游戏目录…';
      const source=await installation();
      const bytes=new Uint8Array(await copy.archive.arrayBuffer());
      if(!same())throw Error('工程或设置已变化，请重新导出');
      const reply=await window.arachneDesktop.wtPlugin('install',{source,name:copy.name,bytes});
      if(reply.status==='ok'){
        discard();output.textContent='已安装 '+reply.count+' 张 DDS 和 BLK · '+reply.dest;
      }else output.textContent=({cancelled:'已取消安装',exists:'同名涂装已存在，请更换包名再导出',
        rejected:'安装失败，请核对 DDS、BLK、目录权限和磁盘空间'})[reply.status]||sourceMessage(reply.status);
    }catch(e){output.textContent=e.message;}
    finally{install.disabled=false;}
  };
  const flags=['material','flip','normal','metal','smooth','fixed','damage'];
  const texts=['name','height','colorFrom','normalFrom'];
  const inputs=root.querySelectorAll('input,textarea');
  let work=null,key='',project='',slot='',configs=new Map(),slots=[],loading=0;
  const config=id=>configs.get(id);
  let pending=null,last=null,claim=null;
  const confirmGame=document.createElement('button');
  confirmGame.type='button';confirmGame.hidden=true;save.after(confirmGame);
  async function report(row,action,extra){
    const r=await fetch('/api/projects/'+row.id+'/delivery-game',{method:'POST',
      headers:{'Content-Type':'application/json','X-Chromove-Workspace':'game-export'},
      body:JSON.stringify({action,revision:row.revision,ticket:row.ticket,...extra})});
    if(!r.ok)throw Error('delivery_expired');
    return r.json();
  }
  function finish(action,extra){
    const row=claim;claim=null;
    if(row)void report(row,action,extra).catch(()=>{});
  }
  dialog.addEventListener('toggle',async()=>{
    confirmGame.hidden=true;
    const {id,revision}=getState();
    if(!dialog.open||!id)return;
    const row={id,revision};
    const hit=await report(row,'peek').catch(()=>null);
    const valid=()=>dialog.open&&getState().id===id&&getState().revision===revision;
    if(!hit?.ticket||hit.revision!==revision||!valid())return;
    row.ticket=hit.ticket;row.kind=hit.kind;
    const lang=document.documentElement.lang;
    const labels={
      game:['确认请求并导出 DDS + BLK','Confirm requested DDS + BLK','依頼された DDS + BLK を確認して出力'],
      template:['确认请求并生成模板','Confirm requested template','依頼されたテンプレートを作成'],
      inspect:['确认请求并检查通道','Confirm channel inspection','チャンネルの確認を実行'],
      other:['确认请求并导出所选内容','Confirm and export selection','依頼を確認して選択内容を出力']
    };
    const game=['game','template','inspect'].includes(row.kind);
    const target=game?save:document.getElementById(row.kind==='package'?'delivery':'purpose-save');
    const page=game?'game':row.kind;
    const show=()=>{
      confirmGame.hidden=dialog.dataset.task!==page||!valid();
      if(!confirmGame.hidden)target.after(confirmGame);
    };
    dialog.addEventListener('delivery-task',show);
    dialog.addEventListener('close',()=>dialog.removeEventListener('delivery-task',show),{once:true});
    confirmGame.textContent=(game?labels[row.kind]:labels.other)[lang.startsWith('en')?1:lang.startsWith('ja')?2:0];
    show();
    confirmGame.onclick=async()=>{
      const ready=()=>valid()&&dialog.dataset.task===page&&!work&&!pending&&!installing&&!target.disabled&&!target.hidden&&
        !document.getElementById('export-types').inert;
      if(!ready())return;
      dialog.removeEventListener('delivery-task',show);
      confirmGame.hidden=true;
      const config=game?snapshot():null;
      if(!await report(row,'start').catch(()=>null))return;
      if(!ready()||game&&config!==snapshot()){
        await report(row,'failed').catch(()=>{});return;
      }
      claim=row;
      if(!game){
        try{
          const result=await target.onclick();
          if(claim===row&&result?.jobId)finish('submitted',result);
          else if(claim===row&&result?.bytes)finish('download_requested',result);
        }finally{if(claim===row)finish('failed')}
        return;
      }
      try{await exportGame(row.kind!=='inspect',row.kind==='template')}catch(e){stop(e.message)}
    };
  });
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
    templateZip.disabled=save.disabled||installing;
    if(direct){
      direct.hidden=!window.arachneDesktop?.wtPlugin;
      direct.disabled=save.disabled||installing;
    }
    cancel.disabled=installing;
    inspect.textContent=key?'预览 DDS 通道':'生成 4K 并预览';
    cancel.hidden=!work&&!waiting;
    root.toggleAttribute('inert',waiting);
    if(work||waiting)root.dataset.working='yes';else delete root.dataset.working;
    for(const b of dialog.querySelectorAll('#export-types button'))b.disabled=!!work||waiting;
    find('scope').hidden=slots.length<2;
    list.hidden=!all.checked||slots.length<2;
    if(waiting){
      if(pending.locating)output.textContent='正在核对本机游戏目录和涂装名称…';
      else if(pending.destination)output.textContent='正在生成 4K 贴图，完成后写入 UserSkins / '+pending.destination.name;
      else output.textContent=pending.exporting?'正在生成当前修订的 4K 预览，完成后自动导出…':'正在生成当前修订的 4K 通道预览，不会导出文件…';
    }
    save.textContent=!key?'生成 4K 并导出':all.checked&&slots.length>1?'分组导出 DDS + BLK':material.checked?'导出 DDS + BLK':'只导出颜色 DDS + BLK';
  }
  function stop(message=''){
    if(claim&&!pending&&['game','template','inspect'].includes(claim.kind))finish('failed');
    work?.terminate();work=null;output.textContent=message;controls();
  }
  function selected(){
    return all.checked&&slots.length>1?slots.filter(id=>config(id).included):[slot];
  }
  function planFor(items,templateFolder=false){
    if(templateFolder){
      // Supply names for this archive only. Keep custom mappings and editor settings.
      items=items.map(item=>{
        if(item.name.trim())return item;
        const name=(item.colorFrom||item.slot).replace(/\*$/,'');
        if(!/_c(?:_dmg)?$/i.test(name))throw Error(item.slot+' · 无法推断游戏源名，请先填写贴图名称');
        return {...item,name};
      });
    }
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
      summary.textContent='导出设置 · '+plan.groups.length+' 个贴图组 · '+plan.files.length+' 张 DDS · '+plan.name+'.blk';
      const text=plan.maps.map(m=>m.from+' → '+m.to+' · '+m.type);
      const state=getState(),paint=state.doc?.paint;
      if(paint?.wtBinding?.sources?.length){
        const ids=new Set(selected());
        const keys=new Set(paint.wtBinding.slots.filter(([id])=>ids.has(id)).flatMap(([id,n,c])=>[c??id,n]));
        for(const src of paint.wtBinding.sources)if(keys.has(src.key)){
          text.push('建工程时选用 '+src.key+' · '+(src.file??'游戏包')+' · '+src.width+'×'+src.height);
        }
      }
      if(paint?.wtBinding)for(const id of selected()){
        const stack=id===state.main?paint:paint.textureSets?.[id];
        if(stack?.layers.some(l=>l.visible!==false&&l.name==='WT 底图参考（导出前隐藏）'&&l.maps?.color))
          plan.warnings.push(id+' · 导出包含可见的底图参考');
      }
      const small=sourceWarnings(state.doc,selected());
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
    const available=state.previewFor(pending?.names??[state.slot]);
    const next=available?JSON.stringify([state.id,available.id,state.slot]):'';
    const ids=[state.main,...state.slots].filter(Boolean);
    const changed=state.id!==project||state.slot!==slot||JSON.stringify(ids)!==JSON.stringify(slots);
    if(changed||key!==next){
      storeFields();
      discard();
      const opening=state.id!==project;
      if(opening){
        last=pending=null;
        configs.clear();loading++;all.checked=ids.length>1;find('omit').checked=false;
        bundle.value=template.value=find('extras').value=find('import').value='';hints();
      }
      if(!opening&&slots.length<2&&ids.length>1)all.checked=true;
      project=state.id;slot=state.slot;slots=ids;key=next;
      const binding=state.doc?.paint?.wtBinding;
      if(opening&&binding)bundle.value=binding.id;
      for(const id of ids)if(!config(id)){
        const pair=binding?.slots?.find(([name])=>name===id);
        configs.set(id,{slot:id,name:pair?id:'',normalFrom:pair?.[1]||'',colorFrom:pair?(pair[2]??id):'',
          material:!binding,normal:true,smooth:true,metal:true,flip:!!binding,height:'0',included:!binding||!!pair});
      }
      if(opening)restoreLast();
      restore();renderList();tiles.replaceChildren();stop();if(config(slot))describe();
    }else controls();
    if(pending&&!pending.posting){
      const request=pending;
      if(request.id!==state.id||request.revision!==state.revision||request.config!==snapshot()){
        pending=null;stop('工程、贴图组或设置已变化，请重新核对');
      }else if(key){
        pending=null;controls();launch(request.exporting,request.destination,request.templateFolder);
      }else if(!state.active){
        pending=null;stop('4K 预览未完成，请检查任务状态');
      }
    }
  }
  function prepare(state,id){
    const item=config(id),job=state.ready;
    const paint=state.doc?.paint;
    if(paint?.wtBinding){
      if(item.material&&!item.normalFrom)throw Error(id+' · 未找到唯一的材质源名，请填写 _n 源名');
    }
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
    return {...item,wtLayout:!!paint?.wtBinding,width,height,urls,hashes:report.files,strength,flipY:item.flip,
      write:{smooth:item.smooth,metal:item.metal,normal:item.normal}};
  }
  function launch(exporting,destination,templateFolder=false){
    sync();if(work)return;
    discard();
    try{
      storeFields();
      const names=exporting?selected():[slot],state=getState(),job=state.previewFor(names);
      const sets=names.map(id=>prepare({...state,ready:job},id));
      const plan=exporting?planFor(sets,templateFolder):null;
      if(templateFolder)plan.templateFolder=true;
      if(destination){
        if(sets.some(set=>set.width!==4096||set.height!==4096))throw Error('直装需要当前修订的 4K 贴图');
        plan.name=destination.name;
      }
      const {width,height}=sets[0];
      tiles.replaceChildren();
      const active=work=new Worker(new URL('./chromove-wt-worker.mjs',import.meta.url),{type:'module'});
      controls();output.textContent='正在准备 '+slot+'…';
      active.onerror=()=>stop('无法启动 DDS 导出，请检查本地渲染组件');
      active.onmessage=async({data})=>{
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
        if(latest.id!==state.id||latest.previewFor(names)?.id!==job.id||latest.slot!==state.slot){
          tiles.replaceChildren();stop('当前修订或贴图组已变，请重新生成');return;
        }
        if(!data.archive){if(claim?.kind==='inspect')finish('inspected');stop(slot+' · '+width+' × '+height+' · 通道预览完成');return;}
        if(destination){
          installing=true;controls();
          output.textContent='正在写入 UserSkins · '+plan.name+'…';
          try{
            const bytes=new Uint8Array(await data.archive.arrayBuffer());
            if(work!==active||!dialog.open)return;
            const now=getState();
            if(now.id!==state.id||now.revision!==state.revision||now.previewFor(names)?.id!==job.id||
              destination.config!==snapshot())throw Error('工程或设置已变化，请重新直装');
            const reply=await window.arachneDesktop.wtPlugin('install-direct',{source:destination.source,name:plan.name,bytes});
            if(work!==active)return;
            if(reply.status!=='ok')throw Error(({exists:'目标目录已变化，请重新直装',cancelled:'已取消安装',
              rejected:'安装失败，请核对 DDS、BLK、目录权限和磁盘空间',busy:'正在安装，请稍后再试'})[reply.status]||sourceMessage(reply.status));
            remember();
            stop('已直装 '+reply.count+' 张 4K DDS 和 '+plan.name+'.blk · '+reply.dest);
          }catch(error){if(work===active)stop(error.message);}
          finally{installing=false;controls();}
          return;
        }
        const a=document.createElement('a');a.href=URL.createObjectURL(data.archive);a.download=data.file;
        document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
        finish('download_requested',{bytes:data.archive.size,slots:names});
        if(!templateFolder)remember();
        if(!templateFolder&&install&&window.arachneDesktop?.wtPlugin){
          saved={archive:data.archive,id:state.id,job:job.id,names,settings:snapshot(),name:plan.name};
          install.hidden=false;
        }
        stop((templateFolder?'模板已生成，解压到 UserSkins · ':'DDS 与 ZIP 回读通过 · ')+data.file+' · '+(data.archive.size/1048576).toFixed(1)+' MiB');
      };
      active.postMessage({sets,plan,selected:slot});
    }catch(error){stop(error.message);}
  }
  root.addEventListener('input',e=>{
    discard();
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
  const localTemplate=find('localTemplate');
  if(localTemplate&&window.arachneDesktop?.wtLocal){
    localTemplate.hidden=false;
    localTemplate.onclick=async()=>{
      if(work||pending)return;
      const ticket=++loading,before=project;
      localTemplate.disabled=true;
      try{
        const result=await window.arachneDesktop.wtLocal('template');
        if(!result||ticket!==loading||work||pending||before!==project||!dialog.open)return;
        if(result.status!=='template')throw Error(sourceMessage(result.status));
        parseBLK(result.text);
        template.value=result.text;
        if(!bundle.value)bundle.value=result.name.replace(/\.blk$/i,'');
        find('advanced').open=true;hints();describe();
        output.textContent='已读入 '+result.name+'，请核对源名和输出清单';
      }catch(error){if(ticket===loading)output.textContent=error.message;}
      finally{localTemplate.disabled=false;}
    };
  }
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
  templateZip.onclick=()=>exportGame(true,true);
  async function exportGame(exporting=true,templateFolder=false){
    sync();if(work||pending)return;
    storeFields();
    const state=getState(),names=exporting?selected():[slot];
    if(state.previewFor(names))return launch(exporting,null,templateFolder);
    try{
      if(exporting)planFor(selected().map(config),templateFolder);
      if(state.active)throw Error('请等待当前任务完成');
      const request=pending={id:state.id,revision:state.revision,config:snapshot(),posting:true,exporting,names,templateFolder};
      controls();
      const ok=await state.preview(names);
      if(request!==pending)return;
      request.posting=false;
      if(!ok){pending=null;stop('无法生成 4K 预览');return;}
      sync();
    }catch(e){pending=null;stop(e.message);}
  }
  async function directInstall(){
    sync();if(work||pending||installing||!dialog.open)return;
    discard();storeFields();
    const state=getState(),names=selected(),configText=snapshot();
    const request={id:state.id,revision:state.revision,config:configText,names,posting:true,locating:true,exporting:true};
    try{
      if(state.active)throw Error('请等待当前任务完成');
      const plan=planFor(names.map(config));
      pending=request;controls();
      const source=await installation();
      if(pending!==request)return;
      const prepared=await window.arachneDesktop.wtPlugin('install-plan',{source,name:plan.name});
      if(pending!==request)return;
      if(prepared.status!=='ok')throw Error(sourceMessage(prepared.status));
      const now=getState();
      if(now.id!==request.id||now.revision!==request.revision||snapshot()!==configText)
        throw Error('工程或设置已变化，请重新直装');
      request.destination={source,name:prepared.name,config:configText};
      request.locating=false;controls();
      if(!now.previewFor(names)&&!await now.preview(names))throw Error('无法生成 4K 预览');
      if(pending!==request)return;
      request.posting=false;sync();
    }catch(error){
      if(pending&&pending!==request)return;
      pending=null;stop(error.message);
    }
  }
  if(direct)direct.onclick=directInstall;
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
  dialog.addEventListener('close',()=>{discard();loading++;pending=null;stop();if(claim)finish('failed');tiles.replaceChildren();});
  return sync;
}
