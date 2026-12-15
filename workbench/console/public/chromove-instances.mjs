// SPDX-License-Identifier: GPL-3.0-only
// One surface layer may have several physical recipients. Never count them as separate instances.
export function instances(doc,image,eligible=()=>true){
  const results=new Map();
  for(const [name,stack] of [[doc.source.material,doc.paint],...Object.entries(doc.paint.textureSets??{})]){
    for(const layer of stack.layers){
      if(layer.kind!=='decal'||layer.text||layer.image!==image||!(layer.projector||layer.space==='uv'))continue;
      let entry=results.get(layer.id);
      if(!entry)results.set(layer.id,entry={layer,names:[],enabled:true});
      entry.names.push(name);entry.enabled&&=eligible(layer);
    }
  }
  return [...results.values()];
}
export function element(tag,content,parent){
  const node=document.createElement(tag);if(content)node.textContent=content;
  parent?.append(node);return node;
}
export function dialog(title){
  const box=element('dialog',null,document.body);box.className='design-dialog';
  box.setAttribute('aria-label',title);
  const header=element('header',null,box);element('strong',title,header);
  const body=element('section',null,box),footer=element('footer',null,box);
  const status=element('output',null,footer);status.setAttribute('role','status');
  let pending=false;
  function button(parent,label,fn,primary=false){
    const b=element('button',label,parent);b.type='button';if(primary)b.className='design-action';
    b.onclick=async()=>{
      if(pending)return;
      pending=true;status.textContent='';b.disabled=true;
      try{await fn();}catch(error){status.textContent=error.message;}
      finally{pending=false;b.disabled=false;}
    };return b;
  }
  button(header,'关闭',()=>box.close());
  box.addEventListener('keydown',e=>e.stopPropagation());
  box.oncancel=e=>{if(pending)e.preventDefault();};
  box.onclose=()=>box.remove();
  return {box,body,footer,status,button};
}
export function instanceDialog(doc,image,layer,{eligible,independent,edit,locate,relink,read}){
  const rows=instances(doc,image,eligible);
  const {box,body,footer,status,button}=dialog('关联源稿');
  const asset=doc.paint.assets[image],base=layer?.id??rows.find(r=>r.enabled&&!independent(r.layer))?.layer.id??rows.find(r=>r.enabled)?.layer.id;
  element('h3',asset?.name??'原素材缺失',body);
  element('p',(asset?asset.width+' × '+asset.height+' px · ':'')+rows.length+' 处引用。跨组图层作为一处处理。',body);
  const checks=new Map(),bar=element('div',null,body);
  const sync=()=>{status.textContent='已选 '+[...checks.values()].filter(n=>n.checked).length+' 处';};
  function choose(all){for(const [id,c] of checks)c.checked=!c.disabled&&(all||id===base);sync();}
  button(bar,'仅此处',()=>choose(false));button(bar,'全部关联',()=>choose(true));
  for(const {layer:item,names,enabled} of rows){
    const row=element('div',null,body);row.className='instance-row';
    const label=element('label',null,row),check=element('input',null,label);
    check.type='checkbox';check.value=item.id;check.onchange=sync;checks.set(item.id,check);
    const detached=independent(item);
    check.disabled=!enabled||!!(item.id!==base&&(detached||layer&&independent(layer)));
    element('span',item.name+' · '+names.join(' / ')+(item.space==='uv'?' · UV':' · 投射')+
      (detached?' · 独立副本':'')+(!enabled?' · 请检查可见性与锁定':''),label);
    button(row,'定位',()=>{verify();box.close();locate(names[0],item.id);});
  }
  function verify(){if(read()?.id!==doc.id||read().revision!==doc.revision)throw Error('工程已更改，请重新选择');}
  function targets(){
    verify();
    const items=rows.filter(r=>checks.get(r.layer.id).checked).map(r=>r.layer);
    if(!items.length)throw Error('请至少选择一处可编辑贴花');
    return items;
  }
  const file=element('input',null,body);file.type='file';file.accept='image/png,image/jpeg,image/webp';file.hidden=true;
  button(footer,'重连图片…',()=>{targets();file.click();});
  file.onchange=async()=>{
    if(!file.files.length)return;
    try{const items=targets();file.disabled=true;await relink(items,file.files[0],doc);box.close();}
    catch(error){status.textContent=error.message;}finally{file.disabled=false;file.value='';}
  };
  button(footer,'独立副本',()=>{const items=targets();if(items.length!==1)throw Error('请先选中一处');box.close();edit(items,true);});
  button(footer,'编辑选中源稿',()=>{const items=targets();box.close();edit(items,false);},true);
  choose(false);box.showModal();
}
