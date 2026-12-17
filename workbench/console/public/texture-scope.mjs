// SPDX-License-Identifier: GPL-3.0-only
export function updateScope(list,caption){
  const boxes=[...list.querySelectorAll('input[type=checkbox]')];
  const chosen=boxes.filter(el=>el.checked);
  for(const box of boxes)box.disabled=!box.checked&&box.dataset.hidden==='1';
  caption.textContent='已选 '+chosen.length+' / '+boxes.length+' 组';
  return chosen.map(el=>el.value);
}
