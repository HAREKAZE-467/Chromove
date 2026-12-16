// SPDX-License-Identifier: GPL-3.0-only
import {session as bindSession} from './chromove-connections.mjs';
export const agentTitles={codex:'Codex',antigravity:'Antigravity',dsh:'DSH'};
const labels={unverified:'尚未开放',found:'已发现',missing:'未发现',invalid_path:'路径无效',checked:'握手成功',connecting:'建立会话中',checking:'检测中',
  connected:'已连接',in_use:'其他窗口使用中',protocol_error:'协议不兼容',rpc_failed:'请求被拒绝',auth_required:'需要登录',
  external_tools:'外部工具未隔离',timeout:'连接超时',session_unverified:'无法验证会话',launch_failed:'无法启动',exited:'进程已退出',pipe_failed:'通信中断'};
const logins={unknown:'授权未核实',signed_out:'尚未登录',chatgpt:'ChatGPT 已登录',key:'检测到密钥授权',
  authenticated:'已登录',not_required:'连接无需登录'};
const sources={desktop:'Codex 桌面版',environment:'环境变量',configured:'个人配置',path:'系统路径',npm:'本机 npm 包'};
export function installAgentSettings(tree,dialog){
  const $=id=>tree.getElementById(id);
  const owner=crypto.randomUUID(),url='/api/automation/agents';
  const picker=$('agent-picker'),actions=$('agent-buttons'),list=$('agent-list'),message=$('agent-hint');
  let sequence=0,monitor,session=false,misses=0;
  const request=(action,keepalive=false)=>fetch(url,{method:'POST',keepalive,signal:AbortSignal.timeout(['connect','check'].includes(action)?90000:12000),
    headers:{'Content-Type':'application/json','X-Chromove-Workspace':'agents'},body:JSON.stringify({owner,action,provider:picker.value})});
  function clear(){
    bindSession(null);session=false;clearTimeout(monitor);dialog.connect(null);
    picker.disabled=false;
    $('agent-status').textContent='· 未连接';
  }
  function close(){
    ++sequence;
    const connected=session;
    clear();
    if(connected)request('disconnect',true).catch(()=>{});
    $('agents').open=false;
    list.replaceChildren();
    actions.replaceChildren();
  }
  function button(text,action){
    const b=document.createElement('button');
    b.type='button';b.textContent=text;b.onclick=()=>void query(action);
    return b;
  }
  function hint(a){
    const name=agentTitles[a.id];
    if(session)return (a.id==='codex'?a.toolsReady?'对话工具已接入，点击左上角返回会话。':'仅文字会话；请从 ＋ 手动发起图像请求。':'')+'空闲 10 分钟后断开。';
    if(a.state==='checked')return '检查通过。请点击「连接 '+name+'」，连接后返回会话选择模型。';
    if(a.login==='signed_out')return '请先在 '+name+' 客户端完成登录，再重新检查。';
    if(a.login==='key')return 'Codex 仅支持 ChatGPT 登录，没有使用密钥。';
    if(a.state==='external_tools')return '当前 Codex 仍加载外部 MCP。请使用不含外部工具的独立配置，未发送内容。';
    if(a.state==='unverified')return '该客户端尚未通过实机验证。';
    if(a.state==='invalid_path')return '已指定的程序路径无效，请更新 '+a.variable+' 或个人配置。';
    if(!a.found)return '请配置 '+(a.id==='dsh'?'DSH 程序或 npm 包目录':a.id==='antigravity'?'agy 命令行程序':'Codex 程序')+'，再重新检测。';
    if(a.id==='codex')return '连接时只创建空会话，不自动附加工程或图片。';
    return '单独创建空目录。'+name+' 可能自行保存会话、使用已配置的工具和模型服务。请先核对其本机设置。';
  }
  async function query(action){
    const token=++sequence;
    clearTimeout(monitor);
    if(action==='disconnect')dialog.connect(null);
    if(['connect','check'].includes(action)){
      picker.disabled=session=true;
      actions.replaceChildren(button('取消连接','disconnect'));
      message.textContent=action==='connect'?'正在创建会话…':'正在检查本机程序…';
    }
    try{
      const response=await request(action==='poll'?'status':action);
      const {agents}=await response.json();
      if(token!==sequence)return;
      if(!response.ok)throw Error();
      misses=0;
      const live=agents.find(a=>['checking','connecting','connected'].includes(a.state));
      if(live)picker.value=live.id;
      for(const option of picker.options){
        const unavailable=agents.find(a=>a.id===option.value)?.state==='unverified';
        option.disabled=unavailable;
        option.textContent=agentTitles[option.value]+(unavailable?' · 尚未开放':'');
      }
      if(picker.selectedOptions[0]?.disabled)picker.value='codex';
      const selected=agents.find(a=>a.id===picker.value);
      const title=agentTitles[selected.id];
      picker.disabled=session=!!live;
      if(live&&live.state!=='connected'){
        actions.replaceChildren(button('取消连接','disconnect'));
        monitor=setTimeout(()=>void query('status'),1000);
        return;
      }
      bindSession(live,owner);dialog.connect(live?.session??null,owner);
      $('agent-status').textContent=session?'· '+title+' 已连接':'· 未连接';
      message.textContent=hint(selected);
      if($('agents').open){
        list.replaceChildren();
        for(const a of [selected]){
          const row=document.createElement('div');row.className='item'+(a===selected?' current':'');
          const name=document.createElement('strong'),state=document.createElement('b'),detail=document.createElement('p');
          name.textContent=agentTitles[a.id]+(a.version?' '+a.version:'');
          state.textContent=labels[a.state]??'暂不可用';
          detail.textContent=a.found?sources[a.source]+' · '+logins[a.login]+(a.capabilities.chat==='verified'?' · 文字已验证':''):
            '可指定 '+a.variable;
          row.append(state,name,detail);list.append(row);
        }
        if(action!=='poll'||!session){
          actions.replaceChildren(button('重新检测','status'));
          if(session)actions.append(button('断开 '+title,'disconnect'));
          else if(selected.state!=='unverified'&&selected.found&&!agents.some(a=>a.state==='in_use'))
            actions.append(button(selected.id==='codex'?'检查登录':'检查协议','check'),button('连接 '+title,'connect'));
        }
      }
      if(session)monitor=setTimeout(()=>void query('poll'),5000);
    }catch{
      if(token!==sequence)return;
      if(action==='poll'&&session&&++misses<=3){
        message.textContent='连接检测暂时失败，正在重查。不会重发消息。';
        $('agent-status').textContent='· 正在重查';
        monitor=setTimeout(()=>void query('poll'),2500);return;
      }
      if(session)request('disconnect',true).catch(()=>{});
      clear();
      message.textContent='无法核实连接，请重新检测。';
      actions.replaceChildren(button('重新检测','status'));
    }
  }
  picker.onchange=()=>{actions.replaceChildren();void query('status');};
  $('agents').ontoggle=()=>{if($('agents').open)void query('status');};
  window.addEventListener('pagehide',close);
  return {close};
}
