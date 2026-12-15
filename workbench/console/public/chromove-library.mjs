// SPDX-License-Identifier: GPL-3.0-only
import {filterSearch,searchTerms} from './search-picker.mjs';
import {setSelectValue,syncSelectMenu} from './paint-select.mjs';
import {workspaceIcons} from './workspace-icons.mjs';
import {organizeImages,extendSelection,orderImages,writeMeta,readMeta} from './chromove-library-tools.mjs';
const node=(tag,cls='',text='')=>{
  const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;
};
const storageKey=id=>'chromove:image-shelf:1:'+id;
const recentLimit=30;
export function projectImages(paint,slot){
  const usage=new Map();
  function scan(layers,material){
    for(const layer of layers||[]){
      if(!(layer.projector||layer.space==='uv')||!layer.image||layer.text)continue;
      if(!usage.has(layer.image))usage.set(layer.image,[]);
      usage.get(layer.image).push({layer,material});
    }
  }
  scan(paint.layers,slot);
  for(const [name,set] of Object.entries(paint.textureSets||{}))scan(set.layers,name);
  return usage;
}

export function createImageShelf({read,selected,refresh,choose,view,locate,busy,currentLayer=()=>null}){
  const $=id=>document.getElementById(id);
  const grid=$('assets'),input=$('asset-search'),filter=$('shelf-filter'),edit=$('shelf-edit');
  const star=$('shelf-star'),multi=$('shelf-multi'),all=$('shelf-all'),find=$('shelf-find');
  const status=$('shelf-message'),tools=$('shelf-tools'),dialog=$('shelf-properties'),sort=$('shelf-sort');
  document.body.append(dialog,$('shelf-uses'));
  let catalog=[],total=0,project=null,notes={},usage=new Map(),visible=[],recent=[],mode='all';
  let checked=new Set(),batch=false,anchor=null,signature='',timer=0,modelKey='',serial=0;
  const note=id=>notes[id]||{};
  const title=id=>note(id).alias||read()?.paint.assets[id]?.name||'';
  const ids=()=>batch?[...checked]:selected()&&visible.includes(selected())?[selected()]:[];
  function notice(message){
    clearTimeout(timer);status.textContent=message;status.hidden=false;
    timer=setTimeout(()=>{status.hidden=true;},3600);
  }
  function load(id){
    project=id;notes={};recent=[];serial++;
    try{
      const data=JSON.parse(localStorage.getItem(storageKey(id)));
      if(data?.notes&&typeof data.notes==='object')notes=data.notes;
      if(Array.isArray(data?.recent))recent=data.recent.slice(0,recentLimit);
    }catch{notice('无法读取本机素材分类');}
  }
  function persist(){
    serial++;
    try{localStorage.setItem(storageKey(project),JSON.stringify({notes,recent}));}
    catch{notice('本机存储空间不足，本次整理仅在当前窗口有效');}
  }
  function reset(){
    mode='all';input.value='';setSelectValue(sort,'default');batch=false;anchor=null;checked.clear();
    setSelectValue(filter,mode);
  }
  function used(id){
    if(!id||read()?.id!==project||!read().paint.assets[id]||recent[0]===id)return;
    recent=[id,...recent.filter(v=>v!==id)].slice(0,recentLimit);persist();
  }
  function enter(doc,assets){
    catalog=assets.map(a=>a.id);total=assets.length;
    const changed=project!==doc.id;
    if(changed){status.hidden=true;load(doc.id);reset();signature='';modelKey='';usage=new Map();}
    const bindings=projectImages(doc.paint,doc.source.material);
    const key=JSON.stringify(Array.from(bindings,([id,refs])=>[id,refs.map(r=>[r.layer.id,r.material])]));
    if(modelKey!==key){
      if(modelKey)for(const [id,refs] of bindings){
        const old=usage.get(id);
        if(refs.some(r=>!old?.some(o=>o.layer.id===r.layer.id&&o.material===r.material)))used(id);
      }
      modelKey=key;serial++;
    }
    usage=bindings;
    const counts=new Map();let stars=0,onModel=0,history=0;
    for(const {id} of assets){
      const m=note(id),group=m.category||'';
      counts.set(group,(counts.get(group)||0)+1);
      if(m.favorite)stars++;
      if(usage.has(id))onModel++;
      if(recent.includes(id))history++;
    }
    const groups=Array.from(counts.keys()).filter(Boolean).sort((a,b)=>a.localeCompare(b,'zh'));
    const options=[['all','全部图片',assets.length],['favorite','我的收藏',stars],['recent','最近使用',history],
      ['used','已上模',onModel],['unused','未上模',assets.length-onModel],['none','未分类',counts.get('')||0],
      ...groups.map(g=>['group:'+g,g,counts.get(g)])];
    if(!options.some(o=>o[0]===mode))mode='all';
    const next=JSON.stringify(options);
    if(signature!==next){
      signature=next;
      filter.replaceChildren(...options.map(([id,name,n])=>new Option(name+'  '+n,id)));
      filter.value=mode;syncSelectMenu(filter);
    }else if(filter.value!==mode)setSelectValue(filter,mode);
    visible=filtered(assets).map(a=>a.id);
    const match=new Set(visible);
    for(const id of checked)if(!match.has(id))checked.delete(id);
    if(!match.has(anchor))anchor=null;
    return {visible:visible.map(id=>doc.paint.assets[id]),key:serial};
  }
  function filtered(assets){
    const list=assets.filter(({id})=>{
      const m=note(id);
      switch(mode){
        case 'favorite':return m.favorite;
        case 'recent':return recent.includes(id);
        case 'used':return usage.has(id);
        case 'unused':return !usage.has(id);
        case 'none':return !m.category;
        case 'all':return true;
        default:return m.category===mode.slice(6);
      }
    });
    if(mode==='recent')list.sort((a,b)=>recent.indexOf(a.id)-recent.indexOf(b.id));
    const ordered=orderImages(list,sort.value,a=>({name:title(a.id),pixels:a.width*a.height,favorite:note(a.id).favorite}));
    return filterSearch(ordered,searchTerms(input.value),a=>{
      const m=note(a.id);
      return [a.name,m.alias,m.category,...(m.tags||[])].filter(Boolean).join(' ');
    });
  }
  function draw(tile,a){
    const id=a.id,m=note(id),name=title(id),refs=usage.get(id);
    tile.setAttribute('aria-label',name);
    tile.title=[name,m.alias&&a.name,a.width+' × '+a.height,m.category,...(m.tags||[]),
      refs&&refs.length+' 处贴花','空格预览 · 双击编辑 · 拖到模型或联动 UV 放置 · 拖到贴花层替换 · 右键更多'].filter(Boolean).join(' · ');
    if(m.category)tile.append(node('small','shelf-category',m.category));
    if(m.favorite){const mark=node('i','shelf-favorite');mark.innerHTML=workspaceIcons.starFilled;tile.append(mark);}
    if(refs)tile.append(node('small','shelf-usage','上模 '+refs.length));
    tile.append(node('span','',name));
  }
  function sync(){
    const list=ids(),favorite=list.length>0&&list.every(id=>note(id).favorite);
    const refs=!batch&&list.length?usage.get(list[0]):null;
    for(const tile of grid.querySelectorAll('[data-asset-id]')){
      const id=tile.dataset.assetId;
      tile.setAttribute('aria-pressed',String(batch?checked.has(id):selected()===id));
      tile.draggable=!batch;
    }
    grid.toggleAttribute('data-multi',batch);
    $('image-library').toggleAttribute('data-batch',batch);
    multi.textContent=batch?'完成 · '+checked.size:'多选';
    multi.setAttribute('aria-pressed',String(batch));
    all.hidden=!batch;all.disabled=!visible.length;
    all.textContent=checked.size&&checked.size===visible.length?'取消全选':'全选';
    $('shelf-count').textContent=visible.length+' / '+total;
    star.disabled=edit.disabled=!list.length;
    star.setAttribute('aria-label',favorite?'取消收藏图片':'收藏图片');
    star.title=favorite?'取消收藏图片':'收藏图片';
    star.setAttribute('aria-pressed',String(!!favorite));
    const icon=favorite?'starFilled':'star';
    if(star.dataset.icon!==icon){star.dataset.icon=icon;star.innerHTML=workspaceIcons[icon];}
    find.hidden=!refs||!tools.hasAttribute('data-model');
    find.textContent='定位贴花'+(refs?' · '+refs.length:'');
    find.title=refs?.map(({layer,material})=>layer.name+' · '+material).join('\n')||'';
    find.disabled=busy();
    $('shelf-source').disabled=busy();
    $('shelf-clear').hidden=!input.value&&mode==='all'&&sort.value==='default';
  }
  function click(id,event){
    if(batch||event.ctrlKey||event.metaKey||event.shiftKey){
      if(!batch){
        batch=true;
        if(visible.includes(selected())){checked.add(selected());anchor=selected();}
      }
      anchor=extendSelection(visible,checked,id,anchor,event.shiftKey);
      refresh();return;
    }
    choose(id);
  }
  function toggleFavorite(){
    const targets=ids();if(!targets.length)return;
    const favorite=!targets.every(id=>note(id).favorite);
    for(const id of targets)notes[id]={...note(id),favorite};
    persist();refresh();
  }
  function organize(){
    const targets=ids();if(!targets.length)return;
    const origin=project;
    organizeImages({ids:targets,meta:note,filename:read().paint.assets[targets[0]].name,
      categories:Object.keys(read().paint.assets).map(id=>note(id).category),
      save(changes){
        if(read()?.id!==origin||targets.some(id=>!read().paint.assets[id]))throw Error('工程或素材已变化，请重新选择');
        Object.assign(notes,changes);persist();batch=false;checked.clear();refresh();
        if(targets.some(id=>!visible.includes(id)))notice('已保存，部分图片不在当前筛选中');
      }});
  }
  sort.onchange=refresh;
  function locateImage(){
    const refs=usage.get(selected())||[];
    if(refs.length===1){locate(refs[0]);return;}
    const picker=$('shelf-uses'),list=picker.querySelector('section');
    list.replaceChildren(...refs.map((ref,i)=>{
      const {layer,material}=ref;
      const b=node('button','',String(i+1)+' · '+layer.name+'  /  '+material+(layer.visible===false?' · 隐藏':''));
      const active=material===read().source.material&&layer.id===currentLayer();
      if(active){b.setAttribute('aria-current','true');b.textContent+=' · 当前';}
      if(layer.locked)b.textContent+=' · 已锁定';
      b.type='button';b.onclick=()=>{picker.close();locate(ref);};return b;
    }));
    if(refs.length)picker.showModal();
  }
  filter.onchange=()=>{mode=filter.value;refresh();};
  $('shelf-clear').onclick=()=>{reset();refresh();input.focus();};
  star.onclick=toggleFavorite;edit.onclick=organize;find.onclick=locateImage;
  multi.onclick=()=>{checked.clear();anchor=null;batch=!batch;refresh();};
  all.onclick=()=>{checked=checked.size===visible.length?new Set():new Set(visible);refresh();};
  input.oninput=refresh;
  input.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();grid.querySelector('button')?.focus();}};
  grid.addEventListener('keydown',e=>{
    const tile=e.target.closest('[data-asset-id]');
    if(!tile||e.isComposing)return;
    const id=tile.dataset.assetId;
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){
      e.preventDefault();e.stopPropagation();batch=true;checked=new Set(visible);refresh();
    }else if(e.key===' '){
      e.preventDefault();e.stopPropagation();
      if(!e.repeat)view(id,tile);
    }else if(e.key==='Escape'&&batch){
      e.preventDefault();e.stopPropagation();multi.click();
    }else if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
      e.preventDefault();e.stopPropagation();
      const next=e.key==='Home'?grid.firstElementChild:e.key==='End'?grid.lastElementChild:
        e.key==='ArrowLeft'?tile.previousElementSibling:tile.nextElementSibling;
      next?.focus();
    }
  });
  window.addEventListener('storage',e=>{
    if(project&&e.key===storageKey(project)&&read()?.id===project){load(project);refresh();}
  });
  function receive(id,item){
    const asset=read()?.paint.assets[id];
    if(project!==read()?.id||!asset||notes[id]||!item)return false;
    const m=readMeta(item),alias=item.name===asset.name?'':item.name;
    if(!m.category&&!m.tags.length&&!item.favorite&&!alias)return false;
    notes[id]={...m,alias};return true;
  }
  function classification(){
    const doc=read(),version=serial;
    const item=id=>({id,meta:note(id),name:title(id),url:'/api/projects/'+doc.id+'/paint/assets/'+id});
    const items=(batch?ids():visible).map(item),all=catalog.map(item);
    return {doc,items,all,save(changes){
      if(read()?.id!==doc.id||version!==serial||busy()||Object.keys(changes).some(id=>!read().paint.assets[id]))
        throw Error('工程或素材已变化，请重新整理');
      Object.assign(notes,changes);persist();batch=false;checked.clear();refresh();
      notice('已整理 '+Object.keys(changes).length+' 张图片');
    }};
  }
  return {classification,enter,draw,click,sync,filtered,reset,organize,toggleFavorite,locateImage,notice,used,title,
    selectMany(items){
      const targets=items.filter(id=>read()?.paint.assets[id]);
      if(!targets.length)return;
      checked=new Set(targets);batch=checked.size>1;anchor=targets[0];refresh();
      grid.querySelector('[data-asset-id="'+CSS.escape(anchor)+'"]')?.scrollIntoView({block:'nearest'});
    },
    get batch(){return batch;},get list(){return ids();},
    single:()=>!batch&&visible.includes(selected())?selected():null,
    hasUsage:id=>usage.has(id),
    personalMeta(id){
      return writeMeta(note(id));
    },
    receive(id,item){if(receive(id,item))persist();},
    receiveMany(items){
      let changed=false;
      for(const item of items)if(receive(item.image,item))changed=true;
      if(changed)persist();
    }
  };
}
