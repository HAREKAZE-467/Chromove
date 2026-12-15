// SPDX-License-Identifier: GPL-3.0-only
import {dialog,element} from './chromove-instances.mjs';

// Only the view receives this copy. The shared paint frame remains immutable.
export function blendRGB(pixels,size,rgba,w,h,x,y){
  const stride=pixels.length/(size*size);
  if(![6,15].includes(stride))throw Error('无法预览该贴图格式');
  const copy=pixels.slice();
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    if(i+x<0||i+x>=size||j+y<0||j+y>=size)continue;
    const dest=((j+y)*size+i+x)*stride,src=(j*w+i)*4,a=rgba[src+3]/255;
    if(!a)continue;
    for(let k=0;k<3;k++)copy[dest+k]=Math.round(copy[dest+k]*(1-a)+rgba[src+k]*a);
  }
  return copy;
}
export function previewFrame(candidate,bounds){
  let previous,cached;
  return frame=>{
    if(!frame||frame===previous)return frame?cached:null;
    const {size}=frame.request;
    const [x,y,r,b]=bounds.map(v=>Math.round(v*size));
    const canvas=document.createElement('canvas'),w=canvas.width=Math.max(1,r-x),h=canvas.height=Math.max(1,b-y);
    const c=canvas.getContext('2d');
    c.drawImage(candidate,0,0,w,h);
    const pixels=blendRGB(frame.pixels,size,c.getImageData(0,0,w,h).data,w,h,x,y);
    previous=frame;cached={pixels,request:{...frame.request,operation:{kind:'preview'}}};
    return cached;
  };
}

let ask;
export function checkCandidate(){if(!ask)return false;ask();return true;}

export function previewBar(d,preview,fn,apply){
  const {box,body,footer}=d;
  const cleanup=box.onclose;
  box.onclose=()=>{
    box.onclose=cleanup;
    box.classList.add('candidate-bar');
    box.show();
    const control=new AbortController(),{signal}=control;
    let showing=true,prompt,saving=false,resume;
    const exit=()=>{control.abort();ask=null;prompt?.box.close();preview(null);
      if(!document.querySelector('dialog[open]')){
        const view=document.querySelector('.editor-viewport[data-state=ready] canvas, .editor-image-stage canvas');
        view?.focus({preventScroll:true});
      }
      if(resume)requestAnimationFrame(()=>resume.click());};
    box.addEventListener('close',exit,{once:true});
    const close=box.querySelector('header button');
    close.textContent='放弃候选';
    for(const b of footer.querySelectorAll('button'))if(b!==apply&&!b.dataset.keep)b.hidden=true;
    const compare=d.button(footer,'查看原图',()=>{
      showing=!showing;preview(showing?fn:null);
      compare.textContent=showing?'查看原图':'查看候选';
      d.status.textContent=showing?'候选预览 · 尚未保存':'正在查看原图';
    });
    footer.insertBefore(compare,apply);
    const save=apply.onclick;
    apply.onclick=async()=>{
      if(saving)return;
      saving=true;close.disabled=compare.disabled=true;
      try{await save();}finally{if(box.open)resume=null;saving=false;close.disabled=compare.disabled=false;}
    };
    ask=action=>{
      if(prompt?.box.open||saving||!box.open)return;
      prompt=dialog('保存当前 AI 候选？');
      element('p',action?'处理候选后将继续刚才的保存或导出。':'保存后可在图层中继续编辑。处理候选后，请重新执行刚才的操作。',prompt.body);
      prompt.button(prompt.footer,'继续预览',()=>prompt.box.close());
      prompt.button(prompt.footer,'放弃',()=>{resume=action;prompt.box.close();box.close();});
      prompt.button(prompt.footer,'保存为新图层',()=>{resume=action;prompt.box.close();apply.click();},true);
      prompt.box.showModal();
    };
    function guard(e){
      if(!box.open||prompt?.box.open)return;
      const key=e.key?.toLowerCase(),mod=e.ctrlKey||e.metaKey;
      const action=mod&&key==='s'?document.getElementById('project-save-button'):
        mod&&e.shiftKey&&key==='e'?document.getElementById('studio-export'):
        e.target.closest?.('#studio-export,#project-save-button,#open-delivery,#save-workbench');
      if(!action&&e.composedPath().includes(box)&&key!=='escape')return;
      if(e.target.closest?.('#studio-views [data-canvas],#assistant-open'))return;
      if(e.composedPath().some(el=>el?.dataset?.action==='mini'||el?.dataset?.action==='close'))return;
      if(e.type==='keydown'&&['Tab','Shift','Control','Alt','Meta',' '].includes(e.key))return;
      if(e.button===1&&e.target.closest?.('#workspace'))return;
      e.preventDefault();e.stopImmediatePropagation();ask(action);
    }
    for(const type of ['pointerdown','click','keydown','drop','paste','contextmenu'])
      window.addEventListener(type,guard,{capture:true,signal});
    window.addEventListener('beforeunload',e=>{if(box.open){e.preventDefault();e.returnValue='';}},{signal});
    if(!preview(fn))d.status.textContent='已裁回选区 · 当前视图无法回贴，请查看缩略图';
  };
  box.close();
}

// Both entry points render a duplicate through the native material stack.
export async function previewDecalCandidate({project,revision,textureSet,target,data,hooks,valid,commit,hide,back}){
  const same=()=>{
    const doc=hooks.read();
    return doc?.id===project&&doc.revision===revision&&doc.textureSetName===textureSet&&valid()&&
      doc.paint.layers.some(l=>l.id===target.id&&l.image===target.image);
  };
  if(!same())throw Error('工程或贴花已变化，请重新选择目标');
  const candidate={id:target.id,image:target.image,data};
  const response=await fetch('/api/projects/'+project+'/paint/live',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({candidate,revision,textureSet,uvGuide:true,resolution:512,format:'pbr8'})});
  if(response.status!==200)throw Error('当前贴花无法原位预览');
  const pixels=new Uint8Array(await response.arrayBuffer());
  if(![6,15].includes(pixels.length/512/512)||!same()||ask)throw Error('预览目标已变化');
  const d=dialog('原贴花候选');
  d.box.classList.add('decal-candidate');
  d.status.textContent='原位预览 · 尚未保存';
  if(back)d.button(d.footer,'继续修图',()=>{d.box.close();back();}).dataset.keep='yes';
  const apply=d.button(d.footer,'原位新增图层',async()=>{
    if(!same())throw Error('原贴花已变化，未写入工程');
    await commit();d.box.close();
  },true);
  let cached;
  const frame=source=>cached??={request:{...source.request,size:512,operation:{kind:'preview'}},pixels};
  hide?.();d.box.showModal();previewBar(d,hooks.candidate,frame,apply);
}
