// SPDX-License-Identifier: GPL-3.0-only
import {dialog,element} from './chromove-instances.mjs';
import {reduced,surface} from './chromove-review.mjs';
import {defaults} from './chromove-model-layers.mjs';

export const directions={
  contrast:['图形切分','用一条清楚的对角线打破平衡，前后色块形成明暗对照，边缘保持干净。'],
  rhythm:['韵律与渐变','围绕视觉中心组织有疏密变化的弧形轨迹，用渐变和重复细线建立前后层次。'],
  space:['极简留白','主色克制，强调色只在一个焦点出现，以大面积安静的负空间平衡主体。']
};
export function directionPrompt(brief,direction,paired){
  if(!brief.trim()||!Object.hasOwn(directions,direction))throw Error('请填写设计要求并选择方向');
  return [brief.trim(),directions[direction][1],
    paired?'左半幅是需要设计的画面，右半幅仅作风格参考。只返回左幅画面，保持左幅比例。':'保持参考图的画幅、构图坐标与主体辨识度。',
    '输出一张平面设计图，兼顾缩略图可读性。不得加入样机、摄影棚、边框、水印或额外文字。'].join('\n');
}
export function posterPrompt(brief){
  return ['任务是创作摄影海报的独立背景底片。附图是工作台拍摄的实物摆位参考，灰底区域表示背景。',
    '输出同画幅的完整无字背景。移除前景物品并补齐其后方，不保留主体、描边、重复影像、投影、留白框、标志和文字。工作台会另行叠加真实主体与标题。',
    '在主体周围建立层次，主体位置和标题区应留出低对比空间。',brief.trim()].join('\n');
}
export const criteria=['主体辨识','视觉层级','风格统一','信息可读性','局部可改性'];
export function ballot(kind,entries,order,selected,ratings){
  if(!['design','poster'].includes(kind)||entries.length!==2||order.length!==2||
     !order.includes(0)||!order.includes(1)||![0,1].includes(selected)||
     ratings.length!==2||ratings.some(r=>r.length!==criteria.length||r.some(n=>!Number.isInteger(n)||n<1||n>5)))
    throw Error('请为两稿逐项评分，再选择要保留的方案');
  return {kind,at:new Date().toISOString(),choice:order[selected],selected:'AB'[selected],criteria,
    options:order.map((i,k)=>({label:'AB'[k],source:entries[i].name,ratings:ratings[k],technical:entries[i].technical}))};
}
function tile(parent,image){
  const c=reduced(image,960);parent.append(c);
  const small=reduced(image,112);small.className='miniature';parent.append(small);
}
export function compareArt(doc,kind,entries){
  const d=dialog('作者评审 · 两稿盲选');
  d.box.classList.add('art-comparison');
  const order=crypto.getRandomValues(new Uint8Array(1))[0]%2?[1,0]:[0,1];
  const scores=[],choices=[];
  let answer;
  order.forEach((index,k)=>{
    const item=entries[index],card=element('div',null,d.body);
    const label=element('label',null,card),choice=element('input',null,label);
    choice.type='radio';choice.name='art-choice';label.append(' 选择 '+'AB'[k]+' 稿');choices.push(choice);
    tile(card,item.image);
    const grid=element('div',null,card);grid.className='art-scoring';
    scores.push(criteria.map(name=>{
      const field=element('label',name,grid),select=element('select',null,field);
      select.add(new Option('—',''));
      for(let i=1;i<=5;i++)select.add(new Option(i,i));
      return select;
    }));
  });
  d.status.textContent='两稿随机排序 · 同时查看大图和缩略图 · 评分 1 至 5，技术检查不参与排名';
  d.button(d.footer,'返回调整',()=>d.box.close());
  d.button(d.footer,'记录并采用',()=>{
    const result=ballot(kind,entries,order,choices.findIndex(b=>b.checked),scores.map(row=>row.map(el=>Number(el.value))));
    const key='chromove:art-reviews:'+doc.id;
    let rows=[];try{rows=JSON.parse(localStorage.getItem(key)||'[]');}catch{}
    result.revision=doc.revision;
    localStorage.setItem(key,JSON.stringify([result,...(Array.isArray(rows)?rows.slice(0,19):[])]));
    answer=result;d.box.close();
  },true);
  d.box.showModal();
  return new Promise(resolve=>d.box.addEventListener('close',()=>resolve(answer),{once:true}));
}
export function history(doc){
  const d=dialog('作者评审记录 · 本机');
  const rows=JSON.parse(localStorage.getItem('chromove:art-reviews:'+doc.id)||'[]');
  if(!rows.length)element('p','还没有评审记录。',d.body);
  for(const r of rows){
    element('strong',(r.kind==='design'?'设计':'海报')+' · r'+r.revision+' · '+new Date(r.at).toLocaleString(),d.body);
    element('p',r.criteria.join(' / '),d.body);
    for(const item of r.options)element('p',item.label+' · '+item.source+'　'+item.ratings.join(' / ')+'　'+item.technical,d.body);
    element('p','已选 '+r.selected,d.body);
  }
  d.status.textContent='按工程保留最近 20 次，评分与技术信息分开保存。';
  d.box.showModal();
}
export async function modelProof(doc,target,data){
  if(!target||doc.source.format!=='glb')throw Error('从模型贴花进入后可检查实模多视图');
  const d=dialog('实模检查 · 当前候选');
  const ctrl=new AbortController();
  d.box.classList.add('art-comparison');
  d.box.addEventListener('close',()=>ctrl.abort(),{once:true});
  d.status.textContent='正在生成候选投影，未写入工程…';d.box.showModal();
  let studio;
  try{
    const {createStudio}=await import('./chromove-studio-renderer.mjs');
    studio=await createStudio(doc,{...defaults,size:512},ctrl.signal,{id:target.id,image:target.image,data});
    for(const [name,yaw,pitch] of [['前方',0,0],['斜前方',42,24],['侧后方',125,15],['俯视',0,89]]){
      const card=element('div',null,d.body),c=surface(360);
      c.getContext('2d').drawImage(studio.draw({...defaults,yaw,pitch,distance:3.6,finish:'source',shadow:false},360),0,0);
      card.append(c);element('small',name,card);
    }
    d.status.textContent='512 px 快速贴图 · 请核对跨面图案、接缝及文字方向。';
  }catch(e){if(!ctrl.signal.aborted)d.status.textContent=e.message;}
  finally{studio?.dispose();}
}
