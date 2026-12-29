// SPDX-License-Identifier: GPL-3.0-only
import {currentLanguage} from './workbench-language.mjs';
import {historyFor,round} from './visual-observe.mjs';
import {visionModel,iterate} from './visual-design.mjs';
import {viewSets} from './visual-capture.mjs';

const labels={
 studio:'摄影与海报|Photo and poster|撮影とポスター',boards:'画板|Artboard|アートボード',process:'调色|Grading|色調補正',viewport:'视口实帧|Live viewport|実際の表示',model:'模型|Model|モデル',canvas:'画布|Canvas|キャンバス',uv:'UV 展开稿|UV design|UV 展開図',channel:'材质通道|Channel|チャンネル',layer:'单层|Layer|レイヤー',
 air:'航空|Aircraft|航空機',ground:'地面|Ground|地上車両',sea:'海上|Naval|艦船',generic:'通用|General|汎用',
 current:'当前视口|Viewport|ビューポート',player:'玩家|Player|プレイヤー',front:'前|Front|前',rear:'后|Rear|後',
 left:'左|Left|左',right:'右|Right|右',top:'俯视|Top|上',bottom:'仰视|Bottom|下',series:'整组|Full set|一括',
 'front-left':'左前|Front left|左前','front-right':'右前|Front right|右前','rear-left':'左后|Rear left|左後','rear-right':'右后|Rear right|右後',
 color:'底色|Color|ベースカラー',roughness:'粗糙度|Roughness|粗さ',metallic:'金属度|Metallic|金属度',normal:'法线|Normal|法線',
 height:'高度|Height|高さ',emission:'自发光|Emission|発光',alpha:'不透明度|Opacity|不透明度',ao:'环境遮蔽|AO|環境遮蔽',
 auto:'自动|Auto|自動',sheet:'联系表|Contact sheet|一覧',compare:'对照|Comparison|比較',
 idle:'无候选|No candidate|候補なし',running:'进行中|Active|実行中',paused:'已暂停|Paused|一時停止中',takeover:'人工接管|Take over|引き継ぎ',
 kept:'已保留|Kept|採用済み',undone:'已撤销|Undone|取り消し済み',start:'新建候选|New candidate|候補を作成',
 pause:'暂停|Pause|一時停止',resume:'继续|Resume|再開',keep:'保留|Keep|採用',undo:'整轮撤销|Undo round|一括取り消し'
};
export function openVisual(hooks,observe){
  const doc=hooks.read(),id=doc?.id;
  const t=s=>{const a=(Object.hasOwn(labels,s)?labels[s]:String(s)).split('|');return a[{en:1,ja:2}[currentLanguage()]||0]||a[0]};
  if(!doc||!id)return alert(t('请先打开工程|Open a project first|プロジェクトを開いてください'));
  if(!document.querySelector('link[href="/visual-panel.css"]')){
    document.head.append(Object.assign(document.createElement('link'),{rel:'stylesheet',href:'/visual-panel.css'}));
  }
  const host=document.createElement('dialog');
  host.id='visual-review';
  const $=key=>host.querySelector('[data-v="'+key+'"]');
  const button=(k,l=k,cls='')=>'<button type="button" class="'+cls+'" data-v="'+k+'">'+t(l)+'</button>';
  const select=(k,l)=>'<label>'+t(l)+'<select data-v="'+k+'"></select></label>';
  const check=(k,l)=>'<label><input type="checkbox" data-v="'+k+'"> '+t(l)+'</label>';
  const input=(k,l,value='')=>'<label>'+t(l)+'<input data-v="'+k+'" value="'+value+'"></label>';
  host.innerHTML='<header><strong>'+t('视觉检查|Visual inspection|ビジュアルチェック')+'</strong><small data-v="revision"></small>'+
    button('pin','设为基准|Set reference|基準に設定','vr-push')+button('reshoot','复拍对照|Reshoot & compare|再撮影して比較')+
    '<a data-v="download" hidden>PNG ↓</a>'+button('close','✕')+'</header>'+
    '<div class="vr-body"><div class="vr-canvas"><div class="vr-stage"><small data-v="empty">'+
    t('拍摄后单击画面，可查看局部特写|Capture, then click the image for a close-up|撮影後、画像をクリックして拡大')+
    '</small><img data-v="image" hidden></div><div class="vr-strip" data-v="strip"></div></div><aside>'+
    '<div class="vr-grid">'+select('kind','来源|Source|対象')+select('size','长边|Long edge|長辺')+'</div>'+
    '<div data-v="model"><div class="vr-grid">'+select('vehicle','载具|Vehicle|機種')+select('view','机位|Camera|視点')+'</div>'+
    '<details><summary>'+t('取景与布光|Framing and light|構図と照明')+'</summary>'+
    select('forward','前进方向|Heading|進行方向')+input('subject','局部部件名|Part name|部品名')+
    check('edge','固定斜光|Grazing light|斜光')+check('transparent','透明背景|Transparent|透過背景')+'</details></div>'+
    '<div data-v="flat">'+select('channel','通道|Channel|チャンネル')+select('layer','图层|Layer|レイヤー')+
    check('guide','UV 结构线|UV outlines|UV ガイド')+'</div>'+
    select('slot','贴图组|Texture set|テクスチャセット')+
    '<div class="vr-bar">'+button('capture','拍摄|Capture|撮影','vr-action')+button('stop','中止|Cancel|中止')+'</div>'+
    '<section class="vr-read" data-v="analysis" hidden><div data-v="metrics"></div><div class="vr-palette" data-v="palette"></div><small data-v="hint"></small></section>'+
    '<details data-v="round"><summary>'+t('候选与视觉 AI|Candidate & vision AI|候補と画像 AI')+'</summary>'+
    '<p data-v="phase"></p><div data-v="scope"><label>'+t('目标|Goal|目標')+'<textarea rows="2" maxlength="640" data-v="goal"></textarea></label>'+
    input('rect','可写 UV · x y w h|Writable UV · x y w h|編集可 UV · x y w h','0 0 1 1')+
    input('exclude','保护 UV · x y w h|Protected UV · x y w h|保護 UV · x y w h')+
    check('add','允许新增图层|Allow new layers|レイヤー追加を許可')+check('selected','允许修改选中层|Edit selected layers|選択中のレイヤーを変更')+'</div>'+
    '<div class="vr-bar">'+['start','pause','resume','takeover','keep','undo'].map(k=>button(k)).join('')+
    button('auto','授权视觉试稿…|Authorize vision trial…|画像 AI を許可…')+'</div><p><small>'+
    t('默认离线。只有授权试稿才向 Codex 发送画面。|Offline by default. Only authorized trials send images to Codex.|通常はオフラインです。許可した場合のみ画像を Codex に送ります。')+
    '</small></p></details></aside></div><footer><output data-v="status"></output><small data-v="ref"></small><small data-v="cli" style="user-select:text"></small></footer>';
  document.body.append(host);
  $('cli').textContent='CLI · '+id+' --port '+location.port;
  const choices=(k,values)=>$(k).replaceChildren(...values.map(v=>Array.isArray(v)?new Option(v[1],v[0]):new Option(t(v),v)));
  const value=k=>$(k).value;
  const jobKey='chromove.reference.'+id;
  let baseline=[],state,controller,current,active=[];
  const notice=s=> $('status').textContent=s;
  const pin=items=>{
    baseline=items;
    $('ref').textContent=items.length?t('基准|Reference|基準')+' r'+items[0].revision+' × '+items.length:'';
    $('reshoot').disabled=!items.length;
    try{localStorage.setItem(jobKey,JSON.stringify(items.map(x=>x.id)))}catch{}
  };
  choices('kind',[...(document.getElementById('photo-workspace')?['studio']:[]),'model','viewport','uv','canvas','layer','channel']);
  choices('size',['1024','2048','4096','512']);
  choices('vehicle',['generic','air','ground','sea']);
  choices('view',['player','series','current','top','bottom','left','right','front','rear','front-left','front-right','rear-left','rear-right']);
  choices('forward',['auto','-z','+z','+x','-x']);
  choices('channel',['color','roughness','metallic','normal','height','emission','alpha','ao']);
  choices('slot',[doc.source.material,...Object.keys(doc.paint.textureSets||{})].map(s=>[s,s]));
  $('slot').value=hooks.slot();
  function configure(){
    const k=value('kind'),slot=value('slot');
    $('model').hidden=k!=='model';$('flat').hidden=k==='model';
    $('guide').parentElement.hidden=k!=='uv';$('channel').parentElement.hidden=k!=='channel';
    $('layer').parentElement.hidden=k!=='layer';
    const p=hooks.read().paint;
    const stack=p.imageDocuments?.[hooks.drawing()]??(slot===doc.source.material?p:p.textureSets?.[slot]);
    choices('layer',(stack?.layers||[]).map(l=>[l.id,l.name||l.id]));
  }
  $('kind').onchange=$('slot').onchange=configure;configure();
  function config(){
    const kind=value('kind'),view=value('view'),vehicle=value('vehicle');
    const q={kind,size:+value('size'),textureSet:value('slot')};
    if(kind==='model')Object.assign(q,{vehicle,views:view==='series'?viewSets[vehicle]:[view],
      subject:value('subject')||undefined,forward:value('forward')==='auto'?undefined:value('forward'),
      transparent:$('transparent').checked,lighting:$('edge').checked?'edge':'soft',points:[[.5,.5]]});
    else{
      if(kind==='layer')q.layerId=value('layer');
      if(kind==='channel')q.channel=value('channel');
      if(kind==='uv')q.uvGuide=$('guide').checked;
      if(kind!=='channel'&&hooks.drawing())q.documentId=hooks.drawing();
    }
    return q;
  }
  function display(item){
    current=item;
    const {meta:m,revision,width,height,url}=item,a=m.metrics;
    $('revision').textContent='r'+revision+'  ·  '+t(m.view)+'  ·  '+width+' × '+height;
    $('empty').hidden=true;$('image').hidden=false;$('image').src=url;
    $('download').hidden=false;$('download').href=url;$('download').download='Chromove-r'+revision+'-'+item.id+'.png';
    $('analysis').hidden=!a;
    for(const b of $('strip').children)b.setAttribute('aria-pressed',String(b.dataset.id===item.id));
    if(!a)return;
    const pct=n=>Math.round(n*1000)/10+'%';
    $('metrics').textContent=t('明度|Luminance|明るさ')+' '+a.mean.toFixed(1)+'    '+t('对比度|Contrast|コントラスト')+' '+a.contrast.toFixed(1)+'\n'+
      t('细节密度|Edge density|エッジ密度')+' '+pct(a.detail)+(a.delta?'    Δ '+pct(a.delta.fraction):'');
    $('palette').replaceChildren(...a.palette.map(v=>{
      const span=document.createElement('span');span.style.background=v.rgb;span.style.flex=v.fraction;span.title=v.rgb+' · '+pct(v.fraction);return span;
    }));
    const hit=m.points?.find(p=>p.surface);
    $('hint').textContent=[hit&&[hit.surface,hit.slot,hit.uv?.map(n=>n.toFixed(3)).join(', ')].filter(Boolean).join(' · '),
      t('单击画面补拍局部|Click for a detail shot|画像をクリックして拡大')].filter(Boolean).join('\n');
  }
  function show({frames,contact,ms,warnings=[]}){
    active=frames;
    const items=[...frames,...contact?[contact]:[]];
    $('strip').replaceChildren(...items.map(x=>{
      const b=document.createElement('button'),im=new Image();im.src=x.url;im.loading='lazy';b.dataset.id=x.id;
      b.append(im,t(x.meta.view)+' · r'+x.revision);b.onclick=()=>display(x);return b;
    }));
    display(contact||frames[0]);$('pin').disabled=!frames.length;
    if(warnings.length)notice(warnings.map(w=>t(w.view)+' · '+t('画面无效，可改用|No visible surface. Try|対象が見えません。別の視点')+' '+w.alternatives.map(t).join(' / ')).join(' · '));
    else if(ms)notice(ms+' ms');
  }
  function sync(s){
    state=s;
    const terminal=['idle','kept','undone'].includes(s.phase);
    $('phase').textContent=t(s.phase)+' · r'+s.revision+(s.goal?' · '+s.goal:'');
    $('start').hidden=$('scope').hidden=!terminal;
    $('pause').hidden=$('auto').hidden=s.phase!=='running'||s.needsResume;
    $('resume').hidden=terminal||s.phase==='running'&&!s.needsResume;
    $('takeover').hidden=terminal||s.phase==='takeover';
    $('keep').hidden=terminal||s.needsResume;
    $('undo').hidden=['idle','undone'].includes(s.phase);
  }
  async function job(fn){
    if(controller||hooks.read()?.id!==id)return;
    controller=new AbortController();$('stop').disabled=false;
    notice(t('处理中…|Working…|処理中…'));
    try{await fn(controller.signal)}
    catch(e){notice(t('未完成，请核对工程与参数|Check the project and settings|プロジェクトと設定を確認してください')+' · '+e.message)}
    finally{controller=null;$('stop').disabled=true}
  }
  const shoot=q=>job(async signal=>show(await observe(q,signal)));
  $('capture').onclick=()=>shoot(config());
  $('stop').onclick=()=>controller?.abort();
  $('pin').onclick=()=>job(async signal=>{
    const items=current?.meta.metrics?[current]:active;
    if(!items.length)return;
    const url='/api/projects/'+id+'/visual?pin='+items.map(x=>x.id).join(',');
    const res=await fetch(url,{method:'POST',signal,headers:{'Content-Type':'application/octet-stream','X-Chromove-Workspace':'visual'}});
    if(!res.ok)throw Error(String(res.status));
    pin(items);
  });
  $('reshoot').onclick=()=>shoot({before:baseline.map(x=>x.id)});
  $('image').onclick=e=>{
    const m=current.meta;
    if(!m.metrics)return;
    const r=e.target.getBoundingClientRect(),clamp=v=>Math.max(0,Math.min(.65,v-.175));
    const [x,y,w,h]=m.crop||[0,0,1,1];
    const q={...m.request,size:Math.max(2048,+value('size')),textureSize:undefined,
      crop:[x+w*clamp((e.clientX-r.left)/r.width),y+h*clamp((e.clientY-r.top)/r.height),.35*w,.35*h],points:[[.5,.5]]};
    if(m.camera&&m.kind!=='studio')Object.assign(q,{kind:'model'});
    if(m.camera&&m.kind!=='studio')Object.assign(q,{views:[{name:m.view,camera:m.camera}],poses:m.poses,lighting:m.lighting,subject:m.subject});
    shoot(q);
  };
  const box=s=>s.trim().split(/[,\s]+/).map(Number);
  for(const action of ['start','pause','resume','takeover','keep','undo'])$(action).onclick=()=>{
    if(controller&&['pause','takeover'].includes(action))controller.abort();
    const apply=()=>job(async signal=>{
      const q={action,requestId:crypto.randomUUID(),revision:state.revision,roundId:state.roundId};
      if(action==='start'){
        q.goal=value('goal');q.scope={slot:value('slot'),rect:box(value('rect')),allowAdd:$('add').checked,
          protectedRects:value('exclude').trim()?[box(value('exclude'))]:[],layerIds:$('selected').checked?hooks.selection():[]};
      }
      sync(await round(id,q,signal));await hooks.refresh();notice(t(state.phase));
    });
    if(controller&&['pause','takeover'].includes(action)){
      const timer=setInterval(()=>{if(!controller){clearInterval(timer);if(host.isConnected)apply()}},80);
    }else apply();
  };
  $('auto').onclick=()=>job(async signal=>{
    const provider=visionModel();
    if(!provider)throw Error(t('请先在创作助手连接可看图的 Codex|Connect a vision model in Assistant|アシスタントで画像対応の Codex に接続してください'));
    if(!confirm(t('画面可能包含私有素材。停止后再次发送需重新确认。将目标、可写层参数、模型实拍和 UV 发送给 Codex，最多 3 次计费用量。允许自动修改、保留或撤销本轮候选？|Images may show private assets. Stopping ends this permission. Send goal, editable layer parameters, renders and UV to Codex for up to 3 metered calls? Allow editing, keeping or undoing this round?|画像に非公開素材が含まれる場合があります。停止すると許可が終了します。目標、編集可能な設定、撮影画像と UV を Codex に送信します。最大 3 回の従量課金と、候補の自動編集・採用・取り消しを許可しますか？')+'\n'+provider.model)){notice('');return}
    const views={...config(),kind:'model',size:1024,...(+value('size')===4096?{textureSize:4096}:{})};
    if(!views.views||views.views.length<2)views.views=[...new Set([views.views?.[0]||'player','front-left','front-right','top'])];
    views.views=views.views.slice(0,5);
    await iterate({id,state,observe,views,signal,provider,progress(s,shot,message){sync(s);show(shot);if(message)notice(message)}});
    await hooks.refresh();
  });
  $('close').onclick=()=>host.close();
  host.onclose=()=>{controller?.abort();host.remove()};
  $('pin').disabled=true;$('reshoot').disabled=true;
  host.showModal();
  job(async signal=>{
    const [history,s]=await Promise.all([historyFor(id),round(id,{action:'status'},signal)]);
    sync(s);notice('');
    const frames=history.filter(x=>x.meta.metrics);
    let keys=[];
    try{keys=JSON.parse(localStorage.getItem(jobKey)||'[]')}catch{}
    pin(frames.filter(x=>keys.includes(x.id)).reverse());
    if(frames.length)show({frames:frames.slice(0,12)});
  });
}
