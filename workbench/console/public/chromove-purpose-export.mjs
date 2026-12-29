// SPDX-License-Identifier: GPL-3.0-only
import {presets} from './chromove-poster-presets.mjs';
import {keys,scalar,planFiles} from './chromove-export-plan.mjs';

const by=id=>document.getElementById(id);
function element(parent,tag,text){
  const node=document.createElement(tag);parent.append(node);
  if(text)node.textContent=text;return node;
}
function field(parent,label,tag,type){
  const row=element(parent,'label',label),node=element(row,tag);
  if(type)node.type=type;
  node.setAttribute('aria-label',label);return node;
}
function check(parent,label,value,checked){
  const node=field(parent,label,'input','checkbox');
  node.value=value;node.checked=checked;node.parentElement.prepend(node);return node;
}
function choice(parent,label,items,value){
  const node=field(parent,label,'select');
  for(const [id,name] of items)node.add(new Option(name,id));
  node.value=value;return node;
}
export function installPurpose(state){
  const panel=by('purpose-options'),action=by('purpose-save'),dialog=by('delivery-dialog');
  let worker,waiting,complete;
  // Reuse the existing job monitor. Cancellation only disconnects this download.
  dialog.addEventListener('delivery-update',()=>waiting?.check());
  function waitForPreview(id,revision,names){
    return new Promise((resolve,reject)=>{
      const ticket=waiting={cancel:()=>resolve(null),check(){
        const {doc,previewFor,busy}=state();
        const ready=doc&&previewFor(names);
        if(doc?.id!==id||doc.revision!==revision)reject(Error('工程已改变，请重新打开导出窗口'));
        else if(ready)resolve(ready);
        else if(!busy)reject(Error('未生成所需的 4K 预览，请检查任务记录后重试'));
      }};
      ticket.check();
    });
  }
  function stop(result){
    complete?.(result);complete=null;
    waiting?.cancel();waiting=null;
    worker?.terminate();worker=null;
    panel.inert=false;by('export-types').inert=false;
    action.textContent='导出所选内容';
  }
  dialog.addEventListener('close',stop);
  return task=>{
    const maps=task==='maps'||task==='pbr';
    panel.hidden=action.hidden=!maps&&task!=='image'&&task!=='boards';
    if(panel.hidden)return;
    const {doc,specs,active}=state(),{paint,id,revision}=doc;
    panel.replaceChildren();stop();
    const row=element(panel,'div'),prefix=field(row,'文件前缀','input','text');
    prefix.maxLength=36;prefix.placeholder='可选';
    const size=maps&&choice(row,'贴图尺寸',[[1024,'1K'],[2048,'2K'],[4096,'4K']],4096);
    const entries=element(panel,'fieldset');
    element(entries,'legend',maps?'部件 · 按已绘制贴图组':'画布 · 按原始尺寸');
    const list=element(entries,'div'),docs=Object.entries(paint.imageDocuments??{});
    const sources=maps?[doc.source.material,...Object.keys(paint.textureSets??{})].map(name=>({name})):
      docs.map(([id,d])=>({id,name:d.name,width:d.width,height:d.height,
        fonts:[...new Set(d.layers.filter(l=>l.text).map(l=>l.text.font))],
        board:d.layers.some(l=>l.embedded)}));
    const boxes=sources.map(({name,id,width,height,board},i)=>check(list,maps?name:name+' · '+width+' × '+height,id??name,
      maps?true:task==='boards'?board||!sources.some(s=>s.board):active?active===id:i===0));
    if(!boxes.length)element(list,'p','请先打开图像，或在「渲染」中新建海报画板。');
    if(task==='boards'&&boxes.length){
      const shape=s=>s.width===s.height?'square':s.width>s.height?'wide':'tall';
      const eligible=s=>s.board||!sources.some(x=>x.board);
      const sizes=['wide','tall','square'];
      const builtins={'全部画板':{sizes},'横版展示':{sizes:['wide']},'竖版发布':{sizes:['tall']},'方形封面':{sizes:['square']}};
      const selector=presets(panel,'export','导出预设',builtins,()=>({
        sizes:[...new Set(sources.filter((s,i)=>boxes[i].checked).map(shape))],prefix:prefix.value
      }),p=>{
        prefix.value=p.prefix||'';
        boxes.forEach((box,i)=>box.checked=eligible(sources[i])&&p.sizes.includes(shape(sources[i])));
        panel.oninput();
      });
      selector.title='按横版、竖版、方形和文件前缀保存，可跨工程使用';
      row.after(selector);
    }
    const channels=[],rgba=[];
    if(maps){
      const group=element(panel,'fieldset');element(group,'legend','贴图');
      const all=element(group,'div');
      for(const k of keys)channels.push(check(all,k==='height'?'高度 · 16 位':specs[k].name,k,task==='pbr'||k==='color'));
      const packed=check(all,'RGBA 组合','rgba',false);channels.push(packed);
      if(task==='maps'&&document.documentElement.dataset.interface==='simple'){
        const more=element(all,'button','更多贴图');
        more.type='button';more.className='map-options';
        more.setAttribute('aria-expanded','false');
        function reveal(open){
          more.setAttribute('aria-expanded',String(open));
          more.textContent=open?'收起未选项':'更多贴图';
          // Selected channels remain visible even after collapsing the list.
          for(const input of channels)input.parentElement.hidden=!open&&input.value!=='color'&&!input.checked;
        }
        more.onclick=()=>reveal(more.getAttribute('aria-expanded')!=='true');
        all.addEventListener('change',()=>reveal(more.getAttribute('aria-expanded')==='true'));
        reveal(false);
      }
      const components=element(group,'div');components.hidden=true;
      const options=scalar.map(k=>[k,specs[k]?.name??(k==='white'?'白色 1':'黑色 0')]);
      for(const [i,label] of [...'RGBA'].entries())rgba.push(choice(components,label,options,['ao','roughness','metallic','alpha'][i]));
      packed.onchange=()=>components.hidden=!packed.checked;
      const note=element(group,'p','高度由 8 位烘焙结果转换为 16 位灰度 PNG。每个贴图组单独命名。');
      const height=channels.find(input=>input.value==='height');
      height.onchange=()=>note.hidden=!height.checked;
      height.onchange();
    }
    const summary=element(panel,'p'),report=element(panel,'output');report.setAttribute('role','status');
    function request(){
      return {task,id,revision,prefix:prefix.value.trim(),size:Number(size?.value),
        sources:sources.filter((_,i)=>boxes[i].checked),channels:channels.filter(c=>c.checked).map(c=>c.value),
        rgba:rgba.map(c=>c.value)};
    }
    if(maps)list.addEventListener('input',()=>{
      const names=request().sources;
      const slot=by('delivery-preview-slot');
      if(names.length&&!names.some(s=>s.name===slot.value)){
        slot.value=names[0].name;
        slot.dispatchEvent(new Event('change',{bubbles:true}));
      }
      dialog.dispatchEvent(new Event('delivery-task'));
    });
    panel.oninput=()=>{
      report.textContent='';
      try{
        const files=planFiles(request());
        summary.textContent=files.length+' 项 · '+files.slice(0,4).map(f=>f.name).join('、')+(files.length>4?' …':'');
        action.disabled=false;
      }catch(e){summary.textContent=e.message;action.disabled=true;}
    };
    panel.oninput();
    action.onclick=async()=>{
      if(worker||waiting){stop();report.textContent='已取消，本次没有下载文件';return;}
      try{
        const o=request(),{doc:current,busy,preview}=state();
        if(current.id!==id||current.revision!==revision)throw Error('工程已改变，请重新打开导出窗口');
        if(maps){
          const names=o.sources.map(s=>s.name);
          let ready=state().previewFor(names);
          if(!ready){
            if(busy)throw Error('请等待当前任务完成后再导出');
            action.textContent='取消导出';panel.inert=true;by('export-types').inert=true;
            report.textContent='正在生成 4K 预览，完成后自动导出…';
            const posting=waiting={check(){},cancel(){}};
            const ok=await preview(names);
            if(waiting!==posting)return;
            if(!ok)throw Error('无法生成 4K 预览，请重试');
            ready=await waitForPreview(id,revision,names);
            if(!ready||!waiting)return;
            waiting=null;
          }
          o.sources=o.sources.map(({name})=>{
            const main=name===doc.source.material,other=main?null:ready.textureSetBakes?.[name];
            const result=main?ready.paintReport:other?.report;
            if(!result||result.draft||result.revision!==revision||result.protectedTexelsWritten||result.uv_unchanged===false)
              throw Error(name+' 的贴图预览无效，请重新生成');
            const urls=main?{...ready.materialUrls,color:ready.colorUrl}:Object.fromEntries(keys.map(k=>[k,
              '/api/projects/'+id+'/jobs/'+ready.id+'/files/paint/'+other.directory+'/'+specs[k].file]));
            return {name,urls,hashes:result.files};
          });
        }
        const job=worker=new Worker(new URL('./chromove-purpose-worker.mjs',import.meta.url),{type:'module'});
        action.textContent='取消导出';panel.inert=true;by('export-types').inert=true;
        job.onerror=()=>{if(job===worker){stop();report.textContent='导出中断，请减少数量重试';}};
        const done=new Promise(resolve=>{complete=resolve});
        job.onmessage=({data})=>{
          if(job!==worker)return;
          if(data.message){report.textContent=data.message;return;}
          if(data.error){stop();report.textContent=data.error;return;}
          const latest=state().doc;
          if(latest?.id!==id||latest.revision!==revision){stop();report.textContent='工程已变化，请重新导出';return;}
          const a=element(panel,'a');a.href=URL.createObjectURL(data.blob);a.download=data.name;
          a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
          stop({bytes:data.blob.size});
          report.textContent='回读通过 · '+data.count+' 项 · '+data.name;
        };
        job.postMessage(o);return done;
      }catch(e){stop();report.textContent=e.message;}
    };
  };
}