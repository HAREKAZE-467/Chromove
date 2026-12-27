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
    const action=simple?'切换到专业模式':'切换到精简模式';
    const current=simple?'精简模式':'专业模式';
    const menu=button.id==='u-density';
    (button.querySelector('span')||button).textContent=menu?action:current;
    button.title=action;
    button.setAttribute('aria-label',menu?action:current+'，'+action);
    button.dataset.mode=mode;
  }
}
let initial='simple';
try{if(localStorage.getItem(key)==='professional')initial='professional';}catch{}
apply(initial);
for(const button of controls)button.addEventListener('click',()=>{
  if(!document.dispatchEvent(new CustomEvent('before-interface-change',{cancelable:true,detail:{fromWelcome:!!button.closest('#welcome-dialog[open]')}})))return;
  const mode=root.dataset.interface==='simple'?'professional':'simple';
  apply(mode);
  try{localStorage.setItem(key,mode);}catch{}
  document.dispatchEvent(new Event('interface-change'));
});
