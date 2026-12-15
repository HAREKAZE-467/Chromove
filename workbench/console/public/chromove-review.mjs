import {projectPrompt} from './chromove-brief.mjs';
import {creativeFetch,connected,selection as activeModel} from './chromove-connections.mjs';
// SPDX-License-Identifier: GPL-3.0-only
import {element,dialog} from './chromove-instances.mjs';
import {usageLine,usageErrors} from './chromove-usage.mjs';

export const png=canvas=>canvas.toDataURL('image/png').split(',')[1];
export function surface(w,h=w){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
export function reduced(source,max){
  const f=Math.min(1,max/Math.max(source.width,source.height));
  const c=surface(Math.max(1,Math.round(source.width*f)),Math.max(1,Math.round(source.height*f)));
  c.getContext('2d').drawImage(source,0,0,c.width,c.height);return c;
}
export async function decode(data){
  const im=new Image();im.src='data:image/png;base64,'+data;await im.decode();return im;
}
export function jsonReply(text){
  try{return JSON.parse(text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));}
  catch{throw Error('模型返回的格式不完整，请重新识别或手动修改');}
}
// Reuse the workspace's one-shot review ticket and usage accounting.
export function review({doc,kind,source,canvas,prompt,title,batch}){
  const d=dialog(title+' · 发送预览'),owner=crypto.randomUUID(),controller=new AbortController();
  const form=element('div',null,d.body);form.className='review-form';
  const preview=batch?element('img'):reduced(canvas,kind==='vision'?1024:2048);
  const pictures=batch?.sheets??[png(preview)];
  const left=element('div',null,form);left.append(preview);
  let pages;
  if(batch){
    pages=element('select',null,left);pages.setAttribute('aria-label','查看本次组图');
    pictures.forEach((_,i)=>pages.add(new Option('第 '+(i+1)+' 组 · '+Math.min(16,batch.count-i*16)+' 张',i)));
    pages.onchange=()=>{preview.src='data:image/png;base64,'+pictures[+pages.value];};
    pages.onchange();
    element('p','整库 '+batch.count+' 张 · 最多发送 '+pictures.length+' 次。可逐组查看，逐组计量。停止后已发请求仍可能计费。',left);
  }
  const options=element('div',null,form);
  const pick=element('select',null,options),model=element('input',null,options);
  pick.setAttribute('aria-label','图像服务');model.placeholder='模型名称';model.setAttribute('aria-label','模型名称');
  const desc=element('textarea',null,options);desc.value=prompt;desc.setAttribute('aria-label','发送指令');
  const note=element('p','只发送左侧图片和指令。服务可能计费。',options);
  let ticket,profiles=[],answer,quote,spec;
  async function api(action,data={}){
    const r=await creativeFetch('/api/automation/images',{method:'POST',headers:{'Content-Type':'application/json','X-Chromove-Workspace':'images'},
      body:JSON.stringify({owner,action,...data}),signal:action==='cancel'?undefined:controller.signal});
    const result=await r.json();
    if(!r.ok)throw Error(usageErrors[result.code]||({project_changed:'工程已更新，请重新打开',review_expired:'预览过期，请重新核对',invalid_model:'请填写模型名称',service_unconfigured:'请在创作助手中设置图像服务',timeout:'等待返回超时，请先核对用量。未自动重发。',image_reference_only:'模型只返回了引用，未收到可编辑图片。未自动重发。'})[result.code]||'图像服务请求失败 · '+result.code);
    return result;
  }
  const changed=()=>{
    const s=profiles.find(p=>p.id===pick.value);
    model.readOnly=s?.id==='codex';model.value=s?.models?.[kind]||'';
    note.textContent=s?s.base+' · '+(batch?'编号缩略图':preview.width+' × '+preview.height)+' · 本机服务也可能转发至云端':'请先在创作助手设置图像与模型服务';
  };
  pick.onchange=changed;
  const accept=element('label',null,d.footer),check=element('input',null,accept);
  check.type='checkbox';accept.append(batch?'同意发送以上 '+pictures.length+' 组及对应用量':'同意本次发送和用量');accept.hidden=true;
  const submit=d.button(d.footer,'核对发送内容',async()=>{
    if(!ticket){
      if(!pick.value||!model.value.trim()||!desc.value.trim())throw Error('请选择服务并填写模型名称和指令');
      options.inert=true;
      try{
        spec={kind,provider:pick.value,model:model.value.trim(),prompt:batch?desc.value:await projectPrompt(doc.id,desc.value),
          project:doc.id,revision:doc.revision,studioSource:source};
        quote=await api('preview',{...spec,data:pictures[0]});
        ticket=quote.ticket;desc.value=quote.prompt;
        note.textContent=quote.base+' · '+quote.model+' · '+Math.ceil(quote.reference.bytes/1024)+' KiB · '+usageLine(quote.budget);
        accept.hidden=false;submit.textContent='确认发送';d.status.textContent='本次预览 60 秒有效';
      }finally{if(!ticket)options.inert=false;}
    }else{
      if(!check.checked)throw Error('请先确认本次发送和用量');
      accept.hidden=true;d.status.textContent='等待模型返回…';
      try{
        if(!batch){
          const start=Date.now(),clock=setInterval(()=>d.status.textContent='等待模型 · '+Math.floor((Date.now()-start)/1000)+' 秒',1000);
          try{answer=await api('send',{ticket,acceptUsage:true});}
          finally{clearInterval(clock);}
          if(controller.signal.aborted){answer=null;return;}
          answer.origin={provider:spec.provider,model:quote.model,width:preview.width,height:preview.height};
          d.box.close();return;
        }
        const close=d.box.querySelector('header button');close.textContent='停止分析';
        close.onclick=()=>{controller.abort();d.box.close();};
        let completed=0;
        try{
          for(const [i,data] of pictures.entries()){
            if(!d.box.open||controller.signal.aborted)return;
            d.status.textContent='分析中 · 第 '+(i+1)+' / '+pictures.length+' 组';
            pages.value=String(i);pages.onchange();
            if(i){
              const next=await api('preview',{...spec,data});
              ticket=next.ticket;
              if(next.model!==quote.model||next.base!==quote.base||next.prompt!==quote.prompt||
                next.budget?.reserve!==quote.budget?.reserve)throw Error('服务或用量设置已变化');
            }
            const result=await api('send',{ticket,acceptUsage:true});
            ticket=null;
            if(!d.box.open||controller.signal.aborted)return;
            batch.receive(i,result.text);completed++;
          }
          answer={completed};
        }catch(e){
          if(ticket)void api('cancel',{ticket}).catch(()=>{});
          answer={completed,error:e.message};
        }
        d.box.close();
      }
      finally{ticket=null;options.inert=false;check.checked=false;submit.textContent='重新核对';}
    }
  },true);
  d.box.querySelector('header button').onclick=()=>d.box.close();
  d.box.showModal();submit.disabled=true;
  api('catalog').then(({services})=>{
    profiles=services.filter(s=>s.state==='ready'&&s.models?.[kind]);
    for(const s of profiles)pick.add(new Option(s.name||s.id,s.id));
    if(connected()?.id==='codex'&&profiles.some(s=>s.id==='codex'))pick.value='codex';changed();submit.disabled=!profiles.length;
    if(!profiles.length)d.status.textContent='当前未连接支持'+(kind==='vision'?'看图':'改图')+'的模型，可关闭并继续本地制作。';
  }).catch(e=>d.status.textContent=e.message);
  return new Promise(resolve=>d.box.addEventListener('close',()=>{
    controller.abort();
    if(ticket&&!answer)void api('cancel',{ticket}).catch(()=>{});

    resolve(answer);
  },{once:true}));
}
