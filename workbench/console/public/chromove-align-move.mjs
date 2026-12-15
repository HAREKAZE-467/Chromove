// SPDX-License-Identifier: GPL-3.0-only
// Work in viewport CSS pixels, independent of the texture resolution.
export function alignMove(start,delta,targets,bypass=false){
  const guides=[null,null];
  const offset=delta.map((d,i)=>{
    if(bypass)return d;
    let distance=5, result=d;
    for(const p of [start,...targets]){
      if(!p||!Number.isFinite(p[i]))continue;
      const error=p[i]-start[i]-d;
      if(Math.abs(error)<distance){
        distance=Math.abs(error);result=p[i]-start[i];guides[i]=p[i];
      }
    }
    return result;
  });
  return {guides,offset};
}
export function moveGuide(host,offset,guides,copy,existing){
  const el=existing||createGuide(host);
  const [x,y,label]=el.children;
  x.hidden=guides[0]===null;y.hidden=guides[1]===null;
  if(!x.hidden)x.style.left=guides[0]+'px';
  if(!y.hidden)y.style.top=guides[1]+'px';
  label.textContent=(copy?'复制':'移动')+' · 屏幕 ΔX '+Math.round(offset[0])+'  ΔY '+Math.round(offset[1])+' px';
  return el;
}
function createGuide(host){
  const el=document.createElement('div');
  el.className='decal-move-guide';el.setAttribute('aria-hidden','true');
  const x=document.createElement('i'),y=document.createElement('i'),label=document.createElement('span');

  el.append(x,y,label);host.append(el);return el;
}
