// SPDX-License-Identifier: GPL-3.0-only
// Source and presentation coordinates remain separate. Coordinates and
// controls are in source pixels; only the rendered preview uses canvas pixels.
export const layoutKey=id=>id.join(':');
export const identityPanel=Object.freeze({offset:Object.freeze([0,0]),degrees:0,scale:1});
export function layoutPoint([x,y],{center}, {offset:[dx,dy],degrees,scale}=identityPanel){
  const [cx,cy]=center, a=degrees*Math.PI/180, u=(x-cx)*scale,v=(y-cy)*scale;
  const cos=Math.cos(a),sin=Math.sin(a);
  return [cx+dx+cos*u-sin*v,cy+dy+sin*u+cos*v];
}
export function patchPoints(face,weights,w,h){
  return weights.map(row=>[w,h].map((size,axis)=>size*row.reduce((v,n,i)=>v+n*face.designUv[i][axis],0)));
}
export function layoutBounds(points){
  const box=[Infinity,Infinity,-Infinity,-Infinity];
  for(const [x,y] of points){
    box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);box[2]=Math.max(box[2],x);box[3]=Math.max(box[3],y);
  }
  return box;
}
export const rectCenter=([l,t,r,b])=>[(l+r)*.5,(t+b)*.5];
export function layoutGrid(panel,transform,bounds=panel.bounds){
  const [l,t,r,b]=bounds;
  return layoutBounds([[l,t],[r,t],[r,b],[l,b]].map(p=>layoutPoint(p,panel,transform)));
}
