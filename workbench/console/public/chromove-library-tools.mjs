// SPDX-License-Identifier: GPL-3.0-only
export const categoryPrefix='分类：';
export const designCategories=['素材','组件','主题','作品'];
export const presets=[...designCategories,'人物','字标','徽章','纹样','装饰','底纹','色块','参考图'];
const fold=s=>s.normalize('NFKC').toLowerCase();
export function uniqueTags(values){
  const seen=new Set(),list=[];
  for(const item of values){
    const tag=item?.trim();
    if(!tag||seen.has(fold(tag)))continue;
    seen.add(fold(tag));list.push(tag);
  }
  return list;
}
export function readMeta(item){
  const tags=item.tags||[],category=tags.find(s=>s.startsWith(categoryPrefix));
  return {alias:item.name,category:category?.slice(categoryPrefix.length)||'',
    tags:tags.filter(s=>s!==category),favorite:!!item.favorite};
}
export function writeMeta(m){
  return {name:m.alias||undefined,tags:[...(m.category?[categoryPrefix+m.category]:[]),...(m.tags||[])],favorite:!!m.favorite};
}
export function changeMeta(previous,{category,clear,mode,tags,alias,single}){
  const group=clear?'':category.trim()||(!single&&previous.category)||'';
  if(group.length>21||/[,，、;；\x00-\x1f\x7f]/.test(group))throw Error('每张图片只能有一个分类，多个关键词请填入标签。');
  const extra=uniqueTags(tags.split(/[,，、;；]/));
  const remove=new Set(extra.map(fold));
  const old=previous.tags||[];
  const values=single||mode==='replace'?extra:mode==='remove'?old.filter(s=>!remove.has(fold(s))):uniqueTags([...old,...extra]);
  if(values.some(s=>s.length>24||s.startsWith(categoryPrefix)||/[\x00-\x1f\x7f]/.test(s)))throw Error('标签最长 24 字。请用分类栏设置分类。');
  if(values.length>(group?11:12))throw Error('有分类时最多 11 个标签，无分类时最多 12 个。请减少标签后重试。');
  return {...previous,category:group,tags:values,...(single?{alias:alias.trim()}:{})};
}

export function extendSelection(visible,checked,id,anchor,range){
  const a=visible.indexOf(anchor),b=visible.indexOf(id);
  if(b<0)return anchor;
  if(range&&a>=0){
    for(const item of visible.slice(Math.min(a,b),Math.max(a,b)+1))checked.add(item);
    return anchor;
  }
  if(checked.has(id))checked.delete(id);else checked.add(id);
  return id;
}

export function orderImages(entries,sort,describe){
  if(sort==='default')return entries;
  const labels=new Map(entries.map(item=>[item,describe(item)]));
  return [...entries].sort((a,b)=>{
    const x=labels.get(a),y=labels.get(b);
    return (sort==='size'?(y.pixels||0)-(x.pixels||0):sort==='stars'?Number(!!y.favorite)-Number(!!x.favorite):0)
      ||x.name.localeCompare(y.name,'zh',{numeric:true,sensitivity:'base'});
  });
}

// Project images and personal images share the same dialog and tag rules.
export function organizeImages({ids,meta,categories,personal=false,filename,save}){
  const $=id=>document.getElementById('shelf-'+id);
  const dialog=$('properties'),form=dialog.querySelector('form');
  if(!ids.length||dialog.open)return;
  const single=ids.length===1,original=ids.map(id=>[id,meta(id)]),first=original[0][1];
  const name=$('alias'),category=$('category'),tags=$('tags'),clear=$('remove-group');
  const method=$('tag-mode'),error=$('error'),submit=form.querySelector('[type=submit]');
  $('heading').textContent=(personal?'个人库':'项目库')+' · '+(single?'整理图片':'批量整理 '+ids.length+' 张图片');
  name.parentElement.hidden=!single;name.required=single&&personal;name.maxLength=personal?100:80;
  name.value=single?first.alias||'':'';name.placeholder=single?filename||'':'';
  category.value=single?first.category||'':'';
  category.placeholder=single?'输入分类或从下方选择':'留空保留原分类';
  category.disabled=clear.checked=false;
  clear.onchange=()=>{category.disabled=clear.checked;};
  const modes=['append','remove','replace'];
  const setMode=mode=>{
    method.dataset.mode=mode;
    for(const b of method.children)b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
    $('tag-label').textContent=single?'标签':mode==='append'?'追加标签':mode==='remove'?'移除标签':'替换标签';
    tags.placeholder=mode==='replace'&&!single?'留空会清除所选图片的全部标签':'多个标签用逗号分隔';
  };
  method.hidden=single;setMode(modes[0]);
  for(const b of method.children)b.onclick=()=>setMode(b.dataset.mode);
  tags.value=single?(first.tags||[]).join('，'):'';
  $('explain').textContent=personal?'仅修改个人库，已导入项目的图片不变。':'整理信息按项目保存在本机，原始图片和文件名保持不变。';
  error.textContent='';
  $('choices').replaceChildren(...uniqueTags([...presets,...categories]).map(value=>{
    const b=document.createElement('button');b.type='button';b.textContent=value;
    b.onclick=()=>{category.disabled=clear.checked=false;category.value=value;category.focus();};
    return b;
  }));
  $('cancel').onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(submit.disabled)e.preventDefault();};
  form.onsubmit=async e=>{
    e.preventDefault();if(submit.disabled)return;
    try{
      const change={single,category:category.value,clear:clear.checked,mode:method.dataset.mode,tags:tags.value,alias:name.value};
      if(single&&personal&&!change.alias.trim())throw Error('请输入个人图片名称');
      const changes=Object.fromEntries(original.map(([id,m])=>[id,changeMeta(m,change)]));
      if(!single&&change.mode==='replace'&&!change.tags.trim()&&original.some(([,m])=>m.tags?.length)
        &&!window.confirm('清除所选 '+ids.length+' 张图片的全部标签？'))return;
      submit.disabled=$('cancel').disabled=true;
      await save(changes);
      dialog.close();
    }catch(e){error.textContent=e.message;}
    finally{submit.disabled=$('cancel').disabled=false;}
  };
  dialog.showModal();category.focus();category.select();
}
