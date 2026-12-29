// SPDX-License-Identifier: GPL-3.0-only
import {textureIntent,loadSurfaceTargets} from './chromove-texture-intent.mjs';
import {workbenchBridge} from './chromove-workbench.mjs';
import {installCandidates} from './chromove-agent-candidates.mjs';
import {attachmentInput} from './chromove-composer.mjs';
import {installBrief} from './chromove-brief.mjs';
import {designStudio} from './chromove-design.mjs';
import {installConnections,connected} from './chromove-connections.mjs';
import {installUsage} from './chromove-usage.mjs';
import {installImages} from './chromove-images.mjs';
import {installDialog} from './chromove-dialog.mjs';
import {installAgentSettings} from './chromove-agents.mjs';
import {template} from './chromove-assistant-view.mjs';
import {floatingPanel} from './chromove-floating.mjs';
import {modes,states,types,current,active,localOrder,report,imageLayer} from './chromove-task-tools.mjs';

const messages={sensitive_text:'请勿在任务记录中填写密钥或本机路径',conflict:'工程已更新，请核对后继续',review_revision:'请先核对新的工程修订',stale_task:'任务已更新，请核对当前步骤',
  task_exists:'已有任务，请先接管或停止',locked:'贴花已锁定，请跳过或手动调整',hidden:'贴花已隐藏',stale_projection:'投射绑定已过期',
  permission_required:'权限未开放',missing_capability:'缺少依赖',capability_unavailable:'步骤依赖暂不可用',unsafe_undo:'后续已有修改，无法安全撤回',
  write_limit:'已达到本次写入上限',protected_or_outside_scope:'超出允许范围或存在保护区',missing_asset:'工程图片不存在',
  invalid_root:'请选择本机绝对目录',missing_manifest:'没有找到 skill.json',provenance_required:'请填写来源和许可记录',
  descriptor_changed:'描述已变更，请重新登记',version_mismatch:'版本已变更',invalid_manifest:'描述文件无效',usage:'参数无效或图层没有变化'};
const logNames={created:'建立任务',pause:'暂停',takeover:'手动接管',stop:'停止',resume:'继续',once:'委托一步',approve:'确认应用',adopt:'采用图片',
  prepared:'等待确认',committing:'开始写入',completed:'步骤完成',blocked:'步骤受阻',skip:'跳过',mode:'切换模式',note:'补充要求',undo:'撤回',retry:'重试',reopened:'重开待核对',resolve:'核对完毕'};
const short=e=>messages[e]||e;
const key='chromove.assistant.preferences.1';
const el=(tag,text,cls)=>{
  const item=document.createElement(tag);
  if(text!=null)item.textContent=text;
  if(cls)item.className=cls;
  return item;
};
function choice(s,options,value){
  s.replaceChildren(...options.map(([id,name])=>new Option(name,id)));
  s.value=value||'';
}
async function post(url,q){
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','X-Chromove-Workspace':'skills'},body:JSON.stringify(q)});
  const data=await response.json();
  if(!response.ok)throw Error(short(data.code)||'请求未完成');
  return data;
}
export function installAssistant(hooks){
  const pref={watch:'keep',mark:true,outline:true,select:true,frame:false,pace:650,opacity:100,hide:false,size:'standard'};
  try{Object.assign(pref,JSON.parse(localStorage.getItem(key)||'{}'));}catch{}
  const save=()=>{try{localStorage.setItem(key,JSON.stringify(pref));}catch{}};
  let task=null,mode='manual',project=null,tab='chat',pinned=false,skills,fetchSeq=0,locked=false,selection=null;
  const receipts=new Map();
  let hold=false;
  let target='',asset='',seenRevision=-1,suggestion=null;
  const panel=floatingPanel({save,preferences:pref,render});
  const {root,tree}=panel;
  panel.panel.innerHTML=template;
  const $=id=>tree.getElementById(id),query=s=>tree.querySelector(s);
  const pages=[...$('prefs').querySelectorAll(':scope > details')],pick=$('cm-pref-page');
  function preference(id){
    pick.value=id;
    for(const row of pages){
      row.hidden=row.id!==id;
      if(row.open===row.hidden)row.open=!row.hidden;
    }
  }
  for(const row of pages){
    pick.add(new Option(row.querySelector('summary').textContent,row.id));
    row.addEventListener('toggle',()=>{if(row.open&&row.hidden&&tab==='prefs')preference(row.id);});
  }
  pick.onchange=()=>{preference(pick.value);query('.column').scrollTop=0;};
  const style=document.createElement('style');
  style.textContent=`
  #prefs .cm-pref-bar{display:flex;align-items:center;justify-content:space-between;gap:14px;margin:0 0 12px;border-bottom:1px solid var(--line);padding-bottom:12px}
  #prefs .cm-pref-bar label{font-weight:600;color:var(--ink);white-space:nowrap;margin:0}
  #prefs .cm-pref-bar select{min-width:0;width:auto;flex:1;max-width:220px;padding:5px 9px;background:var(--inset);color:var(--ink);border-radius:7px}
  #prefs>details[open]{background:transparent;border:0;padding:0 2px;margin:0}
  #prefs #agent-list .item p{margin:2px 0 0}
  #prefs #agents>p:last-child{margin:8px 0 0;font-size:12px;line-height:1.6;color:var(--soft)}
  #prefs>details>summary{display:none}
  #prefs :is(input,button,select){border-radius:6px;min-height:28px}
  #prefs #agent-buttons{flex-wrap:wrap}
  #prefs #agent-hint{line-height:1.6;color:var(--soft)}
  `;tree.append(style);
  const autonomous=()=>!root.hidden&&tab==='home'&&mode==='autonomous'&&!$('confirm').checked&&
    $('writes').checkValidity()&&Number.isSafeInteger(Number($('writes').value))&&Number($('writes').value)>0;
  const candidates=installCandidates({...hooks,autonomous,
    busy:()=>images.phase!=='idle',blocked:()=>blocked(),visible:()=>tab==='home'&&!root.hidden,
    stage:q=>images.stage(q)});
  const workbench=workbenchBridge({...hooks,autonomous,session:()=>connected()?.session,mode:()=>mode,blocked:()=>blocked()||images.phase!=='idle',
    enabled:()=>!!hooks.execute&&connected()?.toolsReady,visible:()=>tab==='home'&&!root.hidden,
    limit:()=>$('writes').checkValidity()&&Number.isSafeInteger(Number($('writes').value))?Number($('writes').value):0});
  const dialog=installDialog(tree,{workbench,projectId:()=>project,candidates,
    sent:goal=>{if(goal?.file&&goal.file===attach.file)attach.clear();},
    settings(){page('prefs');$('agents').open=true;},
    adopt(command){
      if(brief.suggest(command)){
        if($('brief-panel').hidden)$('tools').click();
        return;
      }
      if(locked||active(task))throw Error('请先完成或停止当前任务');
      if(!layer())throw Error('请先在本地指令页选择目标贴花');
      if(selection||hooks.selection())throw Error('当前存在选区，请先取消选区并重新打开助手');
      const spec=localOrder(command,layer(),null);
      if(spec.type!=='transform'||spec.moves.some(m=>m.image))throw Error('只接收移动和缩放建议');
      $('confirm').checked=true;
      suggestion={command,target,revision:doc().revision};
      $('prompt').value=command;
      page('chat');$('prompt').focus();
      notice('建议尚未执行，请核对目标贴花和参数。');
    }
  });
  const agentSettings=installAgentSettings(tree,dialog);
  const blocked=()=>locked||active(task)&&!(task.mode==='manual'&&task.state==='paused'&&!task.intent&&!task.once);
  const brief=installBrief(tree,{...hooks,blocked,connected:()=>connected()?.id==='codex',
    ask:text=>{page('codex');$('question').value=text;$('question').focus();}
  });
  const attach=attachmentInput(tree,notice);
  const images=installImages(tree,{...hooks,blocked,continueEdit:()=>page('images'),target:()=>layer(),imported:id=>{syncTarget(tab==='home'?'':target,id);render();},
    note:(title,text)=>log(title,text),
    autonomous,
    phase(next,kind){
      if(tab!=='home')return;
      $('image-actions').hidden=next==='idle';
      if(next==='sending')log('图像服务','正在处理，等待结果');
      if(next==='result')log('已收到结果',kind==='vision'||kind==='chat'?'分析已完成':'图片已就绪');
      if(next!=='idle')requestAnimationFrame(()=>query('.column').scrollTop=query('.column').scrollHeight);
    }});
  const studio=designStudio({...hooks,mode:()=>mode,blocked});
  function design(id,recipient){studio.open(id,recipient);}
  $('design-open').onclick=()=>{
    const drawing=hooks.drawing(),id=$('image-source').value;
    design(drawing?'doc:'+drawing:id,!drawing&&layer()?.image===id?layer():null);
  };
  installConnections(tree,page,images);
  const usage=installUsage(tree,{images,clear(){
    agentSettings.close();images.close();studio.reset();
    suggestion=null;$('prompt').value='';notice();
  }});
  const btn=a=>query('[data-action="'+a+'"]');
  const dock=document.getElementById('assistant-tools'),launcher=document.getElementById('assistant-open');
  const topMode=document.getElementById('assistant-mode');
  const menu=document.getElementById('assistant-menu');
  const projectKey=()=>key+'.mode.'+project;
  const doc=()=>hooks.read();
  const layer=()=>doc()?.paint.layers.find(l=>l.id===target);
  function notice(text=''){$('notice').textContent=text;$('notice').hidden=!text;}
  function fail(e){notice(e.message||'任务操作失败');}
  function control(label,action,primary=false){
    const b=el('button',label,primary?'primary':'');
    b.type='button';b.disabled=locked;
    b.onclick=()=>void act(action);
    return b;
  }
  function syncTarget(id,picture){
    const d=doc();
    if(!d)return;
    target=d.paint.layers.some(l=>l.id===id&&imageLayer(l))?id:'';
    asset=picture&&Object.hasOwn(d.paint.assets,picture)?picture:'';
    choice($('target'),[['','选择图片贴花'],...d.paint.layers.filter(imageLayer).map(l=>[l.id,(l.projector?'3D · ':'2D · ')+l.name])],target);
    choice($('asset'),[['','选择素材'],...Object.entries(d.paint.assets).filter(([,a])=>a.purpose!=='selection').map(([id,a])=>[id,a.name||id.slice(0,8)])],asset);
    seenRevision=d.revision;
  }
  function open(options={}){
    if(!doc())return;
    if(project!==doc().id)connect(doc().id);
    const {id=hooks.layer(),picture=hooks.asset(),x,y}=options;
    syncTarget(id,picture);
    selection=options.clip??hooks.selection();
    if(!Array.isArray(selection)||selection.length!==4||!selection.every(n=>Number.isFinite(n)&&n>=0&&n<=1))selection=null;
    tab=options.tab==='codex'?'home':options.tab||(options.order||options.size==='mini'?'chat':'home');
    if(tab==='images')images.open(asset||layer()?.image);
    panel.open(options.size||(pref.size==='mini'?'standard':pref.size),x,y);
    if(options.order&&!active(task)){suggestion=null;$('prompt').value=options.order;}
    else if(active(task))$('prompt').value='';
    render();
    if(tab==='home')$('question').focus({preventScroll:true});
    if(!active(task)&&tab==='chat')$('prompt').focus({preventScroll:true});
    void refresh();
  }
  let previousMode=null;
  function syncTaskMode(){
    if(task?.proposal&&active(task)){
      previousMode??=mode;
      mode=task.mode;
      return;
    }
    if(previousMode!==null){
      mode=previousMode;previousMode=null;
      $('confirm').checked=true;
    }
    if(active(task))modeSave(task.mode);
  }
  function modeSave(value){
    mode=value;
    if(task?.proposal&&active(task))return;
    try{localStorage.setItem(projectKey(),mode);}catch{}
  }
  function connect(id){
    if(project!==id){
      if(project){agentSettings.close();images.close();studio.reset();usage.forgetInput();}
      candidates.clear();receipts.clear();externalState(false);attach.clear();$('events').replaceChildren();$('question').value='';$('tools').setAttribute('aria-expanded','false');
      previousMode=null;project=id;brief.connect(id);task=null;target=asset='';seenRevision=-1;selection=null;
      suggestion=null;$('prompt').value='';notice();mode='manual';tab='home';
      $('verify').checked=$('confirm').checked=true;
      $('writes').value='1';$('quality').value='balanced';
      try{const saved=localStorage.getItem(projectKey());if(Object.hasOwn(modes,saved))mode=saved;}catch{}
      if(!root.hidden)syncTarget(null,null);
      render();
    }
    void refresh();
  }
  async function refresh(){
    if(!project)return;
    const seq=++fetchSeq,id=project;
    try{
      const result=await post('/api/projects/'+id+'/tasks',{action:'status'});
      if(seq!==fetchSeq||id!==project)return;
      const incoming=result.task?.proposal&&result.task.id!==task?.id&&active(result.task);
      task=result.task;
      if(incoming&&!root.hidden&&tab==='chat'&&!$('prompt').value.trim())tab='tasks';
      syncTaskMode();
      render();
    }catch(e){if(id===project)fail(e);}
  }
  async function command(action,options={}){
    const id=project;
    if(!id||id!==doc()?.id)throw Error('工程已切换');
    const request={action,task:task?.id,version:task?.version,requestId:crypto.randomUUID(),revision:doc().revision,...options};
    const response=await post('/api/projects/'+id+'/tasks',request);
    if(id!==project)throw Error('工程已切换');
    if(task?.id!==response.task.id||response.task.version>=task.version)task=response.task;
    ++fetchSeq;
    syncTaskMode();
    render();
  }
  async function act(fn){
    if(locked)return;
    locked=true;notice();
    try{await fn();}
    catch(e){fail(e);void refresh();}
    finally{locked=false;render();}
  }
  async function setMode(value){
    if(!Object.hasOwn(modes,value))return;
    if(active(task))await command(value==='manual'?'takeover':'mode',{mode:value});
    modeSave(value);
    if(value==='manual'&&pref.hide)panel.close();
  }
  function safe(){
    if(hooks.editing())throw Error('请先结束画布上的编辑');
  }
  function log(title,detail='',locate){
    const row=el('article'),time=el('small',new Date().toLocaleTimeString('zh-CN',{hour12:false})+' · '+title);
    row.append(time,document.createTextNode(detail));
    if(locate){
      const b=el('button','定位');b.type='button';b.onclick=()=>void act(locate);row.append(b);
    }
    $('events').append(row);
    while($('events').childElementCount>64)$('events').firstChild.remove();
    const column=query('.column');column.scrollTop=column.scrollHeight;
    return row;
  }
  function externalState(value){
    hold=value;
    const button=$('external-switch');
    button.setAttribute('aria-pressed',String(hold));
    button.textContent=hold?'恢复外部':'暂停外部';
  }
  $('external-switch').onclick=()=>void act(async()=>{
    const id=project;
    const response=await post('/api/projects/'+id+'/tasks',{action:'external-hold',revision:doc().revision,hold:!hold});
    if(project===id)externalState(response.hold);
  });
  function accept(event){
    if(event.project!==project)return;
    if(event.warning){notice(event.warning);return;}
    externalState(event.hold);
    for(const item of event.rows){
      if(receipts.has(item.id))continue;
      const detail=[logNames[item.label]||item.label,({before:'检查原稿',adjust:'变换',after:'复查'})[item.step]||item.step,
        item.phase==='commit'?'已写入':''].filter(Boolean).join(' · ');
      const row=log(item.source,detail,item.layerId?()=>hooks.locate(item.slot,item.layerId):null);
      row.querySelector('small').textContent=new Date(item.at).toLocaleTimeString('zh-CN',{hour12:false})+' · '+item.source+' · r'+item.revision;
      row.dataset.entry=item.id;
      receipts.set(item.id,{row,item});
      if(receipts.size>64)receipts.delete(receipts.keys().next().value);
    }
  }
  function frame(target,phase){
    if(target.project!==project||!phase)return;
    const record=[...receipts.values()].reverse().find(({item})=>item.revision===target.revision&&
      (item.phase==='commit'||item.label==='completed'));
    if(!record)return;
    let tag=record.row.querySelector('output');
    if(!tag){tag=el('output');record.row.append(tag);}
    tag.textContent=' · '+phase;
  }
  async function dispatch(forced){
    const input=$('question'),text=input.value.trim(),d=doc(),file=attach.file;
    if(!text)throw Error('请描述想要完成的操作');
    if(!d||d.id!==project)throw Error('请先打开工程');
    if(active(task))throw Error('已有本机任务。请到「任务」处理，避免把新消息误当补充要求。');
    if(images.phase!=='idle')throw Error('请先核对或结束当前图像请求');
    // The composer routes every normal message to the same agent. Only
    // an explicit choice from + bypasses it; no keyword-based routing.
    if(!forced&&connected()){
      if($('preview-text').dataset.ready!=='true')throw Error('会话尚未就绪，请核对连接或等待上一轮结束');
      if(connected().id==='codex'){
        if(textureIntent(text)==='model'&&!hooks.selection()&&hooks.view()!=='asset'){
          notice('正在核对模型贴图…');
          await loadSurfaceTargets(hooks.read);notice();
          if(input.value.trim()!==text||file!==attach.file)throw Error('输入已变化，请重新核对');
        }
        const goal=candidates.snap(file,text);
        workbench.bind(goal);
        goal.auto=!!goal.surface&&autonomous()&&connected().toolsReady;
        if(!connected().toolsReady&&file)throw Error('当前版本未启用对话工具，请从 ＋ 选择「修改图片」或「分析图片」。');
        await dialog.preview(text,goal);return;
      }
      if(file)throw Error('当前连接不支持直接附图。');
      await dialog.preview(text);return;
    }
    if(!forced&&!connected()&&file)throw Error('请先连接 Codex，或从 ＋ 选择要使用的图像工具。');
    const kind=forced||'text';
    let ref=layer()?.image||asset;
    if(file){
      safe();
      const result=await hooks.write(d.id,{revision:d.revision,name:'对话参考图.png',data:file},false);
      if(project!==d.id||file!==attach.file)throw Error('附件或工程已更换，请重新确认');
      ref=result.asset.id;syncTarget('',ref);attach.clear();
    }
    if(kind==='layers'){
      if(!ref)throw Error('请粘贴图片或选择要拆层的贴花');
      studio.open(ref,layer()?.image===ref?layer():null,{split:true,text});
      log('智能拆层','请核对成稿和图层清单');input.value='';return;
    }
    if(!ref&&!['text','generate'].includes(kind))throw Error('请先选择图片贴花，或粘贴一张图片');
    if(!await images.compose(kind==='text'?'chat':kind,text,ref,true)){
      if(!forced){page('prefs');$('agents').open=true;}
      throw Error('请先连接 Codex 或配置支持此操作的模型。连接后可继续编辑原消息。');
    }
    if(doc()?.id!==d.id)throw Error('工程已切换');
    log('你',text);
    await images.prepare();
    if(images.phase!=='idle')input.value='';
    else notice($('image-status').textContent||'无法准备请求，请检查模型和图片');
  }
  $('preview-text').addEventListener('click',event=>{
    if(tab!=='home')return;
    event.stopImmediatePropagation();void act(dispatch);
  },true);
  $('attachment').addEventListener('change',event=>{
    const action=$('attachment').value;
    if(tab!=='home'||!action||action==='file')return;
    event.stopImmediatePropagation();$('attachment').value='';
    if(action==='layers'&&!$('question').value.trim())$('question').value='智能拆层';
    if(action==='vision'&&!$('question').value.trim())$('question').value='分析图片';
    if(action==='generate'&&attach.file)return notice('已添加参考图，请选择修改图片，或先移除附件再生成。');
    void act(()=>dispatch(action));
  },true);
  $('model-link').onclick=()=>{$('connection').click();};
  $('tools').onclick=()=>{const nav=query('nav');nav.hidden=!nav.hidden;$('brief-panel').hidden=nav.hidden;$('tools').setAttribute('aria-expanded',String(!nav.hidden));};
  $('home').onclick=()=>page('home');
  $('home').onpointerdown=e=>e.stopPropagation();
  document.getElementById('assistant-pause').onclick=()=>void act(()=>command('pause'));
  async function send(){
    const text=$('prompt').value.trim();
    if(!text)throw Error('请先填写指令');
    if(active(task)){
      await command('note',{text});
      $('prompt').value='';tab='chat';
      notice('已暂停并记录补充要求，继续前请手动核对。');
      return;
    }
    safe();
    const proposed=suggestion&&text===suggestion.command;
    if(proposed&&(target!==suggestion.target||doc().revision!==suggestion.revision))
      throw Error('目标或工程已改变，请重新核对并从 AI 对话页转入建议');
    const item=layer();
    const region=text==='检查选区';
    if(region&&!selection)throw Error('请先选择画布区域');
    if(region&&JSON.stringify(hooks.selection())!==JSON.stringify(selection))throw Error('选区已改变，请重新调出指令栏');
    const spec=region?{id:'region',type:'inspect'}:localOrder(text,item,asset);
    if(selection&&spec.type==='transform')throw Error('变换会影响整张贴花，请先取消选区并重新打开助手');
    const capture=spec.type==='capture';
    const verify=mode!=='manual'&&$('verify').checked&&spec.type==='transform';
    if(spec.type!=='inspect')spec.stop=!!proposed||$('confirm').checked;
    const steps=verify?[{id:'before',type:'inspect'},{...spec,needs:['before']},{id:'after',type:'inspect',needs:['adjust']}]:[spec];
    if(!$('writes').checkValidity()||!$('writes').value||!Number.isSafeInteger(Number($('writes').value)))throw Error('请输入非负整数作为本轮写入预算');
    const policy={maxWrites:Number($('writes').value),pace:Number(pref.pace)};
    const context={slot:doc().source.material,view:capture?'asset':hooks.view(),layers:capture||region?[]:[item.id],asset:asset||null,
      references:asset?[asset]:[],quality:$('quality').value,selection};
    await command('create',{steps,mode,policy,context});
    suggestion=null;$('prompt').value='';tab='tasks';
    if(task.state==='paused'&&task.version===1)await command(mode==='manual'?'once':'resume');
  }
  async function resume(){
    safe();
    const changed=doc().revision!==task.revision;
    if(changed&&!root.ownerDocument.defaultView.confirm('工程已从 r'+task.revision+' 更新到 r'+doc().revision+'。已核对目标与锁定状态，按新修订继续？'))return;
    await command(mode==='manual'?'once':'resume',{rebase:changed});
  }
  function line(title,status,detail,highlight=false){
    const row=el('div',null,'item'+(highlight?' current':''));
    if(status)row.append(el('b',status));
    row.append(el('strong',title));
    if(detail)row.append(el('p',detail));
    return row;
  }
  function stepName(node){
    return node.spec.type==='inspect'&&task.context.selection&&!task.context.layers.length?'检查选区':types[node.spec.type];
  }
  function records(){
    const list=$('tasks'),log=$('history'),notes=$('notes');
    list.replaceChildren();log.replaceChildren();notes.replaceChildren();
    if(!task){
      list.append(el('p','请从本地指令页选择贴花并执行本地指令。'));
      log.append(el('p','当前工程还没有任务记录。'));return;
    }
    const n=current(task);
    const d=doc(),stack=task.context.slot===d.source.material?d.paint:hooks.original?.()?.paint.textureSets?.[task.context.slot]??(hooks.original?.()?.source.material===task.context.slot?hooks.original().paint:null);
    const names=task.context.layers.map(id=>(stack?.layers??[]).find(l=>l.id===id)?.name||'图层已移除');
    const source=doc().paint.assets[task.context.asset]?.name;
    list.append(el('h3',names.length?task.context.slot+' · '+names.join('、'):(task.context.selection?'画布选区':source)||'当前工程'),el('small','r'+task.revision+'　写入 '+task.writes+' / '+task.policy.maxWrites));
    if(task.proposal)list.append(el('p',task.version===1?'本机 CLI 提案 · 尚未执行。继续后逐项确认，切换自主模式可连续调整。':'本机 CLI 提案 · '+task.proposal.id));
    if(task.error)list.append(el('p',short(task.error)));
    for(const [i,v] of task.nodes.entries()){
      const targetName=task.proposal&&v.spec.moves?.length===1?(stack?.layers??[]).find(l=>l.id===v.spec.moves[0].id)?.name:null;
      const row=line((i+1)+'　'+(targetName||stepName(v)),states[v.state],report(v),v===n);
      if(v.route?.selected)row.append(el('small',v.route.selected.id+' · '+v.route.selected.version));
      list.append(row);
    }
    for(const event of [...task.events].reverse()){
      const v=task.nodes.find(a=>a.spec.id===event.step);
      const row=line((logNames[event.event]||event.event)+(v?' · '+stepName(v):''),'r'+event.revision,
        event.code?short(event.code):event.event==='completed'&&v?report({spec:{type:event.kind??v.spec.type,moves:[]},output:event,receipt:event.changes?event:event.added!=null?{...event,ids:[]}:null}):'');
      row.prepend(el('time',new Date(event.at).toLocaleTimeString('zh-CN',{hour12:false})));
      log.append(row);
    }
    for(const note of task.notes)notes.append(line('补充要求','待人工核对',note.text));
  }

  function controls(){
    const actions=$('actions'),n=current(task);
    actions.replaceChildren();
    const add=(...args)=>actions.append(control(...args));
    const step=n?.spec.id;
    if(active(task)){
      if(task.state==='awaiting_approval')add('确认应用',()=>{safe();return command('approve',{step});},true);
      if(task.state==='awaiting_asset')add('采用所选图片',()=>{
        if(!asset)throw Error('请先在本地指令页选择工程图片');
        return command('adopt',{step,asset});
      },true);
      if(task.state==='uncertain')add('核对结果',()=>{
        if(root.ownerDocument.defaultView.confirm('是否已经核对工程和素材库？本步将标为跳过，保留已写入的内容。'))return command('resolve',{reviewed:true});
      });
      if(['paused','failed'].includes(task.state))add(mode==='manual'?'委托一步':task.state==='failed'?'重试':'继续',resume,true);
      if(task.state==='running')add('暂停',()=>command('pause'));
      if(['awaiting_asset','awaiting_approval','failed','paused'].includes(task.state))add('跳过',()=>command('skip',{step}));
      if(mode!=='manual'&&task.state!=='uncertain')add('接管',()=>setMode('manual'));
      add('停止',()=>command('stop'));
    }else if(task?.state==='done'){
      const last=task.nodes.find(v=>v.spec.type==='transform'&&v.receipt?.revision===task.revision);
      if(last&&doc()?.revision===task.revision)add('撤回本次调整',()=>{safe();return command('undo',{step:last.spec.id});});
      if(!['home','chat','images','codex'].includes(tab))add('新指令',()=>{page('chat');$('prompt').focus();});
    }
  }
  function render(){
    candidates.refresh();
    const live=active(task);
    topMode.value=mode;
    dock.hidden=!project||pref.hide&&mode==='manual';
    launcher.dataset.state=task?.state||'idle';
    const external=task?.proposal?'外部提案':'助手';
    launcher.textContent=live?external+' · '+states[task.state]:'AI 助手';
    document.getElementById('assistant-pause').hidden=task?.state!=='running';
    launcher.title='创作助手 · Alt+Enter'+(task?' · '+states[task.state]:'');
    launcher.setAttribute('aria-expanded',String(!root.hidden));
    if(root.hidden||tab!=='prefs'){usage.forgetInput();$('api-key').value='';}
    if(root.hidden)return;
    if(doc()?.revision!==seenRevision)syncTarget(target,asset);
    $('mode').value=mode;
    const mini=pref.size==='mini',wide=pref.size==='wide';
    const count=task?.nodes.filter(v=>['done','skipped'].includes(v.state)).length;
    $('state').textContent=task?states[task.state]+' · '+count+'/'+task.nodes.length:'本机工具';
    if(tab==='codex'&&!mini)$('state').textContent=live?'本地 · '+$('state').textContent:'创作对话';
    const step=current(task);
    $('state').title=step?stepName(step):'';
    if(mini&&step)$('state').textContent+=' · '+stepName(step);
    $('chat-context').textContent=selection?'当前选区 · 未附图':layer()?.name?'当前图层 · '+layer().name+' · 未附图':'未附加工程内容';
    $('selection').textContent=selection?'选区范围　'+selection.map(v=>Math.round(v*100)+'%').join(' / '):'';
    for(const b of tree.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(tab===b.dataset.tab));
    for(const id of ['chat','codex','images','tasks','history','prefs'])$(id).hidden=id!==tab;
    const home=tab==='home';
    $('home').hidden=home;
    for(const option of $('attachment').querySelectorAll('.home-only'))option.hidden=!home;
    root.toggleAttribute('data-home',home);$('timeline').hidden=!home;
    const inSettings=tab==='prefs';
    query('nav').hidden=inSettings||home&&$('tools').getAttribute('aria-expanded')!=='true';
    $('brief-panel').hidden=inSettings||home&&query('nav').hidden;
    $('tools').hidden=inSettings;
    query('.strip').hidden=inSettings&&!live&&!mini;
    btn('prefs').setAttribute('aria-pressed',String(inSettings));
    $('welcome-line').hidden=!!task||!!$('answers').childElementCount;
    if(home){
      $('codex').hidden=false;$('tasks').hidden=!task;
      $('images').hidden=images.phase==='idle'&&!$('image-status').textContent;
      $('state').textContent=live?states[task.state]+' · '+count+'/'+task.nodes.length:'会话';
      if(images.phase==='review')images.sync();
      if(images.phase==='idle'&&$('image-status').textContent)$('images').hidden=false;
    }
    if(tab==='images'&&!mini){
      images.sync();
      if(!live)$('state').textContent='图像处理';
    }
    $('image-actions').hidden=mini||tab!=='images'&&!(home&&images.phase!=='idle');
    $('verify').disabled=mode==='manual';
    $('confirm').disabled=mode!=='autonomous'||!!suggestion;
    if(mode!=='autonomous'||suggestion)$('confirm').checked=true;
    $('examples').hidden=!!live;
    const options=['检查贴花',layer()?.projector?'右移 0.1':'右移 5%','缩放至 85%'];
    if(asset)options.push('保存素材','替换图片');
    if(selection)options.splice(0,options.length,'检查选区','检查贴花');
    $('examples').replaceChildren(...options.map(label=>control(label,()=>{
      suggestion=null;$('prompt').value=label;$('prompt').focus();
    })));
    $('prompt').placeholder=live?'补充要求并暂停核对':layer()?.projector?'右移 0.1 缩放至 85%':'右移 5% 缩放至 85%';
    $('send').textContent=live?'补充':suggestion?'核对步骤':'执行';
    $('send').disabled=locked||task?.state==='uncertain';
    query('form').hidden=!mini&&tab!=='chat';
    $('dialog-actions').hidden=mini||!['codex','home'].includes(tab);
    if(home)$('chat-context').textContent=selection?'已选范围 · 不自动附图':layer()?.name?'目标 · '+layer().name:asset?'参考 · '+doc()?.paint.assets[asset]?.name:'';
    $('options').hidden=!!live||!(tab==='chat'||home&&mode==='autonomous');
    $('options').querySelector('summary').textContent=home?
      '自主写入 · '+(autonomous()?'每轮可自动应用，外发仍需确认':'写入前停下确认'):'本次任务选项';
    if(!panel.pop())pinned=false;
    btn('pin').hidden=!panel.pop()||!window.arachneDesktop?.pinAssistant;
    btn('pin').setAttribute('aria-pressed',String(pinned));
    btn('detach').textContent=panel.pop()?'↙':'↗';
    btn('detach').setAttribute('aria-label',btn('detach').title=panel.pop()?'停靠到工作台':'独立窗口');
    btn('mini').textContent=mini?'+':'−';
    btn('mini').setAttribute('aria-label',btn('mini').title=mini?'恢复标准窗口':'迷你指令栏');
    btn('expand').setAttribute('aria-pressed',String(wide));
    root.style.opacity=pref.opacity/100;
    query('aside').hidden=!wide||tab==='images'||inSettings;
    if(wide&&tab!=='images'){
      const images=Object.entries(doc().paint.assets).filter(([,a])=>a.purpose!=='selection');
      choice($('candidate'),[['','选择素材'],...images.map(([id,a])=>[id,a.name||id.slice(0,8)])],asset);
      const compare=$('compare');compare.replaceChildren();
      for(const [id,caption] of [[layer()?.image,'当前贴花'],[asset,'工程图片']]){
        const fig=el('figure');
        if(id){
          const img=el('img');img.alt=caption;img.src=hooks.url(id);fig.append(img);
        }
        if(!id)fig.append(el('div','未选择','placeholder'));
        fig.append(el('figcaption',caption+' · '+(doc().paint.assets[id]?.name||'未选择')));
        compare.append(fig);
      }
      const a=doc().paint.assets[layer()?.image],b=doc().paint.assets[asset];
      const size=v=>v?v.width+' × '+v.height+' px':'未选择';
      $('summary').replaceChildren(line('图片尺寸','',size(a)+'　/　'+size(b)));
      if(a&&b&&layer().image!==asset&&!active(task))$('summary').append(control('准备替换当前贴花',()=>{
        page('chat');$('prompt').value='替换图片';$('prompt').focus();
      }));
    }
    records();controls();
  }
  function displaySkills(){
    const view=$('skills');
    view.replaceChildren();
    if(!skills)return;
    const filter=$('filter').value.toLowerCase();
    for(const r of skills.registrations){
      const m=r.metadata;
      if(![r.id,r.version,r.source,...m?.stages??[],...m?.requires??[]].join(' ').toLowerCase().includes(filter))continue;
      if($('skill-stage').value&&!m?.stages.includes($('skill-stage').value))continue;
      const issue=skills.issues.find(v=>v.key===r.key);
      const status=!r.enabled?'off':issue?'blocked':'match';
      if($('skill-state').value&&status!==$('skill-state').value)continue;
      const row=line(r.id+' · '+r.version,status==='off'?'已禁用':issue?'缺少条件':'可匹配 · 手动交接',
        issue?[short(issue.code),...issue.missing??[],...issue.denied??[]].join(' · '):r.duplicate?'启用将切换同名版本':'');
      const controls=el('div',null,'buttons');
      for(const [verb,label] of [[r.enabled?'disable':'enable',r.enabled?'禁用':'启用'],['remove','移除登记']]){
        const b=el('button',label);
        b.onclick=()=>void act(()=>registry(verb,r.key));
        controls.append(b);
      }
      row.append(el('p',r.source+' · '+(m?.stages.join('、')||'启用后核对描述')));
      if(m){
        const detail=el('details');
        detail.append(el('summary','输入、输出与权限'));
        for(const [title,items] of [['输入',m.inputs],['输出',m.outputs],['依赖',m.requires],['权限',m.permissions]])
          detail.append(el('p',title+'　'+(items.join('、')||'无')));
        detail.append(el('p',issue?'请核对本机能力与授权，更换版本后重新登记。':'连接由外部智能体管理，工作台不执行私人脚本。'));
        row.append(detail);
      }
      row.append(controls);view.append(row);
    }
    if(!view.childElementCount)view.append(el('p',filter?'无匹配项':'未登记外部技能'));
  }
  async function registry(action,key){
    const input={action,key};
    if(action==='add')for(const id of ['root','source','license'])input[id]=$(id).value.trim();
    skills=await post('/api/automation/skills',input);
    const stage=$('skill-stage'),old=stage.value;
    const labels={preview:'预览',poster:'海报',texture:'贴图',asset:'素材',design:'设计',export:'导出'};
    stage.replaceChildren(new Option('全部用途',''),...[...new Set(skills.registrations.flatMap(r=>r.metadata?.stages||[]))].map(v=>new Option(labels[v]||v,v)));
    stage.value=old;if(stage.selectedIndex<0)stage.selectedIndex=0;
    if(action==='add')for(const id of ['root','source','license'])$(id).value='';
    displaySkills();
  }
  $('catalog').ontoggle=()=>{if($('catalog').open)void act(()=>registry('list'));};
  $('filter').oninput=$('skill-stage').onchange=$('skill-state').onchange=displaySkills;
  $('skill-refresh').onclick=()=>void act(()=>registry('list'));
  btn('register').onclick=()=>void act(()=>registry('add'));
  for(const id of ['watch','mark','outline','select','frame','pace','opacity','hide']){
    const node=$(id),field=node.type==='checkbox'?'checked':'value';
    node[field]=pref[id];
    node.oninput=()=>{
      pref[id]=['pace','opacity'].includes(id)?Number(node.value):node[field];
      save();render();
    };
  }
  $('confirm').onchange=$('writes').onchange=render;
  $('target').onchange=()=>{target=$('target').value;render();};
  $('candidate').onchange=()=>{asset=$('candidate').value;$('asset').value=asset;render();};
  $('asset').onchange=()=>{asset=$('asset').value;render();};
  for(const m of [topMode,$('mode')])m.onchange=()=>void act(()=>setMode(m.value));
  function page(value){
    if(value==='codex')value='home';
    if(value==='home')$('tools').setAttribute('aria-expanded','false');
    tab=value;query('.column').scrollTop=0;
    if(value==='prefs'){
      const refresh=$('agents').open;
      preference(panel.pop()?'interaction':'agents');
      usage.refresh();if(refresh&&$('agents').open)$('agents').ontoggle?.();
    }
    if(value==='images')images.open(asset||layer()?.image,false);
    if(pref.size==='mini')panel.shape('standard');
    render();
  }
  for(const b of tree.querySelectorAll('[data-tab]'))b.onclick=()=>page(b.dataset.tab);
  btn('prefs').onclick=()=>page(tab==='prefs'?'home':'prefs');
  btn('close').onclick=()=>{candidates.hide();panel.close();render();};
  btn('mini').onclick=()=>{panel.shape(pref.size==='mini'?'standard':'mini');render();};
  btn('expand').onclick=()=>{panel.shape(pref.size==='wide'?'standard':'wide');render();};
  btn('detach').onclick=()=>{try{
    if(panel.pop())panel.dock();else{if(pref.size==='mini')panel.shape('standard');panel.detach();}
  }catch(e){fail(e);}};
  btn('pin').onclick=()=>void act(async()=>{pinned=await window.arachneDesktop.pinAssistant(!pinned);});
  $('prompt').oninput=()=>{if(suggestion){suggestion=null;notice();render();}};
  query('form').onsubmit=e=>{e.preventDefault();void act(send);};
  launcher.onclick=()=>{if(root.hidden)open();else if(panel.pop())panel.open();else btn('close').click();};
  menu.onclick=()=>{document.getElementById('window-menu').open=false;open();};
  panel.panel.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.key==='Escape'&&!e.isComposing){e.preventDefault();btn('close').click();}
  });
  let pointer;
  window.addEventListener('pointermove',e=>{if(e.target.closest?.('#workspace'))pointer=[e.clientX,e.clientY];},{passive:true});
  window.addEventListener('keydown',e=>{
    // Shadow controls handle Enter, IME and search before panel keydown stops bubbling.
    if(e.target===root){
      if(e.key==='Enter'&&!e.altKey)return;
      if(e.key==='Escape'&&!e.isComposing){e.preventDefault();btn('close').click();}
      e.stopPropagation();return;
    }
    if(e.altKey&&e.key==='Enter'&&!e.isComposing&&!e.repeat&&doc()&&!document.querySelector('dialog[open]')&&
       !e.target.closest?.('input,textarea,select,[contenteditable]')){
      e.preventDefault();e.stopPropagation();
      const region=hooks.selection();
      const rect=region&&document.querySelector('.area-selection-overlay:not([hidden]) .uv-selection-border')?.getBoundingClientRect();
      const [x,y]=rect?[rect.left,rect.bottom]:pointer??[innerWidth/2-180,innerHeight/2];
      open({size:'mini',x:x+12,y:y+12,order:region?'检查选区':undefined});
    }
  },true);
  return {connect,open,design,refresh,accept,frame,preferences:pref,
    followLayer(){
      if(root.hidden||tab!=='home'||active(task)||locked||images.phase!=='idle'||project!==doc()?.id)return;
      syncTarget(hooks.layer(),hooks.asset());
      selection=hooks.selection();render();
    },
    sync(){if(!root.hidden&&doc()?.revision!==seenRevision)render();}};
}
