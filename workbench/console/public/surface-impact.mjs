// SPDX-License-Identifier: GPL-3.0-only
import {triangle} from './surface-texels.mjs';
const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
export const tr=(zh,en,ja)=>({en,ja})[document.documentElement.lang.split('-')[0]]||zh;
export const impactTitle=()=>tr('检查写入范围','Check coverage','書き込み範囲');
const reasonText={
  layer_locked:['图层已锁定','Locked layer','ロック中のレイヤー'],missing_binding:['缺少绑定','Missing binding','未登録'],
  shared:['共享','Shared','共有'],protected_rect:['保护条','Protected area','保護領域'],
  protected_face:['保护面','Protected face','保護面'],outside_selection:['选区外','Outside selection','選択範囲外'],
  missing_sampler:['采样未登记','Unverified sampler','未登録のサンプラー'],
  no_receiver:['无接收面','No receiver','受信面なし'],unregisteredUvTile:['跨瓦片','Unregistered tile','タイル未登録'],
  unknown_coverage:['未知蒙版','Unknown mask','不明なマスク'],degenerate_uv:['UV 退化','Degenerate UV','縮退 UV']
};
export async function postImpact(id,q,signal){
  const response=await fetch('/api/projects/'+encodeURIComponent(id)+'/surface-design/impact',{
    method:'POST',signal,headers:{'Content-Type':'application/json','X-Chromove-Workspace':'impact'},body:JSON.stringify(q)});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||data.code||response.status);
  return data;
}
function field(label,child){
  const line=node('label',label+' ');
  line.style.cssText='display:flex;align-items:center;gap:8px;justify-content:space-between';
  line.append(child);
  return line;
}
function draw(group,focus,toggle){
  const section=node('section'),title=node('strong',group.slot+'  ·  UV '+group.channel+'  ·  '+group.side+' px');
  const canvas=node('canvas'),ctx=canvas.getContext('2d');
  canvas.width=660;canvas.height=340;canvas.style.cssText='width:100%;background:#16191d;cursor:crosshair;margin:8px 0';
  const list=node('div'),tip=node('div');
  const points=group.receivers.flatMap(f=>f.uv);
  let x=group.side,y=x,r=0,b=0;
  for(const [u,v] of points){x=Math.min(x,u);y=Math.min(y,v);r=Math.max(r,u);b=Math.max(b,v)}
  for(const kind of ['writable','excluded','unknown'])for(const [u,v,w,h] of group.masks[kind]){
    x=Math.min(x,u);y=Math.min(y,v);r=Math.max(r,u+w);b=Math.max(b,v+h);
  }
  const k=Math.min(630/(r-x),310/(b-y)),dx=330-(x+r)*k/2,dy=170-(y+b)*k/2;
  function polygon(face){
    const path=new Path2D();
    face.uv.forEach(([u,v],i)=>path[i?'lineTo':'moveTo'](u*k+dx,v*k+dy));
    path.closePath();return path;
  }
  const buttons=new Map();
  function paint(current=[]){
    ctx.clearRect(0,0,660,340);
    for(const [kind,color] of Object.entries({selected:'#354960',writable:'#167661',shared:'#daa74780',excluded:'#bd535d',unknown:'#777984'})){
      ctx.fillStyle=color;
      for(const [u,v,w,h] of group.masks[kind])ctx.fillRect(dx+u*k,dy+v*k,w*k,h*k);
    }
    for(const f of group.receivers){
      const on=current.includes(f);
      ctx.strokeStyle=on?'#ffda72':f.selected?'#95cfff':'#ddd';ctx.lineWidth=on?4:1.5;
      ctx.stroke(polygon(f));buttons.get(f).style.color=on?'#ffda72':'';
    }
    focus(current);
  }
  for(const f of group.receivers){
    const button=node('button',f.id.join(':')+(f.mirrored?' ↔ '+tr('镜像','Mirror','反転'):'')+(f.protected?' 🔒':''));
    button.onclick=()=>paint([f]);buttons.set(f,button);
    const lock=node('button',f.protected?'−':'+');
    lock.title=tr('切换接收面保护','Toggle receiver protection','受信面の保護を切り替え');
    lock.setAttribute('aria-label',lock.title+' '+f.id.join(':'));lock.setAttribute('aria-pressed',String(f.protected));
    lock.onclick=()=>toggle(f);
    const pair=node('span');pair.style.cssText='display:inline-flex;margin:3px 4px 0 0';pair.append(button,lock);list.append(pair);
  }
  canvas.onclick=event=>{
    const a=canvas.getBoundingClientRect(),px=(event.clientX-a.left)*660/a.width,py=(event.clientY-a.top)*340/a.height;
    const u=Math.floor((px-dx)/k),v=Math.floor((py-dy)/k);
    const owners=group.receivers.filter(f=>triangle(f.uv)?.span(v,u,u+1));
    tip.textContent=u+', '+v+' px  ·  '+owners.map(f=>f.id.join(':')).join(' / ');paint(owners);
  };
  section.append(title,canvas);
  for(const [name,count,color] of [[tr('覆盖','Covered','合計'),group.covered,'#ddd'],[tr('可写','Writable','書込可'),group.writable,'#70e6bb'],
    [tr('排除','Excluded','除外'),group.excluded,'#ff929c'],[tr('未知','Unknown','不明'),group.unknown,'#b6b8ca']]){
    const label=node('span',name+' '+count.toLocaleString()+'   ');label.style.color=color;section.append(label);
  }
  for(const [reason,count] of Object.entries(group.reasons)){
    const sample=group.samples[reason],locate=node('button',tr(...(reasonText[reason]??[reason,reason,reason]))+' '+count+' · '+sample.x+', '+sample.y);
    locate.onclick=()=>paint(group.receivers.filter(f=>sample.faces.some(id=>id.join(':')===f.id.join(':'))));
    section.append(node('br'),locate);
  }
  section.append(tip,list);paint();
  return section;
}
export function openImpact({project,draft,focus,signal}){
  const dialog=node('dialog'),heading=node('strong',impactTitle()),output=node('div');
  dialog.id='surface-impact';
  dialog.style.cssText='position:fixed;inset:72px 16px auto auto;margin:0;width:min(390px,85vw);max-height:80vh;overflow:auto;padding:16px;background:#24272c;color:#eceff3;border:1px solid #484c52;border-radius:10px;font:13px/1.8 system-ui;box-shadow:0 12px 42px #0007';
  const close=node('button','×');close.style.float='right';close.onclick=()=>dialog.close();
  const only=node('input');only.type='checkbox';only.checked=true;
  const input=node('input'),guard=node('input');
  for(const el of [input,guard]){el.placeholder='x, y, w, h';el.style.width='170px'}
  const color=node('input'),layer=node('select'),apply=node('button',tr('应用到可写区','Apply to writable area','書込可能な範囲に適用'));
  layer.dataset.noCustomSelect='';
  layer.append(new Option(tr('新建色块','New fill','塗りつぶしを追加'),''));
  color.type='color';color.value='#3161b1';apply.disabled=true;
  const preview=node('button',tr('重新预览','Preview','再確認'));
  dialog.append(close,heading,field(tr('仅改选区','Selection only','選択範囲のみ'),only),
    field(tr('图案 · px','Pattern · px','図形 · px'),input),field(tr('保护区 · px','Guard · px','保護 · px'),guard),
    field(tr('目标','Target','対象'),layer),field(tr('颜色','Colour','色'),color),preview,apply,output);
  layer.onchange=()=>{if(layer.value)color.value=layer.selectedOptions[0].dataset.color};
  apply.onclick=async()=>{
    if(!plan||apply.disabled)return;
    const {data,q}=plan;
    const shared=!q.onlySelection&&data.groups.some(g=>g.shared);
    if(shared&&!confirm(tr('共享面也会变化。同步写入？','Shared faces will change. Write to all?','共有面にも反映しますか？')))return;
    apply.disabled=true;
    try{
      await postImpact(data.id,{...q,action:'commit',token:data.token,requestId:crypto.randomUUID(),syncShared:shared});
      dialog.close();window.dispatchEvent(new Event('chromove-impact-saved'));
    }catch(e){invalidate();output.textContent=tr('未写入，请重新预览','No changes. Preview again','未反映。再確認してください')+' · '+e.message}
  };
  const protectedFaces=new Map();
  const toggle=face=>{
    const key=face.id.join(':');
    if(protectedFaces.has(key))protectedFaces.delete(key);else protectedFaces.set(key,face.id);
    refresh();
  };
  let request,plan;
  function invalidate(){
    request?.abort();apply.disabled=true;plan=null;output.replaceChildren();focus([]);
  }
  dialog.oninput=invalidate;
  async function refresh(){
    invalidate();
    const controller=request=new AbortController(),origin=project.origin();
    const box=el=>el.value.trim().split(/[,，\s]+/).map(Number);
    const q={action:'preview',revision:origin.revision,selection:draft(),onlySelection:only.checked,
      box:input.value.trim()?box(input):undefined,guards:guard.value.trim()?[box(guard)]:[]};
    q.color=color.value;q.protectedFaces=[...protectedFaces.values()];
    if(layer.value){
      const slot=layer.selectedOptions[0].dataset.slot;
      if(!q.box){output.textContent=tr('输入目标矩形','Enter target rectangle','移動先を入力');return}
      q.items=[{slot,box:q.box,layerId:layer.value,color:q.color}];
    }
    try{
      output.textContent='…';
      const data=await postImpact(origin.id,q,controller.signal);
      if(controller.signal.aborted||origin.revision!==project.origin()?.revision)return;
      if(!layer.value){
        layer.length=1;
        const doc=project.document;
        for(const {slot} of data.groups){
          const stack=slot===doc.source.material?doc.paint:doc.paint.textureSets?.[slot];
          for(const l of stack?.layers??[])if(l.kind==='fill'&&l.maskStrokes?.length&&l.channels?.color){
            const option=new Option(slot+' · '+l.name,l.id);
            option.dataset.color=l.values.color;option.dataset.slot=slot;layer.append(option);
          }
        }
      }
      plan={data,q};
      apply.disabled=data.groups.some(g=>g.unknown)||!data.groups.some(g=>g.writable);
      output.replaceChildren(...data.groups.map(g=>draw(g,focus,toggle)));
      if(apply.disabled)output.prepend(node('div',tr('本次未写入','Nothing written','書き込みなし')));
    }catch(e){if(!controller.signal.aborted)output.textContent=tr('无法预览','Preview failed','確認できません')+' · '+e.message}
  }
  preview.onclick=refresh;
  const off=project.subscribe(()=>{if(plan&&project.origin()?.revision!==plan.data.revision)invalidate()});
  const dismiss=()=>dialog.close();
  dialog.onclose=()=>{signal.removeEventListener('abort',dismiss);off?.();invalidate();dialog.remove()};
  signal.addEventListener('abort',dismiss,{once:true});
  document.body.append(dialog);dialog.showModal();refresh();
}
