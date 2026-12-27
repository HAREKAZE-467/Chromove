// SPDX-License-Identifier: GPL-3.0-only
import {dialog,element} from './chromove-instances.mjs';
import {planes,renderTile,stampLine,normalMap,previewLight,appendPoint,wrap} from './chromove-tile.mjs';
const png=canvas=>new Promise((ok,fail)=>canvas.toBlob(b=>b?ok(b):fail(Error('无法编码贴图')),'image/png'));
const mono=value=>'#'+Math.round(255*value).toString(16).padStart(2,'0').repeat(3);
export function tileEditor({read,selected,asset,field,write}){
  const doc=read(),d=dialog('无缝纹理'),{box,body,button,status}=d;
  box.classList.add('design-tile');
  const section=element('div',null,body);section.className='tile-preview';
  const canvas=element('canvas',null,section),g=canvas.getContext('2d');
  canvas.width=canvas.height=768;canvas.setAttribute('aria-label','环绕画布');
  const controls=element('div',null,body);
  const layer=selected(),base=layer?.kind==='fill'&&layer.maps?.color?layer.maps:null;
  const choices=[['','空白'],...(base?[['@','当前图层的多通道贴图']]:[]),
    ...Object.entries(doc.paint.assets).filter(([,a])=>a.purpose!=='selection').map(([id,a])=>[id,a.name])];
  const source=field(controls,'底图',choices,base?'@':asset()||'');
  const mode=field(controls,'预览',[['grid','3 × 3'],['single','单张'],['plane','平面光照'],['sphere','球体光照']],'grid');
  const channel=field(controls,'显示贴图',[['0','颜色'],['1','粗糙度'],['2','高度'],['3','法线'],['4','金属度'],['5','环境遮蔽']],'0');
  const angle=field(controls,'灯光角度','range',-42,{min:-180,max:180});
  const tool=field(controls,'工具',[['brush','环绕画笔'],['clone','仿制图章']],'brush');
  const radius=field(controls,'半径 %','range',6,{min:.5,max:30,step:.5});
  const opacity=field(controls,'不透明度','range',100,{min:1,max:100});
  const color=field(controls,'颜色','color','#e7af72');
  const rough=field(controls,'粗糙度','range',.3,{min:0,max:1,step:.01});
  const height=field(controls,'高度','range',.7,{min:0,max:1,step:.01});
  const metallic=field(controls,'金属度','range',0,{min:0,max:1,step:.01});
  const occlusion=field(controls,'环境遮蔽','range',1,{min:0,max:1,step:.01});
  const switches=element('div',null,controls);switches.className='tile-switches';
  const active=['写颜色','写粗糙度','写高度','写金属度','写环境遮蔽'].map((t,i)=>field(switches,t,'checkbox',i<3));
  const size=field(controls,'输出尺寸',[[2048,'2K'],[4096,'4K']],2048);
  const actions=element('div',null,controls);
  const offset=field(controls,'半幅偏移','checkbox',false);
  element('p','半幅偏移只改变观察位置。仿制时按 Alt 单击取样，再拖动绘制。光照视图只供检查。',controls);
  const history=[],redo=[];let current=null,anchor=null,sources={},loading=false,generation=0,frame=0,saving=false;
  const count=()=>mode.value==='grid'?3:1;
  const shift=()=>offset.checked ? .5:0;
  function render(){
    frame=0;
    const layers=renderTile(512,sources,current?[...history,current]:history);
    if(['sphere','plane'].includes(mode.value)){
      previewLight(canvas,layers,normalMap(layers[2]),mode.value==='sphere',+angle.value*Math.PI/180,shift());return;
    }
    const image=+channel.value===3?normalMap(layers[2]).canvas:layers[+channel.value>3?+channel.value-1:+channel.value].canvas;
    const n=count(),s=canvas.width/n;g.clearRect(0,0,canvas.width,canvas.height);
    for(let i=0;i<=n;i++)for(let j=0;j<=n;j++)g.drawImage(image,(i-shift())*s,(j-shift())*s,s,s);
    if(n===3){g.strokeStyle='#ffffff6b';g.strokeRect(s+.5,s+.5,s-1,s-1);}
  }
  function refresh(){if(!frame)frame=requestAnimationFrame(render);}
  async function load(){
    const ticket=++generation,inputs=source.value==='@'?base:source.value?{color:source.value}:{};
    loading=true;const next={};
    try{
      for(const key of planes)if(inputs[key]){
        const r=await fetch('/api/projects/'+doc.id+'/paint/assets/'+inputs[key]);
        if(!r.ok)throw Error('底图缺失，请先重连');
        next[key]=await createImageBitmap(await r.blob());
      }
      if(generation!==ticket)return;
      Object.values(sources).forEach(b=>b.close());sources=next;anchor=null;status.textContent='';refresh();
    }catch(e){if(generation===ticket)status.textContent=e.message;}
    finally{
      if(sources!==next)Object.values(next).forEach(b=>b.close());
      if(ticket===generation)loading=sources!==next;
    }
  }
  button(actions,'原像素检查',()=>{
    if(loading||saving||current)return;
    const channelIndex=+channel.value,idx=channelIndex===3?2:channelIndex>3?channelIndex-1:channelIndex;
    const input=sources[planes[idx]],side=input?.width||+size.value;
    const sheet=element('dialog',null,box);
    sheet.style.cssText='padding:14px;border-radius:10px;background:#232323;color:#eee;max-width:94vw;max-height:90vh';
    const thumb=element('canvas',null,sheet);
    const field=thumb.getContext('2d');
    thumb.width=Math.min(760,Math.floor(innerWidth*.78));thumb.height=Math.min(530,Math.floor(innerHeight*.62));
    thumb.style.cssText='cursor:grab;display:block;touch-action:none';
    const row=element('div',null,sheet);row.style.cssText='display:flex;justify-content:space-between;align-items:center;margin-top:10px';
    const caption=element('span',null,row);
    const close=element('button','关闭',row);close.type='button';close.onclick=()=>sheet.close();
    const draft=document.createElement('canvas');draft.width=side;draft.height=input?.height||side;
    const ctx=draft.getContext('2d');
    if(input)ctx.drawImage(input,0,0);
    else{ctx.fillStyle=['#716461','#999999','#808080','#000000','#ffffff'][idx];ctx.fillRect(0,0,side,side)}
    if(draft.width===draft.height)for(const line of history)
      stampLine([ctx],{...line,active:[line.active[idx]],colors:[line.colors[idx]]});
    const img=channelIndex===3&&draft.width===draft.height?normalMap(ctx).canvas:draft;
    let x=0,y=0,drag;
    const draw=()=>{
      field.imageSmoothingEnabled=false;
      field.fillStyle=field.createPattern(img,'repeat');field.save();field.translate(-x,-y);
      field.fillRect(x,y,thumb.width,thumb.height);field.restore();
      caption.textContent=channel.selectedOptions[0].textContent+' · '+img.width+' × '+img.height+' · 1:1';
    };
    thumb.onpointerdown=e=>{drag=[e.clientX+x,e.clientY+y];thumb.setPointerCapture(e.pointerId)};
    thumb.onpointermove=e=>{if(drag){x=Math.round(drag[0]-e.clientX);y=Math.round(drag[1]-e.clientY);draw()}};
    thumb.onlostpointercapture=()=>drag=null;
    sheet.onclose=()=>{draft.width=img.width=1;sheet.remove()};
    sheet.showModal();draw();
  });
  source.onchange=load;
  for(const input of [mode,channel,angle,offset])input.oninput=refresh;
  const point=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)/r.width*count()+shift(),(e.clientY-r.top)/r.height*count()+shift()];};
  canvas.onpointerdown=e=>{
    if(loading||saving||current||e.button!==0||!['single','grid'].includes(mode.value))return;
    const p=point(e);
    if(e.altKey){anchor=p.map(wrap);status.textContent='已取样';return;}
    if(tool.value==='clone'&&!anchor){status.textContent='请先按 Alt 单击取样';return;}
    if(!active.some(v=>v.checked)){status.textContent='请开启至少一个写入通道';return;}
    if(history.length>=128){status.textContent='请应用后继续绘制';return;}
    canvas.setPointerCapture(e.pointerId);
    current={id:e.pointerId,active:active.map(v=>v.checked),colors:[color.value,mono(+rough.value),mono(+height.value),mono(+metallic.value),mono(+occlusion.value)],
      radius:+radius.value/100,alpha:+opacity.value/100,clone:tool.value==='clone'?anchor:null,points:[p]};refresh();
  };
  canvas.onpointermove=e=>{
    if(current?.id!==e.pointerId)return;
    try{appendPoint(current,point(e));}catch(err){status.textContent=err.message;current=null;}refresh();
  };
  canvas.onpointerup=e=>{if(current?.id===e.pointerId){history.push(current);current=null;redo.length=0;refresh();}};
  canvas.onlostpointercapture=canvas.onpointercancel=e=>{if(current?.id===e.pointerId){current=null;refresh();}};
  function travel(from,to){if(!current&&!saving&&from.length){to.push(from.pop());refresh();}}
  button(actions,'撤销',()=>travel(history,redo));button(actions,'重做',()=>travel(redo,history));
  box.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&current){current=null;e.preventDefault();refresh();}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();if(e.shiftKey)travel(redo,history);else travel(history,redo);}
  });
  button(d.footer,'生成图案填充层',write(d,doc,async()=>{
    if(loading||current)throw Error('请等待底图或结束当前笔触');
    saving=true;controls.inert=true;
    try{
      status.textContent='生成无缝通道贴图…';await new Promise(r=>setTimeout(r,20));
      const layers=renderTile(+size.value,sources,history),files=new FormData();
      const extended=sources.metallic||sources.ao||history.some(stroke=>stroke.active[3]||stroke.active[4]);
      const maps=['color','roughness','height','normal',...(extended?['metallic','ao']:[])];
      for(const [i,key] of maps.entries()){
        const ctx=i===3?normalMap(layers[2]):layers[planes.indexOf(key)];
        files.append('image',await png(ctx.canvas),'图案_'+key+'.png');
        if(i!==2)ctx.canvas.width=1;
      }
      layers[2].canvas.width=1;
      const response=await fetch('/api/projects/'+doc.id+'/paint/material-maps?pattern=1&revision='+doc.revision,{method:'POST',body:files});
      const result=await response.json();if(!response.ok)throw Error(result.error);
      return result.document;
    }finally{saving=false;controls.inert=false;}
  }),true);
  box.addEventListener('close',()=>{generation++;cancelAnimationFrame(frame);Object.values(sources).forEach(b=>b.close());});
  box.showModal();void load();
}
