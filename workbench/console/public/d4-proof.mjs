// SPDX-License-Identifier: GPL-3.0-only
// Disposable proof chart. Rasterise the selected receivers, including partial
// coverage, in each observing frame. No changes to the source image document.
import {eye,dot} from './d4-axes.mjs';
let atlas;
function pattern(width,height){
  const scale=1536/Math.max(width,height);
  const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
  if(atlas?.width===w&&atlas?.height===h)return atlas;
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const g=c.getContext('2d');g.fillStyle='#24435a';g.fillRect(0,0,w,h);
  g.strokeStyle='#38586b';g.lineWidth=2;
  const step=Math.max(18,Math.min(w,h)/7);
  for(let j=0;j<=Math.max(w,h);j+=step){g.beginPath();g.moveTo(j,0);g.lineTo(j,h);g.moveTo(0,j);g.lineTo(w,j);g.stroke();}
  g.translate(w/2,h*.51);
  const strip=w>h*4.5;
  const k=strip?Math.min(w/2370,h/244):Math.min(w/1300,h/590);
  g.scale(k,k);
  g.fillStyle='#71ded0';g.fillRect(strip?-872:-450,strip?-74:-120,24,strip?148:240);
  g.fillStyle='#f9fbff';g.font='900 146px Arial';
  g.fillText('SOYO',strip?-791:-397,strip?49:5,449);
  g.font=strip?'bold 133px Arial':'bold 75px Arial';
  g.fillText('MyGO!!!!!',strip?-254:-393,strip?46:98,strip?608:413);
  g.translate(strip?445:112,strip?0:-14);
  g.fillStyle='#ffcf6f';g.beginPath();
  const end=strip?404:302;
  for(const p of [[0,-30],[end-140,-30],[end-140,-108],[end,0],[end-140,108],[end-140,30],[0,30]])g.lineTo(...p);
  g.closePath();g.fill();g.fillStyle='#f38772';g.fillRect(0,46,39,39);
  return atlas=g.getImageData(0,0,w,h);
}
const mix=(p,w)=>p[0].map((_,k)=>w[0]*p[0][k]+w[1]*p[1][k]+w[2]*p[2][k]);
export function proof(canvas,data,source,frame){
  const ctx=canvas.getContext('2d'),W=canvas.width,H=canvas.height,{data:tex,width:tw,height:th}=pattern(data.width,data.height),view=eye(frame);
  const rows=[],vertices=new Map(source.faces.map(f=>[f.id.join(':'),f.positions]));
  let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
  for(const face of data.faces){
    const v=vertices.get(face.id.join(':'));if(!v)continue;
    const pts=v.map(p=>[dot(p,frame.right),dot(p,frame.down),dot(p,view)]);
    for(const w of face.coverage){
      const a=w.map(q=>mix(pts,q)),uv=w.map(q=>mix(face.designUv,q));
      for(const [x,y] of a){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
      rows.push([a,uv]);
    }
  }
  const scale=Math.min((W-18)/(r-l),(H-16)/(b-t)),ox=(W-(l+r)*scale)*.5,oy=(H-(t+b)*scale)*.5;
  const out=ctx.createImageData(W,H),pixels=out.data,depth=new Float64Array(W*H).fill(-Infinity);
  let count=0;
  for(const [pts,uv] of rows){
    const [[x,y,z],[u,v,h],[p,q,k]]=pts.map(([a,b,c])=>[ox+scale*a,oy+scale*b,c]);
    const det=(u-x)*(q-y)-(v-y)*(p-x);
    if(!Number.isFinite(det)||Math.abs(det)<1e-8)continue;
    const x0=Math.max(0,Math.ceil(Math.min(x,u,p))),x1=Math.min(W-1,Math.floor(Math.max(x,u,p)));
    const y0=Math.max(0,Math.ceil(Math.min(y,v,q))),y1=Math.min(H-1,Math.floor(Math.max(y,v,q)));
    for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
      const a=((i-x)*(q-y)-(j-y)*(p-x))/det,c=((j-y)*(u-x)-(i-x)*(v-y))/det,d=1-a-c;
      if(Math.min(a,c,d)<-1e-6)continue;
      const n=j*W+i,dist=z*d+h*a+k*c;
      if(dist<=depth[n])continue;
      if(depth[n]===-Infinity)count++;
      depth[n]=dist;
      const sx=Math.min(tw-1,Math.max(0,Math.floor((d*uv[0][0]+a*uv[1][0]+c*uv[2][0])*tw)));
      const sy=Math.min(th-1,Math.max(0,Math.floor((d*uv[0][1]+a*uv[1][1]+c*uv[2][1])*th)));
      const src=(sy*tw+sx)*4;
      pixels[n*4]=tex[src];pixels[n*4+1]=tex[src+1];pixels[n*4+2]=tex[src+2];pixels[n*4+3]=255;
    }
  }
  ctx.putImageData(out,0,0);
  if(count<20){ctx.fillStyle='#c1cbd2';ctx.textAlign='center';ctx.font='24px sans-serif';ctx.fillText('此角度几乎看不到选区',W/2,H/2);}
  return count;
}
