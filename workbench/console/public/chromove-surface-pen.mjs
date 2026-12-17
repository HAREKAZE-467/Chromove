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
// Rust overlay consumes polygons. Keep all rings if a single path cannot
// represent the result. A compound result is available as a UV selection.
function regionFor(nodes){
  const polygon=[];
  for(let i=0;i<nodes.length;i++){
    const a=nodes[i],b=nodes[(i+1)%nodes.length];
    const steps=a.outgoing||b.incoming?Math.min(16,Math.floor(1024/nodes.length)):1;
    for(let j=0;j<steps;j++)polygon.push(cubic(a,b,j/steps).map(v=>Math.min(1,Math.max(0,v))));
  }
  const rect=uvBounds(polygon);
  return rect[0]<rect[2]&&rect[1]<rect[3]?{rect,polygon}:null;
}
export function combineSurfacePaths(first,second,op){
  if(!['add','subtract','intersect'].includes(op)||!first.closed||!second.closed||
    first.anchors.length<3||second.anchors.length<3)throw Error('需要两个闭合轮廓');
  const a=regionFor(first.anchors),b=regionFor(second.anchors);
  if(!a||!b)throw Error('请绘制有面积的轮廓');
  return outlineResult(combineUVSelections(a,b,op));
}
export function offsetSurfacePath(curve,pixels){
  if(!curve.closed||curve.anchors.length<3)throw Error('请先闭合路径');
  const input=regionFor(curve.anchors);
  if(!input)throw Error('请绘制有面积的轮廓');
  return outlineResult(offsetUVOutline(input,pixels));
}
function outlineResult(region){
  if(!region)throw Error('结果为空，已保留原路径');
  const [outer]=region.regions[0];
  if(region.regions.length!==1||region.regions[0].length!==1||outer.length>256)
    return {region};
  return {path:{closed:true,anchors:outer.map(point=>({point}))}};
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
          const g=ink.radialFill?add('radialGradient',{id}):add('linearGradient',{id,gradientTransform:'rotate('+angle+' .5 .5)'});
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
import {nearestPenSegment,uvBounds,surfacePenShape,combineUVSelections,offsetUVOutline} from './uv-selection-geometry.mjs';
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
  const inputSVG=element('input');inputSVG.type='file';inputSVG.accept='.svg,image/svg+xml';inputSVG.hidden=true;
  const importSVG=button('导入 SVG',()=>inputSVG.click(),'单条静态轮廓，沿用当前钢笔样式，按 viewBox 居中等比放置');
  inputSVG.onchange=async()=>{
    const file=inputSVG.files?.[0],current=session;
    inputSVG.value='';
    if(!file||!owner||!current)return;
    try{
      if(file.size>512*1024)throw Error('SVG 轮廓最大 512 KiB');
      const [{readSurfaceSVG},text]=await Promise.all([import('./chromove-surface-svg.mjs'),file.text()]);
      if(session!==current||!owner||drag||writing||across||source||curve.anchors.length)return;
      const next=readSurfaceSVG(text);
      save();curve=next;selected=0;shape.value='pen';refresh();
    }catch(error){if(owner&&session===current){warn=error.message;refresh();}}
  };
  let pendingRegion=null;
  const combine=element('select');
  combine.setAttribute('aria-label','路径布尔运算');
  combine.title='拖出第二个形状进行布尔运算。曲线转为折线，可撤销恢复';
  combine.add(new Option('编辑节点',''));
  for(const [op,label] of [['add','合并'],['subtract','减去'],['intersect','相交']])
    for(const [kind,title] of [['rectangle','矩形'],['ellipse','椭圆']])
      combine.add(new Option(label+title,op+'-'+kind));
  combine.onchange=()=>{pendingRegion=null;warn='';refresh();};
  const useRegion=button('转为复合选区',()=>{
    if(!pendingRegion||writing||drag)return;
    if(!selectRegion(pendingRegion)){report('当前无法建立选区');return;}
    pendingRegion=null;leave();stage.focus({preventScroll:true});
  },'结束当前路径草稿，将全部轮廓和孔洞转为 UV 选区，原工程图层保持不变');
  const shape=element('select');
  shape.setAttribute('aria-label','起始形状');
  shape.title='拖出可编辑轮廓，按 Shift 保持 UV 宽高相同';
  for(const [id,title] of [['pen','钢笔'],['rectangle','矩形'],['ellipse','椭圆']])shape.add(new Option(title,id));
  shape.onchange=()=>refresh();
  const smooth=button('平滑',()=>modify('smooth')),corner=button('尖角',()=>modify('corner'));
  const position=element('input'),positionLabel=element('label');
  position.type='number';position.min='1';position.max='99';position.step='1';position.value='50';position.required=true;
  position.setAttribute('aria-label','曲线分段位置');
  position.title='从选中节点起按曲线参数分段，范围为 1 至 99，默认 50 为中点';
  positionLabel.append('分段 ',position,'%');
  position.oninput=()=>refresh();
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
  const distanceField=element('input'),offsetLabel=element('label');
  distanceField.type='number';distanceField.min='-512';distanceField.max='512';
  distanceField.step='.25';distanceField.value='16';distanceField.required=true;
  distanceField.setAttribute('aria-label','轮廓偏移像素');
  distanceField.title='以 4096 像素画布为准，正数向外、负数向内，画布以外部分裁去';
  distanceField.oninput=()=>refresh();
  const applyOffset=button('偏移轮廓',()=>{
    if(!owner||across||drag||writing||!curve.closed)return;
    try{
      const result=offsetSurfacePath(curve,distanceField.valueAsNumber);
      pendingRegion=result.region||null;
      if(result.path){save();curve=result.path;selected=0;combine.value='';}
      else warn='偏移产生复合轮廓，原路径未改变，可转为复合选区';
    }catch(error){pendingRegion=null;warn=error.message;}
    refresh();
  },'对闭合轮廓应用圆角偏移，曲线转为折线，可撤销');
  offsetLabel.append('偏移 ',distanceField,' px');
  effects.bar.append(offsetLabel,applyOffset);
  const getInk=()=>effects.ink(color.value,weight(),curve.closed&&fill.checked,across,writing,curve.closed);
  tools.append(shape,importSVG,inputSVG,combine,useRegion,color,width,'px',seam,smooth,corner,positionLabel,split,remove,close,fillLabel,effects.toggle,apply,exit,notice,effects.bar);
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
    const ink=getInk(),styled=!!ink.strokeEnd||ink.endWidth!=null||!!ink.dash||!!ink.outlineWidth||!!ink.motif||!!ink.lineCap||!!ink.lineJoin,flatGroups=[],modelGroups=[];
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
            ms.push({from:model&&previous&&point&&distance(point,previous)<model.host.clientWidth*.28?previous:null,to:point,length});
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
    distanceField.disabled=writing||!!drag||across||!curve.closed;
    applyOffset.disabled=distanceField.disabled||!distanceField.validity.valid||distanceField.valueAsNumber===0;
    combine.hidden=across||!curve.closed||!!(drag?.shape&&!drag.operation);
    combine.disabled=writing||!!drag;
    useRegion.hidden=!pendingRegion||across;
    shape.hidden=!!source||across||n>0&&!drag?.shape;shape.disabled=writing||!!drag;
    importSVG.hidden=shape.hidden;importSVG.disabled=writing||!!drag;
    seam.hidden=!model;seam.disabled=writing||!!source?.path||(!across&&!!(ink.mirror||ink.strokeEnd||ink.endWidth!=null||ink.fillEnd||ink.dash||ink.outlineWidth||ink.motif||ink.lineCap||ink.lineJoin));seam.setAttribute('aria-pressed',String(across));
    split.textContent=across||position.valueAsNumber!==50?'加点':'加中点';
    split.title=across?'沿所选曲线增加节点，避开接缝并保留轮廓':'在指定参数位置插入节点。也可 Ctrl 单击曲线直接加点';
    draw(flat,d,uvPoints,selected,ink,r.width/4096,flatHandles,flatGroups,fills);
    if(scene)draw(scene,line,pixels,selected,ink,3/weight(),modelHandles,modelGroups,null);
    smooth.disabled=corner.disabled=position.disabled=selected==null||n<2||writing;
    split.disabled=position.disabled||!position.validity.valid;
    remove.disabled=selected==null||writing;close.disabled=n<3||writing;
    close.textContent=curve.closed?'断开':'闭合';fill.disabled=!curve.closed||writing;
    apply.disabled=n<2||writing||!!problem;apply.textContent=source?'更新路径':'生成路径';
    exit.disabled=width.disabled=color.disabled=writing;
    notice.textContent=warn||problem||(writing?'正在保存…':across&&n>=2?n+' 个节点 · '+parts.length+' 段描边 · Enter 确认':gap?'经过 UV 空隙，可开启跨缝描边':multi?'多处映射，检查共用区域':n?n+' 个节点 · Ctrl 单击曲线加点 · Shift 单调方向柄 · Enter 确认':model?'在模型或 UV 上单击加点':'在 UV 上单击加点');
    if(!shape.hidden&&shape.value!=='pen'&&!warn&&!problem)
      notice.textContent='拖动生成闭合路径 · Shift 等宽高 · 松开后可改点';
    if(!combine.hidden&&combine.value&&!warn&&!problem)
      notice.textContent='拖动第二个轮廓 · 曲线转为可编辑折线 · Ctrl+Z 恢复';
    notice.toggleAttribute('data-warn',!!warn||!!problem||gap||multi);
  }
  const snapshot=()=>structuredClone({curve,selected});
  function save(state=snapshot()){
    pendingRegion=null;
    if(history.length===80)history.shift();
    history.push(state);future=[];warn='';
  }
  function travel(redo){
    pendingRegion=null;combine.value='';
    const from=redo?future:history;
    if(!from.length)return;
    (redo?history:future).push(snapshot());
    ({curve,selected}=from.pop());warn='';refresh();
  }
  function modify(action){
    try{
      const t=position.valueAsNumber/100;
      const next=across&&action!=='corner'?editSeamAnchor(curve,selected,action,route(curve,weight()).segments,t):
        editAnchor(curve,selected,action,t);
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
    const region=regionFor(nodes);
    if(!region)return report('请绘制有面积的轮廓');
    const {rect,polygon}=region;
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
    if((e.ctrlKey||e.metaKey)&&!handle&&curve.anchors.length>=2){
      if(across){warn='跨缝路径请使用分段位置加点';refresh();return;}
      const size=canvas.getBoundingClientRect();
      const match=inside(p)&&nearestPenSegment(curve,p,onModel ? .04 : 10/Math.max(size.width,size.height,1));
      if(!match||index>=0){warn='请在两个节点之间的曲线上单击';refresh();return;}
      try{
        const next=editAnchor(curve,match.index,'split',match.t);
        if(onModel){
          const at=next.geometry.anchors[next.selected].point;
          const hits=model.viewport.traceUV(...at);
          if(!hits.some(h=>h.pixel&&distance(h.pixel,target)<=12))throw Error('请靠近可见曲线单击');
        }
        save();pendingRegion=null;combine.value='';curve=next.geometry;selected=next.selected;
      }catch(error){warn=error.message;}
      refresh();return;
    }
    pendingRegion=null;
    if(!across&&curve.closed&&combine.value){
      if(!inside(p)){warn='请在当前贴图内落点';refresh();return;}
      const [operation,kind]=combine.value.split('-');
      drag={shape:kind,operation,start:p,before:snapshot(),parent,id:e.pointerId,onModel,x:e.clientX,y:e.clientY,moved:false};
      parent.setPointerCapture(e.pointerId);refresh();return;
    }
    if(index<0){
      if(!inside(p))warn=onModel?'请在当前贴图组的表面落点':'请在 UV 画布内落点';
      else if(curve.closed)warn='请先断开路径，或选择节点加中点';
      else if(curve.anchors.length>=256)warn='最多 256 个节点';
      if(warn){refresh();return;}
    }
    const before=snapshot();
    if(!curve.anchors.length&&!source&&!across&&shape.value!=='pen'){
      drag={shape:shape.value,start:p,before,parent,id:e.pointerId,onModel,x:e.clientX,y:e.clientY,moved:false};
      parent.setPointerCapture(e.pointerId);refresh();return;
    }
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
    if(drag.shape){
      let next=inside(p)&&surfacePenShape(drag.shape,drag.start,p,e.shiftKey);
      if(drag.operation&&next){
        try{
          const result=combineSurfacePaths(drag.before.curve,next,drag.operation);
          if(result.region){
            drag.moved=false;({curve,selected}=drag.before);
            if(e.type==='pointerup')pendingRegion=result.region;
            warn='结果含多个轮廓、孔洞或超过 256 点。可转为复合选区，原路径未修改';
            refresh();return;
          }
          next=result.path;
        }catch(error){
          drag.moved=false;({curve,selected}=drag.before);
          warn=error.message;refresh();return;
        }
      }
      drag.moved=!!next;
      if(next){curve=next;selected=0;warn='';}
      else{({curve,selected}=drag.before);warn='请在同一贴图内拖出有效轮廓';}
      refresh();return;
    }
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
    if(drag.shape&&e.type==='pointerup')move(e);
    const {before,parent,id,added,moved,shape:creating}=drag;drag=null;
    if(creating&&e.type==='pointerup'){shape.value='pen';combine.value='';}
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
      pendingRegion=null;combine.value='';shape.value='pen';position.value='50';distanceField.value='16';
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
