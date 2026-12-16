// SPDX-License-Identifier: GPL-3.0-only
// Material stack order is authoritative within each map. Combine the visible
// lists at shared layer IDs, keeping folders and local effects together.
export function mergeStacks(stacks,current){
  const order=[],entries=new Map();
  for(const [name,rows] of stacks){
    let cursor=0;
    for(const row of rows){
      const {id}=row.layer;
      const key=id.startsWith('surface-')?id:JSON.stringify([name,id]);
      let item=entries.get(key);
      if(!item){
        item={name,row,slots:[]};entries.set(key,item);
        order.splice(cursor++,0,item);
      }else{
        cursor=Math.max(cursor,order.indexOf(item)+1);
        if(name===current)Object.assign(item,{name,row});
      }
      item.slots.push(name);
    }
  }
  return order;
}
export function scopeTitle(slots,names){
  if(slots.length>1)return slots.length+' 图';
  const name=slots[0];
  if(!names.includes(name))return name.length===36?name.slice(0,8):name;
  return /^[\da-f-]{36}$/i.test(name)?'贴图 '+String(names.indexOf(name)+1).padStart(2,'0'):name;
}
