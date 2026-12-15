// SPDX-License-Identifier: GPL-3.0-only
import {dialog,element} from './chromove-instances.mjs';
import {planes,renderTile,normalMap,previewLight,appendPoint,wrap} from './chromove-tile.mjs';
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
  const channel=field(controls,'显示贴图',[['0','颜色'],['1','粗糙度'],['2','高度'],['3','法线']],'0');
  const angle=field(controls,'灯光角度','range',-42,{min:-180,max:180});
  const tool=field(controls,'工具',[['brush','环绕画笔'],['clone','仿制图章']],'brush');
  const radius=field(controls,'半径 %','range',6,{min:.5,max:30,step:.5});
  const opacity=field(controls,'不透明度','range',100,{min:1,max:100});
  const color=field(controls,'颜色','color','#e7af72');
  const rough=field(controls,'粗糙度','range',.3,{min:0,max:1,step:.01});
  const height=field(controls,'高度','range',.7,{min:0,max:1,step:.01});
  const switches=element('div',null,controls);switches.className='tile-switches';
  const active=['写颜色','写粗糙度','写高度'].map(t=>field(switches,t,'checkbox',true));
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
    const image=+channel.value===3?normalMap(layers[2]).canvas:layers[+channel.value].canvas;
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
    current={id:e.pointerId,active:active.map(v=>v.checked),colors:[color.value,mono(+rough.value),mono(+height.value)],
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
      status.textContent='生成四张贴图…';await new Promise(r=>setTimeout(r,20));
      const layers=renderTile(+size.value,sources,history),files=new FormData();
      const maps=[...planes,'normal'];
      for(const [i,key] of maps.entries()){
        const ctx=i===3?normalMap(layers[2]):layers[i];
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
