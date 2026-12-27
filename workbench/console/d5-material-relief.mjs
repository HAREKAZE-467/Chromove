// SPDX-License-Identifier: GPL-3.0-only
import {setImmediate as pause} from 'node:timers/promises';
const fail=message=>{throw Object.assign(Error(message),{status:409});};
const clamp=n=>Math.min(1,Math.max(0,n));
const pack=n=>Math.round((1+n)*127.5);

// Derivatives are sampled in the receiving triangle's own game-UV basis.
// No taps into a neighbour island or outside the design's alpha image.
export async function addRelief({checked,alpha,receivers,mask,previous,bytes,revision}){
  const {side,recipe,draft,normalProfile}=checked;
  const {groove:g,layout,opacity}=recipe;
  const {width:w,height:h}=draft;
  const profile=g??normalProfile??{strength:1,direction:'raised'};
  const gain=opacity*profile.strength*(g?g.depth/.004:1)*(profile.direction==='raised'?1:-1);
  const xChannel=layout==='wtImported'?3:1,yChannel=4-xChannel;
  if(!checked.normal||!['wtImported','chromoveLegacy'].includes(layout)||
    !g&&!alpha||!Number.isFinite(gain)||mask.length!==4*side*side||
    previous.length!==mask.length||bytes.length!==mask.length||
    alpha&&alpha.rgba.length!==4*alpha.width*alpha.height)fail('凹凸蒙版或通道无效');
  const changes=[0,0,0,0],seen=new Uint8Array(Math.ceil(side*side/8));
  const segments=[];
  if(g)for(let i=1;i<g.points.length;i++){
    const x=g.points[i-1][0]*w,y=g.points[i-1][1]*h;
    const u=g.points[i][0]*w-x,v=g.points[i][1]*h-y;
    segments.push({x,y,u,v,inv:1/(u*u+v*v||1)});
  }
  function sampleAlpha(x,y){
    if(!alpha)return 1;
    const i=Math.floor(x*alpha.width/w),j=Math.floor(y*alpha.height/h);
    return i<0||i>=alpha.width||j<0||j>=alpha.height?0:alpha.rgba[4*(i+j*alpha.width)+3]/255;
  }
  function height(x,y){
    const a=sampleAlpha(x,y);
    if(!a||!g)return a;
    let min=Infinity;
    for(const s of segments){
      const dx=x-s.x,dy=y-s.y,t=clamp((dx*s.u+dy*s.v)*s.inv);
      const du=dx-t*s.u,dv=dy-t*s.v;
      min=Math.min(min,du*du+dv*dv);
    }
    const k=clamp((g.width*.5-Math.sqrt(min))/g.bevel);
    return k*k*(3-2*k)*a;
  }
  let tick=performance.now(),budget=0,taps=0;
  for(const {art,gameUv} of receivers){
    if(!art||!gain)continue;
    const [[ax,ay],[bx,by],[cx,cy]]=gameUv.map(([x,y])=>[x*side,y*side]);
    const u=bx-ax,v=by-ay,s=cx-ax,t=cy-ay,den=u*t-s*v;
    if(Math.abs(den)<1e-10)continue;
    const left=Math.max(0,Math.floor(Math.min(ax,bx,cx))),right=Math.min(side,Math.ceil(Math.max(ax,bx,cx)));
    const top=Math.max(0,Math.floor(Math.min(ay,by,cy))),bottom=Math.min(side,Math.ceil(Math.max(ay,by,cy)));
    budget+=(right-left)*(bottom-top);
    if(budget>240000000)fail('凹凸范围过于复杂，请缩小选区');
    const [p,q,r]=art.designUv;
    const ux=((q[0]-p[0])*t-(r[0]-p[0])*v)*w/den;
    const vx=((q[1]-p[1])*t-(r[1]-p[1])*v)*h/den;
    const uy=((r[0]-p[0])*u-(q[0]-p[0])*s)*w/den;
    const vy=((r[1]-p[1])*u-(q[1]-p[1])*s)*h/den;
    for(let y=top;y<bottom;y++){
      if(performance.now()-tick>10){await pause();revision();tick=performance.now();}
      for(let x=left;x<right;x++){
        const slot=y*side+x,i=slot*4;
        // Only a nonzero value from the independent, native all-zero probe
        // can authorize a write. Scalar changes never imply permission.
        if(!mask[i])continue;
        const dx=x+.5-ax,dy=y+.5-ay,b=(dx*t-dy*s)/den,c=(dy*u-dx*v)/den,a=1-b-c;
        if(a< -1e-8||b< -1e-8||c< -1e-8)continue;
        const du=(a*p[0]+b*q[0]+c*r[0])*w,dv=(a*p[1]+b*q[1]+c*r[1])*h;
        let X=previous[i+xChannel],Y=previous[i+yChannel];
        const amount=sampleAlpha(du,dv);
        if(amount){
          taps+=4*Math.max(1,segments.length);
          if(taps>450000000)fail('凹凸路径过于复杂，请分区生成');
          // WT packing uses minus dH/dU and plus dH/dV (downward image rows).
          const sx=(height(du-ux,dv-vx)-height(du+ux,dv+vx))*.5*gain;
          const sy=(height(du+uy,dv+vy)-height(du-uy,dv-vy))*.5*gain;
          if(sx||sy){
            const nx=X/127.5-1,ny=Y/127.5-1,nz=Math.sqrt(Math.max(0,1-nx*nx-ny*ny));
            const xx=nx+sx*nz,yy=ny+sy*nz;
            const length=Math.hypot(xx,yy,nz);
            X=pack(xx/length);Y=pack(yy/length);
          }
        }
        const bit=1<<(slot&7),index=slot>>3;
        if(seen[index]&bit){
          if(bytes[i+xChannel]!==X||bytes[i+yChannel]!==Y)fail('共享像素的凹凸方向不一致，已取消候选 ('+x+', '+y+')');
          continue;
        }
        if(bytes[i+xChannel]!==previous[i+xChannel]||bytes[i+yChannel]!==previous[i+yChannel])fail('原生法线保护异常');
        seen[index]|=bit;
        bytes[i+xChannel]=X;bytes[i+yChannel]=Y;
        changes[xChannel]+=+(X!==previous[i+xChannel]);
        changes[yChannel]+=+(Y!==previous[i+yChannel]);
      }
    }
  }
  revision();
  return changes;
}
