// SPDX-License-Identifier: GPL-3.0-only
let current;
const events=new EventTarget();
export const connected=()=>current;
export function session(info,owner){
  if(current?.session===info?.session)return;
  current=info?.session?{...info,owner}:null;
  events.dispatchEvent(new Event('update'));
}
export const selection=()=>current?.id==='codex'?{model:current.selected||current.model,effort:current.effort||undefined}:{};
const capabilities=fetch('/api/automation/capabilities',{cache:'no-store'}).then(r=>r.json()).catch(()=>({}));
export async function creativeFetch(url,init){
  const q=JSON.parse(init.body);
  if((await capabilities).imageModels)return fetch(url,init);
  if(current?.id==='codex'){
    init.headers['X-Creative-Owner']=current.owner;
    init.headers['X-Creative-Session']=current.session;
    if(q.action==='preview'&&q.provider==='codex')
      init.body=JSON.stringify({...q,...selection(),session:current.session,agentOwner:current.owner});
  }else if(q.provider==='codex')throw Error('请重新连接 Codex');
  const r=await fetch('/api/automation/creative',init);
  if(!r.ok||q.action!=='catalog')return r;
  const {services}=await r.json();

  if(current?.id==='codex'){
    const {model}=selection(),models={};
    if(current.imageGeneration)models.generate=model;
    if(current.models.find(m=>m.model===model)?.vision){
      models.vision=model;
      if(current.imageGeneration)models.edit=model;
    }
    services.unshift({id:'codex',name:'本机 Codex',base:'OpenAI · Codex',models,state:'ready',verified:[]});
  }
  return Response.json({services});
}
export function installConnections(tree,page,images){
  const $=id=>tree.getElementById(id);
  const pick=$('model-picker'),effort=$('effort-picker');
  const levels={low:'低',medium:'中',high:'高',xhigh:'超高'};
  const refresh=()=>{
    $('connection').textContent=(current?.id==='codex'?'Codex':current?.id||'连接')+' ▾';
    const rows=current?.models||[];
    const recent=sessionStorage.getItem('chromove-recent-model');
    pick.replaceChildren(...rows.map(m=>new Option(m.name+(m.model===current.model?' · 默认':recent===m.model?' · 最近':''),m.model)));
    $('model-query').hidden=true;$('model-search').hidden=rows.length<2;
    pick.hidden=current?.id!=='codex';$('model-link').hidden=!pick.hidden;
    pick.value=rows.find(m=>m.model===(current?.selected||current?.model))?.model||rows[0]?.model||'';
    pick.onchange();
  };
  const search=$('model-query');
  $('model-search').onclick=()=>{
    search.hidden=!search.hidden;search.value='';search.oninput();
    if(!search.hidden)search.focus();
  };
  search.oninput=()=>{
    const query=search.value.trim().toLowerCase();
    const rows=current?.models||[];
    const matches=rows.filter(m=>(m.name+' '+m.model).toLowerCase().includes(query));
    for(const o of pick.options)o.hidden=!matches.some(m=>m.model===o.value);
    search.setAttribute('aria-label',matches.length?'搜索模型，匹配 '+matches.length+' 项':'没有匹配模型');
  };
  search.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing){
      const query=search.value.trim().toLowerCase();
      const found=[...pick.options].find(o=>(o.text+' '+o.value).toLowerCase().includes(query));
      if(found){pick.value=found.value;pick.dispatchEvent(new Event('change'));pick.focus();}
      e.preventDefault();
    }
  };
  pick.onchange=e=>{
    search.value='';search.oninput();search.hidden=true;
    applyModel(!!e);
  };
  function applyModel(changed){
    if(changed&&pick.value)sessionStorage.setItem('chromove-recent-model',pick.value);
    const row=current?.models.find(m=>m.model===pick.value);
    const available=Object.keys(levels).filter(k=>row?.levels?.includes(k));
    effort.replaceChildren(...available.map(k=>new Option(levels[k],k)));
    effort.hidden=pick.hidden||!available.length;
    if(current)current.effort=undefined;
    if(current&&row){
      current.selected=row.model;
      $('dialog-model').textContent='Codex · '+row.name;
      // Never submit a guessed default if the provider returns a different level.
      effort.value=available.includes(row.effort)?row.effort:'';
      effort.onchange();
    }
    $('model-features').textContent=current?.id==='codex'?
      ['文字',row?.vision?'看图':'',current.imageGeneration?'生图':'生图待确认',current.imageGeneration&&row?.vision?'改图':'',
        current.toolsReady?'对话工具':'图片请用 ＋'].filter(Boolean).join(' · '):'';
    $('agent-capabilities').textContent=current?.id==='codex'?
      current.models.length+' 个模型 · '+(row?.vision?'可附图':'仅文字')+' · '+(current.imageGeneration?'服务支持生图':'生图未确认'):'';
  };
  effort.onchange=()=>{if(current)current.effort=Object.hasOwn(levels,effort.value)?effort.value:undefined;};
  events.addEventListener('update',refresh);refresh();
  $('connection').onclick=()=>{page('prefs');$('agents').open=true;};
  $('attachment').onchange=()=>{
    const action=$('attachment').value;
    $('attachment').value='';
    if(action==='file'){$('choose-image').click();return;}
    if(action==='layers'){$('question').value='智能拆层';$('preview-text').click();return;}
    if(action)void images.compose(action,$('question').value).catch(()=>false).then(ok=>{
      if(ok)page('images');
      else $('dialog-status').textContent='请检查连接能力或结束上一项图像任务。';
    });
  };
  $('question').onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!e.repeat){e.preventDefault();$('preview-text').click();}
  };
  const desktop=window.arachneDesktop;
  const set=$('api-setup');
  $('api-fields').hidden=!desktop?.creativeAPI;
  $('api-message').textContent=desktop?.creativeAPI?'默认关闭 · 仅支持 HTTPS 兼容接口，重启后生效。':'请在 Windows 桌面端配置 API。';
  set.ontoggle=async()=>{
    $('api-key').value='';
    if(!set.open||!desktop?.creativeAPI)return;
    const p=await desktop.creativeAPI();
    $('api-disable').hidden=!p;
    if(p){
      $('api-base').value=p.base;$('api-llm').value=p.llm;$('api-image').value=p.image;
      $('api-key').placeholder='留空沿用该地址的密钥';
    }
  };
  async function save(disable){
    const q=disable?{disable}:{base:$('api-base').value.trim(),llm:$('api-llm').value.trim(),
      image:$('api-image').value.trim(),secret:$('api-key').value.trim()};
    $('api-key').value='';
    const ok=await desktop.creativeAPI(q).catch(()=>false);
    $('api-message').textContent=ok?'已更新，重启工作台后生效':'未更新，请核对地址、模型名和密钥。';
    if(ok)$('api-disable').hidden=disable;
  }
  $('api-save').onclick=()=>save(false);
  $('api-disable').onclick=()=>save(true);
  $('api-chat').onclick=async()=>{
    if(await images.compose('chat',''))page('images');
    else $('api-message').textContent='请先配置并重启，或结束当前图像任务。';
  };
}
