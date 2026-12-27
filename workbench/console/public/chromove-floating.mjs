// SPDX-License-Identifier: GPL-3.0-only
import {localizePanel} from './workbench-language.mjs';
import {fit} from './chromove-task-tools.mjs';

export function floatingPanel({save,preferences:p,render}){
  const root=document.createElement('div');
  root.id='chromove-assistant';
  root.hidden=true;
  const tree=root.attachShadow({mode:'open'});localizePanel(tree);
  const css=document.createElement('link');
  css.rel='stylesheet';css.href='/chromove-assistant.css';
  tree.append(css);
  const panel=document.createElement('section');
  panel.setAttribute('aria-label','创作助手');
  panel.setAttribute('role','dialog');
  tree.append(panel);
  document.body.append(root);
  let child=null,drag=null;
  const pop=()=>root.ownerDocument!==document;
  function position(x=p.x,y=p.y){
    if(root.hidden||pop())return;
    const {width,height}=panel.getBoundingClientRect();
    const layerEdge=document.getElementById('layers')?.getBoundingClientRect().left;
    const right=layerEdge>width+240?layerEdge-16:innerWidth-32;
    const [left,top]=fit(x??(right-width),y??60,width,height,innerWidth,innerHeight);
    root.style.left=left+'px';root.style.top=top+'px';
  }
  function shape(size){
    p.size=size;
    root.dataset.size=size;
    const dim=p.dimensions?.[size];
    root.style.setProperty('--panel-width',(dim?.w|| (size==='wide'?718:412))+'px');
    root.style.setProperty('--panel-height',(dim?.h|| (size==='wide'?550:550))+'px');
    save();position();
  }
  function open(size,x,y){
    root.hidden=false;
    shape(size||p.size||'standard');
    if(x!=null&&!pop()){p.x=x;p.y=y;position();save();}
    if(pop())child.focus();
  }
  function attach(){
    document.body.append(root);
    delete root.dataset.detached;
    child=null;
    position();render();
  }
  function dock(){
    const win=child;
    if(win){attach();win.close();}
  }
  function close(){
    root.hidden=true;
    dock();
  }
  function detach(){
    if(child&&!child.closed){child.focus();return;}
    const win=window.open('/chromove-companion.html','_blank','popup,width=458,height=616');
    if(!win)throw Error('窗口未打开，请允许本机工作台弹出窗口');
    child=win;
    const ready=e=>{
      if(e.source!==win||e.origin!==location.origin||e.data!=='chromove-ready')return;
      window.removeEventListener('message',ready);
      if(win!==child||win.closed)return;
      const syncTitle=()=>{
        const lang=document.documentElement.lang;
        win.document.documentElement.lang=lang;
        win.document.title='Chromove · '+({en:'Assistant',ja:'アシスタント'}[lang]||'创作助手');
      };
      const locale=new MutationObserver(syncTitle);
      locale.observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
      win.addEventListener('pagehide',()=>locale.disconnect(),{once:true});syncTitle();
      win.document.body.append(root);
      root.dataset.detached='';
      win.addEventListener('pagehide',()=>{if(child===win)attach();},{once:true});
      render();
    };
    window.addEventListener('message',ready);
    setTimeout(()=>{window.removeEventListener('message',ready);if(child===win&&!pop())dock();},8000);
  }
  window.addEventListener('pagehide',dock);
  window.addEventListener('resize',()=>position());
  new ResizeObserver(()=>position()).observe(panel);
  panel.addEventListener('pointerdown',e=>{
    if(e.target.id==='resize-panel'&&!pop()&&!e.button){
      const r=panel.getBoundingClientRect();
      drag={resize:true,id:e.pointerId,x:r.left,y:r.top};
      p.x=r.left;p.y=r.top;
      panel.setPointerCapture(e.pointerId);e.preventDefault();return;
    }
    if(pop()||e.button||!e.target.closest('[data-grip]')||e.target.closest('button,select,input'))return;
    const r=root.getBoundingClientRect();
    drag={id:e.pointerId,x:e.clientX-r.left,y:e.clientY-r.top};
    panel.setPointerCapture(e.pointerId);e.preventDefault();
  });
  panel.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId)return;
    if(drag.resize){
      const w=Math.round(Math.max(330,Math.min(innerWidth-drag.x-8,e.clientX-drag.x+5)));
      const h=Math.round(Math.max(335,Math.min(innerHeight-drag.y-8,e.clientY-drag.y+5)));
      (p.dimensions??={})[p.size]={w,h};
      root.style.setProperty('--panel-width',w+'px');root.style.setProperty('--panel-height',h+'px');
      position();return;
    }
    p.x=e.clientX-drag.x;p.y=e.clientY-drag.y;
    position();
  });
  panel.addEventListener('lostpointercapture',()=>{if(drag){drag=null;save();}});
  return {root,panel,tree,open,close,dock,detach,pop,shape,position};
}
