// SPDX-License-Identifier: GPL-3.0-only
const edge=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
const field=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);

// This conservative check means the probe never promises a rectangle over a
// hole or a neighboring part. Cross-piece measurements require a different tool.
export function textureProbe({center,size,axes,pieces,canvas}){
  if(!field(center,2)||!field(size,2)||!field(canvas,2)||size.some(x=>x<=0)||
    !Array.isArray(pieces)||!Array.isArray(axes)||axes.length!==2||axes.some(x=>!field(x,2)))return null;
  const [cx,cy]=center,[w,h]=size,[cw,ch]=canvas;
  const [x0,y0,x1,y1]=[cx-w/2,cy-h/2,cx+w/2,cy+h/2];
  if(x0<0||y0<0||x1>cw||y1>ch)return null;
  const corners=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
  if(!pieces.some(piece=>{
    if(!Array.isArray(piece)||piece.length!==3||piece.some(p=>!field(p,2)))return false;
    const [a,b,c]=piece,orientation=edge(a,b,c);
    if(Math.abs(orientation)<1e-12)return false;
    const sign=Math.sign(orientation);
    return corners.every(p=>[[a,b],[b,c],[c,a]].every(([u,v])=>sign*edge(u,v,p)>=-1e-9));
  }))return null;
  const [u,v]=axes;
  const derivativeArea=Math.abs(u[0]*v[1]-u[1]*v[0]);
  const out={rect:[x0,y0,x1,y1],designSidePixels:[w*Math.hypot(...u),h*Math.hypot(...v)],
    gameUvBounds:[Math.abs(u[0])*w+Math.abs(v[0])*h,Math.abs(u[1])*w+Math.abs(v[1])*h],
    gameUvArea:derivativeArea*w*h};
  return [...out.designSidePixels,...out.gameUvBounds,out.gameUvArea].every(Number.isFinite)?out:null;
}

// Exact target texel bounds (top-left, half-open); do not wrap, clip or enlarge.
export function sampleFrame({rect,axes,zero,targetSize,maxSide=512}){
  if(!field(rect,4)||!field(zero,2)||!field(targetSize,2)||!Array.isArray(axes)||
    axes.length!==2||axes.some(x=>!field(x,2))||targetSize.some(x=>!Number.isInteger(x)||x<1||x>8192))return null;
  const [x0,y0,x1,y1]=rect,[[uX,vX],[uY,vY]]=axes;
  if(x1<=x0||y1<=y0||Math.abs(uX*vY-uY*vX)<1e-12)return null;
  const corners=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]].map(([x,y])=>
    [zero[0]+uX*x+uY*y,targetSize[1]-zero[1]-vX*x-vY*y]);
  const lo=corners.reduce((p,q)=>p.map((v,i)=>Math.min(v,q[i])),[Infinity,Infinity]).map(Math.floor);
  const hi=corners.reduce((p,q)=>p.map((v,i)=>Math.max(v,q[i])),[-Infinity,-Infinity]).map(Math.ceil);
  const size=hi.map((v,i)=>v-lo[i]);
  if(lo.some(v=>v<0)||hi.some((v,i)=>v>targetSize[i])||size.some(v=>v<1||v>maxSide))return null;
  return {size,rect:[...lo,...hi],transform:[uX,-vX,uY,-vY,zero[0]-lo[0],targetSize[1]-zero[1]-lo[1]]};
}
