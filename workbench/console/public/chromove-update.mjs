// SPDX-License-Identifier: GPL-3.0-only
import {DISPLAY_VERSION,displayVersion} from './app-version.mjs';

const size=n=>n<1024?n+' B':n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(1)+' MB';
export function setupUpdates(){
  const request=window.arachneDesktop?.updates;
  if(!request)return;
  const panel=document.createElement('dialog');
  panel.id='chromove-update';
  panel.setAttribute('aria-labelledby','update-title');
  panel.innerHTML='<header><strong id="update-title">软件更新</strong><button type="button" aria-label="关闭更新">×</button></header>'+
    '<small></small><h3 aria-live="polite"></h3><progress max="1" hidden></progress><p></p><footer></footer><div class="update-mode"></div>';
  const find=s=>panel.querySelector(s);
  const actions=find('footer'),modes=find('div'),bar=find('progress');
  find('small').textContent='Chromove   /   当前版本 '+DISPLAY_VERSION;
  find('button').onclick=()=>panel.close();
  const entry=document.createElement('button');
  entry.type='button';entry.textContent='检查更新';
  const version=document.querySelector('.workbench-status [data-stat="version"]');
  let attached=false,reading=false,sequence=0,timer,last,notice='';
  function open(){
    if(!panel.open)panel.showModal();
    void refresh();
  }
  function attach(){
    if(attached)return;
    attached=true;
    document.body.append(panel);
    document.querySelector('#settings-title+small')?.after(entry);
    entry.onclick=open;
    for(const el of [version,document.getElementById('welcome-version')]){
      if(!el)continue;
      el.setAttribute('role','button');el.tabIndex=0;el.title='检查软件更新';
      el.onclick=open;
      el.addEventListener('keydown',event=>{
        if(event.key==='Enter'||event.key===' '){event.preventDefault();open();}
      });
    }
  }
  function button(label,action,container=actions){
    const b=document.createElement('button');b.type='button';b.textContent=label;
    b.onclick=()=>{if(!reading)void refresh(action);};
    container.append(b);return b;
  }
  function render(s){
    const {pending,offer,busy,phase,settings,previous}=s;
    const next=pending||offer?.newer&&offer;
    const flag=pending?'重启更新':next?'发现新版':s.problem||phase==='error'?'更新提示':'';
    entry.textContent=flag||'检查更新';
    if(version){
      version.textContent=flag||'v'+DISPLAY_VERSION;
      version.classList.toggle('update-ready',!!flag);
    }
    const welcome=document.getElementById('welcome-version');
    if(welcome)welcome.textContent='v'+DISPLAY_VERSION+(flag?' · '+flag:'');
    const key=JSON.stringify([phase,!!busy,pending?.id,offer?.version,settings,previous?.id,notice]);
    const amount=s.total?size(s.received)+' / '+size(s.total):'';
    bar.hidden=!busy;
    if((phase==='download'||phase==='reuse')&&s.total)bar.value=s.received/s.total;
    else bar.removeAttribute('value');
    const title=busy?({check:'正在检查更新',plan:'正在比对本地文件',reuse:'复用本地文件 '+s.received+' / '+s.total,download:'正在下载 '+amount,verify:'正在校验工作台'})[phase]:
      pending?'下次启动将切换到 '+displayVersion(pending.version):
      phase==='paused'?'下载已暂停':phase==='error'?'更新暂未完成':
      settings.locked?'当前版本已锁定':next?'发现新版本 '+displayVersion(next.version):
      offer?'当前已是最新版本':'检查软件更新';
    find('h3').textContent=title;
    find('p').textContent=notice||s.message||s.problem||(pending?'当前工程不会被替换。请先保存编辑，也可以稍后正常退出。':
      next?'增量下载 '+size(next.bytes)+(next.patch?'，完整补丁 ':'，完整工作台 ')+size(next.total)+'。'+(next.notes?'\n\n'+next.notes:''):
      '自动检查仅获取版本信息。更新在下次启动时生效。');
    if(key===last)return;
    last=key;
    actions.replaceChildren();modes.replaceChildren();
    if(busy){button(['download','reuse','verify'].includes(phase)?'暂停':'取消','pause');return;}
    if(pending){button('重启并切换','restart');button('取消切换','cancel');return;}
    if(settings.locked){button('解除版本锁定','unlock');return;}
    if(next){
      button(phase==='paused'?'继续下载':phase==='error'?'重试下载':'下载更新','download');
      if(phase==='error')button((next.patch?'下载完整补丁 ':'下载完整工作台 ')+size(next.total),'full');
    }
    button('检查更新','check');
    if(s.canImport)button('导入离线更新','offline');
    if(previous)button('回退至 '+displayVersion(previous.version),'rollback');
    for(const [mode,label] of [['manual','手动检查'],['check','自动检查'],['auto','自动下载']]){
      const b=button(label,mode==='check'?'check-mode':mode,modes);
      b.setAttribute('aria-pressed',String(settings.mode===mode));b.disabled=mode===settings.mode;
    }
  }
  async function refresh(action='status'){
    clearTimeout(timer);
    const seq=++sequence;
    if(action!=='status'){notice='';reading=true;}
    let delay=panel.open?2200:60000;
    try{
      const s=await request(action);
      if(seq!==sequence)return;
      if(!s.enabled){delay=0;return;}
      attach();render(s);
      if(s.busy)delay=panel.open?450:3000;
    }catch(e){
      notice=e.message;
      find('p').textContent=notice;
    }finally{
      if(seq===sequence){
        reading=false;
        if(delay)timer=setTimeout(()=>void refresh(),delay);
      }
    }
  }
  void refresh();
  setTimeout(()=>{if(!reading&&!panel.open&&attached)void refresh();},16000);
}
