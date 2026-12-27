import {faces} from './element-fonts.mjs';
// SPDX-License-Identifier: GPL-3.0-only
import {management,personalRequest} from './element-personal-ui.mjs';
import {lookup,traits,picturePreview} from './element-assistant.mjs';
import {catalog,thumbnail,parameters} from './element-catalog.mjs';
import {currentLanguage} from './workbench-language.mjs';
const text=(zh,en,ja)=>({en,ja})[currentLanguage()]||zh;
export const elementTitle=()=>text('元素','Element','要素');
export const elementDrag='application/x-chromove-element';
const names={subtitle:["副标题","Subtitle","副題"],count:['数量','Count','個数'],rows:['行数','Rows','行数'],seed:['种子','Seed','シード'],size:['大小','Size','大きさ'],motif:['形状','Motif','形状'],bend:['曲度','Bend','曲率'],serial:['编号','Number','番号'],text:['文字','Text','文字'],base:['主色','Base','基本色'],accent:['强调色','Accent','強調色'],ink:['文字色','Ink','文字色'],slant:['斜度','Slant','傾き'],gap:['间距','Gap','間隔'],font:['字体','Font','フォント'],tracking:['字距','Spacing','字間'],opacity:['不透明度','Opacity','不透明度']};
function paramLabel(k){
 const id=k.replace(/[^0-9]/g,'');
 return k.startsWith('color')?['颜色 '+id,'Color '+id,'色 '+id]:['文字 '+id,'Text '+id,'文字 '+id];
}
const el=(tag,cls='',content='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=content;return e};
const image=(def,values,angle)=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(thumbnail(def,values,angle));
const btn=(name,click)=>{const b=el('button','',name);b.type='button';b.onclick=click;return b;};
function installStyle(){
 if(document.getElementById('cm-elements-css'))return;
 const link=el('link');link.id='cm-elements-css';link.rel='stylesheet';link.href=new URL('./element-shelf.css',import.meta.url).href;document.head.append(link);
}
export function elementShelf({read,place,close,documentId,saveElementImage,canArm}){
 installStyle();
 const target=()=>({project:read(),canvasId:documentId()});
 const root=el('section','cm-elements'),list=el('div','ce-list'),form=el('form','ce-form'),status=el('output','ce-status');
 const caption=el('div','ce-description');caption.style.cssText='font-size:12px;color:#c4c4c6;line-height:1.35;overflow-wrap:anywhere';
 const preview=el('img','ce-proof'),fields=el('div','ce-fields'),footer=el('div','ce-foot');
 root.setAttribute("translate","no");
 const apply=btn(text('置入画布','Place','配置'),()=>{});apply.type='submit';apply.className='ce-apply';
 const save=btn(text('存入项目库','Save to project','プロジェクトに保存'),()=>void insert('save'));
 save.className='ce-save';
 const personal=btn(text('存为预设','Save preset','プリセット保存'),()=>{manage.tools.value='preset';manage.tools.onchange()});
 personal.title=text('在个人库保留可调参数','Save parameters to personal library','個人ライブラリに設定を保存');
 const reset=btn(text('重置','Reset','リセット'),()=>choose(active));
 const top=el('div','ce-bar');
 let active=catalog[0],values={},angle=0,size=48,busy=false,query='',projectId,language='';
 const links=el('div','ce-links'),mode=el('select'),sources=el('select'),also=el('details','ce-boards'),boards=el('div','ce-options');
 mode.setAttribute('aria-label',text('置入方式','Placement mode','配置方法'));
 for(const [value,label] of [['copy',text('独立置入','Independent','個別に配置')],['linked',text('新建关联源稿','New linked source','共有元を作成')],['reuse',text('复用已有画布','Link existing canvas','既存キャンバスを参照')]])mode.add(new Option(label,value));
 sources.setAttribute('aria-label',text('源画布','Source canvas','元キャンバス'));
 also.append(el('summary','',text('同时置入其他画板','Also place on other boards','他のボードにも配置')),boards);
 links.append(mode,sources,also);
 let lastSource='';
 function refreshLinks(){
  const {project,canvasId}=target(),docs=project?.paint?.imageDocuments??{};
  const state=project?.id+'|'+project?.revision+'|'+canvasId;
  if(lastSource!==state){
   const selected=sources.value,used=new Set(Object.values(docs).flatMap(d=>d.layers.flatMap(l=>l.embedded?[l.embedded.documentId]:[])));
   lastSource=state;sources.replaceChildren(new Option(text('选择源画布','Choose source','元を選択'),''));
   for(const [id,d] of Object.entries(docs))if(id!==canvasId)sources.add(new Option(d.name+' · '+d.width+'×'+d.height+' · '+id.slice(0,4),id));
   if(selected&&docs[selected]&&selected!==canvasId)sources.value=selected;
   boards.replaceChildren();
   for(const [id,d] of Object.entries(docs))if(id!==canvasId&&!used.has(id)){
    const label=el('label'),c=el('input');c.type='checkbox';c.value=id;label.append(c,document.createTextNode(d.name+' · '+d.width+'×'+d.height));boards.append(label);
   }
  }
  const hasCanvas=!!docs[canvasId];
  if(saveElementImage&&!hasCanvas)mode.value='copy';
  links.hidden=!!saveElementImage&&!hasCanvas;
  const reuse=mode.value==='reuse';
  save.hidden=!saveElementImage||reuse||!hasCanvas&&!canArm?.();
  personal.hidden=reuse||!active||active.category==='personal';
  apply.textContent=hasCanvas||!saveElementImage?text('置入画布','Place','配置'):canArm?.()?text('直接贴放','Place on model','モデルに配置'):save.textContent;
  const width=fields.querySelector('[data-param=width]')?.parentElement;
  sources.hidden=!reuse;also.hidden=mode.value==='copy'||!boards.childElementCount;
  for(const c of boards.querySelectorAll('input')){c.disabled=reuse&&c.value===sources.value;if(c.disabled)c.checked=false;}
  for(const label of fields.children)label.hidden=reuse&&!['angle','width'].includes(label.lastElementChild.dataset.param);
  if(width&&!hasCanvas&&saveElementImage)width.hidden=true;
  form.hidden=!reuse&&!active;list.hidden=reuse;preview.hidden=reuse;caption.hidden=reuse;
  if(reuse){clearTimeout(timer);controller?.abort();serial++;apply.disabled=!sources.value;}
 }
 mode.onchange=()=>{refreshLinks();if(mode.value!=='reuse'&&active)redraw();};
 sources.onchange=refreshLinks;
 const tiles=new Map();
 const drag=(node,def)=>{
  node.draggable=true;
  node.ondragend=e=>{cancelAnimationFrame(node._defer);root.classList.remove('ce-drag');if(e.dataTransfer?.dropEffect==='copy')close?.();};
  node.ondragstart=e=>{
   try{
    clearTimeout(timer);controller?.abort();serial++;
    const doc=read();if(!doc||busy)throw Error();
    const body=payload(def);
    e.dataTransfer.setData(elementDrag,JSON.stringify({project:doc.id,revision:doc.revision,body}));
    e.dataTransfer.effectAllowed='copy';
    if(close){node._defer=requestAnimationFrame(()=>{if(root.isConnected)root.classList.add('ce-drag');});}
   }catch{e.preventDefault();}
  };
 };
 function payload(def){
  const chosen=def===active;
  const shared={mode:mode.value,rotationDeg:chosen?angle:0,percent:chosen?size:48,language:currentLanguage()};
  if(shared.mode!=='copy')shared.also=Array.from(boards.querySelectorAll('input:checked:not(:disabled)'),c=>c.value);
  if(shared.mode==='reuse')return {...shared,sourceId:sources.value};
  return {...shared,element:{id:def.id,version:def.version},values:parameters(def,chosen?values:{}),rotationDeg:chosen?angle:0,percent:chosen?size:48,language:currentLanguage()};
 }
 async function assetFile(project,data,def){
  const [w,h]=def.viewBox,rad=data.rotationDeg*Math.PI/180,c=Math.abs(Math.cos(rad)),s=Math.abs(Math.sin(rad));
  const W=w*c+h*s,H=h*c+w*s,k=4096/Math.max(W,H);
  const res=await fetch('/api/projects/'+project.id+'/paint/elements',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({op:'preview',revision:project.revision,element:data.element,values:data.values,language:data.language,
    rotationDeg:data.rotationDeg,widthPx:Math.max(16,w*k)})});
  const result=await res.json();
  if(!res.ok)throw Error(result.error);
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(W*k));canvas.height=Math.max(1,Math.round(H*k));
  const img=new Image();
  img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(result.svg.replace('<svg ','<svg width="'+canvas.width+'" height="'+canvas.height+'" '));
  await img.decode();
  canvas.getContext('2d').drawImage(img,0,0);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!blob)throw Error(text('生成失败','Render failed','生成失敗'));
  return new File([blob],def.name[data.language]+'.png',{type:'image/png'});
 }
 async function insert(action){
  if(busy||!active&&mode.value!=='reuse')return;
  try{
   clearTimeout(timer);controller?.abort();serial++;busy=true;apply.disabled=true;status.textContent='…';
   const {project,canvasId}=target();
   if(saveElementImage&&(action==='save'||!project?.paint.imageDocuments?.[canvasId])){
    if(!project||mode.value==='reuse')throw Error(text('请先打开工程','Open a project first','プロジェクトを開いてください'));
    const arm=action!=='save'&&canArm?.(),origin={id:project.id,revision:project.revision};
    const file=await assetFile(origin,payload(active),active);
    if(!root.isConnected||lifetime.signal.aborted)return;
    await saveElementImage(file,origin,arm);
    status.textContent=text('已存入项目库','Saved to project','保存しました');
    return;
   }
   await place(payload(active));
   status.textContent=text('已置入','Placed','配置しました');close?.();
  }catch(e){status.textContent=e.message;}
  finally{busy=false;apply.disabled=false;}
 }
 let timer,controller,serial=0;
 function redraw(){
  clearTimeout(timer);controller?.abort();
  const tick=++serial;if(mode.value==='reuse'){refreshLinks();return;}
  try{
   if(!Number.isFinite(angle)||!Number.isFinite(size))throw Error(text('请输入数值','Enter a value','数値を入力'));
   delete preview.dataset.native;preview.src=image(active,values,angle);preview.hidden=false;
   if(active.nodes?.some(n=>n.kind==='picture')){
    picturePreview(active,values,angle).then(url=>{if(tick===serial&&!preview.dataset.native)preview.src=url}).catch(()=>{if(tick===serial)status.textContent=text('图片读取失败','Image unavailable','画像を読み込めません')});
   }
   status.textContent='';apply.disabled=busy;
   const {project,canvasId}=target(),doc=project?.paint?.imageDocuments?.[canvasId];
   if(doc&&Object.values(active.params).some(p=>p.type==='text'))timer=setTimeout(async()=>{
    if(tick!==serial||target().project?.revision!==project.revision||!root.isConnected||root.hidden||busy)return;
    controller=new AbortController();
    try{
     const {percent,...data}=payload(active);
     const response=await fetch('/api/projects/'+project.id+'/paint/elements',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...data,op:'preview',revision:project.revision,documentId:canvasId,widthPx:Math.round(doc.width*percent/100)}),signal:controller.signal});
     const result=await response.json();
     const now=target();
     if(tick!==serial||busy||now.project?.revision!==project.revision||now.project?.id!==project.id||now.canvasId!==canvasId)return;
     if(response.ok){
      preview.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(result.svg);
      preview.dataset.native='true';
      if(result.glyphs?.missing.length)status.textContent=text('缺字 ','Missing ','未収録 ')+result.glyphs.missing.slice(0,4).map(c=>'U+'+c.codePointAt(0).toString(16).toUpperCase()).join(' ');
      else if(result.glyphs?.fallback.length)status.textContent=text('部分字使用思源黑体','Source Han fallback','一部を源ノ角ゴシックで表示');
      else if(result.warnings.includes("clipped"))status.textContent=text('部分超出画布','Clipped','一部が範囲外');
     }else if(response.status!==409)status.textContent=result.error;
    }catch{}
   },230);
  }catch(e){preview.hidden=true;status.textContent=e.message;apply.disabled=true;}
 }
 function input(label,key,s,value,onchange){
  const field=el('label'),control=el(s.type==='choice'?'select':'input');
  if(s.type==='choice')for(const v of s.choices)control.add(new Option(({plexMono:'Plex Mono',sourceHan:'Source Han',dot:text('圆点','Dot','丸'),diamond:text('菱形','Diamond','菱形'),star:text('星形','Star','星'),hex:text('六角','Hex','六角'),petal:text('花瓣','Petal','花びら')})[v]||faces[v]?.info.family||v,v));
  else {
   control.type=s.type==='integer'?'number':s.type;
   if(s.maxLength)control.maxLength=s.maxLength;
   if(s.min!=null){control.min=s.min;control.max=s.max;}
  }
  control.dataset.param=key;control.value=value;control.setAttribute('aria-label',label);
  control.oninput=()=>{onchange(s.type==='integer'?control.valueAsNumber:control.value);redraw();};
  field.append(el('span','',label),control);fields.append(field);
 }
 function choose(d){
  clearTimeout(timer);controller?.abort();serial++;active=d;values={};angle=0;size=48;
  for(const [def,tile] of tiles)tile.setAttribute('aria-pressed',String(def===d));
  manage.sync();fields.replaceChildren();form.hidden=!d&&mode.value!=="reuse";
  if(!d&&mode.value!=="reuse")return;
  for(const [k,s] of Object.entries(d?.params??{}))input(text(...(names[k]??paramLabel(k))),k,s,s.default,v=>values[k]=v);
  input(text('宽度 %','Width %','幅 %'),'width',{type:'integer',min:1,max:150},size,v=>size=v);
  input(text('角度 °','Angle °','角度 °'),'angle',{type:'integer',min:-360,max:360},angle,v=>angle=v);
  refreshLinks();if(d){caption.textContent=d.name[currentLanguage()]+' · '+traits(d,currentLanguage());preview.title=traits(d,currentLanguage());preview.alt=d.name[currentLanguage()];preview.style.background=d.nodes?.some(n=>n.kind==='picture')?'#65676c':'';drag(preview,d);redraw();}
 }
 const browse=el('div','ce-browse'),category=el('select'),pages=el('span','ce-pages'),note=el('output','ce-notice');
 category.setAttribute('aria-label',text('元素分类','Category','分類'));
 const cats={all:['全部','All','すべて'],personal:['个人','Personal','個人'],shape:['基础图形','Shapes','図形'],line:['线条色带','Bands','ライン'],type:['文字字标','Type','文字'],mark:['工业标识','Markings','標識'],decor:['艺术装饰','Ornaments','装飾'],component:['组合排版','Layouts','レイアウト'],pattern:['程序图案','Patterns','パターン']};
 for(const [key,v] of Object.entries(cats))category.add(new Option(text(...v),key));
 let mine=[],page=0,loading=0,dirty=true;
 const pageSize=12;
 const prev=btn('‹',()=>{page--;draw()}),next=btn('›',()=>{page++;draw()}),counter=el('span');
 prev.title=text('上一页','Previous','前へ');next.title=text('下一页','Next','次へ');
 pages.append(prev,counter,next);
 const manage=management({root,get:()=>({active,values}),notify:m=>note.textContent=m,load:loadMine});
 browse.append(category,pages,manage.tools);
 category.onchange=()=>{page=0;note.textContent='';if(category.value==='personal')void loadMine();else draw()};
 async function loadMine(id){
  const ticket=++loading;dirty=false;
  try{
   const r=await personalRequest();if(ticket!==loading)return;
   mine=r.items;dirty=false;
   if(id||category.value==='personal'){
    if(id){category.value='personal';const input=root.querySelector('input[type=search]');if(input)input.value='';query='';page=0;}
    draw(id);
   }
   note.textContent=r.skipped.length?text('已跳过损坏的文件','Skipped invalid files','無効なファイルをスキップ'):'';
  }catch(e){note.textContent=e.message;}
 }
 const lifetime=new AbortController();
 if(!close)window.addEventListener('cm-personal-changed',()=>{dirty=true;if(category.value==='personal'&&!root.hidden)void loadMine()},{signal:lifetime.signal});
 function sync(q=''){
  const id=read()?.id;refreshLinks();
  if(dirty&&category.value==='personal')void loadMine();
  if(language===currentLanguage()&&q===query&&projectId===id)return;
  language=currentLanguage();query=q;projectId=id;page=0;draw();
 }
 function draw(pick){
  list.replaceChildren();tiles.clear();
  const hits=lookup(category.value==='personal'?mine:catalog,query.slice(0,120)).filter(d=>category.value==='all'||d.category===category.value);
  if(pick)page=Math.floor(Math.max(0,hits.findIndex(d=>d.id===pick))/pageSize);
  const count=Math.ceil(hits.length/pageSize);
  page=Math.max(0,Math.min(count-1,page));pages.hidden=count<=1;prev.disabled=!page;next.disabled=page+1>=count;
  counter.textContent=(page+1)+' / '+count;
  const matches=hits.slice(page*pageSize,(page+1)*pageSize);
  for(const d of matches){
   const tile=btn('',()=>{if(active!==d)choose(d)}),img=el('img');
   tile.dataset.element=d.id;img.src=image(d);img.alt='';img.draggable=false;
   if(d.nodes?.some(n=>n.kind==='picture')){
    img.style.background='#65676c';
    picturePreview(d).then(url=>{if(tile.isConnected)img.src=url}).catch(()=>{img.alt='…'});
   }
   tile.append(img,el('span','',(d.availableToAI?'AI · ':'')+d.name[language]));tile.ondblclick=()=>{if(active!==d)choose(d);void insert()};
   tile.title=d.name[language]+' · '+traits(d,language)+' · '+text('双击置入或拖到画布','Double-click or drag to canvas','ダブルクリックまたはキャンバスへドラッグ');
   drag(tile,d);tiles.set(d,tile);list.append(tile);
  }
  if(!matches.length)list.append(el('span','ce-empty',text('没有匹配的元素','No matching elements','該当なし')));
  choose(matches.find(d=>d.id===(pick||active?.id))??matches[0]);
 }
 if(close){
  const searchBox=el('input');searchBox.type='search';searchBox.placeholder=text('搜索元素','Search elements','検索');
  searchBox.oninput=()=>sync(searchBox.value);
  const exit=btn('×',close);exit.setAttribute('aria-label',text('关闭','Close','閉じる'));
  top.append(el('strong','',elementTitle()),searchBox,exit);root.append(top);
 }
 form.onsubmit=e=>{e.preventDefault();void insert();};
 footer.append(status,reset,personal,save,apply);if(close)form.append(caption);form.append(preview,fields,footer);root.append(browse,note,links,list,form);
 return {root,sync,dispose(){loading++;serial++;lifetime.abort();clearTimeout(timer);controller?.abort();}};
}
export function elementButton(read,place,signal,documentId,saveElementImage){
 installStyle();
 const trigger=btn(elementTitle(),()=>{});trigger.dataset.openElements='1';
 let panel,dispose;
 const close=()=>{dispose?.();dispose=null;panel?.remove();panel=null;trigger.setAttribute('aria-expanded','false');};
 trigger.onclick=()=>{
  if(panel){close();return;}
  const view=elementShelf({read,place,close,documentId,saveElementImage});dispose=view.dispose;panel=view.root;panel.classList.add('ce-popup');
  panel.setAttribute('role','dialog');panel.setAttribute('aria-label',elementTitle());panel.tabIndex=-1;
  document.body.append(panel);view.sync();trigger.setAttribute('aria-expanded','true');
  const pos=trigger.getBoundingClientRect();
  panel.style.left=Math.max(6,Math.min(innerWidth-panel.offsetWidth-8,pos.left))+'px';
  panel.style.top=Math.max(6,Math.min(innerHeight-panel.offsetHeight-8,pos.bottom+6))+'px';
  panel.focus({preventScroll:true});
 };
 document.addEventListener('pointerdown',e=>{if(panel&&!e.target.closest?.('.ce-name')&&!panel.contains(e.target)&&!trigger.contains(e.target))close();},{capture:true,signal});
 window.addEventListener('keydown',e=>{if(panel&&!document.querySelector('dialog.ce-name[open]')&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();trigger.focus();}},{capture:true,signal});
 signal.addEventListener('abort',close,{once:true});
 return trigger;
}
