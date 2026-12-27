// SPDX-License-Identifier: GPL-3.0-only
export const wrap=x=>x-Math.floor(x);
export const planes=['color','roughness','height','metallic','ao'];
export function surface(width,height=width){
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  return canvas.getContext('2d',{willReadFrequently:true});
}
export function renderTile(size,sources,strokes){
  const layers=planes.map((key,i)=>{
    const g=surface(size);g.fillStyle=['#716461','#999999','#808080','#000000','#ffffff'][i];g.fillRect(0,0,size,size);
    if(sources[key])g.drawImage(sources[key],0,0,size,size);
    return g;
  });
  for(const line of strokes)stampLine(layers,line);
  return layers;
}
// A stamp crossing an edge is also painted on the opposite edge, including diagonals.
// Clone from the immutable image at the start of the gesture, never its own trail.
export function stampLine(layers,line){
  const s=layers[0].canvas.width,r=s*line.radius;
  const start=line.points[0];
  for(const [i,g] of layers.entries()){
    if(!line.active[i])continue;
    g.save();g.globalAlpha=line.alpha;
    if(line.clone){
      const snapshot=surface(s);snapshot.drawImage(g.canvas,0,0);
      const pattern=g.createPattern(snapshot.canvas,'repeat');
      pattern.setTransform(new DOMMatrix().translate((start[0]-line.clone[0])*s,(start[1]-line.clone[1])*s));
      g.fillStyle=pattern;
    }else g.fillStyle=line.colors[i];
    g.beginPath();
    for(const p of line.points){
      const x=wrap(p[0])*s,y=wrap(p[1])*s;
      for(const dx of [0,-s,s])for(const dy of [0,-s,s]){
        if(x+dx+r<0||x+dx-r>s||y+dy+r<0||y+dy-r>s)continue;
        g.moveTo(x+dx+r,y+dy);g.arc(x+dx,y+dy,r,0,2*Math.PI);
      }
    }
    g.fill();g.restore();
  }
}
export function appendPoint(line,p){
  const prev=line.points.at(-1);
  if(!prev){line.points.push(p);return;}
  const dx=p[0]-prev[0],dy=p[1]-prev[1],d=Math.hypot(dx,dy);
  if(d<line.radius*.09)return;
  const n=Math.ceil(d/(line.radius*.44));
  if(line.points.length+n>8192)throw Error('笔触过长，请分段绘制');
  for(let j=1;j<=n;j++)line.points.push([prev[0]+dx*j/n,prev[1]+dy*j/n]);
}
// A central difference at the border samples its neighbour in the next tile.
export function normalBytes(raw,out,s){
  for(let y=0;y<s;y++){
    const above=((y+s-1)%s)*s,below=((y+1)%s)*s;
    for(let x=0;x<s;x++){
      const k=(y*s+x)*4;
      const dx=(raw[(y*s+(x+s-1)%s)*4]-raw[(y*s+(x+1)%s)*4])/90;
      const dy=(raw[(below+x)*4]-raw[(above+x)*4])/90;
      const a=127.5/Math.sqrt(1+dx*dx+dy*dy);
      out[k]=127.5+a*dx;out[k+1]=127.5+a*dy;out[k+2]=127.5+a;out[k+3]=255;
    }
  }
}
export function normalMap(height){
  const s=height.canvas.width,n=surface(s),pixels=n.createImageData(s,s);
  normalBytes(height.getImageData(0,0,s,s).data,pixels.data,s);
  n.putImageData(pixels,0,0);return n;
}
export function previewLight(canvas,layers,normal,sphere,angle,offset){
  const width=canvas.width,g=canvas.getContext('2d'),s=layers[0].canvas.width;
  const [color,rough,n,metal,ao]=[layers[0],layers[1],normal,layers[3],layers[4]].map(c=>c.getImageData(0,0,s,s).data);
  const image=g.createImageData(width,width),out=image.data;
  const lx=.82*Math.cos(angle),ly=.82*Math.sin(angle),lz=.572;
  for(let y=0;y<width;y++)for(let x=0;x<width;x++){
    const a=(x+.5)*2/width-1,b=1-(y+.5)*2/width;
    if(sphere&&a*a+b*b>=1)continue;
    const z=sphere?Math.sqrt(1-a*a-b*b):1;
    const u=sphere?Math.atan2(a,z)/Math.PI+.5:a+1,v=sphere ? .5-Math.asin(b)/Math.PI:1-b;
    const j=4*(Math.floor(wrap(v+offset)*s)*s+Math.floor(wrap(u+offset)*s));
    const nx=n[j]/127.5-1,ny=n[j+1]/127.5-1,nz=n[j+2]/127.5-1;
    const q=sphere?Math.hypot(a,z):1;
    const X=sphere?nx*z/q-ny*a*b/q+nz*a:nx,Y=sphere?ny*q+nz*b:ny,Z=sphere?-nx*a/q-ny*b*z/q+nz*z:nz;
    const diffuse=Math.max(0,X*lx+Y*ly+Z*lz),r=rough[j]/255;
    const spec=(1-r)*Math.pow(Math.max(0,2*diffuse*Z-lz),4+60*(1-r));
    const k=(y*width+x)*4;
    const metallic=metal[j]/255,ambient=ao[j]/255;
    for(let c=0;c<3;c++){
      const base=color[j+c];
      out[k+c]=base*(.27*ambient+.83*diffuse*(1-.8*metallic))+spec*(170*(1-metallic)+base*metallic);
    }
    out[k+3]=255;
  }
  g.putImageData(image,0,0);
}
