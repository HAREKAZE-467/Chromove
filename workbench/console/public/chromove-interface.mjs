// SPDX-License-Identifier: GPL-3.0-only
// Presentation is local to this installation. Never store it in a project.
const key='chromove-interface-v1';
const root=document.documentElement;
const controls=document.querySelectorAll('[data-interface-switch]');
const shelf=document.getElementById('shelf-more');
shelf.onclick=()=>{
  const expand=shelf.getAttribute('aria-expanded')!=='true';
  shelf.setAttribute('aria-expanded',String(expand));
  shelf.textContent=expand?'收起操作':'更多操作';
};
function apply(mode){
  root.dataset.interface=mode;
  const simple=mode==='simple';
  for(const button of controls){
    (button.querySelector('span')||button).textContent=simple?'简易模式':'专业模式';
    button.title=simple?'切换到专业模式，显示建模、贴图组和全部工具':'切换到简易模式，专注贴图制作';
    button.setAttribute('aria-label',button.textContent+'，'+button.title);
  }
}
let initial='simple';
try{if(localStorage.getItem(key)==='professional')initial='professional';}catch{}
apply(initial);
for(const button of controls)button.addEventListener('click',()=>{
  if(!document.dispatchEvent(new Event('before-interface-change',{cancelable:true})))return;
  const mode=root.dataset.interface==='simple'?'professional':'simple';
  apply(mode);
  try{localStorage.setItem(key,mode);}catch{}
  document.dispatchEvent(new Event('interface-change'));
});
