// SPDX-License-Identifier: GPL-3.0-only
import {pathEffects,copies,paintPreview} from './chromove-surface-effects.mjs';
import {editAnchor,pathPatch,readPath} from './chromove-vector.mjs';
import {seamId,seamOps,assertSeamSource,editSeamAnchor} from './chromove-seam-ops.mjs';
import {layerLockOwner,layerIsVisible} from './paint-layer-tree.mjs';

const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const inside=p=>p&&p.every(x=>x>=0&&x<=1);
function cubic(a,b,t){
  const u=1-t;
  return a.point.map((v,i)=>u*u*(1+2*t)*v+t*t*(3-2*t)*b.point[i]+
    3*t*u*(u*(a.outgoing?.[i]||0)+t*(b.incoming?.[i]||0)));
}
export function surfacePathOps(path,ink,name,source){
  const patch=pathPatch(path,ink,source?.layer);
  if(source)return [{op:'image',action:'updateLayer',documentId:source.id,layerId:source.layer.id,patch}];
  const documentId=crypto.randomUUID(),layerId=crypto.randomUUID(),newLayerId=crypto.randomUUID();
  return [
    {op:'image',action:'create',documentId,patch:{name,width:4096,height:4096}},
    {op:'image',action:'addLayer',documentId,layerId,kind:'shape',patch:{...patch,name}},
    {op:'image',action:'bind',documentId,channel:'color',newLayerId},
    {op:'update',id:newLayerId,patch:{name}}
  ];
}

// Only reopen untransformed, single-path colour maps with a unique owner.
// Multi-layer artwork and non-UV projections stay in the full drawing editor.
export function pathSource(doc,materialId,full=false){
  const paint=doc?.paint,layers=paint?.layers;
  const m=layers?.find(l=>l.id===materialId),id=m?.documentMaps?.color;
  const image=id&&paint.imageDocuments?.[id];
  if(!image||m.kind!=='fill'||!m.channels.color||m.scale!==1||m.x!==.5||m.y!==.5||m.rotation||
    m.projector||m.projection||m.materialId||layerLockOwner(layers,m)||!layerIsVisible(layers,m)||
    image.width!==4096||image.height!==4096||image.frame||!image.layers.length)return;
  if(layers.flatMap(l=>Object.values(l.documentMaps||{})).filter(v=>v===id).length!==1)return;
  const path=image.paths?.find(p=>p.id===seamId)?.geometry;
  if(!path&&image.layers.length!==1)return;
  const layer=path?image.layers.find(l=>l.shape?.stroke):image.layers[0],s=layer?.shape;
  if(s?.kind!=='path'||layer.locked||layer.warp||layer.visible===false)return;
  if(full)return {id,layer,materialId};
  if(path){
    if(image.layers.some(l=>l.shape?.kind!=='path'||l.locked||l.warp||l.visible===false||l.maskEnabled||
      l.rotation||l.stretch?.some(v=>v!==1)||l.opacity!==1||l.blend!=='normal'))return;
    return {id,layer,materialId,path,layers:image.layers,fill:image.layers.find(l=>l.shape.fill)?.shape.fill};
  }
  if(!s.stroke||layer.rotation||layer.stretch?.some(n=>n!==1))return;
  return {id,layer,materialId};
}

function overlay(parent){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.classList.add('surface-pen-overlay');svg.setAttribute('aria-hidden','true');
  parent.append(svg);
  return svg;
}
function draw(svg,d,points,selected,ink,scale,handles,groups,fillPath){
  const {stroke:color,strokeWidth}=ink,width=Math.max(1,strokeWidth*scale);
  svg.replaceChildren();
  const add=(tag,attrs)=>{
    const node=document.createElementNS(svg.namespaceURI,tag);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    svg.append(node);return node;
  };
  if(d){
    if(fillPath?.length&&ink.fill){
      const layer=add('g',{opacity:.8});
      for(const [index,path] of fillPath.entries()){
        let fill=ink.fill;
        if(ink.fillEnd){
          svg.id||='pen-'+crypto.randomUUID();
          const id=svg.id+'-gradient-'+index;
          const flipX=ink.mirror?.includes('x')&&index%2===1;
          const flipY=ink.mirror==='y'?index===1:index>=2;
          const angle=(flipY?-1:1)*(flipX?180-ink.fillAngle:ink.fillAngle);
          const g=add('linearGradient',{id,gradientTransform:'rotate('+angle+' .5 .5)'});
          for(const [offset,c] of [ink.fill,ink.fillEnd].entries())g.append(add('stop',{offset,'stop-color':c}));
          fill='url(#'+id+')';
        }
        layer.append(add('path',{d:path,fill,'fill-rule':'evenodd'}));
      }
    }
    if(groups.length)for(const group of groups)paintPreview(add,ink,group,scale);
    else add('path',{d,fill:'none',stroke:color,'stroke-width':width,'stroke-linejoin':'round','stroke-linecap':'round',opacity:.82});
    add('path',{d,fill:'none',stroke:'#fff','stroke-width':1,'stroke-dasharray':'4 4'});
  }
  const origin=points[selected];
  if(origin)for(const [side,p] of Object.entries(handles)){
    add('line',{x1:origin[0],y1:origin[1],x2:p[0],y2:p[1],stroke:'#52dbe3','stroke-width':1.5});
    add('rect',{x:p[0]-4,y:p[1]-4,width:8,height:8,fill:'#52dbe3',stroke:'#15171a','data-handle':side});
  }
  points.forEach((p,i)=>{
    if(p)add('circle',{cx:p[0],cy:p[1],r:i===selected?5:4,fill:i===selected?'#ffce57':'white',stroke:'#16181b','stroke-width':1.5,'data-index':i});
  });
}
import {createContextActions} from './area-chrome.mjs';
import {uvBounds} from './uv-selection-geometry.mjs';
export function createSurfacePen({stage,canvas,project,bridge,signal,hand,canStart,getModel,handHeld,report,selectRegion}){
  const element=(type,text)=>{const node=document.createElement(type);if(text)node.textContent=text;return node;};
  function button(label,fn,hint=label){
    const b=element('button',label);b.type='button';b.title=hint;b.onclick=fn;return b;
  }
  let owner=null,source=null,model=null,scene=null,curve,selected,uvPoints=[],pixels=[],drag=null;
  let raf=0,writing=false,warn='',history=[],future=[],session=null;
  const tools=element('div'),notice=element('output');
  tools.className='editor-toolbar linked-brush surface-pen-tools';tools.hidden=true;
  const toggle=button('钢笔',()=>owner?cancel():start(false),'在模型与 UV 上绘制可编辑路径');
  const edit=button('改路径',()=>start(true),'继续编辑所选 UV 路径的节点');
  const refine=button('精修路径',()=>{
    const path=pathSource(project.document,project.layerId,true);
    if(path)bridge.refineSurfacePath(path.id,path.layer.id);
  },'在素材画布打开这条路径，调整方向柄、渐变、线宽和对称');
  const color=element('input'),width=element('input'),fill=element('input'),fillLabel=element('label');
  color.type='color';color.setAttribute('aria-label','UV 路径颜色');
  width.type='number';width.min='1';width.max='512';width.step='1';width.value='24';width.setAttribute('aria-label','UV 路径线宽');
  fill.type='checkbox';fillLabel.append(fill,'填充');
  const smooth=button('平滑',()=>modify('smooth')),corner=button('尖角',()=>modify('corner'));
  const split=button('加中点',()=>modify('split')),remove=button('删点',drop);
  const close=button('闭合',()=>{save();curve.closed=!curve.closed;refresh();});
  const seam=button('跨缝描边',()=>{
    across=!across;warn='';refresh();
  },'在相邻 UV 岛间自动分段，检查线宽是否碰到其他零件。闭合后可填色，跨缝时仅使用实色和固定线宽');
  let across=false;
  const route=(path,w,filled)=>model.viewport.routeUVPath(path,w,filled);
  const apply=button('生成路径',commit),exit=button('取消',cancel);
  let flatHandles={},modelHandles={};
  const effects=pathEffects(element,button,refresh);
  const getInk=()=>effects.ink(color.value,weight(),curve.closed&&fill.checked,across,writing,curve.closed);
  tools.append(color,width,'px',seam,smooth,corner,split,remove,close,fillLabel,effects.toggle,apply,exit,notice,effects.bar);
  stage.before(tools);
  for(const input of [color,width,fill])input.oninput=()=>refresh();
  color.oninput=()=>{if(!fill.checked)effects.base.value=color.value;refresh();};
  const weight=()=>Math.round(Math.max(1,Math.min(512,Number(width.value)||1)));
  width.onchange=()=>{width.value=weight();refresh();};
  const flat=overlay(stage);
  let sampleLimit=72;
  function refresh(){
    if(!owner)return;
    cancelAnimationFrame(raf);raf=requestAnimationFrame(render);
  }
  function render(){
    if(!owner)return;
    const started=performance.now();
    const a=curve.anchors,n=a.length;
    const r=canvas.getBoundingClientRect(),box=stage.getBoundingClientRect();
    const local=([x,y])=>[r.left-box.left+x*r.width,r.top-box.top+y*r.height];
    const hitsAt=p=>inside(p)?model.viewport.traceUV(...p):[];
    const mapped=model?a.map(h=>hitsAt(h.point)):[];
    const visible=hits=>hits.find(h=>h.pixel)?.pixel;
    uvPoints=a.map(h=>local(h.point));
    pixels=mapped.map(visible);
    let d='',line='',gap=false,multi=false,previous;
    const ink=getInk(),styled=!!ink.strokeEnd||ink.endWidth!=null,flatGroups=[],modelGroups=[];
    flatHandles={};modelHandles={};
    const anchor=a[selected];
    for(const side of ['incoming','outgoing']){
      if(!anchor?.[side])continue;
      const p=anchor.point.map((v,i)=>v+anchor[side][i]),uv=local(p);
      if(distance(uv,uvPoints[selected])>6)flatHandles[side]=uv;
      const at=model&&pixels[selected]&&visible(hitsAt(p));
      if(at&&distance(at,pixels[selected])>6)modelHandles[side]=at;
    }
    let parts=copies(curve,ink.mirror,source?.layer),problem='';
    const fills=[];
    if(across&&n>=2){
      try{
        const result=route(curve,weight(),!!ink.fill);parts=result.paths;
        for(const region of result.regions){
          let fillPath=' M'+local(region.anchors[0].point).join(' ');
          region.anchors.forEach((h,i)=>{
            const b=region.anchors[(i+1)%region.anchors.length];
            const control=(v,key)=>local(v.point.map((x,j)=>x+(v[key]?.[j]||0))).join(' ');
            fillPath+=' C'+control(h,'outgoing')+' '+control(b,'incoming')+' '+local(b.point).join(' ');
          });
          fills.push(fillPath+' Z');
        }
      }
      catch(error){problem=error.message;parts=[];}
    }
    for(const part of parts){
      const nodes=part.anchors,fs=[],ms=[],offset=d.length;
      let lastUV;
      if(styled){flatGroups.push(fs);modelGroups.push(ms);}
      if(nodes.length)d+=' M'+local(nodes[0].point).join(' ');
      previous=null;
      const count=nodes.length-1+Number(part.closed),steps=Math.max(1,Math.min(12,Math.floor(sampleLimit/Math.max(n+parts.length-2,1))));
      for(let i=0;i<count;i++){
        const start=nodes[i],end=nodes[(i+1)%nodes.length];
        const ctrl=(h,k)=>local(h.point.map((x,j)=>x+(h[k]?.[j]||0))).join(' ');
        d+=' C'+ctrl(start,'outgoing')+' '+ctrl(end,'incoming')+' '+local(end.point).join(' ');
        if(!model&&!styled)continue;
        for(let j=i?1:0;j<=steps;j++){
          const uv=cubic(start,end,j/steps);
          const hits=!model?[]:part===curve&&j===0?mapped[i]:part===curve&&j===steps?mapped[(i+1)%n]:hitsAt(uv);
          const point=visible(hits);
          if(styled&&lastUV){
            const length=distance(lastUV,uv);
            fs.push({from:local(lastUV),to:local(uv),length});
            ms.push({from:previous&&point&&distance(point,previous)<model.host.clientWidth*.28?previous:null,to:point,length});
          }
          lastUV=uv;
          if(!model)continue;
          if(!hits.length)gap=true;
          if(hits.length>1)multi=true;
          if(point)line+=(previous&&distance(point,previous)<model.host.clientWidth*.28?' L':' M')+point.join(' ');
          previous=point;
        }
      }
      if(part.closed){d+=' Z';if(!across)fills.push(d.slice(offset));}
    }
    if(model){
      const elapsed=performance.now()-started;
      if(elapsed>24)sampleLimit=Math.max(12,Math.floor(sampleLimit/2));
      else if(elapsed<9)sampleLimit=Math.min(72,sampleLimit+6);
    }
    seam.hidden=!model;seam.disabled=writing||!!source?.path||(!across&&!!(ink.mirror||ink.strokeEnd||ink.endWidth!=null||ink.fillEnd));seam.setAttribute('aria-pressed',String(across));
    split.textContent=across?'加点':'加中点';
    split.title=across?'沿所选曲线增加节点，避开接缝并保留轮廓':'加中点';
    draw(flat,d,uvPoints,selected,ink,r.width/4096,flatHandles,flatGroups,fills);
    if(scene)draw(scene,line,pixels,selected,ink,3/weight(),modelHandles,modelGroups,null);
    smooth.disabled=corner.disabled=split.disabled=selected==null||n<2||writing;
    remove.disabled=selected==null||writing;close.disabled=n<3||writing;
    close.textContent=curve.closed?'断开':'闭合';fill.disabled=!curve.closed||writing;
    apply.disabled=n<2||writing||!!problem;apply.textContent=source?'更新路径':'生成路径';
    exit.disabled=width.disabled=color.disabled=writing;
    notice.textContent=warn||problem||(writing?'正在保存…':across&&n>=2?n+' 个节点 · '+parts.length+' 段描边 · Enter 确认':gap?'经过 UV 空隙，可开启跨缝描边':multi?'多处映射，检查共用区域':n?n+' 个节点 · 拖动改位置 · Shift 单调方向柄 · Enter 确认':model?'在模型或 UV 上单击加点':'在 UV 上单击加点');
    notice.toggleAttribute('data-warn',!!warn||!!problem||gap||multi);
  }
  const snapshot=()=>structuredClone({curve,selected});
  function save(state=snapshot()){
    if(history.length===80)history.shift();
    history.push(state);future=[];warn='';
  }
  function travel(redo){
    const from=redo?future:history;
    if(!from.length)return;
    (redo?history:future).push(snapshot());
    ({curve,selected}=from.pop());warn='';refresh();
  }
  function modify(action){
    try{
      const next=across&&action!=='corner'?editSeamAnchor(curve,selected,action,route(curve,weight()).segments):
        editAnchor(curve,selected,action);
      save();curve=next.geometry;selected=next.selected;refresh();
    }catch(error){warn=error.message;refresh();}
  }
  function drop(){
    if(selected==null)return;
    save();curve.anchors.splice(selected,1);
    const n=curve.anchors.length;
    selected=n?Math.min(n-1,selected):null;
    if(n<3)curve.closed=false;
    refresh();
  }
  function stop(e){e.preventDefault();e.stopImmediatePropagation();}
  function point(e,onModel){
    if(onModel){
      const hit=model.viewport.pickTargetUV(e.clientX,e.clientY);
      return hit&&[hit.u,hit.v];
    }
    const r=canvas.getBoundingClientRect();
    return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];
  }
  const pathMenu=createContextActions('表面路径操作',report);
  signal.addEventListener('abort',()=>pathMenu.dispose(),{once:true});
  function toSelection(intent){
    const nodes=curve.anchors;
    if(writing||drag||nodes.length<3)return;
    if(across){report('跨缝路径包含多个 UV 区域，请先切换到单面路径');return;}
    const polygon=[];
    for(let i=0;i<nodes.length;i++){
      const a=nodes[i],b=nodes[(i+1)%nodes.length];
      const steps=a.outgoing||b.incoming?Math.min(16,Math.floor(1024/nodes.length)):1;
      for(let j=0;j<steps;j++)polygon.push(cubic(a,b,j/steps).map(v=>Math.min(1,Math.max(0,v))));
    }
    const rect=uvBounds(polygon);
    if(rect[0]>=rect[2]||rect[1]>=rect[3])return report('请绘制有面积的轮廓');
    if(selectRegion({rect,polygon})){
      leave();stage.focus({preventScroll:true});
      if(typeof intent==='string')bridge.regionAI({rect,polygon},intent);
    }
    else report('当前无法建立选区，请先结束编辑');
  }
  function contextPath(e){
    if(!owner||writing||drag||(!stage.contains(e.target)&&!model?.host.contains(e.target)))return;
    stop(e);
    pathMenu.open(e,'表面路径',[
      {label:'建立选区',shortcut:'Ctrl+Enter',enabled:curve.anchors.length>=3&&!across,run:toSelection},
      ...[['analyze','AI 分析选区'],['complete','AI 补全设计'],['optimize','AI 优化主体']].map(([id,label])=>({
        label,enabled:curve.anchors.length>=3&&!across,run:()=>toSelection(id)
      })),
      {label:curve.closed?'断开路径':'闭合路径',enabled:curve.anchors.length>=3,run:()=>close.click()}
    ]);
  }
  function down(e){
    if(e.button!==0||handHeld()||e.altKey)return;
    const onModel=!!model&&model.host.contains(e.target)&&e.target.tagName==='CANVAS';
    if(!onModel&&e.target!==stage&&e.target!==canvas)return;
    stop(e);stage.focus({preventScroll:true});
    if(writing||drag)return;
    const parent=onModel?model.host:stage,r=parent.getBoundingClientRect();
    const target=[e.clientX-r.left,e.clientY-r.top];
    const handle=Object.keys(onModel?modelHandles:flatHandles).find(k=>distance(target,(onModel?modelHandles:flatHandles)[k])<8);
    const index=handle?selected:(onModel?pixels:uvPoints).findIndex(p=>p&&distance(target,p)<9);
    if(index===0&&!handle&&!curve.closed&&curve.anchors.length>=3){
      save();curve.closed=true;selected=0;refresh();return;
    }
    const p=point(e,onModel);
    warn='';
    if(index<0){
      if(!inside(p))warn=onModel?'请在当前贴图组的表面落点':'请在 UV 画布内落点';
      else if(curve.closed)warn='请先断开路径，或选择节点加中点';
      else if(curve.anchors.length>=256)warn='最多 256 个节点';
      if(warn){refresh();return;}
    }
    const before=snapshot();
    if(index<0){selected=curve.anchors.length;curve.anchors.push({point:p});}
    else selected=index;
    drag={handle,before,parent,id:e.pointerId,onModel,added:index<0,x:e.clientX,y:e.clientY,moved:false};
    parent.setPointerCapture(e.pointerId);refresh();
  }
  function move(e){
    if(!drag||drag.id!==e.pointerId)return;
    stop(e);
    if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<3)return;
    const p=point(e,drag.onModel);
    if(!inside(p))return;
    drag.moved=true;
    const node=curve.anchors[selected];
    if(drag.handle){
      node[drag.handle]=p.map((x,i)=>x-node.point[i]);
      const other=drag.handle==='incoming'?'outgoing':'incoming';
      if(!e.shiftKey&&node[other]){
        const ratio=Math.hypot(...node[other])/(Math.hypot(...node[drag.handle])||1);
        node[other]=node[drag.handle].map(v=>-v*ratio);
      }
    }else if(drag.added){
      node.outgoing=p.map((x,i)=>x-node.point[i]);
      node.incoming=node.outgoing.map(v=>-v);
    }else node.point=p;
    refresh();
  }
  function end(e){
    if(!drag||e.pointerId!==drag.id)return;
    stop(e);
    const {before,parent,id,added,moved}=drag;drag=null;
    if(e.type!=='pointerup')({curve,selected}=before);
    else if(added||moved)save(before);
    if(parent.hasPointerCapture(id))parent.releasePointerCapture(id);
    refresh();
  }
  function key(e){
    if(e.isComposing||e.target.closest('input,textarea,select,[contenteditable]'))return;
    if(!stage.contains(e.target)&&!tools.contains(e.target)&&!model?.host.contains(e.target))return;
    const k=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
    if(!['delete','backspace','enter','escape'].includes(k)&&!(mod&&['z','y'].includes(k)))return;
    stop(e);
    if(writing||drag||e.repeat)return;
    if(k==='escape')cancel();
    else if(k==='enter'&&mod)toSelection();
    else if(k==='enter')void commit();
    else if(k==='z'||k==='y')travel(k==='y'||e.shiftKey);
    else drop();
  }
  function sync(){
    const valid=canStart();
    if(owner&&(!valid||project.document?.id!==owner.id)&&!writing)leave();
    const selectedPath=!owner&&valid&&pathSource(project.document,project.layerId);
    edit.hidden=!selectedPath||!!selectedPath.path&&!getModel();
    refine.hidden=!!owner||!valid||!pathSource(project.document,project.layerId,true);
    toggle.disabled=!valid||writing;
    toggle.setAttribute('aria-pressed',String(!!owner));
    if(owner)hand.setAttribute('aria-pressed','false');
  }
  async function start(editing){
    if(owner||!canStart())return;
    try{
      if(!await bridge.pairedBrush('view')||signal.aborted||!canStart())return;
      source=editing?pathSource(project.document,project.layerId):null;
      if(editing&&!source)throw Error('请选择可编辑的 UV 路径');
      model=getModel();across=!!source?.path;
      if(across){
        if(!model)throw Error('请打开双视图再调整跨缝节点');
        assertSeamSource(source,route);
      }
      curve=across?structuredClone(source.path):source?readPath(source.layer):{anchors:[],closed:false};
      owner=project.origin();selected=source?0:null;
      warn='';history=[];future=[];uvPoints=[];pixels=[];
      color.value=source?.layer.shape.stroke||bridge.foreground();
      if(source)width.value=source.layer.shape.strokeWidth;
      const currentFill=source?.fill||source?.layer.shape.fill;
      fill.checked=!!currentFill;
      effects.reset({stroke:color.value,...source?.layer.shape,fill:currentFill});
      session=new AbortController();
      const options={signal:session.signal,capture:true};
      if(model){
        scene=overlay(model.host);
        model.host.addEventListener('viewport-camera',refresh,options);
        model.host.dataset.surfacePen='';
      }
      stage.dataset.surfacePen='';
      for(const [type,handler] of Object.entries({contextmenu:contextPath,pointerdown:down,pointermove:move,pointerup:end,pointercancel:end,lostpointercapture:end,keydown:key}))
        window.addEventListener(type,handler,options);
      tools.hidden=false;stage.focus({preventScroll:true});sync();refresh();
    }catch(error){leave();report(error);}
  }
  function leave(){
    pathMenu.close();session?.abort();cancelAnimationFrame(raf);scene?.remove();flat.replaceChildren();
    if(model)delete model.host.dataset.surfacePen;
    delete stage.dataset.surfacePen;
    model=scene=source=drag=owner=session=null;
    tools.hidden=true;toggle.setAttribute('aria-pressed','false');hand.setAttribute('aria-pressed','true');
  }
  function cancel(){if(!writing){leave();sync();}}
  async function commit(){
    if(writing||drag||!owner||curve.anchors.length<2)return;
    try{
      const doc=project.document;
      if(!canStart()||doc?.id!==owner.id||owner.revision!==doc.revision)throw Error('工程已变化，请取消后重新开始');
      if(source&&(!pathSource(doc,source.materialId)||source.materialId!==project.layerId))
        throw Error('请选回原路径材质层后再更新');
      const name='UV 路径 '+(Object.keys(doc.paint.imageDocuments??{}).length+1);
      const ink=getInk();
      const result=across&&route(curve,weight(),!!ink.fill);
      const ops=across?seamOps(curve,result.paths,ink,name,source,result.regions):surfacePathOps(curve,ink,name,source);
      const id=source?.materialId||ops.find(op=>op.action==='bind').newLayerId;
      writing=true;refresh();
      const saved=await project.commands(ops,owner);
      if(!signal.aborted&&saved.id===project.document?.id){
        leave();project.selectLayer(id);stage.focus({preventScroll:true});
      }
    }catch(error){warn=error.message;report(error);}
    finally{writing=false;if(!signal.aborted){sync();refresh();}}
  }
  signal.addEventListener('abort',leave,{once:true});
  return {toggle,edit,refine,sync,cancel,refresh,editSelected(){
    sync();if(owner||edit.hidden||edit.disabled)return false;
    void start(true);return true;
  },active:()=>!!owner,busy:()=>writing||!!drag,
    hasDraft:()=>!!owner&&curve.anchors.length>0};
}
