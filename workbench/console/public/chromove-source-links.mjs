// SPDX-License-Identifier: GPL-3.0-only
// File handles belong to the current browser profile. Never put a path, handle,
// permission or library ID in an exported project. The project keeps its PNG.
export async function sourceLink(project,asset,value){
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('chromove-source-links',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('links');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('links',value===undefined?'readonly':'readwrite');
      const store=tx.objectStore('links'),key=[project,asset];
      const request=value===undefined?store.get(key):value===null?store.delete(key):store.put(value,key);
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error||Error('无法保存本机来源'));
    });
  }finally{db.close();}
}

// This local comparison only drives the prompt. The native writer checks the
// submitted bytes and dimensions again before any change becomes authoritative.
export async function readSource(link,asset,interactive=false){
  let file;
  if(link.kind==='file'){
    const handle=link.handle;
    if(handle.queryPermission&&await handle.queryPermission({mode:'read'})!=='granted'){
      if(!interactive||await handle.requestPermission({mode:'read'})!=='granted')return {status:'permission'};
    }
    try{file=await handle.getFile();}
    catch(error){
      if(error.name==='NotFoundError')return {status:'missing'};
      if(error.name==='NotAllowedError')return {status:'permission'};
      throw error;
    }
  }else if(link.kind==='library'){
    if(!/^[\w-]{1,100}$/.test(link.id)||!/^[a-f0-9]{64}$/.test(asset))throw Error('库引用无效');
    const r=await fetch('/api/personal-library/'+link.id+'/assets/'+asset,{cache:'no-store'});
    if(!r.ok)return {status:'missing'};
    file=new File([await r.blob()],link.name+'.png',{type:'image/png'});
  }else throw Error('未知的素材来源');
  if(file.size>24*1024*1024)throw Error('PNG 不能超过 24 MiB');
  const bytes=await file.arrayBuffer();
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
  return {status:digest===asset?'same':'changed',file};
}

export function sourceControls({container,button,project,asset,apply,verify}){
  if(!globalThis.indexedDB)return;
  const row=document.createElement('details'),title=document.createElement('summary');
  title.textContent='本机来源';
  row.append(title);
  const note=document.createElement('p');
  row.append(note);container.append(row);
  let sequence=0;
  const describe=async()=>{
    const current=++sequence;
    const link=await sourceLink(project,asset);
    if(current!==sequence)return;
    if(!link){note.textContent='工程已嵌入图片，可关联同一份原稿。';return;}
    const {status}=await readSource(link,asset);
    if(current!==sequence)return;
    const state={same:'与工程一致',changed:'内容已变化，尚未回贴',missing:'已丢失，请重新关联',permission:'需要重新授权读取'};
    note.textContent=(link.kind==='library'?'个人库':'外部文件')+' · '+link.name+' · '+state[status];
  };
  row.ontoggle=()=>{if(row.open)describe().catch(e=>{note.textContent=e.message;});};
  const bind=async link=>{
    verify();
    if((await readSource(link,asset,true)).status!=='same')throw Error('请选择相同内容的原始 PNG。更换版本请使用“重连图片”。');
    verify();
    await sourceLink(project,asset,link);
    await describe();
  };
  if(window.showOpenFilePicker)button(row,'关联本机 PNG…',async()=>{
    let handle;
    try{[handle]=await window.showOpenFilePicker({multiple:false,types:[{description:'PNG',accept:{'image/png':['.png']}}]});}
    catch(error){if(error.name==='AbortError')return;throw error;}
    await bind({kind:'file',handle,name:handle.name});
  });
  button(row,'关联个人库原图',async()=>{
    const r=await fetch('/api/personal-library',{cache:'no-store'});
    if(!r.ok)throw Error('无法读取个人库');
    const matches=Object.values((await r.json()).items??{}).filter(i=>i.kind==='images'&&i.image===asset);
    if(matches.length!==1)throw Error(matches.length?'同图有多个库条目，请先核对来源':'个人库中没有相同原图');
    const {id,name}=matches[0];
    await bind({kind:'library',id,name});
  });
  button(row,'检查来源',describe);
  button(row,'从来源重连',async()=>{
    verify();
    const link=await sourceLink(project,asset);
    if(!link)throw Error('请先关联本机来源');
    const {status,file}=await readSource(link,asset,true);
    if(!file)throw Error('来源缺失或未获读取权限，请重新关联');
    if(status==='changed'&&!window.confirm('来源已变化。用新版本替换所选位置？'))return;
    verify();
    const next=await apply(file);
    if(next&&next!==asset&&link.kind==='file')await sourceLink(project,next,link);
  });
  button(row,'解除来源',async()=>{
    verify();await sourceLink(project,asset,null);await describe();
  });
}
