// SPDX-License-Identifier: GPL-3.0-only
// origin is the physical position of the top left corner in reading order.
// Native UV boxes are always half-open, even for mirrored pieces.
export function boardPoint(panel,x,y){
  const {box:[l,t,w,h],origin:[a,b],span:[u,v],flipX,flipY}=panel;
  const s=(x-l)/w,r=(y-t)/h;
  return [a+(flipX?1-s:s)*u,b+(flipY?1-r:r)*v];
}
export function distanceToPath(points,x,y){
  let best=Infinity;
  for(let i=1;i<points.length;i++){
    const [a,b]=points[i-1],[c,d]=points[i],u=c-a,v=d-b;
    const t=Math.min(1,Math.max(0,((x-a)*u+(y-b)*v)/(u*u+v*v||1)));
    best=Math.min(best,(x-a-u*t)**2+(y-b-v*t)**2);
  }
  return Math.sqrt(best);
}
