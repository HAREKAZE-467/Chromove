// SPDX-License-Identifier: GPL-3.0-only
export const cross=([a,b],[c,d],[x,y])=>(c-a)*(y-b)-(d-b)*(x-a);
const eps=1e-9;
// Horizontal half-open span. Same centre, edge tolerance and winding rule as
// locateProtectedPeriodicOwners, without periodic guessing or a display limit.
export function triangle(points){
  let [a,b,c]=points;
  const det=cross(a,b,c);
  if(Math.abs(det)<=eps)return null;
  if(det<0)[b,c]=[c,b];
  const edges=[[a,b],[b,c],[c,a]].map(([p,q])=>{
    const dx=q[0]-p[0],dy=q[1]-p[1],e=eps*Math.max(1,Math.abs(dx),Math.abs(dy));
    return {p,dx,dy,e,inclusive:dy<0||dy===0&&dx>0};
  });
  const ys=points.map(p=>p[1]);
  return {top:Math.floor(Math.min(...ys)),bottom:Math.ceil(Math.max(...ys)),span(y,left,right){
    for(const {p,dx,dy,e,inclusive} of edges){
      const v=dx*(y+.5-p[1]);
      if(!dy){
        if(inclusive?v< -e:v<=e)return;
      }else{
        const limit=p[0]-.5+(v+(inclusive?e:-e))/dy;
        if(dy<0)left=Math.max(left,Math.ceil(limit));
        else right=Math.min(right,Math.ceil(limit));
      }
    }
    if(right>left)return [left,right];
  }};
}
