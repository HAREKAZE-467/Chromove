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
export function stages(box,current,navigate,hasCanvas=true){
  if(!navigate)return;
  const nav=element('nav');nav.className='poster-stages';nav.setAttribute('aria-label','海报制作');
  box.querySelector('header').after(nav);
  const launch=document.getElementById('poster-workspace');
  launch.setAttribute('aria-pressed','true');
  box.addEventListener('close',()=>{if(!document.querySelector('.poster-stages')||!document.querySelector('dialog[open] .poster-stages'))launch.setAttribute('aria-pressed','false');});
  for(const [id,name] of [['render','模型渲染'],['process','智能处理'],['boards','海报排版'],['export','导出']]){
    const b=element('button',name,nav);b.type='button';b.dataset.poster=id;
    b.setAttribute('aria-pressed',String(current===id));
    b.onclick=()=>{
      if(box.querySelector('section').inert||current===id||box.querySelector('footer button:disabled'))return;
      if(!hasCanvas){
        box.querySelector('footer output').textContent='请先点击「置入并处理」或「置入画布」保存当前渲染图';
        return;
      }
      box.close();navigate(id);
    };
  }
}
