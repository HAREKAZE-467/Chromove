// SPDX-License-Identifier: GPL-3.0-only
import {currentLanguage} from './workbench-language.mjs';
const t=(zh,en,ja)=>({en,ja})[currentLanguage()]||zh;
const el=(tag,s)=>{const n=document.createElement(tag);if(s)n.textContent=s;return n};
export async function personalRequest(body){
 const r=await fetch('/api/personal-elements',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
 const data=await r.json();
 if(!r.ok)throw Error(data.error);
 return data;
}
function ask(initial,remove=false){
 return new Promise(resolve=>{
  const dialog=el('dialog'),form=el('form'),name=el('input'),actions=el('div');
  dialog.className='ce-name';dialog.translate=false;
  const title=remove?t('从个人库移除？','Remove from library?','個人ライブラリから削除しますか？'):t('个人元素名称','Personal element name','個人エレメント名');
  const cancel=el('button',t('取消','Cancel','キャンセル')),save=el('button',remove?t('移除','Remove','削除'):t('保存','Save','保存'));
  name.maxLength=40;name.value=initial.slice(0,40);name.required=true;name.disabled=remove;
  name.setAttribute('aria-label',title);form.method='dialog';
  cancel.type='button';cancel.onclick=()=>dialog.close();save.type='submit';
  form.onsubmit=e=>{e.preventDefault();if(name.value.trim())dialog.close('ok')};
  dialog.onclose=()=>{dialog.remove();resolve(dialog.returnValue==='ok'?name.value.trim():null)};
  actions.append(cancel,save);form.append(el('strong',title),name,actions);dialog.append(form);document.body.append(dialog);dialog.showModal();
  if(!remove)name.select();
 });
}
const ref=({id,version})=>({id,version});
const changed=()=>window.dispatchEvent(new Event('cm-personal-changed'));
export async function captureElement(origin,item){
 const name=await ask(item.name);
 if(!name)return;
 await personalRequest({op:'capture',projectId:origin.id,revision:origin.revision,documentId:origin.documentId,layerId:item.id,name});
 changed();
}
export function management({root,get,notify,load}){
 const tools=el('select'),file=el('input');
 tools.className='ce-manage';tools.setAttribute('aria-label',t('管理元素','Manage elements','管理'));
 file.hidden=true;file.type='file';file.accept='.json';root.append(file);
 const labels={more:t('管理','Manage','管理'),preset:t('保存当前参数…','Save preset…','プリセットを保存…'),import:t('导入元素…','Import…','読み込み…'),export:t('导出分享…','Export…','書き出し…'),rename:t('重命名…','Rename…','名前を変更…'),remove:t('移除…','Remove…','削除…')};
 function sync(){
  const d=get().active;
  labels.contribute=d?.availableToAI?t('停止供 AI 使用','Stop sharing with AI','AI への提供を停止'):t('供 AI 使用','Make available to AI','AI に提供');
  tools.replaceChildren(...['more',...(d&&d.category!=='personal'?['preset']:[]),'import',...(d?.category==='personal'?['contribute','export','rename','remove']:[])].map(k=>new Option(labels[k],k)));
 }
 const perform=async action=>{
  tools.disabled=true;
  try{
   const item=await action();
   if(item){changed();await load(item.id);}
  }catch(e){notify(e.message)}finally{tools.disabled=false}
 };
 file.onchange=()=>{
  const f=file.files[0];file.value='';if(!f)return;
  void perform(async()=>{
   if(f.size>32*1024*1024)throw Error(t('文件过大','File too large','ファイルが大きすぎます'));
   return personalRequest({op:'import',package:JSON.parse(await f.text())});
  });
 };
 tools.onchange=()=>{
  const op=tools.value;tools.value='more';
  if(op==='import'){file.click();return;}
  if(op==='more')return;
  const {active,values}=get(),element=ref(active);
  void perform(async()=>{
   if(op==='contribute')return personalRequest({op,element,enabled:!active.availableToAI});
   if(op==='export'){
    const data=await personalRequest({op,element}),link=el('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
    link.download='Chromove.element.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);return;
   }
   const name=await ask(active.name[currentLanguage()],op==='remove');
   if(!name)return;
   return personalRequest({op,element,name,values});
  });
 };
 return {tools,sync};
}
