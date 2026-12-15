// SPDX-License-Identifier: GPL-3.0-only
const names={codex:'Codex',antigravity:'Antigravity',dsh:'DSH',local:'本机接口',openai:'OpenAI',compat:'兼容接口'};
const kinds={chat:'对话',vision:'看图',generate:'生图',edit:'改图'};
const states={pending:'等待返回',completed:'已完成',timeout:'超时',unknown:'结果未知',restarted:'中途退出',cancelled:'已取消',
  interrupted:'已中断',failed:'未完成',auth_failed:'授权失败',service_unavailable:'连接中断',service_rejected:'服务拒绝',rate_limit:'服务限额'};
const sources={session:'仅本次运行',saved:'Windows 已加密保存',environment:'使用启动配置',none:'无密钥',unavailable:'地址或账号已变化，需重新设置'};
export const usageErrors={image_reference_only:'Codex 仅返回了文件引用。请在客户端查看生成结果，避免重复发送。',
  capability_unavailable:'所选连接暂不支持此操作，请核对模型能力。',session_changed:'会话已结束，请重新连接并核对本轮内容。',
  rate_limit:'模型服务额度受限，请检查账号用量。',usage_paused:'服务已暂停，请到设置的“用量、预算与隐私”核对后恢复',
  usage_limit:'已达今日调用次数上限',budget_limit:'本次将超过今日预留总额',usage_unpriced:'请先为此操作设置单次预留',
  usage_storage:'无法安全记录用量，已暂停发送',usage_changed:'预算、日期或暂停状态已变化，请刷新并重新预览',
  vault_failed:'无法加解密，请核对 Windows 账号和服务地址',invalid_credential:'请核对密钥内容和服务地址',
  vault_unavailable:'本机无法使用 Windows 加密',request_busy:'服务正在处理请求，请完成后再试',
  environment_key:'请在启动配置中修改密钥',invalid_limits:'请核对上限和预留金额'};
const price=cents=>cents===null?'未设预留':'¥'+(cents/100).toFixed(2);
export function usageLine(b){
  if(!b)return '';
  const calls=b.callLimit===null?'今日已用 '+b.calls+' 次':'今日剩余 '+(b.callLimit-b.calls)+' 次';
  return calls+' · '+(b.reserve===null?'未设预留':'本次预留 '+price(b.reserve))+
    (b.limit===null?'':' · 可用 '+price(b.limit-b.used));
}
async function request(path,body){
  const res=await fetch('/api/automation/'+path,{method:'POST',headers:{'Content-Type':'application/json',
    'X-Chromove-Workspace':'settings'},body:JSON.stringify(body)});
  const data=await res.json();
  if(!res.ok)throw Error(usageErrors[data.code]||'设置未完成，请刷新核对');
  return data;
}
export function installUsage(tree,{images,clear}){
  const $=id=>tree.getElementById(id);
  const ask=text=>tree.host.ownerDocument.defaultView.confirm(text);
  let version=null,busy=false,profiles=[],savingKey=false;
  const p=text=>{const n=document.createElement('p');n.textContent=text;return n;};
  const rates=Object.keys(kinds);
  for(const k of rates){
    const field=$('rate-'+k);
    field.min='0.01';field.max='100000';field.step='0.01';
  }
  function display(data){
    version=data.version;
    const {total:t,policy:s}=data;
    $('usage-total').textContent='今日 '+t.calls+(s.calls===null?'':' / '+s.calls)+' 次';
    $('usage-breakdown').textContent='已预留 '+price(t.reserved)+(s.limit===null?'':' / '+price(s.limit))+' · 未设预留 '+t.unpriced+
      ' 次\n已回报 '+t.reported+' 次 · 输入 '+t.input+' / 输出 '+t.output+' tokens';
    $('usage-calls').value=s.calls??'';
    $('usage-limit').value=s.limit===null?'':s.limit/100;
    $('usage-strict').checked=s.stopUnpriced;
    for(const k of rates)$('rate-'+k).value=s.rates[k]===null?'':s.rates[k]/100;
    $('usage-holds').replaceChildren();
    for(const [id,reason] of Object.entries(data.holds)){
      const b=document.createElement('button');
      b.textContent='核对并恢复 '+names[id];
      b.onclick=()=>{
        if(ask('已核对 '+names[id]+' 的服务状态及用量？恢复后需重新预览，不会重复发送。'))
          void update('resume',{provider:id,reviewed:true});
      };
      $('usage-holds').append(p(names[id]+' · '+states[reason]+'，暂停发送'),b);
    }
    const rows=data.rows.map(r=>{
      const n=document.createElement('div');n.className='item';
      const title=document.createElement('strong'),state=document.createElement('b');
      title.textContent=names[r.provider]+' · '+kinds[r.kind];state.textContent=states[r.status];
      const image=r.bytes?' · PNG '+r.width+'×'+r.height+' · '+Math.ceil(r.bytes/1024)+' KiB':'';
      n.append(state,title,p(new Date(r.time).toLocaleString('zh-CN',{hour12:false})+' · '+r.chars+' 字符'+image),
        p((r.input===null?'用量未返回':'输入 '+r.input+' / 输出 '+r.output+' tokens')+' · '+(r.reserved===null?'未设预留':'预留 '+price(r.reserved))));
      return n;
    });
    $('usage-rows').replaceChildren(...(rows.length?rows:[p('还没有传输记录')]));
  }
  function number(id,money=false){
    const input=$(id);
    if(!input.checkValidity())throw Error('请输入有效数字，金额最多两位小数');
    return input.value===''?null:Math.round(input.valueAsNumber*(money?100:1));
  }
  async function update(action,extra={}){
    if(busy)return;
    busy=true;
    const msg=$('usage-message');msg.textContent='';
    try{
      if(action==='settings')extra.policy={calls:number('usage-calls'),limit:number('usage-limit',true),
        rates:Object.fromEntries(rates.map(k=>[k,number('rate-'+k,true)])),stopUnpriced:$('usage-strict').checked};
      display(await request('usage',{action,version,...extra}));
      msg.textContent=({settings:'已保存，原预览需要重新核对。',resume:'已恢复，请重新预览。',clear:'已清除记录，今日合计和暂停状态保留。'})[action]||'';
    }catch(e){msg.textContent=e.message;}
    finally{busy=false;}
  }
  $('usage').ontoggle=()=>{if($('usage').open)void update('status');};
  $('usage-refresh').onclick=()=>void update('status');
  $('usage-save').onclick=()=>void update('settings');
  $('usage-clear').onclick=()=>{if(ask('清除已结束的传输记录？仍保留今日合计、进行中的请求和暂停状态。'))void update('clear',{confirm:true});};
  $('usage-purge').onclick=()=>{
    if(!ask('断开本窗口智能体并清空对话、草稿和未入库图片？已发出的请求可能仍产生用量。保留工程、密钥和服务商记录。'))return;
    clear();forgetInput();$('usage-message').textContent='已清空本窗口临时内容。';
  };
  function forgetInput(){$('vault-secret').value='';}
  const selected=()=>profiles.find(p=>p.id===$('vault-provider').value);
  function vault(){
    const s=selected();
    $('vault-fields').hidden=!s?.base||s.credential==='environment'||s.state==='unverified';
    $('vault-delete').hidden=!['saved','unavailable','session'].includes(s?.credential);
    $('vault-storage').options[1].disabled=!s?.canStore;
    $('vault-address').textContent=s?.base?s.base+' · '+sources[s.credential]:'请先配置服务地址';
  }
  async function reload(){
    profiles=[];vault();
    try{profiles=await images.load();vault();return true;}
    catch{$('vault-message').textContent='无法读取服务状态';return false;}
  }
  async function credential(action){
    const s=selected();
    if(!s||savingKey)return;
    const secret=$('vault-secret').value,storage=$('vault-storage').value;
    if(action==='save'&&!secret){$('vault-message').textContent='请先填写密钥';return;}
    const replace=action==='save'&&storage==='session'&&['saved','unavailable'].includes(s.credential);
    if(!ask((action==='save'?'设置或替换':'移除')+names[s.id]+' 的密钥？\n'+s.base+
      (replace?'\n仅本次运行将同时移除之前加密保存的密钥。':'')))return;
    savingKey=true;forgetInput();$('vault-provider').disabled=true;$('vault-fields').hidden=true;$('vault-delete').hidden=true;
    $('vault-message').textContent='处理中…';
    try{
      await request('credentials',{action,provider:s.id,base:s.base,confirmed:true,...(action==='save'?{storage,secret}:{})});
      if(await reload())$('vault-message').textContent=action==='save'?'已更新，请重新预览。':'已移除。';
    }catch(e){$('vault-message').textContent=e.message;}
    finally{savingKey=false;$('vault-provider').disabled=false;vault();}
  }
  $('vault-save').onclick=()=>void credential('save');
  $('vault-delete').onclick=()=>void credential('forget');
  $('vault-provider').onchange=()=>{forgetInput();vault();$('vault-message').textContent='';};
  $('vault').ontoggle=()=>{forgetInput();if($('vault').open&&!savingKey)void reload();};
  $('image-settings').addEventListener('toggle',()=>{if(!$('image-settings').open){forgetInput();$('vault').open=false;}});
  return {forgetInput,refresh(){if($('usage').open)void update('status');if($('vault').open&&!savingKey)void reload();}};
}
