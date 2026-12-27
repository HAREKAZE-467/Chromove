// SPDX-License-Identifier: GPL-3.0-only
// Input controls for native route charts. Surface clicks retain original
// barycentric coordinates; nothing is written to the model or color preview.
const el=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const key=id=>id.join(':');
function field(tag,label,value){
  const input=el(tag);
  input.setAttribute('aria-label',label);
  input.value=value;
  const line=el('label',label+' ');
  line.append(input);
  return {line,input};
}
function parseAxis(value){
  if(!value.trim())return undefined;
  const rows=value.trim().split(/\s*;\s*/).map(line=>line.trim().split(/[\s,]+/).map(Number));
  if(rows.length!==2||rows.some(p=>p.length!==3||!p.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e8)))
    throw Error('轴线填两组三维坐标，如 0,0,0; 0,0,1');
  return rows;
}
function inverse(p,a,b,c){
  const ux=b[0]-a[0],uy=b[1]-a[1],vx=c[0]-a[0],vy=c[1]-a[1],x=p[0]-a[0],y=p[1]-a[1];
  const d=ux*vy-uy*vx;
  if(Math.abs(d)<1e-14)return null;
  const u=(x*vy-y*vx)/d,v=(ux*y-uy*x)/d,w=1-u-v;
  return [w,u,v].every(k=>k>=-1e-8)?[w,u,v]:null;
}
const weighted=(points,weights)=>[0,1].map(axis=>weights.reduce((s,w,i)=>s+w*points[i][axis],0));
function projectedPoint(faces,p){
  const hits=[];
  for(const f of faces)for(const patch of f.coverage){
    const uv=patch.map(w=>weighted(f.designUv,w));
    const k=inverse(p,...uv);
    if(!k)continue;
    if(hits.some(hit=>key(hit.face)===key(f.id)))continue;
    const w=[0,1,2].map(i=>k.reduce((s,n,j)=>s+n*patch[j][i],0));
    hits.push({face:[...f.id],barycentric:w});
  }
  if(hits.length>1)throw Error('这里有多个投影面，请偏离共边或换一张参考排版');
  if(!hits.length)throw Error('请选择有效表面，不要点空气或挂件空洞');
  return hits[0];
}
export function routeEditor({changed,announce,requestReference}){
  const panel=el('section');
  panel.setAttribute('aria-label','路径和管体参数');
  const note=el('p','点选参考画布上的已登记面作为锚。切换回展开方式后，原模型和游戏 UV 不变。');
  const l=field('input','左带宽','0.10'),r=field('input','右带宽','0.10');
  for(const x of [l,r]){x.input.type='number';x.input.min='0.000001';x.input.step='any';}
  const virtual=field('input','允许跨空的路径段序号','');
  virtual.input.placeholder='仅指定需要虚拟对位的段，如 2,4';
  const axis=field('input','轴线（两点 XYZ）','');
  axis.input.placeholder='自动估计，或 0,0,0; 0,0,1';
  const reverse=field('input','反向展开','');reverse.input.type='checkbox';
  const metric=field('select','变形优先目标','');
  metric.input.append(Object.assign(el('option','优先保留长度'),{value:'length'}),Object.assign(el('option','优先保留角度'),{value:'angle'}));
  const faceMode=field('select','低变形选面用途','');
  faceMode.input.append(Object.assign(el('option','固定该面'),{value:'protect'}),Object.assign(el('option','局部加权优先'),{value:'weight'}));
  const weight=field('input','局部权重（1–50）','10');weight.input.type='number';weight.input.min=1;weight.input.max=50;
  const list=el('ol');list.style.maxHeight='100px';list.style.overflow='auto';
  const add=Object.assign(el('button','在参考画布点锚'),{type:'button'});
  const undo=Object.assign(el('button','撤回锚点'),{type:'button'});
  const stop=Object.assign(el('button','完成点锚'),{type:'button'});
  let automaticAxis=false,mode='orthographic',points=[],seam,reference,capture=false,busy=false,priority=[];
  function refresh(){
    panel.hidden=!['path','cylinder','wrap','lowDistortion'].includes(mode);
    l.line.hidden=r.line.hidden=virtual.line.hidden=mode!=='path';
    axis.line.hidden=reverse.line.hidden=!['wrap','cylinder'].includes(mode);
    metric.line.hidden=faceMode.line.hidden=weight.line.hidden=mode!=='lowDistortion';
    axis.input.placeholder=automaticAxis?'自动（Y 轴）':mode==='wrap'?'必填：0,0,0; 0,0,1':'自动估计，或 0,0,0; 0,0,1';
    add.textContent=mode==='path'?'在参考画布点锚':mode==='lowDistortion'?'在参考画布点优先区域':'在参考画布点零度缝';
    add.setAttribute('aria-pressed',String(capture));
    stop.hidden=!capture;
    undo.disabled=busy||(mode==='path'?!points.length:mode==='lowDistortion'?!priority.length:!seam);
    for(const input of [l.input,r.input,virtual.input,axis.input,reverse.input,metric.input,faceMode.input,weight.input,add,stop])input.disabled=busy;
    list.replaceChildren(...(mode==='path'?points:mode==='lowDistortion'?priority:seam?[seam]:[]).map((p,i)=>el('li',
      (mode==='path'?'锚 '+(i+1):mode==='lowDistortion'?(p.action==='protect'?'硬锚':'权重 '+p.weight):'零度缝')+' · 原面 '+key(p.face))));
  }
  for(const f of [l,r,virtual,axis,reverse,metric])f.input.onchange=changed;
  add.onclick=()=>{
    if(!reference){requestReference();return;}
    capture=true;changed();refresh();announce(mode==='path'?'沿图案阅读方向依次点选；点「完成点锚」后计算展开。':mode==='lowDistortion'?'选择须固定或优先保真的面，完成后计算展开。':'选取纵向边上一个角点附近，用作首尾缝；若缝穿过原面，改选真实边。');
  };
  stop.onclick=()=>{capture=false;refresh();announce('锚点已记录。可以计算展开。');};
  undo.onclick=()=>{if(mode==='path')points.pop();else if(mode==='lowDistortion')priority.pop();else seam=undefined;changed();refresh();};
  panel.append(note,l.line,r.line,virtual.line,axis.line,reverse.line,metric.line,faceMode.line,weight.line,add,undo,stop,list);
  return {
    panel,
    mode(next,auto=false){automaticAxis=auto;mode=next;capture=false;refresh();if(auto)axis.input.placeholder='自动（Y 轴）';},
    reset(){automaticAxis=false;mode='orthographic';points=[];priority=[];seam=undefined;reference=undefined;capture=false;
      axis.input.value='';virtual.input.value='';reverse.input.checked=false;refresh();},
    bind(chart){reference=chart;},
    busy(next){if(next!==busy){busy=next;refresh();}},
    release(){capture=false;refresh();},
    capturePreview(){return capture?reference:null;},
    click(p){
      if(!capture||!reference)return false;
      try{
        let a=projectedPoint(reference.faces,p);
        if(mode==='path'){
          if(points.length>=48)throw Error('最多接受 48 个路径锚点');
          points.push(a);
        }else if(mode==='lowDistortion'){
          if(priority.length>=64)throw Error('最多记录 64 个优先面');
          const n=Number(weight.input.value);
          if(!(n>=1&&n<=50))throw Error('权重应为 1–50');
          priority=priority.filter(p=>key(p.face)!==key(a.face));
          priority.push({...a,action:faceMode.input.value,weight:n});
        }else{
          // Choose a registered vertex rather than inferring a cut through a
          // triangle. Rust verifies that the snapped point is in coverage.
          const i=a.barycentric.indexOf(Math.max(...a.barycentric));
          a={...a,barycentric:[0,1,2].map(j=>j===i?1:0)};seam=a;capture=false;
        }
        changed();refresh();announce(capture?(mode==='lowDistortion'?'已记录优先区域 '+priority.length:'已记录锚点 '+points.length)+'。可继续点选或完成。':'已记录零度缝锚点。');
      }catch(e){announce(e.message);}
      return true;
    },
    overlay(ctx,data){
      if(!capture||data!==reference)return;
      const map=new Map(data.faces.map(f=>[key(f.id),f]));
      const shown=(mode==='path'?points:mode==='lowDistortion'?priority:seam?[seam]:[]).map(p=>weighted(map.get(key(p.face)).designUv,p.barycentric));
      ctx.save();ctx.strokeStyle='#f4ab36';ctx.fillStyle='#fff0c8';ctx.lineWidth=2;ctx.font='bold 12px sans-serif';
      ctx.beginPath();
      shown.forEach(([x,y],i)=>i?ctx.lineTo(x*ctx.canvas.width,y*ctx.canvas.height):ctx.moveTo(x*ctx.canvas.width,y*ctx.canvas.height));
      ctx.stroke();
      shown.forEach(([x,y],i)=>{
        x*=ctx.canvas.width;y*=ctx.canvas.height;ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();ctx.fillText(String(i+1),x+6,y-4);
      });ctx.restore();
    },
    options(automatic=false){
      if(mode==='path'){
        const leftWidth=Number(l.input.value),rightWidth=Number(r.input.value);
        if(points.length<2||!(leftWidth>0&&rightWidth>0))throw Error('先指定至少两个锚点，并输入正的左右带宽');
        const virtualSegments=virtual.input.value.trim()?virtual.input.value.trim().split(/[\s,，]+/).map(Number):[];
        if(virtualSegments.some(i=>!Number.isInteger(i)||i<1||i>=points.length)||new Set(virtualSegments).size!==virtualSegments.length)
          throw Error('虚拟连接只填实际路径段序号，如 2,4；第一对锚点之间为第 1 段');
        return {kind:mode,points:[...points],leftWidth,rightWidth,...(virtualSegments.length?{virtualSegments}:{})};
      }
      if(mode==='lowDistortion') return {kind:mode,objective:metric.input.value,
        protect:priority.filter(p=>p.action==='protect').map(p=>p.face),
        weights:priority.filter(p=>p.action==='weight').map(p=>({face:p.face,weight:p.weight}))};
      const axes=parseAxis(axis.input.value);
      if(mode==='wrap'&&!axes&&!automatic)throw Error('环绕需指定轴线的两个点');
      return {kind:mode,...(axes?{axis:axes}:{}),...(seam?{seam}:{}),reverse:reverse.input.checked};
    },
  };
}
