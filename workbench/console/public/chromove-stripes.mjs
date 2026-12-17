// SPDX-License-Identifier: GPL-3.0-only
import {stripeSilhouette} from './uv-selection-geometry.mjs';
// Both pen editors use the same local-pixel parameters on a single shape.
export function stripeControls(host,refresh){
  function field(title,type,min,max){
    const label=document.createElement('label'),control=document.createElement('input');
    control.type=type;control.setAttribute('aria-label',title);
    if(type==='number'){
      control.min=min;control.max=max;control.step=1;
      control.onchange=()=>{control.value=integer(control);refresh();};
    }
    control.oninput=()=>refresh();
    if(type==='checkbox')label.append(control,title);
    else label.append(title,control);
    host.append(label);return control;
  }
  const integer=node=>Math.max(+node.min,Math.min(+node.max,Math.round(Number(node.value)||0)));
  const dashed=field('虚线','checkbox'),on=field('线段长度','number',1,4096);
  const off=field('间隔长度','number',1,4096),phase=field('虚线相位','number',-4096,4096);
  const outline=field('外描边','checkbox'),width=field('外描边宽度','number',1,256);
  const color=field('外描边颜色','color');
  function choices(title,list){
    const label=document.createElement('label'),select=document.createElement('select');
    select.setAttribute('aria-label',title);
    for(const [key,name] of Object.entries(list))select.add(new Option(name,key));
    select.onchange=refresh;label.append(title,select);host.append(label);return select;
  }
  const motif=choices('重复纹样',{none:'无',diamond:'菱形',wave:'波浪',bead:'串珠',samples:'自定义宽度'});
  const custom=document.createElement('label'),file=document.createElement('input'),graph=document.createElement('canvas');
  const note=document.createElement('span');
  note.setAttribute('role','status');
  file.type='file';file.accept='image/png';file.setAttribute('aria-label','从透明 PNG 读取宽度');
  graph.width=128;graph.height=40;graph.title='拖动修改一个周期的宽度';graph.style.touchAction='none';
  graph.style.cursor='crosshair';graph.style.background='rgba(128,128,128,.2)';
  custom.append('透明 PNG 轮廓',file,graph,note);host.append(custom);
  let samples,version=0;
  const draw=()=>{
    const ctx=graph.getContext('2d');ctx.clearRect(0,0,128,40);ctx.fillStyle='#489ddd';
    samples.forEach((v,i)=>{const h=Math.max(1,38*v/255);ctx.fillRect(i*4,(40-h)/2,4,h);});
  };
  function adjust(event){
    if(file.disabled||!samples)return;
    const rect=graph.getBoundingClientRect();
    const i=Math.max(0,Math.min(31,Math.floor((event.clientX-rect.left)*32/rect.width)));
    const next=samples.slice();
    next[i]=Math.round(255*Math.max(0,Math.min(1,1-(event.clientY-rect.top)/rect.height)));
    if(!next.some(Boolean))return;
    version++;samples=next;draw();note.textContent='';refresh();
  }
  graph.onpointerdown=e=>{if(e.button===0&&!file.disabled){e.preventDefault();graph.setPointerCapture(e.pointerId);adjust(e);}};
  graph.onpointermove=e=>{if(graph.hasPointerCapture(e.pointerId))adjust(e);};
  graph.onclick=e=>e.preventDefault();
  file.onchange=async()=>{
    const selected=file.files[0],ticket=++version;file.value='';
    if(!selected)return;
    let bitmap;
    try{
      if(selected.size>32*1024*1024||selected.type!=='image/png')throw Error('请选择 32 MiB 以内的透明 PNG');
      bitmap=await createImageBitmap(selected);
      const canvas=document.createElement('canvas');canvas.width=32;canvas.height=128;
      const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0,32,128);
      const alpha=ctx.getImageData(0,0,32,128).data.filter((_,i)=>i%4===3);
      const result=stripeSilhouette(alpha);
      if(!result)throw Error('需要沿横向宽度变化的透明轮廓');
      if(ticket!==version||file.disabled)return;
      samples=result;draw();note.textContent='已提取宽度，可继续拖动';refresh();
    }catch(e){if(ticket===version)note.textContent=e.message;}
    finally{bitmap?.close();}
  };
  const pitch=field('纹样周期','number',4,4096),shift=field('纹样相位','number',-4096,4096);
  const floor=field('最窄比例 %','number',0,99);
  pitch.title='单位为路径局部像素，闭合轮廓自动适配整数个周期';
  floor.title='主线最窄处相对于当前宽度的百分比，外描边保持原有宽度';
  const cap=choices('线端',{round:'圆头',butt:'平头',square:'方头'});
  const join=choices('转角',{round:'圆角',bevel:'斜角',miter:'尖角'});
  join.title='尖角超过四倍半线宽时改用斜角';
  const count=choices('描边层数',{1:'1',2:'2',3:'3',4:'4'});
  const bands=['二','三','四'].map(n=>[
    field('第'+n+'层宽度','number',1,256),field('第'+n+'层颜色','color')
  ]);
  dashed.title='沿路径按像素重复，闭合路径自动对齐整周期。圆头会占用间隔';
  outline.title='共用原路径，按每侧宽度向外扩展';
  return {
    reset(style){
      [motif.value,pitch.value,shift.value,floor.value]=style.motif??['none',256,0,10];
      version++;note.textContent='';
      const stored=style.motif?.[0]?.samples;
      if(stored)motif.value='samples';
      samples=stored?.slice()??Array.from({length:32},(_,i)=>Math.round(255*(1-Math.abs(i/16-1))));
      draw();
      cap.value=style.lineCap??'round';join.value=style.lineJoin??'round';
      count.value=String(1+(style.bands?.length??0));
      bands.forEach(([w,c],i)=>{
        [w.value,c.value]=style.bands?.[i]??[8,['#ffffff','#4065d4','#161824'][i]];
      });
      dashed.checked=!!style.dash;
      [on.value,off.value,phase.value]=style.dash??[160,120,0];
      outline.checked=!!style.outlineWidth;
      width.value=style.outlineWidth??12;color.value=style.outlineColor??'#191d29';
    },
    sync(disabled){
      custom.hidden=motif.value!=='samples';file.disabled=disabled||custom.hidden;
      for(const input of [pitch,shift,floor]){
        input.closest('label').hidden=motif.value==='none';
        input.disabled=disabled||motif.value==='none';
      }
      motif.disabled=cap.disabled=join.disabled=dashed.disabled=outline.disabled=disabled;
      count.disabled=disabled||!outline.checked;
      bands.forEach((pair,i)=>{
        for(const input of pair){
          const label=input.closest('label');
          label.hidden=!outline.checked||i+1>=Number(count.value);
          input.disabled=disabled||label.hidden;
        }
      });
      on.disabled=off.disabled=phase.disabled=disabled||!dashed.checked;
      width.disabled=color.disabled=disabled||!outline.checked;
    },
    read(){
      return {...(cap.value!=='round'&&{lineCap:cap.value}),...(join.value!=='round'&&{lineJoin:join.value}),
        ...(motif.value!=='none'&&{motif:[motif.value==='samples'?{samples:samples.slice()}:motif.value,integer(pitch),integer(shift),integer(floor)]}),
        ...(outline.checked&&Number(count.value)>1&&{bands:bands.slice(0,Number(count.value)-1).map(([w,c])=>[integer(w),c.value])}),
        ...(dashed.checked&&{dash:[integer(on),integer(off),integer(phase)]}),
        ...(outline.checked&&{outlineWidth:integer(width),outlineColor:color.value})};
    }
  };
}
