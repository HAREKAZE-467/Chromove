// SPDX-License-Identifier: GPL-3.0-only
import {formats,templates,layout,boardSize} from './chromove-board-layout.mjs';
import {element} from './chromove-instances.mjs';

import {presets,designs,studioPage} from './chromove-poster-presets.mjs';
import {compareArt,history as artHistory,posterPrompt} from './chromove-art-direction.mjs';
import {review,jsonReply,decode,png,surface} from './chromove-review.mjs';
import {controlAction} from './area-chrome.mjs';
export function artboards({doc,documentId,save,api,navigate,assignment,openElementAssistant}){
  const docs=Object.entries(doc.paint.imageDocuments??{});
  if(!docs.length)throw Error('请先新建图像画布，或用摄影棚置入一个模型视图');
  const {box,body,footer,status,button,mount,context}=studioPage('海报与多画板','boards',navigate);
  box.classList.add('board-studio');
  const preview=element('div',null,body),form=element('div',null,body);
  const names=docs.map(([id,d],i)=>[id,(i+1)+' · '+d.name+'  '+d.width+' × '+d.height]);
  function input(label,type,value){
    const row=element('label',label,form),el=element(Array.isArray(type)?'select':'input',null,row);
    if(Array.isArray(type))for(const [k,n] of type)el.add(new Option(n,k));
    else el.type=type;
    if(value!=null)el.value=value;
    el.setAttribute('aria-label',label);return el;
  }
  const template=input('版式',Object.entries(templates));
  const source=input('主画布',names,names.find(([id])=>id===documentId)?.[0]??names[0][0]);
  const second=input('细节或对照',names,names.find(([id])=>id!==source.value)?.[0]??source.value);
  const title=input('标题','text',doc.name?.slice(0,36)||'作品集'),subtitle=input('说明','text','CHROMOVE   /   01');
  title.maxLength=48;subtitle.maxLength=96;
  const fit=input('主图裁切',[['contain','完整置入'],['cover','铺满裁切框']]);
  const alignment=input('文字对齐',[['left','左对齐'],['center','居中']]);
  const background=input('背景','color','#202226'),accent=input('强调色','color','#df925c');
  const transparent=input('透明底','checkbox'),independent=input('独立副本','checkbox');
  const resolution=input('画板尺寸',[['standard','标准'],['4k','4K'],['custom','自定义']]);
  const customW=input('宽度 px','number',4096),customH=input('高度 px','number',2304);
  const margin=input('安全边距 %','number',0);
  Object.assign(margin,{min:0,max:20});
  for(const e of [customW,customH])Object.assign(e,{min:64,max:4096,step:1});
  const dimensions=()=>[customW,customH].map(x=>Math.max(64,Math.min(4096,Math.round(+x.value))));
  const sizing=()=>({resolution:resolution.value,dimensions:dimensions(),safeMargin:Math.max(0,Math.min(20,+margin.value))});
  const sizeOf=k=>boardSize(sizing(),k);
  const tabs=element('div',null,preview);tabs.className='board-tabs';
  const canvas=element('canvas',null,preview),ctx=canvas.getContext('2d');
  const tip=element('p',null,preview);
  const selected=Object.entries(formats).map(([key,[name,w,h]])=>{
    const group=element('div',null,tabs),c=element('input',null,group);
    c.type='checkbox';c.checked=true;c.value=key;c.setAttribute('aria-label','创建'+name);
    const switcher=element('button',name+' '+w+' × '+h,group);
    switcher.type='button';switcher.title='预览'+name+'，不更改勾选';
    switcher.onclick=()=>{active=key;draw();};
    return c;
  });
  let active=assignment?'square':'wide',scene=null;
  const panel=element('details',null,form);
  element('summary','实拍主体与 AI 背景',panel);
  const note=element('p','用摄影棚透明主图作摆位参考，背景独立生成，保留主体和可编辑文字。',panel);
  const brief=element('textarea',null,panel);
  brief.setAttribute('aria-label','海报创作方向');brief.rows=3;brief.maxLength=480;
  brief.value=assignment?.text||'暖灰雾面背景，陶土色斜向光束和深蓝纸张纹理，近景收暗，远景有空气感。';
  panel.open=!!assignment;
  const bound=()=>scene?.id===source.value&&template.value==='poster'&&fit.value==='contain'&&!transparent.checked;
  const using=()=>bound()&&scene.enabled;
  if(assignment)for(const c of selected)c.checked=c.value==='square';
  const options=()=>({template:template.value,source:source.value,second:second.value,title:title.value.trim(),
    subtitle:subtitle.value.trim(),alignment:alignment.value,fit:fit.value,background:background.value,accent:accent.value,
    ...sizing(),artwork:using(),formats:resolution.value==='custom'?[active]:selected.filter(c=>c.checked).map(c=>c.value),independent:independent.checked,transparent:transparent.checked});
  const signal=new AbortController(),cache=new Map();
  box.addEventListener('close',()=>{signal.abort();for(const image of cache.values())image?.close?.();});
  async function load(id){
    if(cache.has(id))return;
    cache.set(id,null);
    try{
      const r=await fetch('/api/projects/'+doc.id+'/paint/image-export',{method:'POST',signal:signal.signal,
        headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:doc.revision,documentId:id,outputSpace:'srgb'})});
      if(!r.ok||r.status===204)throw Error('画布已变化或无法读取，请重新打开');
      const d=doc.paint.imageDocuments[id];
      const im=await createImageBitmap(await r.blob(),{resizeWidth:Math.max(1,Math.round(900*d.width/Math.max(d.width,d.height)))});
      if(signal.signal.aborted){im.close();return;}
      cache.set(id,im);draw();
    }catch(e){if(!signal.signal.aborted)status.textContent=e.message;}
  }
  box.visualFrame=()=>{
    const o=options();
    if(body.inert||!cache.get(o.source)||(['product','compare'].includes(o.template)&&!cache.get(o.second)))return;
    return {canvas,project:doc.id,revision:doc.revision,view:'boards',documentId:o.source};
  };
  function draw(){
    const o=options(),pair=['product','compare'].includes(o.template);
    second.parentElement.hidden=!pair;fit.parentElement.hidden=o.template==='card';
    for(const node of [background,accent])node.style.backgroundColor=node.value;
    const custom=resolution.value==='custom';
    customW.parentElement.hidden=customH.parentElement.hidden=!custom;
    tabs.hidden=custom;
    for(const c of selected){
      const [title,width,height]=sizeOf(c.value);
      c.nextElementSibling.textContent=title+' '+width+' × '+height;
    }
    const [,w,h]=sizeOf(active);
    for(const c of selected)c.nextElementSibling.setAttribute('aria-pressed',String(c.value===active));
    const scale=Math.min(1,1280/Math.max(w,h));
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
    tip.textContent=(o.independent?'另存一份独立源稿，新画板共用该副本。':'双击内嵌图层编辑源稿，所有关联画板同步更新。')+' 标题和裁切框可在图层面板中调整。';
    if(scene)note.textContent=bound()?(using()?'已启用独立背景，实拍主体将在画板中锁定。':'已切回本地排版，背景候选仍保留。'):'当前主图或版式与背景不符，已停用背景。';
    paint(canvas,o);
    if(o.safeMargin){
      const g=canvas.getContext('2d'),m=o.safeMargin/100;
      g.save();g.strokeStyle='rgba(190,225,255,.8)';g.lineWidth=Math.max(w,h)/900;g.setLineDash([12,8]);g.strokeRect(w*m,h*m,w*(1-2*m),h*(1-2*m));g.restore();
    }
  }
  function paint(canvas,o,guide=false){
    const [,w,h]=sizeOf(active),ctx=canvas.getContext('2d');ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    const captions={title:o.title,subtitle:o.subtitle,folio:templates[o.template]+'     /     '+w+' × '+h};
    for(const l of layout(o,active)){
      const x=l.x*w,y=l.y*h,W=l.width*w,H=l.height*h;
      if(guide&&(l.key||l.fill||l.art))continue;
      if(l.art){
        const im=scene.image,z=Math.max(w/im.width,h/im.height);
        ctx.drawImage(im,(w-im.width*z)/2,(h-im.height*z)/2,im.width*z,im.height*z);
      }
      else if(l.fill){ctx.globalAlpha=l.opacity??1;ctx.fillStyle=l.fill;ctx.fillRect(x-W/2,y-H/2,W,H);ctx.globalAlpha=1;}
      else if(l.key){
        ctx.font=(l.key==='title'?'700 ':'400 ')+H+'px "Microsoft YaHei",sans-serif';
        ctx.textAlign=l.left?'left':'center';ctx.textBaseline='middle';ctx.fillStyle=l.color;ctx.fillText(captions[l.key],x,y,w*l.maxWidth);
      }else{
        const id=l.index?o.second:o.source;
        void load(id);const im=cache.get(id);if(!im)continue;
        const z=l.mode==='contain'?Math.min(W/im.width,H/im.height):Math.max(W/im.width,H/im.height)*(l.mode==='detail'?1.65:l.mode.startsWith('sample')?2:1);
        const dx=l.mode.startsWith('sample')?(1-Number(l.mode.at(-1)))*(im.width*z-W)*.38:0;
        ctx.save();ctx.beginPath();ctx.rect(x-W/2,y-H/2,W,H);ctx.clip();
        ctx.drawImage(im,x-im.width*z/2+dx,y-im.height*z/2,im.width*z,im.height*z);ctx.restore();
      }
    }
  }
  function sample(o,guide=false){
    const [,w,h]=sizeOf(active),c=surface(w,h);
    if(guide){c.getContext('2d').fillStyle='#808080';c.getContext('2d').fillRect(0,0,w,h);}
    paint(c,o,guide);return c;
  }
  button(panel,'生成独立背景…',async()=>{
    const id=source.value,o=options(),im=cache.get(id);
    const model=doc.paint.modelViews?.find(v=>v.documentId===id&&v.settings.transparent);
    if(!model)throw Error('请从摄影棚选择透明背景并拍摄主体');
    if(o.template!=='poster'||o.fit!=='contain'||o.transparent)throw Error('请选择作品海报、完整置入并关闭透明底');
    if(!im)throw Error('请等待主图载入');
    const small=surface(96),g=small.getContext('2d');g.drawImage(im,0,0,96,96);
    const pixels=g.getImageData(0,0,96,96).data;
    if(!pixels.some((v,i)=>i%4===3&&v>20)||!pixels.some((v,i)=>i%4===3&&!v))
      throw Error('需要同时包含透明区域和可见主体的画布');
    const result=await review({doc,kind:'edit',source:'poster',canvas:sample(o,true),
      prompt:posterPrompt(brief.value),title:'摄影海报 · 独立背景'});
    if(!result||!box.open)return;
    const image=await decode(result.data);
    if(!image.width||!image.height||Math.max(image.width,image.height)>4096)throw Error('背景尺寸不可用');
    scene={id,image,enabled:true,origin:result.origin};
    draw();status.textContent='已合成预览 · 背景 '+image.width+' × '+image.height+' · 主体未重绘，确认后再写入';
  },true);
  button(panel,'切换本地与生成背景',()=>{
    if(!bound())throw Error('请先为当前实拍主图生成背景');
    scene.enabled=!scene.enabled;draw();
  });
  button(panel,'盲选海报',async()=>{
    if(!bound())throw Error('请先为当前实拍主图生成背景');
    const optionsPair=[false,true].map(artwork=>({name:artwork?'拍摄与 AI 背景':'本地排版',
      image:sample({...options(),artwork}),technical:formats[active][0]+' · '+(artwork?scene.origin.model:'本机')+' · 关联主体'}));
    const result=await compareArt(doc,'poster',optionsPair);
    if(result){scene.enabled=!!result.choice;draw();status.textContent='已采用'+optionsPair[result.choice].name+'，等待创建画板';}
  });
  button(panel,'评审记录',()=>artHistory(doc));
  const style=()=>[template.value,background.value,accent.value,alignment.value,fit.value,transparent.checked,independent.checked,options().formats,sizing()];
  function applyStyle([type,bg,highlight,align,crop='contain',alpha=false,copy=false,sizes,size]){
    if(size){
      resolution.value=size.resolution;
      [customW.value,customH.value]=size.dimensions; margin.value=size.safeMargin;
    }
    if(!Object.hasOwn(templates,type)||![bg,highlight].every(v=>/^#[0-9a-f]{6}$/i.test(v))||
      !['left','center'].includes(align)||!['contain','cover'].includes(crop))throw Error('版式参数无效');
    template.value=type;background.value=bg;accent.value=highlight;alignment.value=align;
    fit.value=crop;transparent.checked=alpha;independent.checked=copy;
    if(sizes)for(const c of selected)c.checked=sizes.includes(c.value);
    draw();
  }
  form.prepend(presets(form,'layout','海报预设',designs,style,applyStyle));
  const autoLayout=button(form,'智能排版',()=>{
    const img=cache.get(source.value);
    if(!img)throw Error('请等待主图载入');
    const sample=document.createElement('canvas');sample.width=sample.height=32;
    const g=sample.getContext('2d');g.drawImage(img,0,0,32,32);
    const pixels=g.getImageData(0,0,32,32).data;
    let sum=0,n=0,best=0,color='#e29961';
    for(let i=0;i<pixels.length;i+=4){
      if(pixels[i+3]<90)continue;
      const [r,g,b]=pixels.subarray(i,i+3);sum+=.299*r+.587*g+.114*b;n++;
      const delta=Math.max(r,g,b)-Math.min(r,g,b);
      if(delta>best){best=delta;color='#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join('');}
    }
    if(!n)throw Error('画布为空，请先置入图片');
    const horizontal=img.width>img.height*1.4;
    applyStyle([horizontal?'poster':docs.length>1?'product':'poster',sum/n>138?'#202226':'#f2ede6',color,horizontal?'left':'center',...style().slice(4)]);
    status.textContent='已按主图比例和颜色生成排版，可继续修改';
  });
  button(form,'AI 生成海报方案',async()=>{
    const img=cache.get(source.value);if(!img)throw Error('请等待主图载入');
    const result=await review({doc,source:'poster',kind:'vision',canvas:img,title:'生成海报方案',
      prompt:'根据图片生成中文海报文案、版式和配色。仅输出 JSON，字段 title 最多48字，subtitle 最多96字，template 从 poster/product/compare/card 选，background 和 accent 为 #RRGGBB，alignment 为 left 或 center。'});
    if(!result)return;
    const o=jsonReply(result.text);
    if(typeof o?.title!=='string'||typeof o.subtitle!=='string'||!o.title.trim()||!o.subtitle.trim())throw Error('缺少有效标题或说明');
    applyStyle([o.template,o.background,o.accent,o.alignment,...style().slice(4)]);
    title.value=o.title.slice(0,48);subtitle.value=o.subtitle.slice(0,96);draw();
    status.textContent='已生成候选方案，确认后创建可编辑画板';
  });
  body.oninput=e=>{if(selected.includes(e.target)&&e.target.checked)active=e.target.value;draw();};
  const create=async withAssistant=>{
    const o=options();
    if(o.artwork){
      const layer=surface(scene.image.width,scene.image.height);layer.getContext('2d').drawImage(scene.image,0,0);
      o.artwork=png(layer);
    }else delete o.artwork;
    if(resolution.value==='custom'&&[customW,customH].some(e=>!e.value||!e.checkValidity()))throw Error('宽高须为 64 至 4096 的整数');
    if(!margin.checkValidity())throw Error('安全边距超出范围');
    if(!o.formats.length||!o.title||!o.subtitle)throw Error('请填写标题、说明并至少勾选一个尺寸');
    body.inert=true;box.querySelector('header button').disabled=true;status.textContent='正在生成可编辑图层…';
    try{
      const result=await save(()=>api('/api/projects/'+doc.id+'/paint/artboards',{revision:doc.revision,...o}));
      box.close();result();
      if(withAssistant)openElementAssistant();
    }finally{body.inert=false;box.querySelector('header button').disabled=false;}
  };
  if(openElementAssistant)button(footer,'创建画板并打开 AI 排版',()=>create(true)).title='创建画板并打开助手，不自动发送图片';
  const createBoards=button(footer,'创建画板并编辑',()=>create(false),true);
  status.textContent='点击尺寸预览，勾选尺寸创建 · 字体以成稿为准';
  context(preview,()=>[
    {label:'预览尺寸',icon:'layout',children:[...tabs.querySelectorAll('button')].map(b=>controlAction(b,b.textContent,'image'))},
    controlAction(autoLayout,'智能排版','wand'),
    controlAction(transparent,transparent.checked?'关闭透明底':'透明底','image'),
    controlAction(independent,independent.checked?'使用关联源稿':'独立副本','copy'),null,
    controlAction(createBoards,'创建画板并编辑','layers')
  ]);
  mount();draw();
}