// SPDX-License-Identifier: GPL-3.0-only
export function queryPanels(parts,seed,signal){
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./d40-board-worker.mjs',import.meta.url),{type:'module'});
    function done(err,answer){
      signal.removeEventListener('abort',cancel);worker.terminate();
      if(err)reject(err);else resolve(answer);
    }
    const cancel=()=>done(signal.reason);
    worker.onerror=event=>done(Error(event.message||'无法分析当前视口'));
    worker.onmessageerror=()=>done(Error('无法读取板件结果'));
    worker.onmessage=({data})=>done(data.error?Error(data.error):null,data.result);
    signal.addEventListener('abort',cancel,{once:true});
    try{
      const transfers=parts.flatMap(p=>p.index?[p.positions.buffer,p.index.buffer]:[p.positions.buffer]);
      worker.postMessage({parts,seed},transfers);
    }catch(e){done(e);}
  });
}
const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const titles=['单件','同面板组','完整区域','延伸区域'];
const kinds={seed:'落点',main:'主板',plate:'平板',cover:'盖板',slope:'斜面',fitting:'附件'};
const full=[[[1,0,0],[0,1,0],[0,0,1]]];
function button(text,run){
  const b=node('button',text);b.type='button';b.onclick=run;return b;
}
export function stagePanels(result,update,locate){
  let level=2;
  const chosen=new Map(),byId=new Map(),body=node('div'),menu=node('details'),summary=node('summary');
  body.className='d40-board';
  Object.assign(body.style,{flexBasis:'100%',display:'flex',gap:'5px',flexWrap:'wrap',alignItems:'center'});
  const list=node('div'),stats=node('span');
  Object.assign(list.style,{maxHeight:'min(145px,20vh)',overflowY:'auto',display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(142px,1fr))',gap:'3px',padding:'4px'});
  Object.assign(menu.style,{flexBasis:'100%',width:'min(600px,90vw)'});
  const filters=node('div'),empty=node('span','此分类暂无板件');
  filters.style.cssText='display:flex;flex-wrap:wrap;gap:4px;margin:3px 0';
  menu.append(summary,filters,list,empty);
  const fittings=result.panels.filter(p=>p.kind==='fitting');
  const fittingIds=fittings.flatMap(p=>p.ids);
  const rows=result.panels.filter(p=>p.kind!=='fitting').map((p,i)=>{
    const faces=p.ids.map(id=>({id,triangles:full}));
    const r={...p,faces,index:i};
    for(const id of p.ids)byId.set(id.join(':'),r);
    return r;
  });
  const auto=r=>r.level<=level;
  const has=r=>chosen.get(r.id)??auto(r);
  const tabs=titles.map((t,i)=>button(t,()=>{level=i;refresh();}));
  const reset=button('重置增减',()=>{chosen.clear();refresh();});
  const labels=rows.map(r=>{
    const label=node('label'),input=node('input');
    input.type='checkbox';input.onchange=()=>{toggle(r);};
    label.append(input,document.createTextNode(' '+kinds[r.kind]+' '+(r.index+1)+' · '+r.faces.length+' 面'));
    label.title='面号 '+r.id+'　夹角 '+r.angle.toFixed(1)+'°　主面投影可见约 '+Math.round(r.ratio*100)+'%';
    Object.assign(label.style,{display:'flex',gap:'4px',alignItems:'center',cursor:'pointer',fontSize:'12px'});
    label.onmouseenter=()=>locate(r.faces);
    label.onmouseleave=()=>locate(null);
    input.onfocus=()=>locate(r.faces);input.onblur=()=>locate(null);
    list.append(label);return {input,label};
  });
  list.onmouseleave=()=>locate(null);
  menu.ontoggle=()=>{if(!menu.open)locate(null);};
  body.append(...tabs,reset,stats,menu);
  function mark(b,on){
    b.setAttribute('aria-pressed',String(on));
    b.style.background=on?'#166074':'';
    b.style.color=on?'#fff':'';
  }
  let filter='全部';
  const groupNames=['全部','已选','未选','落点','主板与平板','盖板','斜面','手动调整'];
  const views=groupNames.map(name=>{
    const tab=button(name,()=>{filter=name;filterList();locate(null);});
    tab.style.cssText='font-size:12px;padding:1px 6px;min-height:23px;height:23px';
    filters.append(tab);
    return tab;
  });
  function filterList(){
    const counts=new Map(groupNames.map(name=>[name,0]));
    for(const r of rows){
      const kind=r.kind==='seed'?'落点':['fitting','slope','cover'].includes(r.kind)?kinds[r.kind]:'主板与平板';
      const tags=['全部',has(r)?'已选':'未选',kind];
      if(chosen.has(r.id))tags.push('手动调整');
      for(const name of tags)counts.set(name,counts.get(name)+1);
      const {label}=labels[r.index];
      label.hidden=!tags.includes(filter);
      label.style.display=label.hidden?'none':'flex';
    }
    views.forEach((button,i)=>{
      const name=groupNames[i];
      button.textContent=name+' '+counts.get(name);mark(button,name===filter);
    });
    empty.hidden=!!counts.get(filter);
  }
  function toggle(r){
    if(has(r)!==auto(r))chosen.delete(r.id);else chosen.set(r.id,!has(r));
    refresh();
  }
  function refresh(){
    const included=rows.filter(has);
    tabs.forEach((b,i)=>{mark(b,i===level);b.title=rows.filter(r=>r.level<=i).reduce((n,r)=>n+r.faces.length,0)+' 面（自动范围）';});
    reset.disabled=!chosen.size;
    for(const r of rows){
      const {input,label}=labels[r.index];
      input.checked=has(r);
      label.style.color=chosen.has(r.id)?'#ffd65a':'';
      label.style.opacity=has(r)?'1':'.75';
    }
    filterList();
    stats.textContent=included.length+' 块 · '+included.reduce((n,r)=>n+r.faces.length,0)+' 面';
    summary.textContent='逐块调整 · 已手动增减 '+chosen.size+' 块 · 在车上点选可增减，悬停列表可定位';
    const withBase=level>=2&&included.some(r=>r.kind==='main'||r.kind==='seed'||r.level===1);
    if(withBase&&fittings.length)stats.textContent+=' · '+fittings.length+' 个小件自动统一底色';
    update(included.flatMap(r=>r.faces),withBase?fittingIds:[]);
  }
  return {body,refresh,pick(id){
    const r=id&&byId.get(id.join(':'));
    if(!r)return false;
    toggle(r);return true;
  }};
}