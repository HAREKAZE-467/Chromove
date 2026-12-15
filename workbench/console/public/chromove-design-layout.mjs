// SPDX-License-Identifier: GPL-3.0-only
import {canvas,draw,read} from './chromove-design-io.mjs';
import {combine} from './chromove-design-pixels.mjs';

const slots=[.18,.5,.82];
const colors=[
  [[230,131,67],[204,95,51],[243,174,97]],
  [[73,154,190],[50,111,159],[99,186,194]],
  [[157,114,171],[112,93,155],[186,141,165]]
];
export function bounds(width,m){
  let left=width,top=m.length,right=-1,bottom=-1;
  for(let i=0;i<m.length;i++)if(m[i]){
    const x=i%width,y=Math.floor(i/width);
    left=Math.min(left,x);right=Math.max(right,x);
    top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  if(right<0)throw Error('请扩大可绘范围');
  return {x:left,y:top,w:right-left+1,h:bottom-top+1};
}
// Keep layout and color independent. Score only the alpha actually landing
// inside the allowed region, never a provider's claimed quality.
export function draft({source,reference,mask,frame=mask,theme,strength},layout,tone){
  const {x,y,w,h}=bounds(source.width,frame);
  const ratio=.78*Math.min(w/reference.width,h/reference.height);
  const dw=Math.max(1,Math.round(reference.width*ratio)),dh=Math.max(1,Math.round(reference.height*ratio));
  const dx=x+Math.round((w-dw)*slots[layout]),dy=y+Math.round((h-dh)*slots[layout]);
  const overlay=canvas(dw,dh),g=overlay.getContext('2d');
  g.imageSmoothingQuality='high';g.drawImage(draw(reference),0,0,dw,dh);
  const tint=colors[theme][tone];
  g.globalCompositeOperation='source-atop';g.fillStyle='rgba('+tint.join(',')+','+strength+')';g.fillRect(0,0,dw,dh);
  const data=g.getImageData(0,0,dw,dh).data;
  let total=0,kept=0;
  for(let j=0,k=3;j<dh;j++)for(let i=0;i<dw;i++,k+=4){
    total+=data[k];if(mask[(dy+j)*source.width+dx+i])kept+=data[k];
  }
  if(!total)throw Error('参考图没有可见内容');
  const merged=draw(source);merged.getContext('2d').drawImage(overlay,dx,dy);
  return {image:combine(source,read(merged),mask),score:kept/total,layout,tone};
}
export function best(rows){
  const pick=rows.reduce((winner,r)=>r.score>winner.score||r.score===winner.score&&r.layout===1?r:winner);
  if(!pick.score)throw Error('参考图完全落在保护区，请调整可绘范围');
  return pick;
}
