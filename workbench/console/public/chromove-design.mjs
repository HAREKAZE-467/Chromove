import {localizePanel} from './workbench-language.mjs';
import {layerNames,layerInstruction,buildRow,composite,inspectRedraw} from './chromove-semantic.mjs';
import {directions,directionPrompt,compareArt,modelProof,history as artHistory} from './chromove-art-direction.mjs';
import {review as artReview} from './chromove-review.mjs';
import {projectPrompt} from './chromove-brief.mjs';
import {creativeFetch,connected,selection as activeModel} from './chromove-connections.mjs';
// SPDX-License-Identifier: GPL-3.0-only
import {previewDecalCandidate} from './chromove-candidate.mjs';
import {documentClip} from './image-document-size.mjs';
import {draft,best} from './chromove-design-layout.mjs';
import {layout} from './chromove-design-view.mjs';
import {designJob} from './chromove-design-job.mjs';
import {region,rectMask,combine,extract,extend,repaint,autoRegions,split,stack,audit,raster} from './chromove-design-pixels.mjs';
import {draw,read,canvas,fit,png,pack,picture,maskImage,thumbnail,archive,download,prepareInput,restoreEdit} from './chromove-design-io.mjs';
import {defaults,settings,recipe,storeKey,names,examples} from './chromove-design-flow.mjs';
import {usageErrors,usageLine} from './chromove-usage.mjs';
import {removeBackdrop} from './chromove-image-tools.mjs';

const editable=a=>a.purpose!=='selection';
const rgb=s=>s.slice(1).match(/../g).map(n=>parseInt(n,16));
const palette=['#d78853','#638fad','#a887aa','#cfb876','#77a393','#b1615d'];
const array=(a)=>new Uint8Array(a.width*a.height);
const choice=(el,entries,value)=>{
  el.replaceChildren(...entries.map(([key,name])=>new Option(name,key)));
  if(value!=null)el.value=value;
};
export function designStudio(hooks){
  const dialog=document.createElement('dialog');dialog.id='chromove-design';
  dialog.style.cssText='width:min(1280px,96vw);height:min(860px,94vh);max-width:96vw;max-height:94vh;margin:auto;padding:0;overflow:hidden;background:#242424;border:1px solid #534e48;border-radius:10px;box-shadow:0 18px 72px #000b';
  const host=document.createElement('div');host.style.height='100%';
  const tree=host.attachShadow({mode:'open'});localizePanel(tree);tree.innerHTML=layout;dialog.append(host);document.body.append(dialog);
  const $=id=>tree.getElementById(id),value=id=>$(id).value,msg=s=>$('status').textContent=s;
  const remotePanel=$('service').closest('details');
  remotePanel.hidden=$('identify').hidden=true;
  fetch('/api/automation/capabilities',{cache:'no-store'}).then(r=>r.ok&&r.json()).then(caps=>{
    if(caps?.imageModels===true)remotePanel.hidden=$('identify').hidden=false;
  }).catch(()=>{});
  const click=(id,fn)=>$(id).onclick=()=>void safe(fn);
  let origin,source,target,list=[],index=0,selection,protect,guide,undo=[],anchor,layers=[],parts,selected=-1;
  let tab='input',busy=false,version=0,flow=[],cursor=0,last,pending,timer,painting;
  let pixelController;
  async function processImage(job,image,...args){
    pixelController=new AbortController();
    try{return await designJob(job,image,args,pixelController.signal);}
    finally{pixelController=null;}
  }
  const a=()=>list[index]?.image;
  const base=()=>'/api/projects/'+origin.id+'/paint';
  const owner=crypto.randomUUID();
  const tool=()=>value('tool');
  const mask=()=>region(a(),{selection,protect,area:guide?.allowed});
  const active=()=>tab==='layers'&&anchor&&a()===anchor;
  const current=()=>{
    if(!origin||origin.id!==hooks.read()?.id||origin.revision!==hooks.read()?.revision)
      throw Error('工程已变化，请重新载入源图');
  };
  async function safe(fn){
    if(busy)return;
    busy=true;
    const key=version;
    const body=tree.querySelector('.body');
    body.inert=true;
    try{await fn();}
    catch(e){if(key===version){msg(e.message);if(pending)$('progress').textContent=e.message;}}
    finally{busy=false;body.inert=!!pending;}
  }
  function params(){
    const p={};
    for(const [k,v] of Object.entries(defaults))p[k]=typeof v==='boolean'?$(k).checked:typeof v==='number'?$(k).valueAsNumber:value(k);
    return settings(p);
  }
  function set(p){for(const [k,v] of Object.entries(settings(p)))$(k)[typeof v==='boolean'?'checked':'value']=v;}
  function resize(){
    const c=$('art'),stage=$('stage'),ratio=Number(value('zoom'))||Math.min((stage.clientWidth-28)/c.width,(stage.clientHeight-28)/c.height);
    c.style.width=Math.max(1,c.width*ratio)+'px';c.style.height=Math.max(1,c.height*ratio)+'px';
  }
  new ResizeObserver(resize).observe($('stage'));
  function render(){
    if(!a())return;
    const src=a(),c=$('art'),check=value('check'),show=active()&&parts;
    let pic=active()&&check==='visible'&&redrawing?.preview||src;
    if(show){
      if(check==='visible')pic=parts.redrawn?composite(parts.rows):stack(parts.rows);
      if(check==='base')pic=parts.rows[0].image;
      if(check==='all')pic=parts.full;
      if(check==='diff')pic=parts.qc.diff;
    }
    draw(pic,c);
    const g=c.getContext('2d');
    function tint(m,color){if(m)g.drawImage(draw(maskImage(src,m,color)),0,0);}
    if(show){
      if(check==='holes')tint(parts.holes,[240,150,50,175]);
      if(check==='edges')tint(parts.edges,[238,55,98,180]);
    }else if(tab==='input'){
      const other=list[+value('against')]?.image,w=Math.round(src.width*value('wipe')/100);
      if(w&&other){
        g.drawImage(draw(fit(other,src,value('fit'))),0,0,w,src.height,0,0,w,src.height);
        g.fillStyle='#efac78';g.fillRect(w,0,1,src.height);
      }
      tint(guide?.[value('overlay')],[255,202,114,150]);
    }
    if(redrawing&&active()&&redrawing.allowed&&check==='original'){
      tint(redrawing.allowed.map(v=>1-v),[243,75,82,130]);
    }else if(!redrawing&&(!show||check==='visible'||check==='original')){
      tint(selection,[76,211,231,100]);tint(protect,[243,75,82,130]);
    }
    $('info').textContent=src.width+' × '+src.height+' px　'+list[index].label+(guide?' · 俯视范围':'');
    $('art-proof').disabled=$('art-copy').disabled=!target||!aligned()||!!redrawing;
    $('apply').hidden=!target;
    $('apply').disabled=!target||!aligned()||!!show||!!redrawing;
    for(const k of ['uv','model-place']){$(k).hidden=!!target;$(k).disabled=!!show||!!redrawing;}
    $('apply').title=target?'只更新原贴花图片，尺寸和位置不变':'从 2D 或 3D 图片贴花右键进入可回贴';
    $('save').disabled=!!show||!!redrawing;
    $('undo').disabled=!!redrawing||!undo.length;
    for(const id of ['clear','unprotect','selection','guides','noguide'])$(id).disabled=!!redrawing;
    $('drop').disabled=index===0;
    $('redo').disabled=!last;
    resize();
  }
  function aligned(){
    const orig=list[0]?.image;return orig&&orig.width===a().width&&orig.height===a().height;
  }
  function page(id){
    tab=id;
    for(const b of tree.querySelectorAll('[data-tab]')){
      const on=b.dataset.tab===id;$(b.dataset.tab).hidden=!on;b.setAttribute('aria-pressed',on);
    }
    tree.querySelector('aside').scrollTop=0;
    render();
  }
  for(const b of tree.querySelectorAll('[data-tab]'))b.onclick=()=>page(b.dataset.tab);
  for(const k of ['wipe','against','fit','check','overlay','zoom'])$(k).oninput=render;
  $('tool').onchange=()=>{$('brush').hidden=!['brush','guard','erase'].includes(tool());};
  $('swatches').replaceChildren(...palette.map(x=>new Option(x,x)));
  function resetMasks(){clearTrial();selection=protect=guide=null;undo=[];$('overlay').value='';}
  let redrawing=null;
  function showRedraw(){
    const job=redrawing;
    for(const k of ['redraw-start','local-layers'])$(k).hidden=!!job;
    for(const k of ['redraw-names','redraw-provider','redraw-notes'])$(k).disabled=!!job;
    $('redraw-stop').hidden=!job;
    $('redraw-ack').hidden=!parts?.redrawn;
    $('redraw-accept').checked=false;
    $('redraw-state').textContent='';
    $('redraw-steps').replaceChildren();
    if(!job)return;
    const done=job.rows.filter(Boolean).length;
    $('redraw-state').textContent=done+' / '+job.names.length+' 层 · '+job.model+
      (parts?.redrawn?' · 请逐层开关并检查差异':' · 每层单独确认发送，可单独重做');
    job.names.forEach((name,i)=>{
      const b=document.createElement('button');
      b.textContent=(job.rows[i]?'重做':'生成')+' '+(i+1)+' · '+name;
      b.dataset.redraw=i;
      b.onclick=()=>void safe(()=>review({op:'redraw',index:i},false));
      $('redraw-steps').append(b);
    });
  }
  async function providers(){
    const {services}=await api('catalog');
    return services.filter(s=>s.state==='ready'&&s.models.edit);
  }
  async function listProviders(){
    const available=await providers();
    if(redrawing||!dialog.open)return;
    const options=available.map(s=>[s.id,({codex:'本机 Codex',local:'本机接口',compat:'兼容接口',openai:'OpenAI'})[s.id]+' · '+s.models.edit]);
    if(available.some(s=>s.id==='codex'))options.sort(([a],[b])=>Number(b==='codex')-Number(a==='codex'));
    choice($('redraw-provider'),options.length?options:[['','请在助手设置中连接图像模型']]);
  }
  click('redraw-start',async()=>{
    locked();current();
    const allowed=selection||protect||guide?mask():null;
    const names=layerNames(value('redraw-names'));
    if(anchor.width*anchor.height*names.length>128*1024*1024)throw Error('图层总像素过多，请减少层数或分批处理');
    const service=value('redraw-provider');
    const provider=(await providers()).find(s=>s.id===service);
    if(!provider)throw Error('请在助手设置中连接支持改图的模型，再重新打开设计与拆层');
    if(layers.length&&!confirm('开始重绘会清空本次本地分层标记，继续吗？'))return;
    current();locked();
    redrawing={names,service,allowed,model:provider.models.edit,notes:value('redraw-notes').trim(),rows:Array(names.length).fill(null)};
    layers=[];parts=null;selected=-1;$('tree').replaceChildren();$('report').textContent='';
    showRedraw();render();await review({op:'redraw',index:0},false);
  });
  click('redraw-stop',()=>{
    if(redrawing?.rows.some(Boolean)&&!confirm('清除本次重绘结果？已写入的文档不会改变。'))return;
    unfreeze();freeze();msg('已清除重绘候选，未修改工程。');
  });
  function receiveLayer(q,pic){
    locked();
    const job=redrawing,i=q.step.index;
    if(!job||q.src!==anchor)throw Error('确认稿已变化，请重新开始');
    if(Math.abs(pic.width*anchor.height-pic.height*anchor.width)>Math.max(anchor.width,anchor.height))
      throw Error('返回画幅比例不同，请重做该层');
    const exact=pic.width===anchor.width&&pic.height===anchor.height;
    const image=exact?pic:fit(pic,anchor,'stretch');
    const row=buildRow(anchor,image,job.names[i],i,job.allowed);
    row.received=[pic.width,pic.height];row.sent=q.sent;
    row.resized=!exact;row.visible=job.rows[i]?.visible??true;
    job.rows[i]=row;job.preview=image;
    if(job.rows.every(Boolean)){
      parts=inspectRedraw(anchor,job.rows);
      parts.allowed=job.allowed;parts.provider=job.service;parts.model=job.model;
      const {changed,outline,alpha}=parts.qc;
      $('report').textContent='叠回差异 '+changed+' px · 轮廓 '+outline+' · Alpha '+alpha+
        ' · 缩放对齐 '+job.rows.filter(r=>r.resized).length+' 层。请检查文字、边缘和补全底图。';
      $('tree').replaceChildren(...parts.rows.map(r=>{
        const label=document.createElement('label'),eye=document.createElement('input');
        eye.type='checkbox';eye.checked=r.visible;
        eye.onchange=()=>{r.visible=eye.checked;$('check').value='visible';render();};
        label.append(eye,r.name);return label;
      }).reverse());
    }
    showRedraw();$('check').value='visible';render();
    msg(row.name+' 已返回 · '+pic.width+' × '+pic.height+(exact?'':' · 已按原画幅缩放')+
      (parts?' · 请检查合成结果':' · 正在预览这一层，请继续生成其他层'));
  }
  function unfreeze(){parts=null;redrawing=null;showRedraw();anchor=null;selected=-1;layers=[];$('tree').replaceChildren();$('report').textContent='';$('anchor').textContent='请先确认当前候选。';}
  function choose(n){
    const prev=a();if(!list[n])return;
    index=n;
    if(prev&&(prev.width!==a().width||prev.height!==a().height))resetMasks();
    if(anchor&&anchor!==a())unfreeze();
    choice($('against'),list.map((r,i)=>[i,r.label]),n===0?Math.min(1,list.length-1):0);
    $('wipe').value=0;
    $('strip').replaceChildren(...list.map((r,i)=>{
      const b=document.createElement('button'),img=new Image();img.src=r.thumb;img.alt='';
      b.append(img,r.label);b.setAttribute('aria-pressed',i===index);
      b.onclick=()=>{if(i!==index&&canSwitch())choose(i);};
      return b;
    }));
    render();
  }
  const canSwitch=()=>!redrawing&&!layers.length||confirm('切换候选会清空本次拆层标记，继续吗？');
  function add(image,label){
    if(list.length>=12||list.reduce((sum,r)=>sum+r.image.data.length,image.data.length)>384*1024*1024)
      throw Error('候选缓存已满，请先保存并删除不需要的候选');
    list.push({image,label,thumb:thumbnail(image)});
    choose(list.length-1);msg('已生成候选，工程未修改。');
  }
  click('drop',()=>{if(index&&canSwitch()){const i=index;choose(0);list.splice(i,1);choose(0);}});
  function mark(){
    undo.push([selection?.slice(),protect?.slice()]);
    if(undo.length>Math.min(12,Math.ceil(24000000/(a().width*a().height))))undo.shift();
  }
  click('clear',()=>{mark();selection=null;render();});
  click('unprotect',()=>{mark();protect=null;render();});
  click('undo',()=>{if(undo.length)[selection,protect]=undo.pop();render();});
  const art=$('art');
  function point(e){
    const {left,top,width,height}=art.getBoundingClientRect();
    return [Math.min(art.width-1,Math.max(0,Math.floor((e.clientX-left)*art.width/width))),
      Math.min(art.height-1,Math.max(0,Math.floor((e.clientY-top)*art.height/height)))];
  }
  function stroke(e){
    if(!painting||painting.id!==e.pointerId)return;
    const [x,y]=point(e),{x:x0,y:y0}=painting,{width:w,height:h}=art;
    if(tool()==='rect'){
      selection=rectMask(a(),[Math.min(x,x0)/w,Math.min(y,y0)/h,(Math.max(x,x0)+1)/w,(Math.max(y,y0)+1)/h]);
    }else{
      const r=Math.min(512,Math.max(.5,Number(value('brush'))/2)),steps=Math.max(1,Math.ceil(Math.hypot(x-x0,y-y0)/Math.max(1,r/2)));
      for(let t=1;t<=steps;t++){
        const u=Math.round(x0+(x-x0)*t/steps),v=Math.round(y0+(y-y0)*t/steps);
        for(let j=Math.max(0,Math.ceil(v-r));j<=Math.min(h-1,v+r);j++){
          const d=Math.floor(Math.sqrt(r*r-(v-j)**2));
          const from=j*w+Math.max(0,u-d),to=j*w+Math.min(w,u+d+1);
          if(tool()==='erase'){selection?.fill(0,from,to);protect?.fill(0,from,to);}
          else if(tool()==='guard')(protect??=array(a())).fill(1,from,to);
          else (selection??=array(a())).fill(1,from,to);
        }
      }
      painting.x=x;painting.y=y;
    }
    render();
  }
  art.onpointerdown=e=>{
    if(busy||e.button!==0||!a())return;
    if(redrawing){msg('重绘期间选区和保护范围已锁定，请先结束重绘再调整。');return;}
    const [x,y]=point(e);mark();
    if(['pick','wand'].includes(tool())){
      void safe(async()=>{
        const src=a(),key=version;
        const next=await processImage('colorMask',src,y*art.width+x,+value('tolerance'),tool()==='wand');
        if(key!==version||src!==a())return;
        current();selection=next;render();
      });
      return;
    }
    art.setPointerCapture(e.pointerId);painting={x,y,id:e.pointerId};stroke(e);
  };
  art.onpointermove=stroke;
  art.onpointerup=e=>{stroke(e);painting=null;};
  art.onpointercancel=()=>{painting=null;};
  click('selection',()=>{
    const clip=hooks.selection();
    if(!clip)throw Error('请先在工作台框选区域');
    let box=clip;
    if(source?.startsWith('doc:')&&hooks.drawing()===source.slice(4)){
      const frame=documentClip(hooks.read().paint.imageDocuments[source.slice(4)]);
      box=clip.map((v,k)=>(v-frame[k%2])/(frame[2+k%2]-frame[k%2]));
    }
    const mapped=rectMask(a(),box);
    if(!mapped.includes(1))throw Error('选区不在当前画布内');
    mark();selection=mapped;render();msg('已按画布比例载入矩形边界，请核对青色选区。');
  });
  function options(){
    const d=hooks.read(),rows=Object.entries(d.paint.assets).filter(([,v])=>editable(v)).map(([k,v])=>[k,v.name]);
    const docs=Object.entries(d.paint.imageDocuments??{}).map(([k,v])=>['doc:'+k,'素材画布 · '+v.name]);
    choice($('source'),[...rows,...docs],source);
    for(const id of ['ref','sketch'])choice($(id),[['','无'],...rows],value(id)||'');
  }
  async function asset(id){
    if(!id)throw Error('请先选择参考图');
    if(!id.startsWith('doc:'))return picture(hooks.url(id));
    const res=await fetch(base()+'/image-export',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({revision:origin.revision,documentId:id.slice(4),outputSpace:'srgb'})});
    if(!res.ok||res.status===204)throw Error('素材画布已变化，请重试');
    const url=URL.createObjectURL(await res.blob());
    try{return await picture(url);}finally{URL.revokeObjectURL(url);}
  }
  async function guides(ortho){
    const images={};
    for(const k of ['silhouette','receiver','protected'])images[k]=await picture(base()+'/guide/'+k);
    const dest=ortho?images.silhouette:a();
    const next={};
    for(const [k,v] of Object.entries(images)){
      if(Math.abs(v.width/v.height-dest.width/dest.height)>.002)throw Error('当前画幅与俯视图比例不同，请使用正交俯视');
      const img=fit(v,dest,'stretch'),m=array(dest);
      for(let i=0;i<m.length;i++)m[i]=+(img.data[i*4]>=128&&img.data[i*4+3]>0);
      next[k]=m;
    }
    next.allowed=next.receiver.map((v,i)=>+(v&&!next.protected[i]&&next.silhouette[i]));
    if(!next.allowed.includes(1))throw Error('当前模型没有可用俯视区域');
    current();
    if(ortho){
      target=null;list=[];resetMasks();unfreeze();last=null;
      add(maskImage(dest,next.allowed,[246,244,238,255]),'正交俯视');
    }
    guide=next;$('overlay').value='receiver';render();msg('已载入正交范围，未混入模型光影。请核对可绘区和保护区。');
  }
  click('ortho',()=>{if(canSwitch())return guides(true);});
  click('guides',()=>guides(false));
  click('noguide',()=>{guide=null;$('overlay').value='';render();});
  async function load(id,layer){
    const key=version,d=hooks.read();
    if(!id)throw Error('请先选择项目库素材或素材画布');
    const image=await asset(id);
    if(key!==version||d.id!==hooks.read()?.id||d.revision!==hooks.read()?.revision)throw Error('工程已更新');
    origin={id:d.id,revision:d.revision};source=id;target=layer;
    artPair=null;$('art-ballot').disabled=true;
    list=[];resetMasks();unfreeze();last=null;options();
    add(image,layer?.name||'原图');msg('在画布上框选范围，或直接处理整张图。');
  }
  click('load',()=>{if(canSwitch())return load(value('source'),null);});
  function freeze(){
    if(!a())throw Error('请先选择候选');
    if(anchor!==a()){unfreeze();anchor=a();}
    $('anchor').textContent='已确认 · '+list[index].label+'。以此图为拆层依据。';
    $('check').value='visible';render();
  }
  click('freeze',freeze);
  function locked(){
    if(!active())throw Error('请先确认当前稿');
  }
  function rebuild(){
    if(redrawing)throw Error('请先结束智能拆层');
    locked();
    const result=split(anchor,layers,$('fill').checked);
    for(const [i,r] of result.rows.entries())if(i&&!r.mask.includes(1))throw Error(r.name+' 已被完全覆盖，请缩小选区');
    result.full=stack(result.rows,true);result.qc=audit(anchor,result.full);
    parts=result;
    const {changed,outline,alpha,first}=result.qc;
    $('report').textContent='同画布 · 原点 (0, 0)　全层差异 '+changed+' px\n轮廓 '+outline+'　Alpha '+alpha+
      (first?'　首处 '+first.join(', '):'')+'\n推断补全 '+result.inferred+' px　待核对边缘 '+result.uncertain+
      ' px\n请隐藏前景核对底图。推断颜色不代表原始遮挡内容。';
    const treeRows=result.rows.map((r,i)=>{
      const label=document.createElement('label'),eye=document.createElement('input'),b=document.createElement('button');
      eye.type='checkbox';eye.checked=r.visible;eye.setAttribute('aria-label','显示'+r.name);
      eye.onchange=()=>{r.visible=eye.checked;if(i)layers[i-1].visible=eye.checked;$('check').value='visible';render();};
      b.textContent=r.name;b.disabled=!i;b.setAttribute('aria-pressed',i-1===selected);
      b.style.cssText='overflow:hidden;text-overflow:ellipsis';
      b.onclick=()=>{selected=i-1;$('name').value=r.name;mark();selection=layers[selected].mask.slice();rebuild();};
      label.append(eye,b);return label;
    });
    $('tree').replaceChildren(...treeRows.reverse());render();
  }
  function updateLayers(next,i){
    const old=layers,oldIndex=selected;
    layers=next;selected=i;
    try{rebuild();}
    catch(e){layers=old;selected=oldIndex;throw e;}
    selection=null;undo=[];$('name').value='';$('check').value='visible';render();
  }
  $('fill').onchange=()=>{try{if(active())rebuild();}catch(e){$('fill').checked=!$('fill').checked;msg(e.message);}};
  for(const action of ['add','replace','delete'])click(action,()=>{
    locked();
    const all=layers.slice();
    if(action!=='add'&&selected<0)throw Error('请选择前景层');
    if(action==='delete'){all.splice(selected,1);updateLayers(all,-1);return;}
    if(!selection)throw Error('请先框选、涂选或点击相近颜色');
    const i=action==='add'?all.length:selected;
    all[i]={name:value('name').trim()||all[i]?.name||'元素 '+(i+1),mask:mask(),visible:true};
    updateLayers(all,i);
  });
  function checked(){
    if(active()&&parts?.redrawn){
      if(!$('redraw-accept').checked)throw Error('请先核对合成和隐藏前景效果，再勾选确认');
      return parts;
    }
    if(!active()||!parts||!layers.length||parts.qc.changed)throw Error('请确认稿件并检查分层差异');
    return parts;
  }
  click('zip',async()=>{
    const p=checked();msg('正在生成同尺寸 PNG、蒙版和检查图…');
    await archive(anchor,p,p.full,p.redrawn?composite(p.rows):stack(p.rows),p.qc.diff);msg('分层 PNG 已生成。');
  });
  async function commit(kind){
    current();
    if(hooks.editing()||hooks.blocked())throw Error('请先完成当前编辑或接管任务');
    if(['apply','copy'].includes(kind)&&(!target||!aligned()))throw Error('回贴需要原贴花及相同画幅');
    let payload;
    if(redrawing&&kind!=='document')throw Error('请先保存分层或结束智能拆层');
    if(kind==='document'){
      const {rows}=checked();
      payload={source:png(anchor),base:png(rows[0].image),...(parts.redrawn?
        {redrawn:true,layers:rows.map((r,i)=>i?{name:r.name,data:png(r.image)}:{name:r.name})}:
        {layers:rows.map(r=>({name:r.name,bits:pack(r.mask)}))})};
    }else{
      const goal=['apply','copy'].includes(kind)?{id:target.id,image:target.image,...(kind==='copy'?{copy:true}:{})}:undefined;
      payload={data:png(a()),name:list[index].label.slice(0,70)+'.png',decalTarget:goal,
        ...(kind==='uv'?{placement:{x:.5,y:.5}}:{})};
    }
    if(payload.redrawn){
      const sizes=[payload.source.length,payload.base.length,...payload.layers.slice(1).map(l=>l.data.length)];
      if(Math.max(...sizes)>33554432||sizes.reduce((a,b)=>a+b,0)>112*1024*1024-8192)
        throw Error('分层图片超过工程写入限制，请先导出分层 PNG 保留结果');
    }
    const request={...payload,revision:origin.revision};
    const key=version;
    msg('正在写入工程…');
    const result=await hooks.write(origin.id,request,kind==='document',target);
    if(key!==version)return;
    if(!result)throw Error('未能写入，请检查工作台状态');
    origin.revision=result.document.revision;
    if(kind!=='save'){
      const link=target,next=afterPoster;
      reset();
      if(kind==='copy'&&next)await hooks.poster(next);
      if(kind==='document')await hooks.reveal(result.documentId,result.asset,link);
      if(['uv','model-place'].includes(kind))hooks.placeDesign(result.asset.id,kind==='uv');
      return;
    }
    source=result.asset.id;options();msg('候选已存入项目库，原图层保持不变。');
  }
  for(const k of ['apply','save','document','uv','model-place'])click(k,()=>commit(k));
  function record(step){
    if(flow.length<24)flow.push(step);
    last=step;drawFlow();render();
  }
  async function perform(op,remember=true){
    current();
    const src=a(),p=params(),step={op,params:p};
    if(['edit','generate','identify'].includes(op)){await review(step,remember);return;}
    if(op==='split'||op==='check'){
      page('layers');
      if(op==='split'){
        if(!active())throw Error('请先确认当前稿，再运行拆层步骤');
        if(layers.length&&!confirm('按颜色重新拆层会替换当前分层，继续吗？'))return;
        const groups=autoRegions(anchor,p.count,mask());
        if(!groups.length)throw Error('没有找到不同色组，请手动标记元素');
        updateLayers(groups.map((m,i)=>({name:'色块 '+(i+1),mask:m,visible:true})),-1);
      }else{checked();$('check').value='diff';render();}
    }else{
      if(!canSwitch())return;
      const m=mask();
      let result;
      if(op==='tone')result=repaint(src,m,rgb(p.color),p.tone/100);
      if(op==='repair'||op==='extract'){
        if(!selection)throw Error('请先选中要处理的范围');
        const key=version;
        result=op==='repair'?await processImage('repair',src,m):extract(src,m);
        if(key!==version||src!==a())return;
        current();
      }
      if(op==='reference'){
        const ref=await asset(value('ref'));current();
        result=combine(src,fit(ref,src,p.fit),m);
      }
      if(op==='remove'){
        const cut=raster(src.width,src.height,src.data.slice());
        removeBackdrop(cut.data,src.width,src.height,p.tolerance);result=combine(src,cut,m);
      }
      if(op==='extend'||op==='scale'){
        if(selection||protect||guide)throw Error('改画幅前请先清除选区、保护和俯视范围');
        if(op==='scale'&&Math.max(src.width,src.height)>2048)throw Error('放大后超过 4096 像素');
        result=op==='extend'?extend(src,p.border):fit(src,{width:src.width*2,height:src.height*2},'stretch');
      }
      add(result,names[op]);
    }
    if(remember)record(step);
  }
  for(const [k,op] of Object.entries({tint:'tone',reference:'reference',extract:'extract',repair:'repair',remove:'remove',
    scale:'scale',extend:'extend','edit-model':'edit',generate:'generate',identify:'identify',auto:'split'}))click(k,()=>perform(op));
  $('check').onchange=()=>{if(value('check')==='diff'&&parts)record({op:'check',params:params()});};
  let artPair,afterPoster;
  choice($('art-direction'),Object.entries(directions).map(([id,[name]])=>[id,name]));
  click('art-history',()=>artHistory(hooks.read()));
  click('art-proof',()=>{
    current();
    const doc=hooks.original();
    if(!target||![doc.paint,...Object.values(doc.paint.textureSets||{})].some(stack=>stack.layers.some(l=>l.id===target.id&&l.image===target.image)))
      throw Error('贴花已变化，请重新选择');
    return modelProof(doc,target,png(a()));
  });
  click('art-copy',()=>commit('copy'));
  click('art-generate',async()=>{
    current();
    if(!canSwitch())return;
    const doc=hooks.read(),src=a(),m=mask(),id=value('art-direction');
    const prompt=directionPrompt(value('art-brief'),id,!!value('ref'));
    if(list.length>10||list.reduce((n,r)=>n+r.image.data.length,2*src.data.length)>384*1024*1024)
      throw Error('请先移除部分候选，为两稿留出空间');
    const ref=value('ref')?await asset(value('ref')):null;
    const local=ref?draft({source:src,reference:ref,mask:m,theme:+value('theme'),strength:params().tone/100},1,1).image:
      repaint(src,m,rgb(value('color')),params().tone/100);
    const box=prepareInput(src,m,ref?[ref]:[]);
    current();
    const input=await picture('data:image/png;base64,'+box.data);
    const result=await artReview({doc,kind:'edit',source:'region',canvas:draw(input),title:'设计创作 · '+directions[id][0],prompt});
    if(!result){msg('已返回，未更改工程。可用参考图试排制作本地方案。');return;}
    current();
    const raw=await picture('data:image/png;base64,'+result.data);
    if(Math.abs(raw.width*box.h-raw.height*box.w)>Math.max(box.w,box.h))
      throw Error('返回画幅与选区不符，未拉伸或回贴。请调整参考或重新生成');
    const ai=restoreEdit(src,m,box,raw),qc=audit(src,ai,m);
    if(qc.outside||!ai.data.some((v,k)=>k%4===3&&v))throw Error('返回图为空或改变了保护区');
    const entries=[{name:'本地 · '+(ref?'参考试排':'配色'),image:local},{name:'AI · '+directions[id][0],image:ai}];
    for(const item of entries)item.technical='变更 '+audit(src,item.image,m).changed+' px · 保护区未改动';
    entries[1].technical+=' · '+result.origin.model+' · '+raw.width+' × '+raw.height;
    for(const item of entries)add(item.image,item.name);
    artPair=entries;$('art-ballot').disabled=false;
    msg('已保留两份候选。可盲选或在实模上核对，未写入工程。');
  });
  click('art-ballot',async()=>{
    current();if(!artPair||!canSwitch())return;
    if(artPair.some(item=>!list.some(r=>r.image===item.image)))throw Error('候选已删除，请重新生成');
    const result=await compareArt(hooks.read(),'design',artPair.map(r=>({...r,image:draw(r.image)})));
    if(!result)return;
    current();choose(list.findIndex(r=>r.image===artPair[result.choice].image));
    msg('已选 '+artPair[result.choice].name+' · 保留两稿，等待确认应用。');
  });
  let trial;
  const letters='ABC';
  for(const key of ['layout-pick','tone-pick'])choice($(key),[...letters].map((v,i)=>[i,v]));
  function clearTrial(){
    trial=null;$('arrange-result').hidden=true;$('auto-pick').checked=false;
    $('auto-row').hidden=hooks.mode()!=='autonomous';
  }
  for(const id of ['ref','theme'])$(id).addEventListener('change',clearTrial);
  click('propose',async()=>{
    current();
    if(!canSwitch())return;
    if(list.length+3>12||list.reduce((n,r)=>n+r.image.data.length,3*a().data.length)>384*1024*1024)
      throw Error('请先保存并移除部分候选，为三稿留出空间');
    const auto=hooks.mode()==='autonomous'&&$('auto-pick').checked;
    $('auto-pick').checked=false;
    const plan={source:a(),mask:mask(),theme:Number(value('theme')),strength:params().tone/100,
      reference:await asset(value('ref'))};
    current();
    const rows=[];
    for(let i=0;i<3;i++){
      msg('正在试排 '+letters[i]+' · '+(i+1)+' / 3');
      await new Promise(resolve=>setTimeout(resolve,0));current();
      rows.push(draft(plan,i,i));
    }
    const recommended=best(rows);
    const pick=auto?recommended.layout:0,start=list.length;
    for(const r of rows)add(r.image,'方案 '+letters[r.layout]);
    trial=plan;
    choose(start+pick);
    $('arrange-result').hidden=false;
    $('scores').textContent='可见面积保留率　'+rows.map(r=>letters[r.layout]+' '+(100*r.score).toFixed(1)+'%').join('　')+
      (auto?'\n已选 '+letters[pick]+'。保留率相同时优先居中。':'\n已停在选稿处，可独立组合构图和配色。');
    $('layout-pick').value=$('tone-pick').value=String(pick);
    msg(auto?'已选 '+letters[pick]+' · 等待确认，未回贴或导出':'三稿已就绪 · 等待选稿，工程未改变');
  });
  click('compose',()=>{
    current();if(!trial||!canSwitch())return;
    const i=Number(value('layout-pick')),j=Number(value('tone-pick'));
    const allowed=mask().map((v,k)=>v&trial.mask[k]);
    const result=draft({...trial,frame:trial.mask,mask:allowed},i,j);
    if(!result.score)throw Error('此构图完全落在保护区，请换一个构图');
    add(result.image,letters[i]+' 构图 · '+letters[j]+' 配色');
  });
  click('palette',()=>{
    const src=a(),m=mask(),p=params();
    if(!canSwitch())return;
    for(const color of [p.color,palette[1],palette[2]])add(repaint(src,m,rgb(color),p.tone/100),color);
  });
  click('mix',()=>{
    if(!selection||+value('against')===index)throw Error('请选择比较图并框选需要组合的区域');
    if(!canSwitch())return;
    add(combine(a(),fit(list[+value('against')].image,a(),value('fit')),mask()),'选区组合');
  });
  click('redo',()=>{if(last){set(last.params);return perform(last.op,false);}});
  async function api(action,data,signal){
    const r=await creativeFetch('/api/automation/images',{method:'POST',headers:{'Content-Type':'application/json','X-Chromove-Workspace':'images'},
      body:JSON.stringify({action,owner,...data}),signal});
    const result=await r.json();
    if(!r.ok)throw Error(usageErrors[result.code]||({review_expired:'预览已过期',rate_limit:'服务已限额',service_unconfigured:'请先在助手设置中配置服务',
      sensitive_text:'请移除敏感信息',invalid_model:'请检查模型名称',project_changed:'工程已变化',timeout:'等待超时'})[result.code]||'服务未完成请求，请核对用量与连接');
    return result;
  }
  function cancel(){
    clearTimeout(timer);
    if(pending){
      pending.controller?.abort();
      void api('cancel',{ticket:pending.ticket}).catch(()=>{});
    }
    pending=null;$('progress').textContent='';$('review').hidden=true;
    for(const item of tree.querySelectorAll('header,footer,.body'))item.inert=false;$('preview').removeAttribute('src');$('manifest').textContent='';
    $('approve').checked=false;$('send').disabled=true;
  }
  async function review(step,remember){
    const redraw=step.op==='redraw';
    if(redraw){locked();current();if(!redrawing)throw Error('请先开始拆层');}
    if(!redraw&&remotePanel.hidden)throw Error('该步骤需要尚未开放的图像模型。请改用本机修复或选区成层。');
    const identify=step.op==='identify',generate=step.op==='generate',kind=generate?'generate':'edit';
    if(identify){
      page('layers');locked();
      if(!value('name').trim())throw Error('请填写想选取的元素名称');
    }
    const assetId=source,service=redraw?redrawing.service:value('service'),src=a(),m=redraw?array(src).fill(1):mask();
    const prompt=redraw?layerInstruction(redrawing.names,step.index,redrawing.notes):identify?'只输出与输入对齐的黑白蒙版。将「'+value('name').trim()+'」的可见部分标为纯白，其余区域为纯黑，无文字。':value('prompt').trim();
    const input=guide&&list[0]?.label==='正交俯视'?{design:'top'}:
      assetId?.startsWith('doc:')?{design:assetId.slice(4)}:{asset:assetId};
    if(!service||!prompt)throw Error('请在修图页选择服务，生图或重绘还需填写要求');
    if(!redraw&&!identify&&!canSwitch())return;
    const {services}=await api('catalog');
    if(redraw&&!services.some(s=>s.id===service&&s.state==='ready'&&s.models.edit===redrawing.model))
      throw Error('模型连接已变化，请恢复原连接或重新开始');
    const model=redraw?redrawing.model:service==='codex'?activeModel().model:value('model').trim()||services.find(r=>r.id===service)?.models[kind];
    if(!model)throw Error('请填写模型名称');
    const extras=[];
    if(!redraw&&!identify&&!generate&&$('context').checked)for(const k of ['ref','sketch'])if(value(k))extras.push(await asset(value(k)));
    const box=prepareInput(src,m,extras);current();
    const enriched=redraw?prompt:await projectPrompt(origin.id,prompt);
    current();
    const result=await api('preview',{provider:service,kind,...(generate?{}:{...input,data:box.data}),prompt:enriched+
      (extras.length?'\n左侧为待修改区域，右侧仅作参考。只输出左侧对应的修改结果。':''),model,project:origin.id,revision:origin.revision});
    if(!dialog.open){void api('cancel',{ticket:result.ticket}).catch(()=>{});return;}
    pending={ticket:result.ticket,box,m,src,step,remember,
      sent:redraw?[result.reference.width,result.reference.height]:null};
    for(const item of tree.querySelectorAll('header,footer,.body'))item.inert=true;
    $('manifest').textContent=result.base+' · '+result.model+'\n'+result.prompt+'\n'+(generate?'文字生图 · 无图片附件':result.reference.width+' × '+result.reference.height+
      ' PNG · '+extras.length+' 张附加参考')+' · '+usageLine(result.budget);
    if(redraw&&redrawing.allowed)$('manifest').textContent+='\n将发送整幅确认稿，选区和保护区仅限制本机写入。';
    $('preview').hidden=generate;
    if(!generate)$('preview').src='data:image/png;base64,'+box.data;
    $('review').hidden=false;
    $('progress').textContent=redraw?'60 秒内确认当前层 · 原稿 '+src.width+' × '+src.height+' · 附图长边最多 2048 px · 结果按比例对齐':'60 秒内确认一次。返回图片将对齐至标记范围。';
    timer=setTimeout(()=>{cancel();msg('预览已过期，请重新核对。');},60000);
  }
  $('approve').onchange=()=>{$('send').disabled=!$('approve').checked;};
  $('cancel').onclick=()=>{cancel();msg('已取消。发送后中止仍可能产生费用。');};
  async function previewDecal(){
    if(!target||!aligned()||!hooks.candidate){msg('候选已生成。缺少原位坐标，可另存为素材。');return;}
    await previewDecalCandidate({project:origin.id,revision:origin.revision,textureSet:hooks.read().textureSetName,
      target,data:png(a()),hooks,valid:()=>dialog.open||!busy,commit:()=>commit('copy'),
      hide:()=>dialog.close(),back:()=>{dialog.showModal();resize();}});
  }
  click('send',async()=>{
    const q=pending;if(!q||!$('approve').checked)return;
    current();clearTimeout(timer);$('send').disabled=true;
    q.controller=new AbortController();$('progress').textContent='正在生成，等待服务返回…';
    try{
      const r=await api('send',{ticket:q.ticket,acceptUsage:true},q.controller.signal);
      const pictureOut=await picture('data:image/png;base64,'+r.data);
      if(q!==pending)return;
      current();
      if(q.step.op==='redraw')receiveLayer(q,pictureOut);
      else if(q.step.op==='identify'){
        const aligned=fit(pictureOut,{width:q.box.w,height:q.box.h},'stretch'),proposal=array(q.src);
        for(let j=0,k=0;j<q.box.h;j++)for(let i=0;i<q.box.w;i++,k+=4){
          const idx=(j+q.box.y)*q.src.width+i+q.box.x,d=aligned.data;
          if(q.m[idx]&&q.src.data[idx*4+3]&&d[k+3]>=128&&d[k]+d[k+1]+d[k+2]>=384)proposal[idx]=1;
        }
        if(!proposal.includes(1))throw Error('没有识别出可见元素，请手动标记');
        mark();selection=proposal;$('check').value='original';render();
        msg('模型只提供选区。核对青色范围，再用选区成层或重做所选层。');
      }else{
        const result=restoreEdit(q.src,q.m,q.box,pictureOut),qc=audit(q.src,result,q.m);
        if(qc.outside)throw Error('检测到范围外变化，已拒绝候选');
        add(result,names[q.step.op]);msg('改动 '+qc.changed+' px · 范围外变化 0 px · 尚未写入工程');
      }
      if(q.remember)record(q.step);
      if(q.step.op==='edit')await previewDecal().catch(()=>msg('无法还原贴花位置，保留候选供另存素材。'));
    }catch(e){if(q===pending)throw e;}
    finally{if(q===pending)cancel();}
  });
  function keyFor(kind,global=false){return storeKey(global?null:origin.id,kind);}
  function preference(global){const raw=localStorage.getItem(keyFor('prefs',global));return raw?settings(JSON.parse(raw)):null;}
  function drawFlow(){
    $('steps').replaceChildren(...flow.map(({op,params:p},i)=>{
      const b=document.createElement('button');b.textContent=(i+1)+'　'+names[op]+(p.stop?' · 停':'');
      b.setAttribute('aria-pressed',cursor===i);
      b.onclick=()=>void safe(async()=>{set(p);await perform(op,false);cursor=i+1;drawFlow();});
      return b;
    }));
    $('next').disabled=!flow.length;$('next').textContent=flow.length&&cursor===flow.length?'从头运行':'继续流程';
  }
  click('next',async()=>{
    if(cursor>=flow.length)cursor=0;
    while(cursor<flow.length){
      const s=flow[cursor];set(s.params);await perform(s.op,false);cursor++;drawFlow();
      if(s.params.stop||['edit','generate','identify','split'].includes(s.op))break;
    }
  });
  click('loadflow',()=>{
    const k=value('template');
    const steps=k==='fix'&&remotePanel.hidden?['repair']:examples[k];
    flow=k==='mine'?recipe(JSON.parse(localStorage.getItem(keyFor('flow')))):steps.map(op=>({op,params:params()}));
    cursor=0;drawFlow();msg('已载入步骤，请核对本次使用的源图和范围。');
  });
  click('saveflow',()=>{localStorage.setItem(keyFor('flow'),JSON.stringify(recipe(flow)));msg('已保存到本机当前工程。');});
  click('download',()=>download(new Blob([JSON.stringify(recipe(flow),null,2)],{type:'application/json'}),'Chromove-流程.json'));
  click('empty',()=>{flow=[];cursor=0;drawFlow();});
  $('external').onclick=()=>$('file').click();
  $('file').onchange=()=>void safe(async()=>{
    const f=$('file').files[0];$('file').value='';if(!f)return;
    if(f.size>32768)throw Error('模板不能超过 32 KiB');
    flow=recipe(JSON.parse(await f.text()));cursor=0;drawFlow();msg('已载入本地模板，尚未执行。');
  });
  click('savepref',()=>{localStorage.setItem(keyFor('prefs',value('scope')==='global'),JSON.stringify(params()));msg('偏好已保存。');});
  click('loadpref',()=>{set(preference(value('scope')==='global')??defaults);msg('已读取偏好。');});
  click('forget',()=>{localStorage.removeItem(keyFor('prefs',value('scope')==='global'));set(preference(false)??preference(true)??defaults);msg('已移除偏好。');});
  function reset(){
    artPair=afterPoster=null;$('art-ballot').disabled=true;$('art-brief').value='';
    pixelController?.abort();version++;cancel();origin=source=target=last=null;list=[];index=cursor=0;flow=[];resetMasks();unfreeze();painting=null;
    $('strip').replaceChildren();$('art').width=1;$('art').height=1;
    for(const k of ['prompt','model','name','ref','sketch','source','against','redraw-names','redraw-notes'])$(k).value='';
    $('tool').value='rect';$('brush').hidden=true;$('zoom').value='0';
    $('context').checked=false;$('info').textContent='';drawFlow();dialog.close();
  }
  function close(){if(pixelController){pixelController.abort();return;}if(busy)return;cancel();dialog.close();}
  $('close').onclick=close;
  $('dds').onclick=()=>{if(!busy){close();hooks.exportGame();}};
  dialog.oncancel=e=>{e.preventDefault();if(pending)cancel();else close();};
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  return {reset,open(id,layer,request={}){
    const showRequest=()=>{
      if(!redrawing)void listProviders().catch(()=>msg('图像服务暂不可用，可使用本地像素提取'));
      afterPoster=request.poster?{text:request.text}:null;
      $('art-copy').textContent=afterPoster?'应用副本并拍摄海报':'作为贴花副本应用';
      if(request.art){
        page('input');$('art-panel').open=true;$('art-brief').value=request.text.slice(0,480);
        msg('核对源图、简报和构图方向。选稿后可检查实模并应用副本。');return;
      }
      if(!request.split)return;
      page('layers');
      if(redrawing)return;
      $('redraw-panel').open=true;
      $('redraw-notes').value=request.text?.slice(0,600)||'';
      $('redraw-names').value||='装饰、主体、字标';
      msg('请确认当前稿，根据画面调整图层名称和次序。');
    };
    const syncService=()=>{
      const codex=value('service')==='codex';
      $('model').readOnly=codex;
      $('model').value=codex?activeModel().model:'';
    };
    $('service').onchange=syncService;
    $('service').querySelector('option[value=codex]')?.remove();
    if(connected()?.id==='codex'){
      $('service').add(new Option('本机 Codex','codex'));$('service').value='codex';syncService();
      remotePanel.hidden=$('identify').hidden=false;
    }else{
      $('model').readOnly=false;
      void api('catalog').then(({services})=>remotePanel.hidden=$('identify').hidden=!services.some(p=>p.state==='ready')).catch(()=>{});
    }
    if(busy||hooks.editing())return;
    const d=hooks.read();if(!d)return;
    if(origin&&origin.id===d.id&&origin.revision===d.revision&&(!id||id===source)&&target?.id===layer?.id&&list.length){
      $('auto-row').hidden=hooks.mode()!=='autonomous';$('auto-pick').checked=false;
      dialog.showModal();resize();showRequest();return;
    }
    reset();origin={id:d.id,revision:d.revision};
    dialog.showModal();
    void safe(async()=>{
      try{set(preference(false)??preference(true)??defaults);}catch{set(defaults);}
      options();page('input');
      const first=id||$('source').options[0]?.value;
      if(first)await load(first,layer);else await guides(true);
      showRequest();
    });
  }};
}
