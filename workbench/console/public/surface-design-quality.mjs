// SPDX-License-Identifier: GPL-3.0-only
import {textureProbe,sampleFrame} from './surface-design-probe.mjs';
const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const button=(text,onclick)=>Object.assign(node('button',text),{type:'button',onclick});
const point=(uv,weights)=>[0,1].map(i=>weights.reduce((sum,w,j)=>sum+w*uv[j][i],0));
const aspect=s=>s.worldToDesign?.[0]>0?s.worldToDesign[1]/s.worldToDesign[0]:Infinity;
const density=s=>s.gamePixelsPerDesignPixel?.[0]??0;
const info=s=>s.gamePixelsPerDesignPixel
  ?s.gamePixelsPerDesignPixel.map(n=>n.toFixed(2)).join('–')
  :'未知';

export function mountChartQuality({panel,bar,chart,project,current,visible,signal,outline}){
  let state=null,task=null,taskIdentity=null,offset=0,selected=null,probeCenter=null;
  const frozen=node('canvas');
  let previewFetch=null,previewPlan=null;
  const toggle=button('检查设计精度',()=>state||task?clear():void load(0));
  const next=button('下一页',()=>state?.next!=null&&void load(state.next));
  const previous=button('上一页',()=>offset>0&&void load(Math.max(0,offset-512)));
  const metric=node('select');metric.setAttribute('aria-label','设计稿质量检查类别');
  for(const [value,label] of [['density','游戏采样精度'],['stretch','面内形变'],['mirror','原 UV 镜像']])
    metric.append(Object.assign(node('option',label),{value}));
  metric.onchange=()=>draw();
  const caption=node('output');caption.setAttribute('role','status');
  const probe=node('div');probe.className='surface-design-quality-probe';
  const axis=(label,value)=>{
    const input=Object.assign(node('input'),{type:'number',min:1,max:512,step:1,value});
    input.style.width='5em';input.setAttribute('aria-label',label);
    input.oninput=()=>{clearPixels();highlight();};
    return input;
  };
  const probeW=axis('量取区域宽度（设计像素）',32),probeH=axis('量取区域高度（设计像素）',16);
  const readout=node('output');readout.setAttribute('aria-live','polite');
  const foot=node('figure'),pixelCanvas=node('canvas'),pixelCaption=node('figcaption');
  pixelCanvas.style.imageRendering='pixelated';pixelCanvas.style.maxWidth='none';pixelCanvas.style.maxHeight='none';
  foot.style.overflow='auto';foot.hidden=true;foot.append(pixelCanvas,pixelCaption);
  const previewButton=button('取样预览 1∶1',()=>void capturePixels());
  previewButton.disabled=true;
  function clearPixels(){previewFetch?.abort();previewFetch=null;foot.hidden=true;}
  async function capturePixels(){
    const planned=previewPlan,d=current(),o=project.origin();
    if(!planned||!d||!o||!visible())return;
    clearPixels();const token=previewFetch=new AbortController();
    const live=()=>previewFetch===token&&!token.signal.aborted&&project.origin()?.id===o.id&&
      project.origin().revision===o.revision&&current()?.id===d.id&&previewPlan===planned;
    try{
      const r=await fetch('/api/projects/'+encodeURIComponent(o.id)+'/paint/image-export',{
        method:'POST',signal:token.signal,headers:{'Content-Type':'application/json'},
        body:JSON.stringify({revision:o.revision,documentId:d.imageDocumentId,outputSpace:'srgb'}),
      });
      if(!r.ok)throw Error('无法读取同修订的设计稿');
      const bitmap=await createImageBitmap(await r.blob());
      try{
        if(!live())return;
        if(bitmap.width!==d.width||bitmap.height!==d.height)throw Error('源图尺寸不符，未做取样');
        const [w,h]=planned.frame.size;pixelCanvas.width=w;pixelCanvas.height=h;
        pixelCanvas.style.width=w+'px';pixelCanvas.style.height=h+'px';
        const ctx=pixelCanvas.getContext('2d');ctx.imageSmoothingEnabled=false;
        ctx.setTransform(...planned.frame.transform);
        const [x,y,right,bottom]=planned.source;ctx.beginPath();ctx.rect(x,y,right-x,bottom-y);ctx.clip();
        ctx.drawImage(bitmap,0,0);
        pixelCaption.textContent=w+' × '+h+' 原 UV 像素模拟（1 CSS 像素/纹素，未烘焙、不含压缩或下层颜色）。';
        foot.hidden=false;
      } finally{bitmap.close();}
    }catch(error){if(live()){pixelCaption.textContent=error.message;foot.hidden=false;pixelCanvas.width=1;pixelCanvas.height=1;}}
    finally{if(previewFetch===token)previewFetch=null;}
  }
  probe.append(node('span','点击图中一处量取小字或脸部区域（设计像素）：'),probeW,node('span',' × '),probeH,
    button('清除量取',()=>{probeCenter=null;clearPixels();highlight();}),previewButton,readout);
  panel.insertBefore(probe,chart);panel.insertBefore(foot,chart);
  bar.append(toggle,metric,previous,next);panel.insertBefore(caption,chart);
  const hitPaths=[];
  function restore(){const d=current();if(d&&visible())outline(chart,d);}
  function ui(active){metric.hidden=previous.hidden=next.hidden=caption.hidden=probe.hidden=!active;toggle.setAttribute('aria-pressed',String(active));}
  function clear(){
    task?.abort();task=null;taskIdentity=null;state=null;selected=null;probeCenter=null;offset=0;hitPaths.length=0;
    previewPlan=null;clearPixels();ui(false);caption.textContent='';restore();
  }
  function color(s){
    if(!s||!s.worldToDesign||!s.gamePixelsPerDesignPixel)return '#8883';
    if(metric.value==='mirror')return s.gameUvMirroredRelativeToDesign?'#bd8effaa':'#48bda580';
    if(metric.value==='stretch')return aspect(s)>1.5?'#ff9255b0':'#51be8f80';
    return density(s)<.5?'#ff765ba0':density(s)<1?'#ffd563aa':'#41bc8c82';
  }
  function draw(){
    if(!state||!visible())return;
    const d=current();if(!d)return;
    restore();hitPaths.length=0;
    const ctx=chart.getContext('2d'),w=chart.width,h=chart.height;
    const subset=d.faces.slice(offset,offset+state.samples.length);
    for(const [i,face] of subset.entries()){
      const sample=state.samples[i],key=sample.id.join(':');
      const path=new Path2D();
      for(const piece of face.coverage){
        const pts=piece.map(weights=>point(face.designUv,weights));
        pts.forEach(([u,v],i)=>i?path.lineTo(u*w,v*h):path.moveTo(u*w,v*h));path.closePath();
      }
      ctx.fillStyle=color(sample);ctx.fill(path);
      hitPaths.push({sample,path,key,face});
    }
    frozen.width=w;frozen.height=h;
    frozen.getContext('2d').drawImage(chart,0,0);
    highlight();
  }
  function highlight(){
    if(!state||!visible())return;
    previous.disabled=offset===0;next.disabled=state.next===null;
    const ctx=chart.getContext('2d');
    ctx.drawImage(frozen,0,0);
    const selectedPath=hitPaths.find(x=>x.key===selected)?.path;
    if(selectedPath){ctx.strokeStyle='#ffffff';ctx.lineWidth=2;ctx.stroke(selectedPath);}
    const worst=[...state.samples].sort((a,b)=>metric.value==='stretch'?aspect(b)-aspect(a):density(a)-density(b))[0];
    const currentSample=state.samples.find(s=>s.id.join(':')===selected)??worst;
    const shape=aspect(currentSample);
    previewPlan=null;previewButton.disabled=true;readout.textContent='';
    if(probeCenter){
      const d=current(),held=hitPaths.find(x=>x.key===probeCenter.key);
      const size=[Number(probeW.value),Number(probeH.value)];
      const estimate=d&&held&&size.every(v=>Number.isInteger(v)&&v>=1&&v<=512)&&textureProbe({
        center:probeCenter.position,size,axes:held.sample.gamePixelAxes,canvas:[d.width,d.height],
        pieces:held.face.coverage.map(piece=>piece.map(weights=>point(held.face.designUv,weights)
          .map((v,i)=>v*(i?d.height:d.width)))),
      });
      if(estimate){
        const [x0,y0,x1,y1]=estimate.rect;
        const frame=sampleFrame({rect:estimate.rect,axes:held.sample.gamePixelAxes,
          zero:held.sample.gamePixelZero,targetSize:held.sample.targetSize});
        if(frame){previewPlan={frame,source:estimate.rect};previewButton.disabled=false;}
        ctx.save();ctx.lineWidth=2;ctx.strokeStyle='#fffddd';ctx.setLineDash([4,2]);
        ctx.strokeRect(x0*chart.width/d.width,y0*chart.height/d.height,(x1-x0)*chart.width/d.width,(y1-y0)*chart.height/d.height);ctx.restore();
        readout.textContent='沿稿件横纵边约 '+estimate.designSidePixels.map(x=>x.toFixed(1)).join(' × ')+
          ' 游戏像素；原 UV 包围框约 '+estimate.gameUvBounds.map(x=>x.toFixed(1)).join(' × ')+
          '。这是同一覆盖片的几何估算，不代表压缩后的清晰度。';
      }else readout.textContent='量取框跨过覆盖片、间隙或未计算区域；请缩小或移到同一片内。';
    }
    caption.textContent=`本页 ${offset+1}–${offset+state.samples.length} / ${state.total} 面（未着色=未计算）。`
      + `原面 ${currentSample.id.join(':')}：每设计像素约 ${info(currentSample)} 游戏像素；形变长短轴比 ${Number.isFinite(shape)?shape.toFixed(2):'未知'}。`
      + '按当前配置输出尺寸估算；不含遮挡、共享写入或压缩。';
  }
  function pointer(event){
    if(!state||!visible())return;
    const rect=chart.getBoundingClientRect(),x=(event.clientX-rect.x)*chart.width/rect.width,y=(event.clientY-rect.y)*chart.height/rect.height;
    const ctx=chart.getContext('2d');
    const hit=hitPaths.find(row=>ctx.isPointInPath(row.path,x,y));
    if(event.type==='click'){
      clearPixels();const d=current();
      probeCenter=hit&&d?{key:hit.key,position:[x*d.width/chart.width,y*d.height/chart.height]}:null;
      if(hit)selected=hit.key;
      highlight();return;
    }
    if(!probeCenter&&hit&&selected!==hit.key){selected=hit.key;highlight();}
  }
  chart.addEventListener('pointermove',pointer,{signal});
  chart.addEventListener('click',pointer,{signal});
  async function load(from){
    const draft=current(),origin=project.origin();
    if(!draft||!origin||!visible())return;
    task?.abort();const token=task=new AbortController();
    taskIdentity=[draft.id,draft.version,origin.revision].join(':');
    state=null;selected=null;probeCenter=null;previewPlan=null;clearPixels();offset=from;restore();ui(true);
    previous.disabled=next.disabled=true;caption.textContent='正在核对原模型、游戏 UV 与输出精度…';
    const live=()=>task===token&&!token.signal.aborted&&visible()&&current()?.id===draft.id&&
      project.origin()?.id===origin.id&&project.origin()?.revision===origin.revision;
    try{
      const reply=await fetch('/api/projects/'+encodeURIComponent(origin.id)+'/surface-design/quality',{
        method:'POST',headers:{'Content-Type':'application/json'},signal:token.signal,body:JSON.stringify({revision:origin.revision,draftId:draft.id,offset}),
      });
      const body=await reply.json();
      if(!live())return;
      if(!reply.ok)throw Error(body.error??'没有可用的质量数据');
      if(body.revision!==origin.revision||body.draftId!==draft.id||body.version!==draft.version)throw Error('设计稿已变化，请重试');
      state=body;draw();
    }catch(error){if(live())caption.textContent=error.message;}
    finally{if(task===token){task=null;taskIdentity=null;}}
  }
  signal.addEventListener('abort',clear,{once:true});
  ui(false);
  return {clear,reconcile(draft,revision){toggle.disabled=!draft;
    if((state||task)&&(!draft||taskIdentity&&taskIdentity!==[draft.id,draft.version,revision].join(':')||
      state&&(state.revision!==revision||state.draftId!==draft.id||state.version!==draft.version)))clear();}};
}
