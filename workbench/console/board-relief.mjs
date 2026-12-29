// SPDX-License-Identifier: GPL-3.0-only
import {setImmediate as yieldTask} from 'node:timers/promises';
import {boardPoint,distanceToPath} from './public/board-space.mjs';
import {png} from './board-instances.mjs';
import {requireRange as check} from './surface-range.mjs';

export function checkProfile(item){
  if(!item.relief)return;
  const {kind,bevel,depth}=item.relief;
  check(!item.text&&['seam','inset','raised','bevel'].includes(kind)&&
    Number.isFinite(depth)&&depth>0&&depth<=item.width&&Number.isFinite(bevel)&&
    bevel>0&&bevel<=item.width/2,'invalid_relief');
}
// Evaluate one physical path on both sides of each seam. The derivative
// belongs to the receiver's tangent basis, never to the neighbouring island.
export async function reliefMap(item,panel,rects,side,signal){
  const {points,width,relief:{kind,bevel,depth}}=item;
  const radius=width/2;
  const height=(x,y)=>{
    const d=distanceToPath(points,x,y);
    if(kind==='seam')return -depth*Math.max(0,1-d/radius);
    const t=Math.min(1,Math.max(0,(radius-d)/bevel));
    return depth*(kind==='bevel'?t:(kind==='raised'?1:-1)*t*t*(3-2*t));
  };
  const sx=panel.flipX?-1:1,sy=panel.flipY?-1:1;
  const step=Math.min(bevel/8,.25);
  const stride=4*side+1,data=Buffer.alloc(stride*side);
  const flat=Buffer.alloc(side*4,Buffer.from([128,128,255,255]));
  for(let y=0;y<side;y++)flat.copy(data,y*stride+1);
  let budget=0;
  for(const [l,t,w,h] of rects)for(let y=t;y<t+h;y++){
    if((budget+=w*points.length)>32768){await yieldTask();signal?.throwIfAborted();budget=0}
    for(let x=l;x<l+w;x++){
      const [u,v]=boardPoint(panel,x+.5,y+.5);
      const a=sx*(height(u-step,v)-height(u+step,v))/(2*step);
      const b=sy*(height(u,v+step)-height(u,v-step))/(2*step);
      const k=127.5/Math.hypot(1,a,b),j=y*stride+1+x*4;
      data[j]=Math.round(127.5+k*a);
      data[j+1]=Math.round(127.5+k*b);
      data[j+2]=Math.round(127.5+k);
    }
  }
  return png(side,side,data);
}
