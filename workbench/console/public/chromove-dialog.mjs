import {projectPrompt} from './chromove-brief.mjs';
// SPDX-License-Identifier: GPL-3.0-only
import {selection} from './chromove-connections.mjs';
import {agentTitles} from './chromove-agents.mjs';
import {usageLine,usageErrors} from './chromove-usage.mjs';
const failures={...usageErrors,session_changed:'会话已结束，请重新连接。',review_expired:'预览已过期，请重新核对原文。',
  sensitive_text:'检测到疑似密钥或本机路径，请移除后再试。',invalid_text:'请检查长度和隐藏字符。',
  usage_required:'请先确认本轮用量。',turn_limit:'已达到本次连接的 8 轮上限。',
  pending_review:'已有待核对内容。',dialog_busy:'上一轮尚未结束。',turn_changed:'当前轮次已结束。'};
const status={sending:'等待回复',responding:'正在回复',stopping:'正在停止',interrupted:'已停止',
  failed:'未收到有效回复，请重新连接',unknown:'结果未确认，请核对用量后重新连接',completed:'已回复'};
const busy=row=>['sending','responding','stopping'].includes(row?.status);
export function installDialog(tree,{adopt,settings,projectId}){
  const $=id=>tree.getElementById(id),input=$('question'),history=$('answers'),hint=$('dialog-status');
  let key,owner,timer,sequence=0,snapshot,pending=false,warning='';
  const nodes=new Map();
  function connect(next,id){
    if(key===next)return;
    const interrupted=busy(snapshot?.rounds.at(-1))||pending;
    key=next;owner=id;++sequence;clearTimeout(timer);
    pending=false;snapshot=null;nodes.clear();history.replaceChildren();
    input.value='';$('accept-usage').checked=false;$('outbound').textContent='';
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
    $('dialog-model').textContent=ready?name+' · '+(selection().model||snapshot.model)+'　'+rows.length+' / 8 轮':'本机智能体 · 文字会话';
    $('recipient').textContent=ready?(codex?'发给 OpenAI · 本机 Codex':'发给本机 '+name+' 及其配置的服务'):'';
    $('service-note').textContent=codex?'沿用当前会话上下文。请勿发送私人资料。实际额度和费用由服务决定。':
      '沿用当前会话。智能体可能保留历史、使用自带工具或转发给已配置的服务。请核对服务和费用，勿发送私人资料。';
    $('usage-caption').textContent=ready?'允许本轮使用 '+(codex?'ChatGPT 账号':name+' 已配置服务的')+'额度，费用未知':'';
    $('review-text').hidden=!draft;
    $('outbound').textContent=draft?.text??'';
    $('chat-budget').textContent=draft?[draft.selection?.model,draft.selection?.effort].filter(Boolean).join(' · ')+'　'+draft.text.length+' 字符 · 无附件　'+usageLine(draft.budget):'';
    $('dialog-input').hidden=!!draft||active;
    $('preview-text').dataset.ready=String(ready&&!snapshot.blocked&&rows.length<8);
    $('preview-text').disabled=input.disabled=pending;
    if(!ready&&key)$('dialog-connect').hidden=!warning;
    $('submit-text').disabled=pending||!$('accept-usage').checked;
    $('reject-text').disabled=pending;
    $('interrupt-text').hidden=!active;
    $('interrupt-text').disabled=last?.status==='stopping';
    $('dialog-reload').hidden=!warning||!key;
    $('dialog-progress').textContent=active?' …':'';
    hint.toggleAttribute('data-disconnected',!key&&!warning);
    hint.textContent=warning||(!key?(tree.host.hasAttribute('data-home')?'':'请先在设置中连接本机智能体。'):!ready?'正在读取会话…':
      draft?'核对原文后 60 秒内可确认一次。':snapshot.blocked?status[last.status]:
      active?status[last.status]:rows.length>=8?'本次连接已满 8 轮。':
      rows.length?'沿用本次上下文。断开会清空工作台里的对话。':'输入要求后先核对发送内容。可用 ＋ 选择图片。');
    const scroll=tree.querySelector('.column');
    const nearEnd=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<64;
    for(const row of rows){
      if(!nodes.has(row.id)){
        const entry=document.createElement('article');
        entry.className='item';
        const you=document.createElement('p'),answer=document.createElement('p'),detail=document.createElement('small');
        const use=document.createElement('button');
        use.textContent='转到本地指令';use.hidden=true;
        you.textContent='你　'+row.text;
        answer.className='answer';
        entry.append(you,answer,detail,use);
        history.append(entry);nodes.set(row.id,{detail,answer,use});
      }
      const {answer,detail,use}=nodes.get(row.id);
      if(answer.textContent!==row.reply)answer.textContent=row.reply;
      detail.textContent=(row.selection?.model?row.selection.model+' · ':'')+status[row.status]+(row.tokens?'　输入 '+row.tokens.input+' · 输出 '+row.tokens.output+' tokens':
        busy(row)?'':'　用量未返回');
      const command=row.reply.trim().split('\n').at(-1).match(/^建议指令[：:]\s*(.{1,100})$/)?.[1];
      use.hidden=!(command&&row.status==='completed'&&row===last&&!draft);
      use.onclick=()=>{try{adopt(command);}catch(e){hint.textContent=e.message;}};
    }
    if(!$('codex').hidden&&(draft||nearEnd&&last))scroll.scrollTop=scroll.scrollHeight;
  }
  async function call(action,extra={}){
    if(!key||pending&&action!=='interrupt')return;
    const token=++sequence;
    clearTimeout(timer);
    pending=true;warning='';
    if(action!=='read')draw();
    try{
      if(action==='preview'){
        try{extra.text=await projectPrompt(projectId?.(),extra.text);}
        catch(e){if(token===sequence)warning=e.message;return;}
        if(token!==sequence)return;
      }
      const r=await fetch('/api/automation/dialog',{method:'POST',cache:'no-store',
        headers:{'Content-Type':'application/json','X-Chromove-Workspace':'agents'},
        body:JSON.stringify({owner,session:key,action,...extra}),signal:AbortSignal.timeout(8000)});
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
        if(snapshot?.draft?.ticket!==data.draft?.ticket)$('accept-usage').checked=false;
        if(action==='send'||action==='read'&&data.rounds.length>(snapshot?.rounds.length??0))input.value='';
        snapshot=data;
        if(busy(data.rounds.at(-1)))timer=setTimeout(()=>void call('read'),280);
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
  return {connect,preview:text=>call('preview',{text,...selection()})};
}
