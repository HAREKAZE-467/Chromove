// SPDX-License-Identifier: GPL-3.0-only
import {element,dialog} from './chromove-instances.mjs';
import {defaults} from './chromove-model-layers.mjs';

export const renders={
  '柔光棚拍':defaults,
  '冷光轮廓':{rig:'edge',yaw:-42,pitch:12,light:125,intensity:3,transparent:false,background:'#17202b'},
  '暖色日光':{rig:'daylight',yaw:40,pitch:25,light:-65,intensity:2.6,transparent:false,background:'#eadfc9'},
  '俯视图鉴':{pitch:89,yaw:0,lens:95,distance:8,shadow:false},
  '侧面展示':{pitch:0,yaw:90,lens:85,distance:7,shadow:true},
  '低角度特写':{pitch:-8,yaw:25,lens:40,distance:2.6,rig:'edge',light:95},
  '高调白底':{transparent:false,background:'#faf9f6',intensity:3.2,yaw:55},
  '暗调展台':{transparent:false,background:'#19191b',light:-105,intensity:1.7,rig:'edge'},
  '白模检查':{finish:'clay',light:45,transparent:false,background:'#ababab'},
  '透明无影':{shadow:false,transparent:true,yaw:-30,pitch:16}
};
export const grades={
  '自然增强':[103,106,105],'柔和低饱和':[107,94,82],'高对比':[100,124,108],
  '暗调电影':[91,110,86],'鲜明插画':[102,108,125],'黑白图鉴':[105,118,0],'还原原图':[100,100,100]
};
export const designs={
  '炭黑画廊':['poster','#202226','#df925c','left'],
  '暖白画册':['poster','#eee9df','#b55735','center'],
  '深蓝陈列':['product','#12202c','#6dcfd0','left'],
  '朱红双景':['compare','#2d1518','#fb7467','center'],
  '纸本色卡':['card','#f3eee7','#b88558','left'],
  '冷灰技术图':['compare','#282d32','#92b5ce','left']
};
export function presets(parent,key,label,builtins,read,apply){
  const bar=element('div',null,parent);bar.className='poster-presets';
  const select=element('select',null,bar);select.setAttribute('aria-label',label);
  const store='chromove.poster.v1.'+key;
  let saved=[];
  try{const rows=JSON.parse(localStorage.getItem(store));if(Array.isArray(rows))saved=rows.filter(r=>typeof r?.name==='string'&&r.value).slice(0,64);}catch{}
  const save=element('button','保存预设',bar),remove=element('button','删除',bar);
  save.type=remove.type='button';remove.title='删除选中的自定义预设';
  function list(at=''){
    select.replaceChildren(new Option(label,''),...Object.keys(builtins).map(k=>new Option(k,'b'+k)),
      ...saved.map((r,i)=>new Option('我的 · '+r.name,'u'+i)));
    select.value=at;remove.disabled=!at.startsWith('u');
  }
  function write(rows,at){
    if(rows.length>64)throw Error('此阶段最多保存 64 个预设');
    localStorage.setItem(store,JSON.stringify(rows));saved=rows;list(at);
  }
  select.onchange=()=>{
    const k=select.value;
    if(k)apply(structuredClone(k[0]==='b'?builtins[k.slice(1)]:saved[Number(k.slice(1))].value));
    remove.disabled=!k.startsWith('u');
  };
  save.onclick=()=>{
    const d=dialog('保存'+label),name=element('input',null,d.body);
    name.placeholder='预设名称';name.maxLength=32;name.setAttribute('aria-label','预设名称');
    const value=read();
    const submit=d.button(d.footer,'保存',()=>{
      const n=name.value.trim();
      if(!n||saved.some(s=>s.name===n))throw Error('请输入未使用的预设名称');
      write([...saved,{name:n,value}],'u'+saved.length);d.box.close();
    },true);
    name.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)submit.click();};
    d.box.showModal();name.focus();
  };
  remove.onclick=()=>{
    const i=Number(select.value.slice(1));
    if(!select.value.startsWith('u'))return;
    const d=dialog('删除预设');element('p','删除「'+saved[i].name+'」？工程内容保持不变。',d.body);
    d.button(d.footer,'删除预设',()=>{write(saved.filter((_,j)=>j!==i),'');d.box.close();},true);
    d.box.showModal();
  };
  list();
  return bar;
}

// A real grid sibling of the retained editor, with independent focus and lifecycle.
import {createContextActions,controlAction} from './area-chrome.mjs';
export function studioPage(title,current,navigate,hasCanvas=true){
  const workspace=document.getElementById('workspace'),launch=document.getElementById('poster-workspace');
  const box=element('main');box.id='photo-workspace';box.dataset.stage=current;
  box.setAttribute('aria-label',title);box.tabIndex=-1;
  const header=element('header',null,box),nav=element('nav',null,header);
  nav.className='poster-stages';nav.setAttribute('aria-label','摄影与海报');
  const body=element('section',null,box),footer=element('footer',null,box);
  const status=element('output',null,footer);status.setAttribute('role','status');
  const lifetime=new AbortController(),{signal}=lifetime;
  let pending=false;
  function button(parent,label,fn,primary=false){
    const b=element('button',label,parent);b.type='button';if(primary)b.className='design-action';
    b.onclick=async()=>{
      if(pending)return;
      pending=true;b.disabled=true;status.textContent='';
      try{await fn();}catch(error){status.textContent=error.message;}
      finally{pending=false;b.disabled=false;}
    };
    return b;
  }
  function exit(){
    if(pending||body.inert){status.textContent='正在处理，请稍候';return false;}
    box.close();return true;
  }
  for(const [id,name] of [['model','建模布景'],['render','摄影棚'],['editor','海报编辑'],['boards','多画板'],['process','调色'],['export','导出']]){
    const b=element('button',name,nav);b.type='button';b.dataset.poster=id;
    b.setAttribute('aria-pressed',String(current===id));
    if(id==='model')b.title='进入建模模式，添加或调整场景物件后再切回摄影棚';
    if(id==='editor')b.title='使用素材编辑器分层设计海报';
    b.onclick=()=>{
      if(current===id)return;
      if(!hasCanvas&&['boards','process','export'].includes(id)){
        status.textContent='请先拍摄到画布或在素材编辑器中新建画布';return;
      }
      if(exit())navigate(id);
    };
  }
  const back=element('button','返回',header);back.type='button';back.title='返回上一个工作区 · Esc';back.onclick=exit;
  box.close=()=>{
    if(!box.open)return;
    box.open=false;lifetime.abort();box.remove();
    launch.setAttribute('aria-pressed','false');
    box.dispatchEvent(new Event('close'));
    document.getElementById('u-work')?.focus({preventScroll:true});
  };
  function mount(){
    document.getElementById(box.id)?.close();
    box.open=true;workspace.before(box);
    launch.setAttribute('aria-pressed','true');
    box.focus({preventScroll:true});
    box.addEventListener('keydown',event=>event.stopPropagation(),{signal});
    document.addEventListener('click',event=>{
      const b=event.target.closest?.('button');
      if(!b||b.id==='visual-open'||b.closest('#photo-workspace,dialog'))return;
      if(b===launch){event.stopImmediatePropagation();launch.closest('[popover]')?.hidePopover();return;}
      if(b.id==='cm-open-artwork'){
        event.stopImmediatePropagation();
        if(exit())navigate('editor');
        return;
      }
      if(b.matches('[data-area-mode],#cm-open-artwork,#studio-views button,.paint-menu-content button:not([aria-haspopup=menu]),#studio-export')&&!exit()){
        event.preventDefault();event.stopImmediatePropagation();
      }
    },{capture:true,signal});
    window.addEventListener('keydown',event=>{
      if(event.defaultPrevented||event.isComposing||document.querySelector('dialog[open],:popover-open:not(.paint-tooltip),.paint-menu[open],.custom-select-menu'))return;
      if(event.target.closest?.('input,textarea,select,[contenteditable=true]')&&event.key!=='Escape')return;
      if(event.key==='Escape'){
        if(event.target.matches?.('input,textarea,select')){event.target.blur();box.focus();}else exit();
        event.preventDefault();event.stopImmediatePropagation();return;
      }
      if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='s')return;
      if(box.contains(event.target)||event.target===document.body)event.stopImmediatePropagation();
    },{capture:true,signal});
  }
  function context(pane,items,ready=()=>true){
    const menu=createContextActions(title,error=>status.textContent=error.message);
    pane.addEventListener('contextmenu',event=>{
      if(event.defaultPrevented||event.target.closest('button,input,textarea,select,[contenteditable]'))return;
      event.preventDefault();event.stopPropagation();
      if(pending||body.inert||!ready())return;
      menu.open(event,title,[...items(),null,controlAction(back,'返回','return','Esc')]);
    },{signal});
    signal.addEventListener('abort',()=>menu.dispose(),{once:true});
  }
  return {box,body,footer,status,button,mount,context};
}
