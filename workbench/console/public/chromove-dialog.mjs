import {surfaceName} from './chromove-texture-intent.mjs';
import {projectPrompt} from './chromove-brief.mjs';
// SPDX-License-Identifier: GPL-3.0-only
import {selection,connected} from './chromove-connections.mjs';
import {agentTitles} from './chromove-agents.mjs';
import {usageLine,usageErrors} from './chromove-usage.mjs';
const failures={capability_unavailable:'所选模型不支持图片输入，请选择支持看图的模型。',...usageErrors,session_changed:'会话已结束，请重新连接。',review_expired:'预览已过期，请重新核对原文。',
  sensitive_text:'检测到疑似密钥或本机路径，请移除后再试。',invalid_text:'请检查长度和隐藏字符。',
  usage_required:'请先确认本轮用量。',turn_limit:'已达到本次连接的 64 轮上限。',
  pending_review:'已有待核对内容。',dialog_busy:'上一轮尚未结束。',turn_changed:'当前轮次已结束。'};
const status={sending:'等待回复',responding:'正在回复',stopping:'正在停止',interrupted:'已停止',
  failed:'未收到有效回复，请重新连接',unknown:'等待超时或连接中断，结果未确认。请核对用量后重新连接',completed:'已回复'};
const busy=row=>['sending','responding','stopping'].includes(row?.status);
async function encodeReference(file){
  const image=await createImageBitmap(file);
  try{
    const {width,height}=image;
    const c=document.createElement('canvas');c.width=width;c.height=height;
    c.getContext('2d').drawImage(image,0,0);
    const url=c.toDataURL('image/png'),png=url.split(',')[1];
    if(!png||png.length>32*1024*1024)throw Error('请缩小参考图后重试');
    const bytes=Uint8Array.from(atob(png),s=>s.charCodeAt(0));
    const hash=await crypto.subtle.digest('SHA-256',bytes);
    const digest=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
    return {url,png,meta:{width,height,digest}};
  }finally{image.close();}
}
export function installDialog(tree,{adopt,settings,projectId,candidates,sent,workbench}){
  const $=id=>tree.getElementById(id),input=$('question'),history=$('answers'),hint=$('dialog-status');
  let key,owner,timer,sequence=0,snapshot,pending=false,warning='';
  const nodes=new Map();
  let draftTarget=null,submitted=null;
  const targetNames={scene:'建模场景',model:'整个模型的可绘贴图',uv:'当前贴图',region:'选区外接矩形',decal:'所选贴花',library:'工程素材库'};
  function connect(next,id){
    if(key===next)return;
    const interrupted=busy(snapshot?.rounds.at(-1))||pending;
    if(key&&snapshot?.draft)input.value='';
    key=next;owner=id;++sequence;clearTimeout(timer);
    pending=false;snapshot=null;draftTarget=submitted=null;
    candidates?.clear();nodes.clear();history.replaceChildren();
    $('accept-usage').checked=false;$('outbound').textContent='';
    warning=!key&&interrupted?'会话中断，结果和用量未确认。请先核对，避免重复发送。':'';
    draw();
    if(key)void call('read');
  }
  function draw(){
    const rows=snapshot?.rounds??[],last=rows.at(-1),draft=snapshot?.draft;
    const active=busy(last),ready=!!key&&!!snapshot;
    $('dialog-connect').hidden=!!key;
    const provider=snapshot?.provider,name=agentTitles[provider];
    const codex=provider==='codex';
    $('dialog-model').textContent=ready?name+' · '+(selection().model||snapshot.model)+'　'+rows.length+' / 64 轮':'本机智能体 · 文字会话';
    $('recipient').textContent=ready?(codex?'发给 OpenAI · 本机 Codex':'发给本机 '+name+' 及其配置的服务'):'';
    $('service-note').textContent=codex?'沿用当前会话上下文。请勿发送私人资料。实际额度和费用由服务决定。':
      '沿用当前会话。智能体可能保留历史、使用自带工具或转发给已配置的服务。请核对服务和费用，勿发送私人资料。';
    $('usage-caption').textContent=ready?'允许本轮使用 '+(codex?'ChatGPT 账号':name+' 已配置服务的')+'额度，费用未知':'';
    if(draft?.context)$('service-note').textContent='随本轮发送：目标类型（'+targetNames[draft.context.target]+'）及有无参考图。不发送图层名、路径或像素。需要图像服务时再核对一次。';
    const a=draft?.attachment,thumb=$('review-attachment');
    const matches=a&&draftTarget?.referenceImage?.meta.digest===a.digest;
    if(thumb){
      thumb.hidden=!matches;
      if(matches)thumb.src=draftTarget.referenceImage.url;
      else thumb.removeAttribute('src');
    }
    if(a)$('service-note').textContent='本轮将发送所示参考图及文字给 Codex。只发送图像像素，不含文件路径或原图元数据。图片会保留在当前会话上下文。';
    if(draft?.context&&!connected()?.toolsReady)$('service-note').textContent='本机客户端未开启会话工具，本轮仅返回文字。生图请从 ＋ 手动发起。';
    if(draft&&draftTarget?.surface&&connected()?.toolsReady)
      $('service-note').textContent+=' 本机目标为'+surfaceName(draftTarget.surface)+'。每张贴图使用同一幅图，'+
        (draftTarget.auto?'自动新增可撤销图层。':'写入前由你确认。');
    if(draft?.context?.workbench&&draftTarget){
      $('service-note').textContent+=' 允许读取工作区、匿名节点和贴图对应关系、图层类型、状态、工程内对象 ID 与素材尺寸、修订号及可编辑状态。发送网格坐标、像素采样和视图前逐次确认。'+
        (draftTarget.autoWork?'可自动建模和编辑贴图，最多写入 '+draftTarget.limit+' 次。':'建模和贴图操作逐步确认，最多写入 '+draftTarget.limit+' 次。');
    }
    $('review-text').hidden=!draft;
    $('outbound').textContent=draft?.text??'';
    $('chat-budget').textContent=draft?[draft.selection?.model,draft.selection?.effort].filter(Boolean).join(' · ')+'　'+draft.text.length+' 字符 · '+(a?'1 张参考图 '+a.width+' × '+a.height:'无附件')+'　'+usageLine(draft.budget):'';
    $('dialog-input').hidden=!!draft||active;
    $('preview-text').dataset.ready=String(ready&&!snapshot.blocked&&rows.length<64);
    $('preview-text').disabled=input.disabled=pending;
    if(!ready&&key)$('dialog-connect').hidden=!warning;
    $('submit-text').disabled=pending||!$('accept-usage').checked||!!a&&!matches;
    $('reject-text').disabled=pending;
    $('interrupt-text').hidden=!active;
    $('interrupt-text').disabled=last?.status==='stopping';
    $('dialog-reload').hidden=!warning||!key;
    const seconds=active?Math.max(0,Math.floor((Date.now()-last.startedAt)/1000)):0;
    const stage=last?.status==='stopping'?status.stopping:({workbench:'工作台执行中',working:'正在调用工作台工具',pattern:'正在准备本地纹样',image:'正在准备图像要求'})[last?.stage]||status[last?.status];
    $('dialog-progress').textContent=active?' · '+seconds+' 秒':'';
    $('turn-status').hidden=!active;
    $('turn-status').textContent=active?stage+' · '+seconds+' 秒'+(seconds>=60?' · 可停止，请勿重复发送':''):'';
    hint.toggleAttribute('data-disconnected',!key&&!warning);
    hint.textContent=warning||(!key?(tree.host.hasAttribute('data-home')?'':'请先在设置中连接本机智能体。'):!ready?'正在读取会话…':
      draft?'核对原文后 60 秒内可确认一次。':snapshot.blocked?status[last.status]:
      active?'':rows.length>=64?'本次连接已满 64 轮。':
      rows.length?'沿用本次上下文。断开会清空工作台里的对话。':'输入要求后先核对发送内容。可用 ＋ 选择图片。');
    const scroll=tree.querySelector('.column');
    const nearEnd=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<64;
    if(tree.host.hasAttribute('data-home'))$('welcome-line').hidden=!!rows.length||!!draft;
    for(const row of rows){
      if(!nodes.has(row.id)){
        const entry=document.createElement('article');
        entry.className='item';
        const you=document.createElement('p'),answer=document.createElement('p'),detail=document.createElement('small');
        const use=document.createElement('button');
        use.textContent='转到本地指令';use.hidden=true;
        you.textContent='你　'+row.text+(row.picture?' · 已附图 '+row.picture.join(' × '):'');
        answer.className='answer';
        entry.append(you,answer,detail,use);
        history.append(entry);
        const goal=row.context&&submitted?.index===rows.indexOf(row)?submitted.goal:null;
        nodes.set(row.id,{detail,answer,use,entry,goal});
        if(goal){delete goal.referenceImage;sent?.(goal);submitted=null;}
      }
      const node=nodes.get(row.id);
      const {answer,detail,use,entry}=node;
      entry.dataset.status=row.status;
      if(answer.textContent!==row.reply)answer.textContent=row.reply;
      detail.textContent=(row.selection?.model?row.selection.model+' · ':'')+status[row.status]+(row.tokens?'　输入 '+row.tokens.input+' · 输出 '+row.tokens.output+' tokens':
        busy(row)?'':'　用量未返回');
      if(busy(row)&&row.status!=='stopping'&&row.stage)detail.textContent=({workbench:'工作台执行中',working:'正在调用工作台工具…',pattern:'正在准备本地纹样…',image:'正在准备图像要求…'})[row.stage]||detail.textContent;
      if(Number.isFinite(row.elapsedMs))detail.textContent+=' · '+(row.elapsedMs/1000).toFixed(1)+' 秒';
      if(row.status==='completed'&&row.actions?.length)detail.textContent+=' · 工作台操作 '+row.actions.length+' 次';
      else if(row.status==='completed'&&row.context&&!row.proposal)detail.textContent+=' · 仅文字，未执行图像操作';
      if(row.status==='completed'&&row.modelReview)
        detail.textContent+=row.modelReview.currentSheet?' · 已核对本版三视图读图码':
          row.modelReview.readable===false?' · 助手未能读取视图':
          row.modelReview.readRevision===row.actions?.at(-1)?.revision?' · 已核对本版视图读图码':' · 当前版本未验证读图';
      if(row.status==='completed'&&row.proposal&&!node.card){
        const card=node.card=document.createElement('div');card.className='agent-result';entry.append(card);
        if(node.goal){
          try{candidates.receive(card,node.goal,row.proposal);}
          catch{card.textContent='候选未能显示，未写入工程。';}
          node.goal=null;
        }else card.textContent='本次目标已失效，未提交图像请求。';
      }
      if(!busy(row))node.goal=null;
      const command=row.reply.trim().split('\n').at(-1).match(/^建议指令[：:]\s*(.{1,100})$/)?.[1];
      use.hidden=!(command&&row.status==='completed'&&row===last&&!draft);
      use.onclick=()=>{try{adopt(command);}catch(e){hint.textContent=e.message;}};
    }
    if(!$('codex').hidden&&(draft||nearEnd&&last))scroll.scrollTop=scroll.scrollHeight;
  }
  async function dispatchWork(work){
    const node=nodes.get(work.id),session=key;
    if(!node||!session)return;
    const live=()=>key===session&&snapshot?.work?.token===work.token&&snapshot.rounds.at(-1)?.status!=='stopping';
    // A lost HTTP response can replay the same receipt, never the edit.
    if(node.job?.token!==work.token){
      node.job={token:work.token,result:workbench.execute(node.goal,work,node.entry,live,async()=>await call('read',{},true)&&live())};
    }
    const {result,evidence}=await node.job.result;
    if(live())await call('receipt',{id:work.id,token:work.token,result,evidence});
  }
  async function call(action,extra={},checking=false){
    if(!key||pending&&action!=='interrupt')return;
    if(action==='send'&&draftTarget){
      if(snapshot.draft?.attachment)extra.png=draftTarget.referenceImage?.png;
      submitted={index:snapshot.rounds.length,goal:draftTarget};
    }
    const token=++sequence;
    clearTimeout(timer);
    pending=true;warning='';
    if(action==='interrupt'&&snapshot?.work)delete snapshot.work;
    if(action!=='read')draw();
    try{
      if(action==='preview'){
        try{extra.text=await projectPrompt(projectId?.(),extra.text);
          const goal=draftTarget;
          if(goal?.context?.workbench)Object.assign(extra,{project:goal.project,maxWrites:goal.limit,canvasOnly:goal.area==='drawing'});
          if(goal?.file){goal.referenceImage=await encodeReference(goal.file);extra.attachment=goal.referenceImage.meta;}
        }
        catch(e){if(token===sequence)warning=e.message;return;}
        if(token!==sequence)return;
      }
      const after=action==='read'&&busy(snapshot?.rounds.at(-1))?snapshot.rounds.at(-2)?.id:undefined;
      const r=await fetch('/api/automation/dialog',{method:'POST',cache:'no-store',
        headers:{'Content-Type':'application/json','X-Chromove-Workspace':'agents',...extra.png&&{'X-Chromove-Picture':'png'}},
        body:JSON.stringify({owner,session:key,action,after,...extra}),signal:AbortSignal.timeout(extra.png?30000:8000)});
      const data=await r.json();
      if(token!==sequence)return;
      if(!r.ok){
        warning=failures[data.code]||'操作未确认，请重新读取会话。';
        if(data.code==='review_expired'||action==='send'&&Object.hasOwn(usageErrors,data.code)){
          snapshot.draft=null;$('accept-usage').checked=false;
        }
        if(data.code==='session_changed'){connect(null);return;}
      }else{
        if(data.session!==key||!Object.hasOwn(agentTitles,data.provider))throw Error();
        if(data.offset){
          if(!after||data.offset!==snapshot.rounds.length-1||snapshot.rounds.at(-2)?.id!==after||
             data.rounds.length!==1||data.rounds[0].id!==snapshot.rounds.at(-1).id)throw Error();
          data.rounds=[...snapshot.rounds.slice(0,data.offset),...data.rounds];
        }
        if(snapshot?.draft?.ticket!==data.draft?.ticket)$('accept-usage').checked=false;
        if(action==='send'||action==='read'&&data.rounds.length>(snapshot?.rounds.length??0))input.value='';
        snapshot=data;
        if(!data.draft)draftTarget=null;
        if(data.work){if(!checking)queueMicrotask(()=>void dispatchWork(data.work));}
        else if(busy(data.rounds.at(-1)))timer=setTimeout(()=>void call('read'),data.rounds.at(-1).status==='sending'?850:350);
        return true;
      }
    }catch{
      if(token===sequence){
        warning='状态未知，请重新读取。已经发送的内容不会自动重发。';
        if(snapshot?.draft)snapshot.draft=null;
      }
    }finally{
      if(token===sequence){pending=false;draw();}
    }
  }
  $('dialog-connect').onclick=settings;
  $('preview-text').onclick=()=>void call('preview',{text:input.value,...selection()});
  $('accept-usage').onchange=draw;
  $('reject-text').onclick=()=>void call('reject',{ticket:snapshot.draft.ticket});
  $('submit-text').onclick=()=>void call('send',{ticket:snapshot.draft.ticket,acceptUsage:$('accept-usage').checked});
  $('interrupt-text').onclick=()=>void call('interrupt',{id:snapshot.rounds.at(-1).id});
  $('dialog-reload').onclick=()=>void call('read');
  draw();
  return {connect,preview:(text,goal)=>{
    draftTarget=goal;
    return call('preview',{text,...selection(),...(goal?{context:goal.context}:{})});
  }};
}
