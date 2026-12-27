// Independent native texture stacks, laid out together without baking a new atlas.
import {updateScope} from './texture-scope.mjs';
import {boardTransform} from './board-transform.mjs';
import {projectDocument,registeredTextureSlots,registerTextureSlots} from './material-focus.mjs';
import {boardRequest,initialMaps} from './board-scheduler.mjs';
import {materialImageSources} from './image-documents.mjs';
import {textureLayout} from './texture-layout.mjs';

export function mountTextureBoard({ctx,bridge,signal,stage,uvFlow,draw,save,canOpen,refresh}){
  const {project,host}=ctx;
  function add(parent,tag,label,cls){
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(label)el.textContent=label;
    parent.append(el);return el;
  }
  function button(parent,label,click){
    const b=add(parent,'button',label);b.type='button';b.onclick=click;return b;
  }
  const labelFor=name=>{
    const index=String(names.indexOf(name)+1).padStart(2,'0');
    return /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(name)?'贴图 '+index:index+' · '+name;
  };
  const toggle=button(ctx.tools,'多图',toggleBoard);
  toggle.dataset.textureBoard='';toggle.title='并排绘制多个贴图组，导出时保留独立文件';
  ctx.tools.prepend(toggle);
  const root=add(host,'section','','texture-board');stage.before(root);root.hidden=true;
  const bar=add(root,'div','','editor-toolbar');
  const groups=button(bar,'选择贴图',configure);
  const link=button(bar,'联合绘画层',()=>void linkSelection());
  const projectTo=button(bar,'联动投射',()=>void linkSelection(!uvFlow.projectsTo(selected)));
  projectTo.title='切换模型素材投射范围，再将图片拖到模型表面';
  const color=add(bar,'input');color.type='color';color.setAttribute('aria-label','多图画笔颜色');
  color.oninput=()=>bridge.setForeground(color.value);
  add(bar,'span','半径');
  const radius=add(add(bar,'span','','texture-board-radius'),'input');radius.type='number';radius.min=1;radius.max=512;radius.value=32;
  radius.setAttribute('aria-label','多图画笔半径');
  const eraser=button(bar,'橡皮',()=>eraser.setAttribute('aria-pressed',String(eraser.getAttribute('aria-pressed')!=='true')));
  const wire=button(bar,'线框',()=>{guides=!guides;wire.setAttribute('aria-pressed',String(guides));redraw();});
  button(bar,'−',()=>scale(.8));button(bar,'适应',()=>scale(0));button(bar,'+',()=>scale(1.25));
  const grid=add(root,'div','','texture-board-grid');
  const notice=add(root,'output','','texture-board-info');
  const picker=add(root,'dialog','','texture-board-picker');
  const cards=new Map();
  let key='',selected=[],names=[],open=false,active=true,guides=false,zoom=1,gesture,loading,queue=null;
  const doc=()=>projectDocument(project.document);
  const keyFor=d=>'chromove-texture-board:'+JSON.stringify([d.id,d.source.reviewSource,d.source.files?.[d.source.reviewSource]]);
  const hint=()=>notice.textContent=uvFlow.projectsTo(selected)?
    '联动投射已开启 · 将素材拖到模型 · 再次点击取消':'颜色画笔 · 共享 UV 同步着色 · 导出时各组独立';
  let linking=false;
  const transform=boardTransform({project,bridge,signal,root,bar,button,add,cards,notice,
    ready:()=>!gesture&&!queue&&!linking&&canOpen(),draw:drawCard,
    restore(){for(const c of cards.values())c.draft=null;redraw();}
  });
  const busy=()=>!!(gesture||queue||linking||transform.active());
  function syncLinks(){
    link.disabled=projectTo.disabled=linking||selected.length<2;
    projectTo.setAttribute('aria-pressed',String(uvFlow.projectsTo(selected)));
    link.title='为显示的 '+selected.length+' 张贴图新建共用绘画层';
  }
  async function linkSelection(projecting){
    if(busy()||!canOpen()){notice.textContent='请先完成当前编辑';return;}
    // pairedBrush checks every editor for activity, including this board.
    const leaveBrush=projecting&&bridge.pairedBrush('view');
    linking=true;syncLinks();
    try{
      if(projecting&&!await leaveBrush)throw Error('请先结束当前编辑');
      await uvFlow.linkBoard(selected,projecting);
      notice.textContent=projecting===undefined?'联合绘画层已选中 · 各图分别落笔，模型上一笔可跨组':
        projecting?'把图片拖到模型上 · 同一投射覆盖所选 '+selected.length+' 组 · 再次点击取消':'素材投射已恢复跟随落点';
    }catch(error){notice.textContent=error.message;}
    finally{linking=false;syncLinks();}
  }
  const sizeObserver=new ResizeObserver(()=>scale(1));sizeObserver.observe(grid);
  function scale(factor){
    zoom=factor?Math.max(.5,Math.min(6,zoom*factor)):1;
    const w=grid.clientWidth-24,h=grid.clientHeight-20;
    let side=0;
    for(let cols=1;cols<=Math.max(1,selected.length);cols++)
      side=Math.max(side,Math.min(w/cols-10,h/Math.ceil(selected.length/cols)-38));
    grid.style.setProperty('--tile',Math.max(128,Math.floor(side*zoom))+'px');
  }
  function clear(){
    transform.close();
    loading?.abort();loading=null;gesture=null;
    for(const c of cards.values())c.controller?.abort();
    cards.clear();grid.replaceChildren();picker.close();
  }
  function toggleBoard(){setOpen(!open);}
  function setOpen(value){
    if(open===value)return true;
    if(busy()||!open&&!canOpen()){ctx.error(Error('请先完成当前编辑'));return false;}
    open=value;
    root.hidden=!open;stage.hidden=open;
    host.classList.toggle('has-texture-board',open);
    toggle.setAttribute('aria-pressed',String(open));
    if(!open)clear();
    refresh();sync();return true;
  }
  function configure(){
    if(busy()||!names.length)return;
    picker.replaceChildren();add(picker,'strong','并排显示的贴图组');
    const list=add(picker,'div');
    names.forEach((name,i)=>{
      const label=add(list,'label'),input=add(label,'input');label.title=name;
      input.type='checkbox';input.checked=selected.includes(name);input.value=name;
      label.append(document.createTextNode(labelFor(name)+(labelFor(name).includes(name)?'':'  ·  '+name.slice(0,8))));
    });
    const count=add(picker,'small');
    list.onchange=()=>updateScope(list,count);
    for(const [title,value] of [['全部贴图',true],['清空选择',false]])button(picker,title,()=>{
      for(const box of list.querySelectorAll('input'))box.checked=value;
      list.onchange();
    });
    list.onchange();
    button(picker,'取消',()=>picker.close());
    button(picker,'应用',async()=>{
      const chosen=[...list.querySelectorAll(':checked')].map(el=>el.value);
      if(!chosen.length){notice.textContent='请至少选择一组';return;}
      if(uvFlow.projectsTo(selected)&&chosen.join('\n')!==selected.join('\n')){
        try{await uvFlow.linkBoard(selected,false);}
        catch(error){picker.close();notice.textContent=error.message;return;}
      }
      const changed=chosen.length!==selected.length||chosen.some((n,i)=>n!==selected[i]);
      selected=chosen;
      try{localStorage.setItem(key,JSON.stringify(selected));}catch{}
      picker.close();if(changed)build();
    });
    picker.showModal();
  }
  async function load(d){
    const controller=loading=new AbortController();
    notice.textContent='正在读取贴图组…';groups.disabled=true;
    try{
      let slots=registeredTextureSlots(d);
      if(!slots){
        const r=await fetch('/api/projects/'+d.id+'/paint/render-objects',{signal:controller.signal});
        const info=await r.json();if(!r.ok)throw Error(info.error);
        if(loading!==controller)return;
        registerTextureSlots(d,slots=info.textureSlots);
      }
      names=Object.keys(slots);
      let saved;
      try{saved=JSON.parse(localStorage.getItem(key));}catch{}
      selected=initialMaps(slots,d.source.material,Object.keys(d.paint.textureSets??{}),saved,d.paint.wtBinding?.slots);
      build();
    }catch(e){if(!controller.signal.aborted)notice.textContent=e.message;}
    finally{if(loading===controller){loading=null;groups.disabled=false;}}
  }
  function build(){
    syncLinks();
    // Keep pending reads, overlay ink and decoded frames for retained maps.
    const previous=new Map(cards);
    for(const c of previous.values())if(!selected.includes(c.name)){
      c.controller?.abort();c.box.remove();
    }
    cards.clear();
    for(const name of selected){
      const kept=previous.get(name);
      if(kept){cards.set(name,kept);grid.append(kept.box);continue;}
      const box=add(grid,'div','','texture-board-card');box.dataset.slot=name;
      const label=add(box,'div'),title=add(label,'span',labelFor(name));
      title.title=name;
      const badge=add(label,'span','','texture-board-link');
      badge.hidden=true;
      const status=add(label,'small');
      const surface=add(box,'div','','texture-board-sheet');
      const canvas=add(surface,'canvas'),overlay=add(surface,'canvas');
      overlay.setAttribute('aria-label','绘制 '+name);
      canvas.width=canvas.height=overlay.width=overlay.height=512;
      const c={name,box,badge,status,surface,canvas,overlay,ink:new Set()};
      cards.set(name,c);
      overlay.onpointerdown=e=>{if(!transform.pointerDown(e,c))begin(e,c);};
      overlay.onpointermove=e=>transform.active()?transform.move(e):move(e,c);
      overlay.onpointerup=e=>transform.active()?transform.finish(e,true):finish(e,true);
      overlay.onpointercancel=overlay.onlostpointercapture=e=>transform.active()?transform.finish(e,false):finish(e,false);
      status.onclick=()=>{if(c.failed){c.signature=null;c.document=null;sync();}};
    }
    hint();scale(0);sync();
  }
  function drawCard(c){
    if(c.draft||c.frame)draw(c.canvas,c.draft??c.frame,'color',guides);
  }
  function redraw(){for(const c of cards.values())drawCard(c);}
  async function update(c,d,stack,signature){
    c.controller?.abort();
    const controller=c.controller=new AbortController();
    c.failed=false;c.status.textContent='合成中';
    try{
      const response=await boardRequest('/api/projects/'+d.id+'/paint/live',{
        method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},
        body:JSON.stringify({revision:d.revision,textureSet:c.name===d.source.material?undefined:c.name,tileBase:!stack||undefined,uvGuide:true,resolution:512,format:'pbr8'})
      });
      if(controller.signal.aborted)return;
      if(response.status===204){
        if(controller.signal.aborted)return;
        c.signature=null;c.document=null;
        if(d.revision!==doc()?.revision){c.document=null;sync();}
        else throw Error('修订已变化，请重试');
        return;
      }
      if(!response.ok)throw Error((await response.json()).error||'贴图读取失败');
      const pixels=new Uint8Array(await response.arrayBuffer());
      if(controller.signal.aborted||c.signature!==signature)return;
      c.frame={request:{size:512,revision:doc()?.revision??d.revision},pixels};
      drawCard(c);
      c.status.textContent=String(textureLayout(d,c.name).size);c.status.title='贴图分辨率，画布使用 512 像素预览';
      reconcile(c);
    }catch(e){
      if(!controller.signal.aborted){c.failed=true;c.status.textContent='点击重试';c.status.title=e.message;notice.textContent=e.message;}
    }finally{if(c.controller===controller)c.controller=null;}
  }
  function sync(){
    const d=doc();
    toggle.hidden=d?.source.format!=='glb';
    if(toggle.hidden&&open){clear();open=false;root.hidden=true;stage.hidden=false;host.classList.remove('has-texture-board');toggle.setAttribute('aria-pressed','false');}
    if(!active||!open||!d)return;
    const next=keyFor(d);
    if(next!==key){clear();key=next;names=[];}
    if(!cards.size){if(!loading)void load(d);return;}
    syncLinks();transform.sync();
    const layerId=project.layerId;
    color.value=bridge.foreground();
    for(const c of cards.values()){
      const stack=c.name===d.source.material?d.paint:d.paint.textureSets?.[c.name];
      c.box.classList.toggle('active',project.document.source.material===c.name);
      if(c.layerId!==layerId||c.document!==d){
        c.layerId=layerId;
        const linked=layerId?.startsWith('surface-')&&stack?.layers.find(l=>l.id===layerId);
        c.badge.hidden=!linked;
        if(linked){
          c.badge.textContent=linked.projector?'投射':'联合';
          c.badge.title=linked.name;
        }
      }
      if(c.document===d)continue;
      c.document=d;
      const signature=JSON.stringify([textureLayout(d,c.name).size,stack?.layers,stack?.base,stack?.materialGraph,stack?.baseChannels,
        d.paint.sourceMaterials?.[c.name],d.modeling,materialImageSources(d.paint.imageDocuments,stack?.layers??[])]);
      if(signature===c.signature&&c.controller&&!c.controller.signal.aborted)continue;
      if(signature===c.signature&&c.frame&&!c.failed){
        // Do not drop overlay ink before its saved frame has arrived.
        if(!c.controller){c.frame.request.revision=d.revision;reconcile(c);}
        continue;
      }
      c.signature=signature;
      void update(c,d,stack,signature);
    }
  }
  function point(e,c){
    const b=c.overlay.getBoundingClientRect();
    return [(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height];
  }
  // While dragging, append only newly sampled dabs. Replay pending
  // strokes only on cancellation or handoff to the native compositor.
  function appendInk(c,item,start=0){
    const g=c.overlay.getContext('2d'),s=item.stroke;
    g.fillStyle=item.color;g.globalAlpha=s.erase ? .45 : s.opacity;
    g.beginPath();
    for(let i=start;i<s.stamps.length;i++){
      const [u,v]=s.stamps[i];
      g.moveTo((u+s.radius)*512,v*512);g.arc(u*512,v*512,s.radius*512,0,2*Math.PI);
    }
    g.fill();
  }
  function showInk(c){
    const g=c.overlay.getContext('2d');
    g.clearRect(0,0,512,512);
    for(const item of c.ink)appendInk(c,item);
  }
  function reconcile(c){
    const count=c.ink.size;
    for(const item of c.ink)if(item.revision<=c.frame?.request.revision)c.ink.delete(item);
    if(count!==c.ink.size)showInk(c);
  }
  function begin(e,c){
    if(gesture||linking||e.button!==0||!c.frame||c.failed)return;
    if(bridge.materialPreview().inspection||project.textureView.hidden.has(c.name)){
      notice.textContent='请先退出独显或显示该贴图组';return;
    }
    e.preventDefault();e.stopPropagation();
    const d=doc();
    const layer=project.document.paint.layers.find(l=>l.id===project.layerId);
    const linkedId=layer?.kind==='paint'&&layer.id.startsWith('surface-')?layer.id:undefined;
    if(linkedId&&!(c.name===d.source.material?d.paint:d.paint.textureSets?.[c.name])?.layers.some(l=>l.id===linkedId)){
      notice.textContent='此图不在联合绘画层范围内，请选择其他层';return;
    }
    c.overlay.setPointerCapture(e.pointerId);
    const size=Math.min(512,Math.max(1,radius.valueAsNumber||32));radius.value=size;
    const stroke={uv:true,radius:size/4096,opacity:1,hardness:1,erase:eraser.getAttribute('aria-pressed')==='true',stamps:[point(e,c)]};
    gesture={c,pointer:e.pointerId,stroke,color:color.value,revision:Infinity,
      origin:{id:d.id,modelSource:d.source.reviewSource,brushSlot:c.name,linkedId}};
    c.ink.add(gesture);appendInk(c,gesture);
  }
  function move(e,c){
    if(gesture?.pointer!==e.pointerId)return;
    const {stamps,radius}=gesture.stroke;
    const [x,y]=point(e,c);
    if(x<0||y<0||x>1||y>1){gesture.lifted=true;return;}
    const [a,b]=stamps.at(-1);
    const length=Math.hypot(x-a,y-b);
    if(length<radius*.12)return;
    const count=gesture.lifted?1:Math.ceil(length/(radius*.4));
    gesture.lifted=false;
    if(stamps.length+count>1024){notice.textContent='单笔已达采样上限，请抬笔继续';return;}
    for(let i=1;i<=count;i++)stamps.push([a+(x-a)*i/count,b+(y-b)*i/count]);
    appendInk(c,gesture,stamps.length-count);
  }
  function finish(e,commit){
    if(gesture?.pointer!==e.pointerId)return;
    const item=gesture,c=item.c;
    if(commit)move(e,c);
    gesture=null;
    if(!commit){c.ink.delete(item);showInk(c);return;}
    notice.textContent='正在保存笔触…';
    const task=(queue??Promise.resolve()).then(async()=>{
      const revision=await save(item.origin,layer=>({op:'stroke',id:layer.id,target:'material',
        stroke:{...item.stroke,values:{...layer.values,color:item.color},
          channels:Object.fromEntries(Object.keys(layer.channels).map(k=>[k,k==='color']))}}));
      if(!Number.isInteger(revision))throw Error('笔触尚未保存，请检查保存状态');
      item.revision=revision;reconcile(c);
      if(task===queue)hint();
    }).catch(error=>{c.ink.delete(item);showInk(c);notice.textContent=error.message;})
      .finally(()=>{if(queue===task)queue=null;});
    queue=task;
  }
  signal.addEventListener('abort',()=>{sizeObserver.disconnect();clear();toggle.remove();root.remove();host.classList.remove('has-texture-board');},{once:true});
  return {sync,busy,toggle,setOpen,open:()=>open,visible(value){active=value;if(!value)clear();else sync();}};
}
