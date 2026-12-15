// SPDX-License-Identifier: GPL-3.0-only
import {dialog,element} from './chromove-instances.mjs';
import {defaults,viewSettings} from './chromove-model-layers.mjs';
import {createStudio} from './chromove-studio-renderer.mjs';

import {presets,renders,stages} from './chromove-poster-presets.mjs';
export function photoStudio({doc,selected,documentId,api,save,navigate,assignment}){
  if(doc.source?.format!=='glb')throw Error('请先导入 GLB 或打开模型模板');
  const {box,body,footer,status,button}=dialog('摄影棚 · 模型视图');
  box.classList.add('photo-studio');stages(box,'render',navigate,Object.keys(doc.paint.imageDocuments||{}).length>0);
  const controller=new AbortController(),{signal}=controller;
  const docs=doc.paint.imageDocuments??{},views=doc.paint.modelViews??[],origin=doc.revision;
  const url='/api/projects/'+doc.id+'/paint/model-view';
  const pane=element('div',null,body),canvas=element('canvas',null,pane);
  canvas.width=canvas.height=560;canvas.setAttribute('aria-label','模型镜头预览');
  const g=canvas.getContext('2d');
  element('small','拖动旋转镜头 · 滚轮推拉 · 双击重置角度',pane);
  const form=element('div',null,body);form.className='studio-options';
  function choice(title,items){
    const row=element('label',title,form),node=element('select',null,row);
    node.setAttribute('aria-label',title);
    for(const [value,name] of items)node.add(new Option(name,value));
    return node;
  }
  const view=choice('机位',[['','新建模型视图'],...views.map((v,i)=>[v.layerId,
    (i+1)+' · '+docs[v.documentId].name+' / '+docs[v.documentId].layers.find(l=>l.id===v.layerId).name])]);
  const dest=choice('置入画布',[['','新建正方形画布'],...Object.entries(docs).map(([id,d])=>[id,d.name+' · '+d.width+' × '+d.height])]);
  dest.value=documentId&&docs[documentId]?documentId:'';
  const controls=new Map();
  let v,current,version=0,engine,engineKey,loadPromise,drag,paintFrame,writing=false;
  const post=(action,rest={})=>api(url,{revision:origin,action,settings:viewSettings(v),...rest},signal);
  const error=e=>{if(!signal.aborted)status.textContent=e.message+' · 可重试';};
  function control(k,input,out,unit=''){
    controls.set(k,()=>{
      if(input.type==='checkbox')input.checked=v[k];else input.value=v[k];
      if(out)out.textContent=v[k]+unit;
    });
    input.oninput=()=>{
      v[k]=input.type==='checkbox'?input.checked:typeof defaults[k]==='number'?Number(input.value):input.value;
      controls.get(k)();schedule();
    };
  }
  presets(form,'render','渲染预设',renders,()=>viewSettings(v),value=>{
    v=viewSettings(value);sync();schedule();
  });
  const preset=element('div',null,form);preset.className='studio-angles';
  for(const [label,yaw,pitch] of [['前视',0,0],['侧视',90,0],['俯视',0,89],['斜视',32,22]]){
    button(preset,label,()=>{Object.assign(v,{yaw,pitch,roll:0});sync();schedule();});
  }
  function slider(k,title,min,max,step,unit){
    const row=element('label',title,form),input=element('input',null,row);
    Object.assign(input,{type:'range',min,max,step});input.setAttribute('aria-label',title);
    const readout=element('span',null,row);readout.className='workspace-range-value';
    control(k,input,readout,unit);
  }
  slider('yaw','水平',-180,180,1,'°');slider('pitch','俯仰',-89,89,1,'°');
  slider('roll','旋转',-180,180,1,'°');slider('lens','焦距',18,125,1,' mm');
  slider('distance','距离',2,15,.1,'');
  control('rig',choice('灯光',[['soft','柔光棚'],['daylight','日光'],['edge','冷调轮廓光']]));
  slider('light','光向',-180,180,1,'°');slider('intensity','强度',0,6,.1,'');
  control('finish',choice('涂装',[['paint','当前涂装'],['source','原始材质'],['clay','白模']]));
  control('size',choice('出图边长',[512,1024,2048,4096].map(n=>[n,n+' px'])));
  const flags=element('div',null,form);flags.className='studio-angles';
  for(const [k,label] of [['transparent','透明背景'],['shadow','独立投影']]){
    const row=element('label',label,flags),input=element('input',null,row);input.type='checkbox';control(k,input);
  }
  const bg=element('input',null,flags);bg.type='color';bg.setAttribute('aria-label','背景颜色');control('background',bg);
  function sync(){for(const update of controls.values())update();bg.disabled=v.transparent;}
  function clearEngine(){engine?.dispose();engine=null;engineKey=null;}
  async function load(settings,final=false){
    const size=final&&settings.size>512&&settings.finish==='paint'?4096:512;
    const key=settings.finish+':'+size;
    while(loadPromise)await loadPromise;
    signal.throwIfAborted();
    if(engine&&key===engineKey)return engine;
    clearEngine();
    loadPromise=createStudio(doc,{...settings,size},signal);
    try{
      const result=await loadPromise;
      if(signal.aborted){result.dispose();signal.throwIfAborted();}
      engine=result;engineKey=key;return result;
    }finally{loadPromise=null;}
  }
  function render(e,settings){
    const c=e.draw(settings,canvas.width);
    g.clearRect(0,0,canvas.width,canvas.height);g.drawImage(c,0,0);
  }
  async function preview(check){
    const ticket=++version,settings=viewSettings(v);
    status.textContent='正在准备模型…';
    try{
      if(check){
        const {cached}=await post('check');
        if(ticket!==version)return;
        if(cached){
          const ims=await Promise.all([cached.backgroundAsset,cached.shadowAsset,cached.asset].filter(Boolean).map(async id=>{
            const im=new Image();im.src='/api/projects/'+doc.id+'/paint/assets/'+id;await im.decode();return im;
          }));
          if(ticket!==version)return;
          g.clearRect(0,0,canvas.width,canvas.height);
          for(const im of ims)g.drawImage(im,0,0,canvas.width,canvas.height);
          status.textContent='正在显示已保存的视图 · 无需重绘';return;
        }
      }
      const e=await load(settings);
      if(ticket!==version||signal.aborted)return;
      render(e,settings);
      status.textContent=current?'已试拍 · 确认后更新原图层':'已试拍 · 确认后置入画布';
    }catch(e){if(ticket===version){clearEngine();error(e);}}
  }
  function schedule(){
    bg.disabled=v.transparent;
    if(paintFrame||writing)return;
    paintFrame=requestAnimationFrame(()=>{paintFrame=0;void preview(false);});
  }
  function choose(){
    current=views.find(x=>x.layerId===view.value);
    v=viewSettings(current?.settings??defaults);
    if(current)dest.value=current.documentId;
    dest.disabled=!!current;
    apply.textContent=current?'更新原图层':'置入画布';
    copy.hidden=!current;
    sync();void preview(true);
  }
  view.onchange=choose;
  canvas.onpointerdown=e=>{if(e.button||writing)return;canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,v.yaw,v.pitch];};
  canvas.onlostpointercapture=()=>{drag=null;};
  canvas.onpointermove=e=>{
    if(!drag||writing)return;
    v.yaw=Math.round(((drag[2]+(e.clientX-drag[0])*.55+540)%360)-180);
    v.pitch=Math.round(Math.max(-89,Math.min(89,drag[3]+(e.clientY-drag[1])*.45)));sync();schedule();
  };
  canvas.onwheel=e=>{
    e.preventDefault();if(writing)return;
    v.distance=Math.min(15,Math.max(2,Math.round((v.distance+Math.sign(e.deltaY)*.3)*10)/10));sync();schedule();
  };
  canvas.ondblclick=()=>{if(!writing){Object.assign(v,{yaw:32,pitch:22,roll:0});sync();schedule();}};
  async function commit(copy,thenProcess=false){
    if(thenProcess==='art'&&!v.transparent)throw Error('请开启透明背景以锁定实拍主体');
    writing=true;form.inert=true;version++;cancelAnimationFrame(paintFrame);paintFrame=0;
    try{
      const settings=viewSettings(v);
      status.textContent='核对画布和涂装修订…';
      const {key,cached}=await post('check');
      let png={};
      if(!cached){
        status.textContent='生成 '+v.size+' px 图层…';
        const e=await load(settings,true);
        png=e.freeze(settings);
      }
      let created;
      const result=await save(async()=>created=await post(cached?'reuse':'save',{key,documentId:thenProcess==='art'?undefined:dest.value||undefined,
        layerId:copy?undefined:current?.layerId,...png}));
      box.close();result();
      if(thenProcess==='art')navigate('art',{...assignment,documentId:created.view.documentId});
      else if(thenProcess)navigate('process');
    }catch(e){clearEngine();error(e);}
    finally{writing=false;form.inert=false;}
  }
  button(footer,'重新试拍',()=>{clearEngine();return preview(false);});
  const copy=button(footer,'另存机位',()=>commit(true));
  if(navigate)button(footer,'置入并处理',()=>commit(false,true));
  const apply=button(footer,'置入画布',()=>commit(false),!assignment);
  if(navigate)button(footer,'拍摄并设计海报',()=>commit(true,'art'),!!assignment);
  box.addEventListener('close',()=>{version++;cancelAnimationFrame(paintFrame);controller.abort();clearEngine();},{once:true});
  view.value=selected?.layerId??'';
  box.showModal();choose();
}
