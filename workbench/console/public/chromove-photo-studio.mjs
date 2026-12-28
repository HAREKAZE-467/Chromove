// SPDX-License-Identifier: GPL-3.0-only
import {controlAction} from './area-chrome.mjs';
import {element} from './chromove-instances.mjs';
import {defaults,viewSettings} from './chromove-model-layers.mjs';
import {createStudio} from './chromove-studio-renderer.mjs';

import {presets,renders,studioPage} from './chromove-poster-presets.mjs';
const sessions=new Map();
export function photoStudio({doc,selected,documentId,api,save,navigate,assignment,openElementAssistant}){
  if(doc.source?.format!=='glb')throw Error('请先导入 GLB 或打开模型模板');
  const {box,body,footer,status,button,mount,context}=studioPage('摄影棚','render',navigate,Object.keys(doc.paint.imageDocuments||{}).length>0);
  box.classList.add('photo-studio');
  const controller=new AbortController(),{signal}=controller;
  const docs=doc.paint.imageDocuments??{},views=doc.paint.modelViews??[],origin=doc.revision;
  const url='/api/projects/'+doc.id+'/paint/model-view';
  const pane=element('div',null,body),canvas=element('canvas',null,pane);
  canvas.width=canvas.height=960;canvas.setAttribute('aria-label','模型镜头预览');
  const g=canvas.getContext('2d');
  element('small','拖动旋转镜头 · 滚轮推拉 · 双击重置角度',pane);
  const form=element('div',null,body);form.className='studio-options';
  function choice(title,items){
    const row=element('label',title,form),node=element('select',null,row);
    node.setAttribute('aria-label',title);
    for(const [value,name] of items)node.add(new Option(name,value));
    return node;
  }
  const heading=name=>element('h3',name,form);
  heading('场景');
  const subject=choice('取景主体',[['','整个场景']]);
  subject.title='只改变取景中心和比例，保留周围所有可见物体';
  const set=choice('附加布景',[['none','无'],['sea','海面']]);
  const water=element('div',null,form);water.className='studio-water';
  const view=choice('机位',[['','新建模型视图'],...views.map((v,i)=>[v.layerId,
    (i+1)+' · '+docs[v.documentId].name+' / '+docs[v.documentId].layers.find(l=>l.id===v.layerId).name])]);
  const dest=choice('置入画布',[['','新建正方形画布'],...Object.entries(docs).map(([id,d])=>[id,d.name+' · '+d.width+' × '+d.height])]);
  dest.value=documentId&&docs[documentId]?documentId:'';
  const controls=new Map();
  const memo=sessions.get(doc.id);
  let pin=false;
  const anchor=button(water,'固定到场景水位',()=>{pin=true;schedule()});
  function ensureAnchor(e,settings){
    if(v.sea&&pin){v.seaFrame=settings.seaFrame=[...e.seaFrame];pin=false}
    anchor.hidden=!v.sea||!!v.seaFrame;
  }
  const level=element('label','水位',water),waves=element('label','波高',water);
  function waterControl(parent,key,max){
    const el=element('input',null,parent),value=element('span',null,parent);
    Object.assign(el,{type:'range',min:0,max,step:1});
    el.setAttribute('aria-label',parent.firstChild.textContent);
    value.className='workspace-range-value';
    const update=()=>{el.value=v[key]??(key==='tide'?25:key==='wave'?30:0);value.textContent=el.value+'%';};
    controls.set(key,update);
    el.oninput=()=>{v[key]=+el.value;update();schedule();};
  }
  waterControl(level,'tide',100);waterControl(waves,'wave',100);
  const track=element('details',null,water)
  element('summary','航迹',track)
  for(const [key,label] of [['bow','艏浪'],['foam','舷侧泡沫'],['wake','尾流']])waterControl(element('label',label,track),key,100)
  const direction=element('input',null,element('label','反转航向',track));direction.type='checkbox'
  direction.onchange=()=>{v.reverseWake=direction.checked;schedule()}
  controls.set('reverseWake',()=>{direction.checked=!!v.reverseWake})
  element('small','沿全景长轴生成静态航迹。固定到场景水位后再切换取景主体。',track)
  controls.set('scene',()=>{
    subject.value=v.subject||'';
    set.value=v.sea?'sea':'none';water.hidden=!v.sea;
  });
  subject.onchange=()=>{if(subject.value)v.subject=subject.value;else delete v.subject;schedule();};
  set.onchange=()=>{
    pin=set.value==='sea';
    if(pin)Object.assign(v,{sea:true,tide:25,wave:30,...(memo?.seaFrame?{seaFrame:memo.seaFrame}:{})});
    else{delete v.sea;delete v.seaFrame;delete v.tide;delete v.wave;delete v.bow;delete v.foam;delete v.wake;delete v.reverseWake;}
    sync();schedule();
  };
  heading('镜头');
  form.append(view.parentElement);
  const posePanel=element('details',null,form)
  element('summary','部件姿态',posePanel)
  const piece=element('select',null,element('label','部件',posePanel))
  piece.setAttribute('aria-label','部件姿态')
  const axes=['转向 Y','俯仰 X','滚转 Z'].map(title=>{
    const row=element('label',title,posePanel),input=element('input',null,row)
    Object.assign(input,{type:'number',min:-180,max:180,step:.1,value:0})
    input.setAttribute('aria-label',title)
    input.oninput=()=>{
      if(!piece.value||axes.some(i=>i.value===''||Math.abs(+i.value)>180))return
      const rows=(v.poses||[]).filter(r=>r[0]!==piece.value)
      if(axes.some(i=>+i.value))rows.push([piece.value,...axes.map(i=>+i.value)])
      if(rows.length>256){status.textContent='最多设置 256 个部件';showAngles();return}
      if(rows.length)v.poses=rows;else delete v.poses
      schedule()
    }
    input.onchange=()=>showAngles()
    return input
  })
  const row=element('div',null,posePanel);row.className='studio-angles'
  button(row,'复位部件',()=>{axes.forEach(i=>i.value=0);axes[0].oninput()})
  button(row,'全部复位',()=>{delete v.poses;showAngles();schedule()})
  element('small','按模型局部轴旋转，父部件带动子部件。随当前机位保存。',posePanel)
  function showAngles(){
    const pose=v.poses?.find(r=>r[0]===piece.value)
    axes.forEach((input,i)=>{input.value=pose?.[i+1]??0;input.disabled=!piece.value})
  }
  piece.onchange=showAngles
  controls.set('poses',showAngles)
  function updateSubjects(engine){
    if(piece._choices!==engine.poseChoices){
      const selected=piece.value
      piece._choices=engine.poseChoices
      piece.length=0
      for(const [key,name] of engine.poseChoices){const o=new Option(name,key);o.translate=false;piece.add(o)}
      if(engine.poseChoices.has(selected))piece.value=selected
      showAngles()
    }
    if(subject._choices===engine.subjects&&(!v.subject||engine.subjects.has(v.subject)))return;
    subject._choices=engine.subjects;
    subject.length=1;
    for(const [key,name] of engine.subjects){const option=new Option(name,key);option.translate=false;subject.add(option);}
    if(v.subject&&!engine.subjects.has(v.subject))subject.add(new Option('原物件已移除 · 请重新选择',v.subject));
    subject.value=v.subject||'';
  }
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
  presets(form,'render','渲染预设',renders,()=>{const {poses,subject,sea,tide,wave,seaFrame,bow,foam,wake,reverseWake,...optics}=v;return viewSettings(optics);},value=>{
    const {poses,subject,sea,tide,wave,seaFrame,bow,foam,wake,reverseWake,...optics}=value;
    v=viewSettings({...defaults,...(v.poses?{poses:v.poses}:{}),...(v.subject?{subject:v.subject}:{}),...(v.sea?{sea:true,tide:v.tide,wave:v.wave,bow:v.bow||0,foam:v.foam||0,wake:v.wake||0,reverseWake:!!v.reverseWake,...(v.seaFrame?{seaFrame:v.seaFrame}:{})}:{}),...optics});sync();schedule();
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
    if(['lens','shiftX','shiftY'].includes(k)){
      const num=element('input',null,row)
      Object.assign(num,{type:'number',min,max,step:'any',title:title+' '+unit})
      num.style.cssText='width:78px;text-align:right;padding:2px 4px'
      num.setAttribute('aria-label',title+'数值')
      readout.remove()
      controls.set(k+'Number',()=>{num.value=v[k]})
      input.addEventListener('input',()=>num.value=v[k])
      num.onchange=()=>{
       if(num.value!==''&&num.validity.valid){v[k]=+num.value;controls.get(k)();schedule()}
       num.value=v[k]
      }
    }
  }
  slider('yaw','水平',-180,180,1,'°');slider('pitch','俯仰',-89,89,1,'°');
  slider('roll','旋转',-180,180,1,'°');slider('lens','焦距',10,600,.01,' mm');
  slider('shiftX','水平移轴',-100,100,.01,'%');
  slider('shiftY','垂直移轴',-100,100,.01,'%');
  slider('distance','距离',2,60,.1,'');
  heading('光照与材质');
  control('rig',choice('灯光',[['soft','柔光棚'],['daylight','日光'],['edge','冷调轮廓光']]));
  slider('light','光向',-180,180,1,'°');slider('intensity','强度',0,6,.1,'');
  control('finish',choice('涂装',[['paint','当前涂装'],['source','原始材质'],['clay','白模']]));
  heading('输出');form.append(dest.parentElement);
  control('size',choice('出图边长',[512,1024,2048,4096].map(n=>[n,n+' px'])));
  const flags=element('div',null,form);flags.className='studio-angles';
  for(const [k,label] of [['transparent','透明背景'],['shadow','独立投影']]){
    const row=element('label',label,flags),input=element('input',null,row);input.type='checkbox';control(k,input);
  }
  const bg=element('input',null,flags);bg.type='color';bg.setAttribute('aria-label','背景颜色');control('background',bg);
  const passLabel=flags.querySelectorAll('label')[1];
  function sync(){
    for(const update of controls.values())update();bg.disabled=v.transparent;
    passLabel.firstChild.textContent=v.sea?'海面分层':'独立投影';
    passLabel.title=v.sea?'将海面与投影置于主体下方，可在素材编辑中单独调整':'将投影单独置于主体下方';
  }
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
  let observed;
  box.visualFrame=()=>!paintFrame&&!writing&&!drag&&observed?.version===version&&observed;
  function render(e,settings){
    const c=e.draw(settings,canvas.width);
    g.clearRect(0,0,canvas.width,canvas.height);g.drawImage(c,0,0);
    observed={version,canvas,project:doc.id,revision:origin,view:'studio',camera:structuredClone(settings),poses:settings.poses,modelSha256:e.modelSha256};
  }
  async function preview(){
    const ticket=++version,settings=viewSettings(v);
    status.textContent='正在准备模型…';
    try{
      const e=await load(settings);
      if(ticket!==version||signal.aborted)return;
      ensureAnchor(e,settings);updateSubjects(e);render(e,settings);
      status.textContent=current?'已试拍 · 确认后更新原图层':'已试拍 · 确认后置入画布';
    }catch(e){if(ticket===version){clearEngine();error(e);}}
  }
  function schedule(){
    bg.disabled=v.transparent;
    if(paintFrame||writing)return;
    paintFrame=requestAnimationFrame(()=>{paintFrame=0;void preview();});
  }
  function choose(){
    pin=false;current=views.find(x=>x.layerId===view.value);
    v=viewSettings(current?.settings??memo??defaults);
    if(current)dest.value=current.documentId;
    dest.disabled=!!current;
    apply.textContent=current?'更新原图层':'置入画布';
    copy.hidden=!current;
    sync();void preview();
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
    v.distance=Math.min(60,Math.max(2,Math.round((v.distance+Math.sign(e.deltaY)*.3)*10)/10));sync();schedule();
  };
  canvas.ondblclick=()=>{if(!writing){Object.assign(v,{yaw:32,pitch:22,roll:0,shiftX:0,shiftY:0});sync();schedule();}};
  async function commit(copy,thenProcess=false){
    if(v.subject&&engine&&!engine.subjects.has(v.subject))throw Error('请选择场景中的取景主体');
    writing=true;form.inert=true;version++;cancelAnimationFrame(paintFrame);paintFrame=0;
    try{
      if(pin&&v.sea)ensureAnchor(await load(v,true),v);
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
      const result=await save(async()=>created=await post(cached?'reuse':'save',{key,documentId:thenProcess==='art'||thenProcess==='elements'?undefined:dest.value||undefined,
        layerId:copy?undefined:current?.layerId,...png}));
      box.close();result();
      if(thenProcess==='elements')openElementAssistant();
      else if(thenProcess==='art'&&assignment)navigate('art',{...assignment,documentId:created.view.documentId});
      else if(thenProcess==='art')return;
      else if(thenProcess)navigate('process');
    }catch(e){clearEngine();error(e);}
    finally{writing=false;form.inert=false;}
  }
  const refresh=button(footer,'刷新预览',()=>{clearEngine();return preview();});
  const copy=button(footer,'另存机位',()=>commit(true));
  const grade=navigate&&button(footer,'拍摄并调色',()=>commit(false,true));
  const apply=button(footer,'置入画布',()=>commit(false),!!selected);
  if(openElementAssistant)button(footer,'拍摄并打开 AI 排版',()=>commit(true,'elements')).title='拍摄到新画布并打开助手，不自动发送图片';
  const poster=navigate&&button(footer,'拍摄并设计海报',()=>commit(true,'art'),!selected);
  context(pane,()=>[
    {label:'机位',icon:'renderCamera',children:[...preset.children].map(b=>controlAction(b,b.textContent,'axes'))},
    {label:'重置镜头角度',icon:'rotateView',run:()=>canvas.ondblclick()},
    controlAction(refresh,'刷新预览','refresh'),null,
    controlAction(copy,'另存机位','copy'),controlAction(apply,'置入画布','image'),
    ...(navigate?[controlAction(grade,'拍摄并调色','adjustment'),controlAction(poster,'拍摄并设计海报','layout')]:[])
  ],()=>!writing&&!drag);
  box.addEventListener('close',()=>{
    if(v&&!current){
      sessions.set(doc.id,viewSettings(v));
      if(sessions.size>12)sessions.delete(sessions.keys().next().value);
    }
    version++;cancelAnimationFrame(paintFrame);controller.abort();clearEngine();},{once:true});
  view.value=selected?.layerId??'';
  mount();choose();
}
