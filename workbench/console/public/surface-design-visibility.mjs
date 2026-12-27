// SPDX-License-Identifier: GPL-3.0-only
const el=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const action=(name,fn)=>Object.assign(el('button',name),{type:'button',onclick:fn});
const viewNames={front:'正视',rear:'后视',left:'左视',right:'右视',top:'顶视',bottom:'底视',oblique:'斜视',current:'当前冻结视口'};
const states=[
  ['#242633','空白：没有本稿接收面'],['#56bda6','可见（几何采样）'],['#9a5d85','被表面遮挡'],
  ['#ec9254','被无有效原 UV 的表面遮挡'],['#556483','视口外或近似侧边'],
  ['#9ba6b1','未知或过细，不能判定'],['#bdc461','原面无有效 UV，不能接收'],['#f07474','稿面覆盖重叠'],
];
const uses={portrait:'人物位置',wordmark:'字标位置',stripe:'横向图带'};
function triangle(p,a,b,c){
  const edge=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
  const d=edge(a,b,c);
  return Math.abs(d)>1e-12&&[edge(a,b,p),edge(b,c,p),edge(c,a,p)].every(x=>x/d>=-1e-7);
}
function fromDraft(d,p){
  if(!d)return null;
  let found=null;
  for(const f of d.faces)for(const piece of f.coverage){
    const poly=piece.map(w=>[0,1].map(axis=>w.reduce((sum,v,i)=>sum+v*f.designUv[i][axis],0)));
    if(!triangle(p,...poly))continue;
    if(found&&found.join(':')!==f.id.join(':'))return null;
    found=f.id;
  }
  return found;
}
export function mountChartVisibility({panel,bar,project,current,visible,signal,pose,locate}){
  let stored=null,inFlight=null,identity=null,active=false,selected=null,markedBox=null;
  let protectedRects=[],marking=false,drag=null;
  const toggle=action('检查可见性',()=>active?clear():show());
  const wrap=el('section');wrap.setAttribute('aria-label','可见性与构图范围');wrap.hidden=true;
  const angle=el('select');angle.setAttribute('aria-label','可见性观察角度');angle.dataset.noCustomSelect='';
  for(const [key,name] of Object.entries(viewNames))
    if(key!=='current'||typeof pose==='function')angle.append(Object.assign(el('option',name),{value:key}));
  angle.value='oblique';
  const refresh=action('计算当前角度',()=>void load());
  const keep=action('框选构图保留区',()=>{
    if(!stored||protectedRects.length>=32)return;
    marking=!marking;keep.setAttribute('aria-pressed',String(marking));
    details.value=marking?'在网格上拖出不建议放置新主体的区域；仅约束此检查。':'已退出框选。';
  });
  const undo=action('撤除最后保留区',()=>{
    if(!protectedRects.length)return;
    protectedRects.pop();void load();
  });
  const status=el('output');status.setAttribute('role','status');
  const legend=el('p',states.map(x=>x[1]).join(' · '));
  const list=el('ul'),choices=el('div'),details=el('output');details.setAttribute('aria-live','polite');
  const canvas=el('canvas');canvas.setAttribute('aria-label','可见性和构图区域网格');
  Object.assign(canvas.style,{display:'block',maxWidth:'100%',height:'auto',marginBlock:'8px',imageRendering:'pixelated'});
  wrap.append(angle,refresh,keep,undo,status,canvas,choices,details,legend,list);bar.append(toggle);panel.append(wrap);
  function clear(){
    inFlight?.abort();inFlight=null;stored=null;identity=null;active=false;selected=null;markedBox=null;
    protectedRects=[];marking=false;drag=null;keep.setAttribute('aria-pressed','false');
    wrap.hidden=true;status.value='';toggle.setAttribute('aria-pressed','false');list.replaceChildren();choices.replaceChildren();
  }
  function show(){
    if(!current()||!visible())return;
    active=true;wrap.hidden=false;toggle.setAttribute('aria-pressed','true');void load();
  }
  function draw(){
    if(!stored||!current())return;
    const {grid:g}=stored,d=current(),scale=Math.min(480/d.width,280/d.height);
    canvas.width=Math.max(1,Math.round(d.width*scale));canvas.height=Math.max(1,Math.round(d.height*scale));
    const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
    for(let y=0;y<g.height;y++)for(let x=0;x<g.width;x++){
      c.fillStyle=states[g.states[y*g.width+x]]?.[0]??states[5][0];
      c.fillRect(x*w/g.width,y*h/g.height,w/g.width+0.5,h/g.height+0.5);
    }
    const outlineRect=(q,color)=>{
      const [l,t,r,b]=q;c.save();c.strokeStyle=color;c.lineWidth=2;c.setLineDash([5,3]);
      c.strokeRect(l*w,t*h,(r-l)*w,(b-t)*h);c.restore();
    };
    for(const rect of protectedRects)outlineRect(rect,'#f9abef');
    if(drag)outlineRect(box(drag.start,drag.end),'#fff5cd');
    if(selected){
      c.strokeStyle='#fff5cd';c.lineWidth=2;c.strokeRect(selected[0]*w/g.width,selected[1]*h/g.height,w/g.width,h/g.height);
    }
    if(markedBox){
      const [l,t,r,b]=markedBox.rect;c.strokeStyle='#ffffff';c.lineWidth=2;c.setLineDash([5,3]);
      c.strokeRect(l*w,t*h,(r-l)*w,(b-t)*h);
    }
  }
  async function load(){
    const d=current(),o=project.origin(),view=angle.value;
    if(!d||!o||!visible()||!active)return;
    inFlight?.abort();stored=null;selected=null;markedBox=null;canvas.hidden=true;details.value='';
    const run=inFlight=new AbortController();
    identity=[o.id,o.revision,d.id,d.version].join(':');
    const live=()=>run===inFlight&&!run.signal.aborted&&visible()&&active&&
      [project.origin()?.id,project.origin()?.revision,current()?.id,current()?.version].join(':')===identity&&angle.value===view;
    status.value='正在采样登记模型的视图深度…';refresh.disabled=keep.disabled=undo.disabled=true;list.replaceChildren();choices.replaceChildren();
    try{
      const options=view==='current'?pose?.(d):undefined;
      if(view==='current'&&!options)throw Error('请先显示已登记的实时三维视口');
      const response=await fetch('/api/projects/'+encodeURIComponent(o.id)+'/surface-design/visibility',{
        method:'POST',headers:{'Content-Type':'application/json'},signal:run.signal,
        body:JSON.stringify({revision:o.revision,draftId:d.id,view,protectedRects,...(options?{options}:{})}),
      });
      const data=await response.json();
      if(!response.ok||data.error)throw Error(data.error??'可见性计算失败');
      if(!live()||data.revision!==o.revision||data.draftId!==d.id||data.draftVersion!==d.version||data.view!==view)return;
      stored=data;canvas.hidden=false;draw();
      status.value=(view==='current'?'冻结时刻，不随拖动改变':'原模型登记姿态')+
        ' · '+data.coarseDepthResolution+'×'+data.coarseDepthResolution+' 深度采样 · 仅构图参考，不能确认原纹理可写'+
        (data.grid.depthClipComplete?'':' · 部分几何被裁切或超预算，本角度不建议安全框');
      list.replaceChildren(...data.viewScores.map(v=>el('li',viewNames[v.view]+'：可见 '+v.visibleCells+
        '，遮挡 '+v.occludedCells+'（无 UV 遮挡体 '+v.occludedByNoUvCells+'），未知 '+v.unknownCells+
        '，未接收 '+v.noReceiverCells+'；均为设计稿采样格，不是像素数')));
      choices.replaceChildren(...data.grid.suggestions.map(h=>action(uses[h.kind]+' · '+h.designPixels.join('×'),()=>{
        if(!stored)return;
        selected=null;markedBox=h;draw();
        details.value='几何候选：避开已知接缝、遮挡、剧烈形变、锁定输出和完全复用信号。未验证游戏 Alpha、局部复用或实际写入冲突。';
      })));
      if(!data.grid.suggestions.length)choices.append(el('span','当前视角没有通过几何门槛的建议框。'));
    }catch(error){if(live())status.value=error.message;}
    finally{if(run===inFlight){inFlight=null;refresh.disabled=false;keep.disabled=!stored||protectedRects.length>=32;undo.disabled=!protectedRects.length;}}
  }
  angle.onchange=()=>{if(active)void load();};
  const point=event=>{
    const b=canvas.getBoundingClientRect();
    return [(event.clientX-b.left)/b.width,(event.clientY-b.top)/b.height].map(v=>Math.max(0,Math.min(1,v)));
  };
  const box=(a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])];
  canvas.addEventListener('pointerdown',event=>{
    if(!stored||!marking||event.button!==0)return;
    event.preventDefault();const p=point(event);
    drag={pointer:event.pointerId,start:p,end:p};canvas.setPointerCapture(event.pointerId);
  },{signal});
  canvas.addEventListener('pointermove',event=>{
    if(!drag||event.pointerId!==drag.pointer)return;
    drag.end=point(event);draw();
  },{signal});
  canvas.addEventListener('pointercancel',()=>{drag=null;draw();},{signal});
  canvas.addEventListener('pointerup',event=>{
    if(!drag||event.pointerId!==drag.pointer)return;
    const q=box(drag.start,point(event));drag=null;
    if(q[2]-q[0]<1/48||q[3]-q[1]<1/48){details.value='至少框选一格宽高。';draw();return;}
    protectedRects.push(q);marking=false;keep.setAttribute('aria-pressed','false');void load();
  },{signal});
  canvas.addEventListener('click',event=>{
    if(!stored||marking)return;
    const b=canvas.getBoundingClientRect(),g=stored.grid;
    if(!b.width||!b.height)return;
    const [x,y]=[Math.floor((event.clientX-b.left)/b.width*g.width),Math.floor((event.clientY-b.top)/b.height*g.height)];
    if(x<0||y<0||x>=g.width||y>=g.height)return;
    selected=[x,y];markedBox=null;draw();
    const p=[(x+0.5)/g.width,(y+0.5)/g.height],kind=g.states[y*g.width+x];
    const id=kind&&kind!==7?fromDraft(current(),p):null;
    details.value=states[kind][1]+(id?' · 原面 '+id.join('/'):'');
    try{if(id&&typeof locate==='function')locate(id);}catch(error){details.value+=' · '+error.message;}
  },{signal});
  function reconcile(d,revision){
    toggle.disabled=!d;if(!active)return;
    if(!d||[project.origin()?.id,revision,d.id,d.version].join(':')!==identity)clear();
  }
  signal.addEventListener('abort',clear,{once:true});
  return {clear,reconcile};
}
