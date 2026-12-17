import {enableResourceGridKeys,resourcePreview} from './paint-library-preview.mjs';
import {filterSearch,matchesSearch,searchTerms} from './search-picker.mjs';
import {workspaceIcons} from './workspace-icons.mjs';
import {materialDragType,smartMaterialDragType} from './smart-material-placement.mjs';
import {organizeImages,readMeta,writeMeta,extendSelection,orderImages,categoryPrefix,designCategories} from './chromove-library-tools.mjs';
import {syncSelectMenu,setSelectValue} from './paint-select.mjs';
let state=null,pending=null;
import {startPersonalImage,endPersonalImage,readTicket} from './chromove-library-drag.mjs';
export {personalImageType} from './chromove-library-drag.mjs';
export const readPersonalImage=(transfer,doc)=>readTicket(transfer,doc,state);
const listeners=new Set(),channel=typeof BroadcastChannel==='function'?new BroadcastChannel('arachne-personal-library'):null;
function publish(next){if(next&&(!state||next.revision>state.revision)){state=next;for(const listener of listeners)listener();}return state;}
export async function libraryRequest(action,data){
  const response=await fetch('/api/personal-library'+(action?'/'+action:''),data===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
  const result=await response.json();if(!response.ok)throw Object.assign(Error(result.error||'个人库操作失败'),{status:response.status});
  publish(result.state||result);if(data!==undefined)channel?.postMessage('changed');return result;
}
export async function refreshPersonalLibrary(){if(!pending)pending=libraryRequest('').finally(()=>pending=null);return pending;}
channel?.addEventListener('message',()=>void refreshPersonalLibrary().catch(()=>{}));
const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text)node.textContent=text;return node;};
export function createPersonalShelf({host,searchInput,read,canEdit,fillDestination,importResource,onImported,showPersonalImage}){
  let kind='materials',query='',active=false,picked=null,working=false,error='',notice='',key='',loaded=false,favoritesOnly=false;
  const panel=el('div','personal-shelf'),tools=el('div','personal-shelf-actions'),grid=el('div','library-grid'),status=el('output','personal-library-status');status.setAttribute('role','status');
  enableResourceGridKeys(grid);
  const button=(text,action)=>{const b=el('button','',text);b.type='button';b.onclick=()=>void act(action);return b;};
  let imageTag='',projectFilter='',sort='default',noticeTimer,projectId=null;
  let batch=false,anchor=null,visible=[],checked=new Set();
  const present=item=>!!read()?.paint.assets[item.image];
  const imageItems=()=>Object.values(state?.items||{}).filter(item=>item.kind==='images');
  function endBatch(){batch=false;anchor=null;checked.clear();}
  function chosen(){return batch?visible.filter(id=>checked.has(id)).map(id=>state.items[id]):[current()].filter(Boolean);}
  function imagesInOrder(items){
    return orderImages(items,sort,item=>{
      const asset=item.assets?.[item.image];
      return {name:item.name,pixels:(asset?.width||0)*(asset?.height||0),favorite:item.favorite};
    });
  }
  const eligible=item=>item.kind===kind&&(!favoritesOnly||item.favorite)&&
    (kind!=='images'||((!imageTag||(imageTag===':none'? !readMeta(item).category:item.tags?.includes(imageTag.slice(1))))&&
      (!projectFilter||present(item)===(projectFilter==='in'))));
  const searchText=item=>[item.name,item.assets?.[item.image]?.name,...(item.tags||[])].filter(Boolean).join(' ');
  const current=()=>{
    const item=state&&Object.hasOwn(state.items,picked)?state.items[picked]:null;
    return item&&eligible(item)&&matchesSearch(searchText(item),searchTerms(query))?item:null;
  };
  async function refresh(){await refreshPersonalLibrary();loaded=true;}
  async function act(action){if(working||!canEdit())return false;const focus=document.activeElement;working=true;error='';notice='';sync();try{return await action(focus);}catch(e){error=e.message;if(e.status===409)await refresh().catch(()=>{});return false;}finally{working=false;sync();}}
  async function importItem(item,focus,place=false){
    const doc=read(),originalQuery=query;if(!item||!doc)return;
    const destination=item.kind==='smartMaterials'?fillDestination('应用图层组预设'):null;
    if(destination?.locked)throw Error(destination.description);
    const placement=destination?.parentId?{targetId:destination.parentId,zone:'inside'}:undefined;
    const result=await importResource(item,state.revision,placement);
    if(result===false)return;
    // Personal tags can match a search even when the project resource's name doesn't.
    const projectQuery=matchesSearch(item.name,searchTerms(originalQuery))?originalQuery:item.name;
    const transferFocus=focus&&(document.activeElement===focus||document.activeElement===document.body);
    const selected=active&&kind===item.kind&&query===originalQuery&&onImported?.(result,doc.id,projectQuery,transferFocus)!==false;
    notice=item.kind==='smartMasks'?'已追加蒙版效果 · '+item.name:item.kind==='smartMaterials'?'已应用到工程 · '+item.name:
      selected?'':'已导入项目，保留当前选择。';
  }
  function icon(control,key,label){
    if(control.dataset.icon!==key){control.innerHTML=workspaceIcons[key];control.dataset.icon=key;}
    control.title=label;control.setAttribute('aria-label',label);
    return control;
  }
  const add=button('导入项目',async focus=>{
    if(!batch)return importItem(current(),focus===add?focus:null);
    const items=chosen(),doc=read(),rev=state.revision,originalQuery=query;
    if(!items.length||!doc)return;
    const packet=await importResource({kind:'images',ids:items.map(item=>item.id),items},rev);
    if(!packet)throw Error('导入未完成，请检查工程后重试');
    if(active&&kind==='images'&&query===originalQuery&&read()?.id===doc.id&&
       onImported?.(packet,doc.id,'',null,false)!==false){endBatch();return;}
    notice='已导入项目，保留当前选择。';
  });
  const edit=icon(button('',()=>kind==='images'?openImages():openEditor()),'pen','编辑个人资源');
  const star=icon(button('',async()=>{
    if(batch){
      const items=chosen();if(!items.length)return;
      const favorite=!items.every(item=>item.favorite);
      await libraryRequest('updateImages',{revision:state.revision,patches:Object.fromEntries(items.map(i=>[i.id,{favorite}]))});
      return;
    }
    const item=current();if(!item)return;
    await libraryRequest('update',{revision:state.revision,id:item.id,patch:{favorite:!item.favorite}});
  }),'star','收藏资源');
  async function references(target,revision){
    if(target.kind!=='images')return '';
    const response=await fetch('/api/personal-library/'+encodeURIComponent(target.id)+'/references');
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'无法核对工程引用');
    if(state.revision!==revision||current()?.id!==target.id)throw Error('选择或资源已变化，请重新检查');
    const rows=result.matches.map(x=>x.name+' ('+x.id+') · '+(x.layers.length?
      '直接贴图 '+x.layers.length+' 处 · '+x.layers.map(l=>[l.slot,l.name||l.id].filter(Boolean).join('/')).join('、'):'含同源素材'));
    for(const x of result.unreadable)rows.push('无法核对 · '+x.name+' ('+x.id+')');
    return '当前工作区同源工程 · '+result.matches.length+'\n'+rows.join('\n');
  }
  const refs=button('引用',async()=>{
    const target=current();
    if(target)window.alert(await references(target,state.revision));
  });
  const remove=icon(button('',async()=>{
    const target=current(),revision=state.revision;
    if(!target)return;
    const message=await references(target,revision);
    if(!window.confirm('从个人库移除「'+target.name+'」？已导入工程的副本会保留。\n'+message))return;
    await libraryRequest('remove',{revision,id:target.id});picked=null;
  }),'trash','删除个人资源');
  const only=icon(el('button'),'star','仅显示收藏');
  only.type='button';only.onclick=()=>{favoritesOnly=!favoritesOnly;sync();};
  const retry=icon(button('',refresh),'refresh','刷新个人库');
  const viewTools=el('div','personal-shelf-view');viewTools.append(only,retry);
  function inspect(item,from){
    if(!showPersonalImage||item?.kind!=='images')return;
    const visible=filterSearch(Object.values(state.items).filter(eligible),searchTerms(query),searchText);
    showPersonalImage(imagesInOrder(visible),item,from);
  }
  const inspectButton=icon(el('button'),'image','查看个人图片大图');
  inspectButton.type='button';inspectButton.onclick=()=>inspect(current(),inspectButton);
  const categories=el('select','personal-image-groups');
  categories.setAttribute('aria-label','个人图片分类与标签');
  categories.onchange=()=>{imageTag=categories.value;key='';sync();};
  const help=el('span','personal-image-hint','拖到模型或联动 UV 放置 · 双击选点');
  const control=(title,action)=>{
    const b=el('button','',title);b.type='button';b.onclick=action;return b;
  };
  const multi=control('多选',()=>{if(batch)endBatch();else batch=true;sync();});
  multi.dataset.personalMulti='';
  const all=control('全选',()=>{checked=checked.size===visible.length?new Set():new Set(visible);sync();});
  const organize=control('整理',openImages);
  const clear=control('重置',()=>{
    imageTag=projectFilter='';sort='default';favoritesOnly=false;
    setSelectValue(categories,'');setSelectValue(source,'');setSelectValue(order,'default');
    const search=searchInput;
    if(search){search.value='';search.dispatchEvent(new Event('input',{bubbles:true}));}
    sync();
  });
  const count=el('output','image-count');
  const picker=(label,options,onChange)=>{
    const select=el('select','personal-image-groups');
    select.setAttribute('aria-label',label);
    select.append(...options.map(([key,name])=>new Option(name,key)));
    select.onchange=()=>{onChange(select.value);sync();};return select;
  };
  const source=picker('项目收录状态',[['','全部图片'],['out','尚未导入'],['in','项目已有']],v=>projectFilter=v);
  const order=picker('个人图片排序',[['default','默认顺序'],['name','按名称'],['stars','收藏优先'],['size','大图优先']],v=>sort=v);
  grid.addEventListener('keydown',event=>{
    if(kind!=='images'||working||event.isComposing)return;
    if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='a'){
      batch=true;checked=new Set(visible);
    }else if(event.key==='Escape'&&batch)endBatch();
    else return;
    event.preventDefault();event.stopPropagation();sync();
  });
  function openImages(){
    const items=chosen();if(!items.length||!canEdit())return;
    const rev=state.revision;
    organizeImages({personal:true,ids:items.map(item=>item.id),meta:id=>readMeta(state.items[id]),
      categories:imageItems().map(item=>readMeta(item).category),
      async save(changes){
        const patches=Object.fromEntries(Object.entries(changes).map(([id,m])=>[id,writeMeta(m)]));
        if(rev!==state.revision)throw Error('个人库已更新，请重新选择图片。');
        const ok=await act(()=>libraryRequest('updateImages',{revision:rev,patches}));
        if(!ok)throw Error(error||'请先结束当前编辑');
        endBatch();notice='已整理 '+items.length+' 张图片';sync();
      }});
  }
  tools.append(multi,all,organize,add,inspectButton,refs,edit,star,remove,source,categories,order,clear,count,help,viewTools);panel.append(tools,grid);host.append(panel,status);panel.hidden=true;

  const dialog=el('dialog','library-name-dialog'),form=el('form'),name=el('input'),tagInput=el('input');
  const heading=el('strong','','编辑个人资源'),actions=el('div','bar'),editError=el('p','library-edit-error');
  dialog.setAttribute('aria-label','编辑个人资源');editError.setAttribute('role','alert');
  let editTarget=null;
  name.required=true;name.maxLength=100;name.setAttribute('aria-label','个人资源名称');
  tagInput.maxLength=300;tagInput.placeholder='用逗号分隔标签';tagInput.setAttribute('aria-label','资源标签');
  const nameRow=el('label','','名称'),tagRow=el('label','','标签');
  nameRow.append(name);tagRow.append(tagInput);
  const cancel=el('button','','取消');cancel.type='button';cancel.onclick=()=>dialog.close();
  const confirm=el('button','','保存');confirm.type='submit';
  actions.append(cancel,confirm);form.append(heading,nameRow,tagRow,editError,actions);dialog.append(form);document.body.append(dialog);
  function openEditor(){
    const item=current();if(!item)return;
    editTarget={id:item.id,revision:state.revision,name:item.name,tags:(item.tags||[]).join('，')};
    name.value=editTarget.name;tagInput.value=editTarget.tags;editError.textContent='';
    dialog.showModal();name.select();
  }
  dialog.addEventListener('cancel',event=>{if(confirm.disabled)event.preventDefault();});
  form.onsubmit=async event=>{
    event.preventDefault();
    if(confirm.disabled||!editTarget)return;
    const patch={};
    if(name.value.trim()!==editTarget.name)patch.name=name.value.trim();
    if(tagInput.value!==editTarget.tags)patch.tags=tagInput.value.split(/[,，、;；]/).map(value=>value.trim()).filter(Boolean);
    if(!Object.keys(patch).length){dialog.close();return;}
    let conflict=false;
    confirm.disabled=cancel.disabled=name.disabled=tagInput.disabled=true;
    try{
      const {id,revision}=editTarget;
      const result=await act(()=>libraryRequest('update',{id,revision,patch}).catch(failure=>{
        conflict=failure.status===409;throw failure;
      }));
      if(result)dialog.close();
      else{
        const latest=conflict&&state?.items[id];
        if(latest){
          editTarget={id,revision:state.revision,name:latest.name,tags:(latest.tags||[]).join('，')};
          if(!Object.hasOwn(patch,'name'))name.value=editTarget.name;
          if(!Object.hasOwn(patch,'tags'))tagInput.value=editTarget.tags;
        }
        editError.textContent=latest?'资源已在其他窗口修改。核对当前输入后可再次保存。':error||'请结束当前编辑后重试';
      }
    }finally{confirm.disabled=cancel.disabled=name.disabled=tagInput.disabled=false;}
  };
  function sync(){
    panel.hidden=!active;
    const images=kind==='images';
    inspectButton.hidden=!images||!showPersonalImage;
    const doc=read();
    if(projectId!==doc?.id){projectId=doc?.id;endBatch();picked=null;}
    if(!active||!images)endBatch();
    for(const select of [categories,source,order])(select.closest('.custom-select')||select).hidden=!images;
    for(const control of [multi,help,count])control.hidden=!images;
    clear.hidden=!images||!(query||favoritesOnly||imageTag||projectFilter||sort!=='default');
    all.hidden=!batch;organize.hidden=!images;
    refs.hidden=!images||batch;edit.hidden=images;remove.hidden=batch;inspectButton.hidden||=batch;
    if(images&&active&&categories.dataset.revision!==String(state?.revision)){
      const names=new Set([...designCategories.map(x=>categoryPrefix+x),...imageItems().flatMap(i=>i.tags||[])]);
      if(imageTag!==':none'&&!names.has(imageTag.slice(1)))imageTag='';
      const options=[...names].sort((a,b)=>Number(b.startsWith(categoryPrefix))-Number(a.startsWith(categoryPrefix))||a.localeCompare(b,'zh'));
      categories.replaceChildren(new Option('分类与标签',''),new Option('未分类',':none'),...options.map(tag=>new Option(tag.startsWith(categoryPrefix)?tag.slice(categoryPrefix.length):'# '+tag,'#'+tag)));
      categories.value=imageTag;categories.dataset.revision=String(state?.revision);syncSelectMenu(categories);
    }
    const allImages=images&&active?imageItems():[];
    const membership=allImages.map(item=>present(item)?1:0).join('');
    const next=JSON.stringify([state?.revision,kind,query,favoritesOnly,imageTag,projectFilter,sort,projectId,membership,active]);
    let entries;
    if(next!==key){
      entries=filterSearch(Object.values(state?.items||{}).filter(eligible),searchTerms(query),searchText);
      if(images)entries=imagesInOrder(entries);
      visible=entries.map(i=>i.id);
      const remaining=new Set(visible);
      for(const id of checked)if(!remaining.has(id))checked.delete(id);
      if(!remaining.has(anchor))anchor=null;
    }
    const items=chosen(),favorite=items.length>0&&items.every(i=>i.favorite);
    const destination=kind==='smartMaterials'&&doc?fillDestination('应用图层组预设'):null;
    const existing=images&&items.length&&items.every(present);
    add.textContent=destination?(destination.locked?'图层组已锁定':'应用到工程'):
      (existing?'在项目中显示':'导入项目')+(batch&&items.length?' · '+items.length:'');
    add.title=destination?.description||(existing?'显示项目中的原图，不重复导入':'导入当前工程素材库，复用已有图片');
    for(const control of [add,inspectButton,refs,edit,star,remove,organize])control.disabled=working||!canEdit()||!items.length;
    if(destination?.locked)add.disabled=true;
    multi.textContent=batch?'完成 · '+checked.size:'多选';multi.setAttribute('aria-pressed',String(batch));
    multi.disabled=working;all.disabled=working||!visible.length;
    all.textContent=checked.size&&checked.size===visible.length?'取消全选':'全选';
    count.textContent=visible.length+' / '+allImages.length;
    help.textContent=batch?'全选仅包含当前结果 · Esc 退出多选':'拖到模型或联动 UV 放置 · 双击选点';
    grid.toggleAttribute('data-multi',batch);
    icon(star,favorite?'starFilled':'star',favorite?'取消收藏':'收藏资源');
    star.setAttribute('aria-pressed',String(favorite));
    icon(only,favoritesOnly?'starFilled':'star','仅显示收藏');
    only.setAttribute('aria-pressed',String(favoritesOnly));
    retry.disabled=working;
    const externalNotice=!active&&kind==='images'&&!!showPersonalImage;
    status.textContent=error||(working?'正在处理…':externalNotice?'':notice||(active&&!loaded&&!state?'正在载入个人库…':''));
    if(notice&&!working&&!noticeTimer)noticeTimer=setTimeout(()=>{noticeTimer=null;notice='';sync();},3300);
    status.hidden=!status.textContent;status.dataset.error=String(!!error);
    if(next!==key){
      key=next;
      const focused=grid.contains(document.activeElement)?document.activeElement.dataset.resourceId:null;
      const terms=searchTerms(query);
      grid.replaceChildren(...entries.map(item=>{
        const tile=el('button','library-tile');
        tile.type='button';tile.dataset.resourceId=item.id;tile.setAttribute('aria-label',item.name);
        tile.onclick=e=>{
          if(images&&(batch||e.ctrlKey||e.metaKey||e.shiftKey)){
            if(!batch){batch=true;if(visible.includes(picked)){checked.add(picked);anchor=picked;}}
            anchor=extendSelection(visible,checked,item.id,anchor,e.shiftKey);
          }else picked=item.id;
          sync();
        };
        tile.ondblclick=()=>{if(batch)return;picked=item.id;void act(focus=>importItem(item,focus===tile?focus:null,item.kind==='images'));};
        if(item.kind==='images'){
          if(showPersonalImage)tile.onkeydown=e=>{
            if(e.key!==' ')return;
            e.preventDefault();e.stopPropagation();
            if(!e.repeat){picked=item.id;sync();inspect(item,tile);}
          };
          tile.draggable=true;
          tile.ondragstart=event=>{
            const doc=read();
            if(!doc||batch||working||!canEdit()||!active||state.items[item.id]!==item){event.preventDefault();return;}
            picked=item.id;sync();
            startPersonalImage(event.dataTransfer,doc,state.revision,item);
          };
          tile.ondragend=endPersonalImage;
        }
        if(item.kind==='smartMaterials'||item.kind==='materials'){
          tile.draggable=true;
          tile.ondragstart=event=>{
            if(working||!canEdit()||!Object.hasOwn(state?.items??{},item.id)){event.preventDefault();return;}
            const doc=read();
            if(!doc){event.preventDefault();return;}
            if(item.kind==='materials')event.dataTransfer.setData(materialDragType,JSON.stringify({
              id:item.id,projectId:doc.id,revision:doc.revision,libraryRevision:state.revision
            }));
            else event.dataTransfer.setData(smartMaterialDragType,JSON.stringify({id:item.id,revision:state.revision}));
            event.dataTransfer.effectAllowed='copy';
          };
          tile.ondragend=event=>{
            if(event.dataTransfer.dropEffect!=='copy'||!active||!grid.contains(tile))return;
            picked=item.id;
            sync();
          };
        }
        tile.title=[item.name,...(item.tags||[]),item.kind==='smartMasks'?'双击将效果追加到当前图层的蒙版':item.kind==='smartMaterials'?'双击在当前层级顶部应用，拖动可指定位置':item.kind==='materials'?'双击导入项目，拖到涂装图层导入并创建填充图层':item.kind==='images'?'空格预览，拖到模型直接放置，双击导入并选点':'双击导入项目'].join(' · ');
        tile.append(resourcePreview(kind,item,id=>'/api/personal-library/'+item.id+'/assets/'+id),el('span','library-name',item.name));
        if(images){
          const {category}=readMeta(item);
          if(category)tile.append(el('small','personal-image-category',category));
          if(present(item))tile.append(el('small','personal-image-present','项目已有'));
        }
        if(item.favorite){
          const badge=el('span','personal-favorite-badge');
          badge.innerHTML=workspaceIcons.starFilled;badge.setAttribute('aria-hidden','true');tile.append(badge);
        }
        return tile;
      }));
      if(!entries.length&&state)grid.append(el('p','library-empty',terms.length?'没有匹配的个人资源':
        images&&imageTag?'没有匹配的图片，试试切换到全部标签':favoritesOnly?'没有已收藏的资源':kind==='smartMasks'?'右击带蒙版效果的图层，选择「保存为智能蒙版」。':kind==='smartMaterials'?'在涂装图层中右击图层组即可保存图层组预设。':'个人库还没有这类资源'));
      if(focused)grid.querySelector('[data-resource-id="'+CSS.escape(focused)+'"]')?.focus({preventScroll:true});
    }
    for(const tile of grid.querySelectorAll('.library-tile')){
      tile.disabled=working;
      if(images)tile.draggable=!batch;
      tile.setAttribute('aria-pressed',String(batch?checked.has(tile.dataset.resourceId):tile.dataset.resourceId===picked));
    }
  }
  const notify=sync;listeners.add(notify);const timer=setInterval(()=>{if(active&&!document.hidden&&!working)void refresh().catch(e=>{error=e.message;sync();});},4000);
  return {
    async classification(){
      await refresh();
      const rev=state.revision,doc=read();
      const describe=item=>({id:item.id,name:item.name,meta:readMeta(item),url:'/api/personal-library/'+item.id+'/assets/'+item.image});
      const items=(batch?chosen():visible.map(id=>state.items[id])).filter(i=>i?.kind==='images').map(describe);
      return {doc,items,all:imageItems().map(describe),personal:true,async save(changes){
        if(state.revision!==rev||read()?.id!==doc.id)throw Error('个人库或工程已更新，请重新选择');
        const patches=Object.fromEntries(Object.entries(changes).map(([id,m])=>[id,writeMeta(m)]));
        if(!await act(()=>libraryRequest('updateImages',{revision:rev,patches})))throw Error(error||'请先结束当前操作');
        endBatch();notice='已整理 '+Object.keys(patches).length+' 张图片';sync();
      }};
    },
    set(options){const entering=options.active&&!active;kind=options.kind;query=options.query||'';active=options.active;sync();if(entering)void refresh().catch(e=>{error=e.message;sync();});},
    async saveImages(patches){
      const doc=read();if(!doc)return false;
      return act(async()=>{
        await refresh();
        if(read()?.id!==doc.id||read()?.revision!==doc.revision)throw Error('工程修订已变化，请重新选择图片');
        const result=await libraryRequest('saveImages',{projectId:doc.id,projectRevision:doc.revision,revision:state.revision,patches});
        picked=result.ids[0];return result;
      });
    },
    async save(resourceKind,resourceId){const origin=read()&&{id:read().id,revision:read().revision,textureSet:read().textureSetName};return act(async()=>{if(!origin||!resourceId)throw Error('请先选择一个项目资源');await refresh();if(read()?.id!==origin.id||read()?.revision!==origin.revision)throw Error('工程或修订已变化，请重新选择资源');const result=await libraryRequest('save',{projectId:origin.id,projectRevision:origin.revision,revision:state.revision,kind:resourceKind,resourceId,textureSet:['smartMaterials','smartMasks'].includes(resourceKind)?origin.textureSet:undefined});picked=result.item.id;notice='已保存到个人库：'+result.item.name;return result;});},
    get selectedId(){return picked;},
    restoreSelection(id){picked=typeof id==='string'?id:null;},
    get working(){return working;},
    dispose(){clearTimeout(noticeTimer);clearInterval(timer);listeners.delete(notify);dialog.remove();panel.remove();status.remove();}
  };
}
