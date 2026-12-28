// SPDX-License-Identifier: GPL-3.0-only
import {element} from './chromove-instances.mjs';
import {grades,presets,studioPage} from './chromove-poster-presets.mjs';
import {review,decode,png,reduced,surface} from './chromove-review.mjs';

export async function canvasSource(doc,id,signal){
  const r=await fetch('/api/projects/'+doc.id+'/paint/image-export',{method:'POST',signal,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:doc.revision,documentId:id,outputSpace:'srgb'})});
  if(!r.ok||r.status===204)throw Error('无法读取当前画布，请检查工程修订');
  const im=await createImageBitmap(await r.blob());
  try{return reduced(im,4096);}finally{im.close();}
}
import {controlAction} from './area-chrome.mjs';
export function processPicture({doc,documentId,save,api,navigate,openElementAssistant}){
  const docs=Object.entries(doc.paint.imageDocuments||{});
  if(!docs.length)throw Error('请先将渲染图置入画布，或打开一张素材画布');
  const d=studioPage('海报调色','process',navigate);
  d.box.classList.add('photo-studio');
  const pane=element('div',null,d.body),canvas=element('canvas',null,pane),form=element('div',null,d.body);
  canvas.style.aspectRatio='auto';canvas.style.objectFit='contain';canvas.style.cursor='default';
  form.className='studio-options';
  const src=element('select',null,form);src.setAttribute('aria-label','处理画布');
  for(const [id,image] of docs)src.add(new Option(image.name,id));
  if(docs.some(([id])=>id===documentId))src.value=documentId;
  let base,small,request,values=[100,100,100];
  const controls=['亮度','对比度','饱和度'].map((label,i)=>{
    const row=element('label',label,form),slider=element('input',null,row),out=element('span',null,row);
    Object.assign(slider,{type:'range',min:i===2?0:50,max:180,value:100});
    slider.setAttribute('aria-label',label);slider.oninput=()=>{values[i]=+slider.value;draw();};
    return ()=>{slider.value=values[i];out.textContent=values[i]+'%';};
  });
  const prompt=element('textarea',null,form);prompt.value='保持主体轮廓、配色和文字，增强光影层次与边缘细节，保留原始构图。';
  prompt.setAttribute('aria-label','智能修图要求');
  const preset=presets(form,'grade','处理预设',grades,()=>({values,prompt:prompt.value}),v=>{
    values=v.values||v;if(v.prompt!==undefined)prompt.value=v.prompt;draw();
  });
  src.after(preset);
  function paint(to,image){
    to.width=image.width;to.height=image.height;
    const ctx=to.getContext('2d');
    ctx.filter='brightness('+values[0]+'%) contrast('+values[1]+'%) saturate('+values[2]+'%)';
    ctx.drawImage(image,0,0);return to;
  }
  function draw(){controls.forEach(fn=>fn());if(small)paint(canvas,small);}
  d.box.visualFrame=()=>base&&small&&{canvas,project:doc.id,revision:doc.revision,view:'process',documentId:src.value};
  function output(){if(!base)throw Error('请先等待画布读取完成');return paint(surface(1),base);}
  async function read(){
    request?.abort();const c=request=new AbortController();base=small=null;
    canvas.width=1;values=[100,100,100];draw();d.status.textContent='读取画布…';
    try{
      const source=await canvasSource(doc,src.value,c.signal);
      if(c.signal.aborted)return;
      base=source;small=reduced(base,840);draw();d.status.textContent='输出 '+base.width+' × '+base.height+' · 原稿保留';
    }catch(e){if(!c.signal.aborted)d.status.textContent=e.message;}
  }
  src.onchange=read;
  d.button(form,'AI 优化图片',async()=>{
    const result=await review({doc,kind:'edit',source:'poster',canvas:output(),prompt:prompt.value,title:'AI 优化图片'});
    if(!result)return;
    const im=await decode(result.data);base=reduced(im,4096);small=reduced(base,840);values=[100,100,100];draw();
    d.status.textContent='AI 候选图 · 确认后另存为新画布';
  });
  const restore=d.button(form,'恢复原图',read);
  const saveCopy=async withAssistant=>{
    const data=png(output());
    d.body.inert=true;
    try{
      const done=await save(async()=>{
        const result=await api('/api/projects/'+doc.id+'/paint/assets',{revision:doc.revision,name:'海报处理.png',inputFormat:'png',openWorkingSpace:'auto',data});
        return {...result,view:{documentId:result.documentId,layerId:result.layerId}};
      });
      d.box.close();done();
      if(withAssistant)openElementAssistant();else navigate('boards');
    }finally{d.body.inert=false;}
  };
  if(openElementAssistant)d.button(d.footer,'另存并打开 AI 排版',()=>saveCopy(true)).title='另存到新画布并打开助手，不自动发送图片';
  const saveBoard=d.button(d.footer,'另存画布并排版',()=>saveCopy(false),true);
  d.box.addEventListener('close',()=>request?.abort(),{once:true});
  d.context(pane,()=>[
    {label:'重置调色',icon:'adjustment',enabled:values.some(n=>n!==100),run:()=>{values=[100,100,100];draw();}},
    controlAction(restore,'恢复原图','refresh'),null,
    controlAction(saveBoard,'另存画布并排版','layout')
  ],()=>!!base);
  d.mount();void read();
}
