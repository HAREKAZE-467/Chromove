// SPDX-License-Identifier: GPL-3.0-only
// Keep a same-origin, short-lived ticket for drops between detached editors.
const ticket='application/x-chromove-library-ticket',key='chromove.library.drag';
export const personalImageType='application/x-chromove-library-image';
let local=null;
export function startPersonalImage(transfer,doc,revision,item){
  const token=crypto.randomUUID();
  local={token,project:doc.id,revision:doc.revision,library:revision,item,expires:Date.now()+120000};
  try{localStorage.setItem(key,JSON.stringify(local));}catch{}
  transfer.setData(personalImageType,item.id);
  transfer.setData(ticket,token);
  transfer.effectAllowed='copy';
}
export function endPersonalImage(){
  try{if(local&&JSON.parse(localStorage.getItem(key))?.token===local.token)localStorage.removeItem(key);}catch{}
  local=null;
}
export function readTicket(transfer,doc,state){
  const token=transfer.getData(ticket);
  if(!token||!doc)return null;
  let drag=local;
  if(drag?.token!==token)try{drag=JSON.parse(localStorage.getItem(key));}catch{return null;}
  if(!drag||drag.token!==token||drag.expires<Date.now()||drag.project!==doc.id||
     drag.revision!==doc.revision||state&&drag.library!==state.revision||
     transfer.getData(personalImageType)!==drag.item?.id)return null;
  const item=state?state.items[drag.item.id]:drag.item;
  return item?.kind==='images'?{item,revision:drag.library}:null;
}
