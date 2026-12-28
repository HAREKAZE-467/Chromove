// SPDX-License-Identifier: GPL-3.0-only
// Values describe the sampled sRGB raster, never a quality score.
const round=n=>Math.round(n*10000)/10000;
const luma=(a,i)=>.2126*a[i]+.7152*a[i+1]+.0722*a[i+2];
export function measure({data,width:w,height:h},before){
  const bins=new Map(),cells=Array.from({length:16},(_,i)=>({rect:[i%4/4,(i>>2)/4,.25,.25],n:0,edges:0,sum:0}));
  let count=0,sum=0,sum2=0,edges=0,weight=0,mx=0,my=0,changed=0,x0=w,x1=0,y0=h,y1=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4;
    if(before&&Math.max(Math.abs(data[i]-before[i]),Math.abs(data[i+1]-before[i+1]),Math.abs(data[i+2]-before[i+2]),Math.abs(data[i+3]-before[i+3]))>5){
      changed++;x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);
    }
    if(data[i+3]<16)continue;
    const v=luma(data,i),key=(data[i]>>5)*64+(data[i+1]>>5)*8+(data[i+2]>>5);
    const bin=bins.get(key)??[0,0,0,0];
    bin[0]++;for(let k=0;k<3;k++)bin[k+1]+=data[i+k];bins.set(key,bin);
    const c=cells[Math.floor(4*x/w)+4*Math.floor(4*y/h)];
    const d=Math.hypot(x&&data[i-1]>=16?v-luma(data,i-4):0,y&&data[i-4*w+3]>=16?v-luma(data,i-4*w):0);
    if(d>20){edges++;c.edges++}
    weight+=d;mx+=d*(x+.5);my+=d*(y+.5);
    count++;sum+=v;sum2+=v*v;c.n++;c.sum+=v;
  }
  if(!count)throw Error('Empty frame');
  const mean=sum/count;
  return {sample:[w,h],coverage:round(count/(w*h)),mean:round(mean),contrast:round(Math.sqrt(Math.max(0,sum2/count-mean**2))),
    detail:round(edges/count),edgeCenter:weight?[round(mx/weight/w),round(my/weight/h)]:null,
    palette:[...bins.values()].sort((a,b)=>b[0]-a[0]).slice(0,6).map(([n,...rgb])=>({
      rgb:'#'+rgb.map(x=>Math.round(x/n).toString(16).padStart(2,'0')).join(''),fraction:round(n/count)})),
    grid:cells.map(({rect,n,edges,sum})=>({rect,detail:n?round(edges/n):null,mean:n?round(sum/n):null})),
    ...(before?{delta:{fraction:round(changed/(w*h)),rect:changed?[x0/w,y0/h,(x1-x0+1)/w,(y1-y0+1)/h].map(round):null}}:{})};
}

// Each annotation uses the visible bounding box in this particular shot.
// Surface samples distinguish blocked targets from low-contrast lettering.
export function examine(meta,regions=[],pixels){
  return regions.map(({rect,layerId,surface,slot,direction,kind,texturePixels})=>{
    const [x,y,w,h]=rect;
    if(![x,y,w,h].every(Number.isFinite)||x<0||y<0||w<=0||h<=0||x+w>1.00001||y+h>1.00001)throw Error('Invalid region');
    const points=(meta.points||[]).filter(p=>p?.xy&&p.xy[0]>=x&&p.xy[0]<=x+w&&p.xy[1]>=y&&p.xy[1]<=y+h);
    const missed=points.filter(p=>(surface&&p.surface!==surface)||(slot&&p.slot!==slot));
    const px=[round(meta.width*w),round(meta.height*h)],notes=[];
    if(missed.length)notes.push('check-occlusion');
    if(kind==='text'&&px[1]<16)notes.push('check-text-size');
    if(kind==='text'&&direction==='reverse')notes.push('check-reading-direction');
    if(texturePixels&&px[0]>texturePixels[0]*1.5)notes.push('check-resolution');
    const samples=points.filter(p=>p.uv&&!missed.includes(p)).sort((a,b)=>a.xy[0]-b.xy[0]);
    const spans=[];
    for(let i=1;i<samples.length;i++){
      const a=samples[i-1],b=samples[i];
      if(a.slot!==b.slot||Math.abs(a.xy[1]-b.xy[1])>.001)continue;
      const dx=b.xy[0]-a.xy[0],du=b.uv[0]-a.uv[0],dv=b.uv[1]-a.uv[1];
      if(dx>0)spans.push({at:b.xy,du:round(du),uvPerPixel:round(Math.hypot(du,dv)/(meta.width*dx))});
    }
    if(spans.some(s=>Math.abs(s.du)>.45))notes.push('check-uv-wrap-or-seam');
    if(kind==='text'&&spans.length&&spans.every(s=>s.du<0))notes.push('check-mirrored-uv');
    const l=[];
    for(let j=Math.ceil(y*pixels.height);j<(y+h)*pixels.height&&j<pixels.height;j++)
      for(let i=Math.ceil(x*pixels.width);i<(x+w)*pixels.width&&i<pixels.width;i++){
        const off=(j*pixels.width+i)*4;
        if(pixels.data[off+3]>=16)l.push(luma(pixels.data,off));
      }
    l.sort((a,b)=>a-b);
    const range=l.length?round(l[Math.floor(.95*l.length)]-l[Math.floor(.05*l.length)]):null;
    if(range!==null&&range<18)notes.push('check-contrast');
    return {rect,view:meta.view,slot,layerId,surface,px,kind,range,spans,blockedSamples:missed.length,samples:points.length,notes};
  });
}
