// SPDX-License-Identifier: GPL-3.0-only
// Material stack order is authoritative within each map. Combine the visible
// lists at shared layer IDs, keeping folders and local effects together.
export function mergeStacks(stacks,current){
  const order=[],entries=new Map();
  for(const [name,rows] of stacks){
    let cursor=0;
    for(const row of rows){
      const {id}=row.layer;
      const key=id.startsWith('surface-')?id:JSON.stringify([name,id]);
      let item=entries.get(key);
      if(!item){
        item={name,row,slots:[]};entries.set(key,item);
        order.splice(cursor++,0,item);
      }else{
        cursor=Math.max(cursor,order.indexOf(item)+1);
        if(name===current)Object.assign(item,{name,row});
      }
      item.slots.push(name);
    }
  }
  return order;
}
export function scopeTitle(slots,names){
  if(slots.length>1)return slots.length+' 图';
  const name=slots[0];
  if(!names.includes(name))return name.length===36?name.slice(0,8):name;
  return /^[\da-f-]{36}$/i.test(name)?'贴图 '+String(names.indexOf(name)+1).padStart(2,'0'):name;
}

// Ordering is presentation state only. Material identities and draw order
// inside the actual stacks remain unchanged.
export function slotLayout(project,names){
  const key='chromove.map-layout.v1.'+project;
  let pref={};
  try{pref=JSON.parse(localStorage.getItem(key))??{};}catch{}
  const known=new Set(names);
  const order=[...new Set([...(Array.isArray(pref.order)?pref.order:[]).filter(n=>known.has(n)),...names])];
  const folded=new Set(Array.isArray(pref.folded)?pref.folded:[]);
  const persist=()=>{try{localStorage.setItem(key,JSON.stringify({order,folded:[...folded]}));}catch{}};
  return {order,folded,
    toggle(name){if(!folded.delete(name))folded.add(name);persist();},
    move(name,target,after=false){
      if(name===target||!known.has(name)||!known.has(target))return;
      order.splice(order.indexOf(name),1);
      order.splice(order.indexOf(target)+Number(after),0,name);persist();
    }
  };
}

export function slotHeading({stack,layout,name,label,count,active,filtering,refresh,select}){
  const bar=document.createElement('div');
  bar.className='map-stack-heading';bar.dataset.mapGroup=name;
  bar.classList.toggle('is-active',active);
  const button=(cls,text,title)=>{
    const el=document.createElement('button');
    el.type='button';el.className=cls;el.textContent=text;el.title=title;
    el.setAttribute('aria-label',title);bar.append(el);return el;
  };
  const folded=!filtering&&layout.folded.has(name);
  const handle=button('map-grip','⠿','拖动调整贴图组顺序 · Alt + ↑ / ↓');
  const toggle=button('map-fold',folded?'▸':'▾',(folded?'展开 ':'折叠 ')+name);
  toggle.disabled=filtering;toggle.setAttribute('aria-expanded',String(!folded));
  toggle.onclick=()=>{layout.toggle(name);refresh();};
  const title=button('map-group-title',label,name+' · 点选贴图组，拖动排序');
  const badge=document.createElement('small');badge.textContent=count;bar.append(badge);
  const heads=()=>[...stack.querySelectorAll('[data-map-group]')];
  function move(target,after){
    layout.move(name,target.dataset.mapGroup,after);
    refresh();
    const next=heads().find(n=>n.dataset.mapGroup===name);
    next?.scrollIntoView({block:'nearest'});
    next?.querySelector('.map-grip').focus({preventScroll:true});
  }
  handle.onkeydown=e=>{
    if(!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return;
    e.stopPropagation();e.preventDefault();
    const list=heads(),down=e.key==='ArrowDown',target=list[list.indexOf(bar)+(down?1:-1)];
    if(target)move(target,down);
  };
  let dragged=false;
  title.onclick=e=>{if(!dragged||!e.detail)select();dragged=false;};
  handle.onpointerdown=title.onpointerdown=e=>{
    if(e.button!==0)return;
    e.preventDefault();e.stopPropagation();
    const grip=e.currentTarget,origin=e.clientY;
    dragged=false;
    let target,after=false,frame,y=origin;
    const scroller=stack.scrollHeight>stack.clientHeight?stack:stack.parentElement;
    const clear=()=>{if(target)delete target.dataset.drop;};
    function update(){
      clear();
      const list=heads().filter(h=>h!==bar);
      target=list.find(h=>{const r=h.getBoundingClientRect();return y<r.top+r.height/2;});
      after=!target;
      if(!target)target=list.at(-1);
      if(target)target.dataset.drop=after?'after':'before';
    }
    function scroll(){
      const r=scroller.getBoundingClientRect();
      const delta=y<r.top+26?-10:y>r.bottom-26?10:0;
      if(delta){scroller.scrollTop+=delta;update();}
      frame=requestAnimationFrame(scroll);
    }
    function end(event){
      cancelAnimationFrame(frame);clear();bar.classList.remove('is-dragging');
      grip.onpointerup=grip.onpointermove=grip.onpointercancel=grip.onlostpointercapture=null;
      if(grip.hasPointerCapture(e.pointerId))grip.releasePointerCapture(e.pointerId);
      if(dragged&&event.type==='pointerup'&&target)move(target,after);
    }
    grip.setPointerCapture(e.pointerId);
    grip.onpointermove=event=>{
      y=event.clientY;
      if(!dragged&&Math.abs(y-origin)<4)return;
      if(!dragged){dragged=true;bar.classList.add('is-dragging');scroll();}
      update();
    };
    grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=end;
  };
  return bar;
}
