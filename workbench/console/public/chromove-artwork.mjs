import {translate as uiLabel} from './workbench-language.mjs';
// SPDX-License-Identifier: GPL-3.0-only
import {submitArtwork} from './chromove-master.mjs';
import {instanceDialog} from './chromove-instances.mjs';
const sessions=new Map();
export const targetLayers=doc=>[doc.paint,...Object.values(doc.paint.textureSets??{})].flatMap(s=>s.layers);
function sessionKey(project,id){return 'chromove-artwork:'+project+':'+id;}
// The project owns links. Browser storage is only used to recover older projects.
function populate(doc,rows){
  for(const [key,link] of sessions)if(link.project===doc.id)sessions.delete(key);
  for(const row of rows){
    const dest=row.target&&targetLayers(doc).find(l=>l.id===row.target.id);
    const name=doc.paint.assets[row.source]?.name??doc.paint.imageDocuments[row.documentId]?.name??'素材';
    const link={...row,project:doc.id,name:name.replace(/\.[^.]+$/,'').slice(0,74),workspace:'material',
      target:dest?{...row.target,name:dest.name}:null};
    sessions.set(sessionKey(doc.id,row.documentId),link);
  }
}
export function artworkLink(project,id){
  return sessions.get(sessionKey(project,id))??null;
}
// Reuse an exported document only while it still describes the exported pixels.
async function signature(image){
  const bytes=new TextEncoder().encode(JSON.stringify(image));
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
}
function bitmapBlob(canvas){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('无法生成 PNG')),'image/png'));
}
async function readBlob(response){
  if(response.status===204)throw Error('图像刚刚发生变化，请等待保存完成再试');
  if(!response.ok)throw Error((await response.json().catch(()=>null))?.error||'图片读取失败');
  return response.blob();
}
export function createArtworkTools({read,system,eligible,run,api,pngData,selectAsset,selectLayer,notify}){
  const endpoint=id=>'/api/projects/'+id+'/paint';
  async function restore(doc){
    populate(doc,[]);
    const url=endpoint(doc.id)+'/artwork-links';
    let state=await api(url);
    if(!state.exists){
      const legacy=[];
      for(const id of Object.keys(doc.paint.imageDocuments??{})){
        try{
          const link=JSON.parse(localStorage.getItem(sessionKey(doc.id,id)));
          if(link?.project===doc.id&&link.documentId===id)legacy.push(link);
        }catch{}
      }
      if(legacy.length)state=await api(url,{revision:doc.revision,legacy});
    }
    populate(doc,state.links);
  }
  async function remember(link,doc=read()){
    const url=endpoint(link.project)+'/artwork-links';
    const state=await api(url,{revision:doc.revision,link});
    populate(doc,state.links);
    sessions.set(sessionKey(link.project,link.documentId),link);
  }
  function check(link){
    const doc=read();
    if(!doc||doc.id!==link.project)throw Error('请切回原工程');
    if(link.target){
      const current=targetLayers(doc).find(l=>l.id===link.target.id);
      if(!eligible(current)||current.image!==link.target.image)throw Error('原贴花已更换、隐藏或锁定，仍可另存素材');
    }
  }
  function linkFor(asset,layer){
    const doc=read();
    if(!doc?.paint.assets[asset])throw Error('请先选中图片');
    const link={project:doc.id,workspace:system().areas.name,source:asset,
      name:doc.paint.assets[asset].name.replace(/\.[^.]+$/,'').slice(0,74),
      target:layer?{id:layer.id,image:asset,name:layer.name}:null};
    check(link);return link;
  }
  async function safe(fn){
    try{
      if(system().hasDecalDraft())throw Error('请先确认或取消贴花变换');
      await fn();
    }catch(error){notify(error.message);}
  }
  function manage(asset,layer){
    const doc=read();
    if(!doc||!asset)return notify('请先选择素材');
    const independent=item=>[...sessions.values()].some(link=>link.project===doc.id&&link.independent&&
      link.target?.id===item.id&&link.target.image===item.image&&doc.paint.imageDocuments?.[link.documentId]);
    instanceDialog(doc,asset,layer,{read,eligible,independent,
      references:()=>api(endpoint(doc.id)+'/assets/'+asset+'/references'),
      locate(name,id){system().project.selectTextureSet(name,id);if(name===doc.source.material)selectLayer(id);},
      edit(items,copy){const first=items.find(l=>l.id===layer?.id)??items[0];return open(asset,first,copy,items.map(l=>l.id));},
      async relink(items,file,origin){
        const bitmap=await createImageBitmap(file);
        let data;
        try{
          if(Math.max(bitmap.width,bitmap.height)>8192)throw Error('图片边长不能超过 8192');
          const c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;
          c.getContext('2d').drawImage(bitmap,0,0);data=await pngData(file.type==='image/png'?file:await bitmapBlob(c));
        }finally{bitmap.close();}
        if(read()?.id!==origin.id||read().revision!==origin.revision)throw Error('工程已变化，请重新选择');
        const message=document.createElement('output');
        let installed;
        if(!await run(async()=>{
          const result=await submitArtwork(body=>api(endpoint(doc.id)+'/assets',body),{revision:doc.revision,name:file.name,data,
            decalTarget:{id:items[0].id,image:asset,ids:items.map(l=>l.id)}});
          installed=result.asset.id;
          await restore(result.document);return result.document;
        },message))throw Error(message.textContent||'请先结束当前编辑');
        return installed;
      }
    });
  }
  function open(asset,layer,forceNew=false,members){
    return safe(async()=>{
      let link=linkFor(asset,layer);
      const editor=system(),doc=read();
      if(editor.areas.editors().some(e=>e.isEditing?.()))throw Error('请先完成当前编辑');
      const documents=doc.paint.imageDocuments??{};
      const linked=[...sessions.values()].reverse().filter(item=>item.project===doc.id&&Object.hasOwn(documents,item.documentId));
      const match=!forceNew&&linked.find(prev=>prev.target?.id===layer?.id&&
        (layer?prev.target.image===asset:prev.source===asset||prev.output===asset));
      const source=linked.find(prev=>prev.output===asset&&prev.signature);
      if(forceNew&&layer)link.independent=true;
      if(members)link.members=members;
      let layerId;
      if(match){
        link={...match,workspace:link.workspace,members:members??[layer?.id].filter(Boolean)};
        if(members||match.members?.length>1)await remember(link,doc);
      }
      else{
        const ok=await run(async()=>{
          const existing=source&&documents[source.documentId];
          const original=doc.paint.assets[asset],{width,height}=original,side=Math.max(width,height);
          const clone=existing&&await signature(existing)===source.signature;
          if(clone||side<=4096&&(!doc.paint.workingColorSpace||doc.paint.workingColorSpace==='srgb')){
            const documentId=crypto.randomUUID(),name=link.name+' · 副本';
            layerId=crypto.randomUUID();
            const operations=clone?
              [{op:'image',action:'duplicate',documentId:source.documentId,newDocumentId:documentId}]:
              [{op:'image',action:'create',documentId,patch:{name,colorSpace:'srgb',width,height}},
               {op:'image',action:'addLayer',documentId,layerId,kind:'image',
                patch:{asset,name:original.name,x:.5,y:.5,scale:side/4096}},
               {op:'image',action:'addLayer',documentId,layerId:crypto.randomUUID(),kind:'pixel'}];
            const result=await api(endpoint(doc.id)+'/commands',{revision:doc.revision,operations});
            if(clone)layerId=result.paint.imageDocuments[documentId].layers.at(-1)?.id;
            link.documentId=documentId;
            await remember(link,result);
            return result;
          }
          const blob=await readBlob(await fetch(endpoint(doc.id)+'/assets/'+asset));
          check(link);
          const result=await api(endpoint(doc.id)+'/assets',{revision:doc.revision,name:link.name+' · 副本.png',
            data:await pngData(blob),inputFormat:'png',openWorkingSpace:'auto'});
          link.documentId=result.documentId;layerId=result.layerId;
          await remember(link,result.document);
          return result.document;
        });
        if(!ok||!link.documentId)return;
      }
      sessions.set(sessionKey(link.project,link.documentId),link);
      if(read()?.id!==link.project)return;
      const paired=link.target&&editor.areas.editors().some(e=>e.kind==='uv')&&editor.areas.editors().some(e=>e.kind==='viewport');
      editor.openImage(link.documentId);
      if(editor.areas.name!=='drawing')throw Error('副本已保留，请结束当前操作再打开');
      const image=read().paint.imageDocuments[link.documentId];
      editor.project.selectImage({documentId:link.documentId,layerId:layerId||(image.layers.length===2&&image.layers[0].kind==='image'&&image.layers[1].kind==='pixel'&&!image.layers[1].raster&&!image.layers[1].strokes?.length?image.layers[0]:image.layers.at(-1))?.id||null,target:'pixels'},undefined,{force:true,reveal:true});
      if(paired)editor.showArtworkModel?.();
    });
  }
  function back(link){
    const editor=system();
    if(read()?.id!==link.project||!editor.areas.switchWorkspace(link.workspace==='material'?'material':'modeling')){
      notify('请先确认当前编辑，素材文档仍保留在素材画布');return;
    }
    if(link.target){
      const slot=Object.keys(read().paint.textureSets??{}).find(name=>read().paint.textureSets[name].layers.some(l=>l.id===link.target.id));
      if(read().paint.layers.some(l=>l.id===link.target.id))selectLayer(link.target.id);
      else if(slot)editor.project.selectTextureSet(slot,link.target.id);
    }
    if(!link.target)editor.areas.openEditor('library',{reuse:'shader'});
    editor.project.setEditorDomain('material');
    editor.focusModel();
  }
  async function publish(link,generate,apply,output){
    const source=read(),id=source.id,revision=source.revision;
    if(apply&&!link.target)throw Error('当前文档没有可用的回贴目标，请先存为素材');
    const goal=apply?link:{...link,target:null};
    check(goal);
    let result;
    const saved=await run(async()=>{
      const blob=await generate(revision);
      const data=await pngData(blob);
      check(goal);
      result=await submitArtwork(body=>api(endpoint(id)+'/assets',body),{revision,name:link.name+(link.source?' · 修改版.png':'.png'),data,decalTarget:goal.target?
        {id:goal.target.id,image:goal.target.image,ids:goal.members?.length?goal.members:undefined}:undefined});
      return result.document;
    },output);
    if(!saved||!result||read()?.id!==id)return false;
    const asset=result.asset.id;
    if(link.documentId){
      if(apply)link.target.image=asset;
      else if(link.target&&!targetLayers(result.document).some(l=>l.id===link.target.id&&l.image===link.target.image))
        link={...link,target:null};
      link.output=asset;
      link.signature=await signature(source.paint.imageDocuments[link.documentId]);
      await remember(link,result.document);
    }
    if(link.documentId&&(apply||!link.target))back(goal);
    selectAsset(asset);
    return true;
  }
  async function finish(documentId,mode,output){
    const editor=system(),doc=read(),image=doc?.paint.imageDocuments?.[documentId];
    if(!image)return;
    const link=artworkLink(doc.id,documentId)??{project:doc.id,documentId,workspace:'material',target:null,name:image.name.slice(0,74)};
    if(mode==='back'){back(link);return;}
    try{
      if(editor.areas.editors().some(e=>e.isEditing?.())||editor.strokeSaveStatus().some(s=>s.pending))
        throw Error('请先确认绘制操作，等待笔触保存完成');
      if(editor.project.imageContext?.documentId!==documentId)throw Error('请选中需要输出的素材文档');
      output.textContent='正在合成…';
      const ok=await publish(link,async revision=>readBlob(await fetch(endpoint(link.project)+'/image-export',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({revision,documentId,outputSpace:image.colorSpace==='linear'?'linear':'srgb'})})),mode==='apply',output);
      if(ok)output.textContent='已保存到项目库';
      else if(['正在合成…',uiLabel('正在合成…')].includes(output.textContent))output.textContent='请等待当前保存完成';
    }catch(error){output.textContent=error.message;output.title=error.message;}
  }
  function quick(asset,layer){
    return safe(async()=>{
      const link=linkFor(asset,layer);
      const blob=await readBlob(await fetch(endpoint(link.project)+'/assets/'+asset));
      const bitmap=await createImageBitmap(blob);
      try{check(link);quickEditor(bitmap,link,async(generate,apply,output)=>{
        return publish(link,generate,apply,output);
      });}catch(error){bitmap.close();throw error;}
    });
  }
  // Export the isolated vector document, preserving its original full canvas.
  // Do not create a round-trip target or change the selected material layer.
  async function stashPath(documentId,materialId){
    const doc=read(),image=doc?.paint.imageDocuments?.[documentId];
    if(!image||!doc.paint.layers.some(l=>l.id===materialId&&l.documentMaps?.color===documentId))
      throw Error('当前路径已经改变，请重新选择');
    const {revision,id}=doc;
    let asset;
    const ok=await run(async()=>{
      const blob=await readBlob(await fetch(endpoint(id)+'/image-export',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({revision,documentId,outputSpace:image.colorSpace==='linear'?'linear':'srgb'})}));
      const data=await pngData(blob);
      if(read()?.id!==id||read().revision!==revision)throw Error('工程已变化，请重新保存素材');
      const result=await api(endpoint(id)+'/assets',{revision,name:image.name.slice(0,74)+'.png',data});
      asset=result.asset.id;return result.document;
    });
    if(!ok||read()?.id!==id)return;
    notify('路径已另存为项目图片，原路径仍可编辑');
    return asset;
  }
  async function revealDesign(documentId,asset,layer){
    const doc=read(),editor=system();
    const link=linkFor(asset,null);
    if(layer&&eligible(layer))link.target={id:layer.id,image:layer.image,name:layer.name};
    await remember({...link,documentId});
    if(read()?.id!==doc.id)return;
    editor.openImage(documentId);
    editor.project.selectImage({documentId,layerId:doc.paint.imageDocuments[documentId].layers[0].id,target:'pixels'},
      undefined,{force:true,reveal:true});
  }
  return {restore,open,quick,finish,stashPath,revealDesign,manage};
}

// Keep clipped areas transparent. Scaling the bitmap within its frame never changes the projector.
function quickEditor(bitmap,link,publish){
  const dialog=document.createElement('dialog');
  dialog.className='artwork-dialog';dialog.setAttribute('aria-label','快速修图');
  dialog.innerHTML=`
    <header><strong>快速修图</strong><span></span><button data-do="cancel">取消</button></header>
    <div class="artwork-body">
      <div class="artwork-preview"><canvas aria-label="拖框保留区域"></canvas></div>
      <section>
        <b>翻转图案</b>
        <div><button data-do="x">水平镜像</button><button data-do="y">垂直镜像</button></div>
        <b>独立缩放</b>
        <label>宽度 <input type="range" min="10" max="200" value="100"><output></output></label>
        <label>高度 <input type="range" min="10" max="200" value="100"><output></output></label>
        <small>以中心为基准，超出画布会被裁掉。</small>
        <b>裁切</b><small>在左侧拖框保留图案，框外变透明。保留画布和落点。</small>
        <div><button data-do="uncrop">清除裁框</button><button data-do="reset">全部重置</button></div>
      </section>
    </div>
    <footer><output role="status"></output><button data-do="copy">另存素材</button><button class="art-primary" data-do="apply">原位回贴</button></footer>`;
  const get=key=>dialog.querySelector('[data-do="'+key+'"]');
  const canvas=dialog.querySelector('canvas'),[width,height]=dialog.querySelectorAll('input');
  const output=dialog.querySelector('footer output');
  const w=bitmap.width,h=bitmap.height,ratio=Math.min(1240/w,920/h);
  canvas.width=Math.max(1,Math.round(w*ratio));canvas.height=Math.max(1,Math.round(h*ratio));
  canvas.style.aspectRatio=w+'/'+h;
  dialog.querySelector('header span').textContent=link.name+' · '+w+' × '+h;
  get('apply').hidden=!link.target;
  if(!link.target)get('copy').className='art-primary';
  let sx=1,sy=1,box=null,drag=null,saving=false;
  function draw(target,preview){
    const ctx=target.getContext('2d');
    ctx.clearRect(0,0,target.width,target.height);ctx.save();
    ctx.scale(target.width,target.height);
    if(box){
      ctx.beginPath();ctx.rect(...box);ctx.clip();
    }
    ctx.translate(.5,.5);ctx.scale(sx*width.valueAsNumber/100,sy*height.valueAsNumber/100);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,-.5,-.5,1,1);ctx.restore();
    if(!preview)return;
    if(box){ctx.strokeStyle='#8dc9ff';ctx.lineWidth=2*target.width/Math.max(1,target.clientWidth);ctx.strokeRect(...box.map((n,i)=>n*(i%2?target.height:target.width)));}
    for(const field of [width,height])field.nextElementSibling.textContent=field.value+'%';
    get('x').setAttribute('aria-pressed',String(sx<0));get('y').setAttribute('aria-pressed',String(sy<0));
    get('uncrop').disabled=!box;output.textContent=link.target?'目标 · '+link.target.name:'原图保留在项目库';
  }
  const refresh=()=>draw(canvas,true);
  const point=event=>{
    const r=canvas.getBoundingClientRect(),clamp=n=>Math.min(1,Math.max(0,n));
    return [clamp((event.clientX-r.left)/r.width),clamp((event.clientY-r.top)/r.height)];
  };
  canvas.onpointerdown=e=>{
    if(e.button||saving||drag)return;
    canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,at:point(e),before:box};e.preventDefault();
  };
  canvas.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    const [a,b]=drag.at,[x,y]=point(e);
    box=[Math.min(a,x),Math.min(b,y),Math.abs(x-a),Math.abs(y-b)];refresh();
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{
    if(drag?.id!==e.pointerId)return;
    if(e.type==='pointerup')canvas.onpointermove(e);
    if(e.type!=='pointerup'||!box||box[2]*w<1||box[3]*h<1)box=drag.before;
    drag=null;refresh();
  };
  get('x').onclick=()=>{sx=-sx;refresh();};get('y').onclick=()=>{sy=-sy;refresh();};
  get('uncrop').onclick=()=>{box=null;refresh();};
  get('reset').onclick=()=>{sx=sy=1;box=null;width.value=height.value=100;refresh();};
  width.oninput=height.oninput=refresh;
  get('cancel').onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(saving)e.preventDefault();};
  dialog.onclose=()=>{bitmap.close();dialog.remove();};
  async function save(apply){
    if(saving||drag)return;
    saving=true;dialog.inert=true;output.textContent='正在保存…';
    try{
      const ok=await publish(async()=>{
        const result=document.createElement('canvas');result.width=w;result.height=h;draw(result,false);
        return bitmapBlob(result);
      },apply,output);
      if(ok)dialog.close();else if(['正在保存…',uiLabel('正在保存…')].includes(output.textContent))output.textContent='请等待当前保存完成';
    }catch(error){output.textContent=error.message;}
    finally{dialog.inert=false;saving=false;}
  }
  get('copy').onclick=()=>save(false);get('apply').onclick=()=>save(true);
  document.body.append(dialog);dialog.showModal();
  const bounds=new ResizeObserver(([e])=>{
    const scale=Math.min(e.contentRect.width/w,e.contentRect.height/h);
    canvas.style.width=w*scale+'px';canvas.style.height=h*scale+'px';
  });
  bounds.observe(canvas.parentElement);dialog.addEventListener('close',()=>bounds.disconnect(),{once:true});refresh();
}