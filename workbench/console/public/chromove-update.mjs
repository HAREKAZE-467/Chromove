import {DISPLAY_VERSION} from './app-version.mjs';
import {currentLanguage} from './workbench-language.mjs';
const size=n=>n<1024?n+' B':n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(1)+' MB';
const words={
 idle:['检查增量补丁和大版本','Check for patches and major upgrades','差分とメジャー更新を確認'],title:['软件更新','Software updates','ソフトウェア更新'],close:['关闭','Close','閉じる'],current:['当前版本','Installed','現在のバージョン'],check:['检查更新','Check for updates','更新を確認'],
 fresh:['当前系列已是最新','This series is up to date','現在の系列は最新です'],patch:['增量更新','Incremental update','差分更新'],complete:['工作台更新','Workbench update','ワークベンチ更新'],found:['发现新版','Update available','更新あり'],
 checking:['正在检查更新…','Checking…','確認中…'],download:['下载更新','Download update','更新をダウンロード'],pause:['暂停','Pause','一時停止'],paused:['已暂停','Paused','一時停止中'],resume:['继续下载','Resume','再開'],retry:['重试','Retry','再試行'],verify:['正在校验…','Verifying…','検証中…'],reuse:['复用本地文件','Reusing local files','ローカルファイルを再利用中'],plan:['比对本地文件…','Comparing files…','ファイルを比較中…'],
 restart:['重启更新','Restart to update','再起動して更新'],cancel:['取消切换','Cancel switch','切り替えを取り消す'],later:['请先保存工程。也可下次启动时更新。','Save your work first. You can update on the next launch.','作業を保存してください。次回起動時にも更新できます。'],
 unlock:['解除版本锁定','Unlock version','ロックを解除'],locked:['版本已锁定','Version locked','バージョンを固定中'],offline:['导入离线更新','Import offline package','オフライン更新'],rollback:['回退至','Roll back to','戻す'],manual:['手动检查','Manual','手動確認'],auto:['自动下载','Auto-download','自動ダウンロード'],mode:['自动检查','Auto-check','自動確認'],
 full:['下载完整补丁','Download entire patch','差分パッケージ全体を取得'],major:['大版本 · 原路径覆盖安装','Major upgrade · Install in place','メジャー更新 · 上書きインストール'],get:['下载完整包','Download full package','完全版を取得'],install:['重启并覆盖安装','Restart and install','再起動して上書き'],armed:['请完成保存并关闭工作台','Save and close the workbench','保存して終了してください'],stop:['暂不安装','Postpone','後でインストール'],
 confirm:['保存工程后关闭工作台，在原目录安装新版并重新启动。继续吗？','Save and close the workbench to install in place and restart. Continue?','保存して終了後、同じ場所に上書きして再起動します。続行しますか？'],
 conflict:['请先完成或取消另一项更新。','Finish or cancel the other update first.','先に他の更新を完了または取り消してください。'],failed:['更新未完成','Update incomplete','更新未完了'],progress:['正在下载','Downloading','ダウンロード中']
};
export function setupUpdates(){
 const request=window.arachneDesktop?.updates;if(!request)return;
 const panel=document.createElement('dialog');panel.id='chromove-update';
 panel.innerHTML='<header><strong id="update-title"></strong><button type="button">×</button></header><small></small><h3 aria-live="polite"></h3><progress max="1" hidden></progress><p></p><footer></footer><section hidden style="border-top:1px solid #555;padding-top:12px;margin-top:10px;overflow-wrap:anywhere"><strong></strong><p></p><footer></footer></section><div class="update-mode"></div>';
 panel.setAttribute('aria-labelledby','update-title');
 const el=q=>panel.querySelector(q);
 const entry=document.createElement('button');entry.type='button';
 const t=k=>words[k][currentLanguage()==='ja'?2:currentLanguage()==='en'?1:0];
 let mounted=false,timer,loading=false,notice='',last='',big={phase:'idle'},lastCheck=0;
 const status=document.querySelector('.workbench-status [data-stat="version"]'),welcome=document.getElementById('welcome-version');
 function open(){if(!panel.open)panel.showModal();last='';void refresh()}
 function mount(){
  if(mounted)return;mounted=true;document.body.append(panel);
  document.querySelector('#settings-title+small')?.after(entry);entry.onclick=open;el('header button').onclick=()=>panel.close();
  for(const item of [status,welcome])if(item){
   item.setAttribute('role','button');item.tabIndex=0;item.onclick=open;
   item.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}};
  }
  new MutationObserver(()=>{last='';void refresh()}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 }
 function button(parent,text,cmd){
  const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=()=>{if(!loading)void refresh(cmd)};parent.append(b);return b;
 }
 const occupied=()=>['download','checking','verify'].includes(big.phase);
 async function remote(op){
  const res=await fetch('/api/desktop-upgrade/'+op,{method:'POST',headers:{'X-Chromove-Workspace':'updates'},cache:'no-store'});
  const data=await res.json();if(!res.ok)throw Error(data.error);big=data;
 }
 function render(s){
  const {offer,pending,settings,busy,phase,previous}=s, next=pending||(offer?.newer?offer:null);
  const flag=pending?t('restart'):next||big.version?t('found'):'';
  entry.textContent=flag||t('check');
  for(const a of [status,welcome])if(a){a.title=t('check');a.textContent=(a===status&&flag)?flag:'v'+DISPLAY_VERSION+(flag?' · '+flag:'')}
  status?.classList.toggle('update-ready',!!flag);
  el('header strong').textContent=t('title');el('header button').setAttribute('aria-label',t('close'));
  el('small').textContent='Chromove   /   '+t('current')+' '+DISPLAY_VERSION;
  const bar=el('progress'),amount=phase==='reuse'?s.received+' / '+s.total:size(s.received||0)+' / '+size(s.total||0);
  bar.hidden=!busy&&!occupied();
  if(busy&&s.total)bar.value=s.received/s.total;else if(big.phase==='download'&&big.size)bar.value=big.received/big.size;else bar.removeAttribute('value');
  el('h3').textContent=busy?(phase==='download'?t('progress')+' '+amount:phase==='reuse'?t('reuse')+' '+amount:phase==='verify'?t('verify'):phase==='plan'?t('plan'):t('checking')):
   settings.locked?t('locked'):pending?t('restart')+' · '+pending.version:phase==='paused'?t('paused'):phase==='error'?t('failed'):next?(next.patch?t('patch'):t('complete'))+' · '+next.version:offer?t('fresh'):t('idle');
  el('p').textContent=notice||s.message||s.problem||(pending?t('later'):next?size(next.bytes)+'\n'+next.notes:'');
  const box=el('section');box.hidden=settings.locked||['idle','current'].includes(big.phase);
  box.querySelector('strong').textContent=big.phase==='checking'?t('checking'):big.version?t('major')+' · '+big.version:t('major');
  box.querySelector('p').textContent=big.message||(big.phase==='armed'?t('armed'):big.phase==='verify'?t('verify'):big.version?(big.phase==='download'?size(big.received)+' / ':'')+size(big.size)+'\n'+big.path:'');
  const key=JSON.stringify([phase,busy,pending?.id,offer?.version,settings,previous?.id,big.version,big.phase,currentLanguage()]);
  if(last===key)return;last=key;
  const actions=el('footer'),modes=el('.update-mode'),desk=box.querySelector('footer');
  for(const p of [actions,modes,desk])p.replaceChildren();
  const add=(label,cmd)=>button(actions,t(label),cmd);
  if(busy){add('pause','pause');return}
  if(pending){add('restart','restart');add('cancel','cancel');return}
  if(settings.locked){add('unlock','unlock');return}
  if(occupied()){button(desk,t('pause'),'desktop-pause');return}
  if(big.phase==='armed'){button(desk,t('stop'),'desktop-cancel');return}
  if(big.version)button(desk,t(big.phase==='ready'?'install':big.phase==='paused'?'resume':big.phase==='error'?'retry':'get'),big.phase==='ready'?'desktop-arm':'desktop-download');
  if(next){add(phase==='paused'?'resume':phase==='error'?'retry':'download','download');if(phase==='error'&&next.patch)add('full','full')}
  add('check','check');if(s.canImport)add('offline','offline');
  if(previous)button(actions,t('rollback')+' '+previous.version,'rollback');
  for(const mode of ['manual','check','auto']){
   const b=button(modes,t(mode==='check'?'mode':mode),mode==='check'?'check-mode':mode);
   b.disabled=settings.mode===mode;b.setAttribute('aria-pressed',String(b.disabled));
  }
 }
 async function refresh(cmd='status'){
  if(loading)return;loading=true;clearTimeout(timer);let delay=panel.open?2000:60000;
  try{
   if(cmd!=='status')notice='';
   const isMajor=cmd.startsWith('desktop-');
   const s=await request(isMajor?'status':cmd);if(!s.enabled)return;mount();
   if(isMajor){
    if(s.pending||s.busy||s.settings.locked)throw Error(t('conflict'));
    if(cmd==='desktop-arm'&&!window.confirm(t('confirm')+'\n'+big.path))return;
    await remote(cmd.slice(8));
    if(cmd==='desktop-arm'&&big.phase==='armed')window.close();
   }else if(!s.pending&&!s.settings.locked){
    if(cmd==='check'||(s.settings.mode!=='manual'&&Date.now()-lastCheck>21600000)){
     lastCheck=Date.now();await remote('check-'+s.settings.channel);
    }else if(occupied()||big.phase==='armed'||panel.open)await remote('status');
   }
   render(s);if(s.busy||occupied()||big.phase==='armed')delay=500;
  }catch(e){notice=e.message;el('p').textContent=notice;last=''}
  finally{loading=false;timer=setTimeout(()=>void refresh(),delay)}
 }
 void refresh();
}