// SPDX-License-Identifier: GPL-3.0-only
// A layer alpha can only attenuate a native, ownership-checked scalar candidate.
import {setImmediate as yieldControl} from 'node:timers/promises';
import {linkedLayers} from './public/d5-material-layers.mjs';
function fail(message){throw Object.assign(Error(message),{status:409});}
export function linkedDoc(doc,draft,key,baseOnly=false){
  const id=draft.imageDocumentId,source=doc.paint.imageDocuments?.[id];
  if(!source||source.width!==draft.width||source.height!==draft.height)fail('画布和稿件尺寸不一致');
  if(key==='composite')return doc;
  const link=linkedLayers(source.layers,key);
  if(!link)fail('关联图层不可用，请检查组、图层和剪贴底层是否可见');
  if(baseOnly&&!link.clip)return null;
  const image={...source,layers:baseOnly?[link.clip]:link.layers};
  return {...doc,paint:{...doc.paint,imageDocuments:{...doc.paint.imageDocuments,[id]:image}}};
}
export async function gateMaterial({rgba,width,height,previous,bytes,receivers,side,revision}){
  if(width*height*4!==rgba.length||bytes.length!==side*side*4||bytes.length!==previous.length)
    fail('透明度来源尺寸无效');
  const alpha=new Uint16Array(side*side);
  let tick=performance.now(),budget=0;
  for(const {art,gameUv} of receivers){
    if(!art)continue;
    const [[ax,ay],[bx,by],[cx,cy]]=gameUv.map(([x,y])=>[x*side,y*side]);
    const u=bx-ax,v=by-ay,s=cx-ax,t=cy-ay,den=u*t-s*v;
    if(Math.abs(den)<1e-10)continue;
    const left=Math.max(0,Math.floor(Math.min(ax,bx,cx))),right=Math.min(side,Math.ceil(Math.max(ax,bx,cx)));
    const top=Math.max(0,Math.floor(Math.min(ay,by,cy))),bottom=Math.min(side,Math.ceil(Math.max(ay,by,cy)));
    budget+=(right-left)*(bottom-top);
    if(budget>240000000)fail('蒙版范围太复杂，请缩小选区');
    const [p,q,r]=art.designUv;
    for(let y=top;y<bottom;y++){
      if(!(y%32)&&performance.now()-tick>10){await yieldControl();revision();tick=performance.now();}
      for(let x=left;x<right;x++){
        const dx=x+.5-ax,dy=y+.5-ay,b=(dx*t-dy*s)/den,c=(dy*u-dx*v)/den,a=1-b-c;
        if(a< -1e-8||b< -1e-8||c< -1e-8)continue;
        const slot=x+y*side,i=slot*4;
        if(bytes[i]===previous[i]&&bytes[i+2]===previous[i+2])continue;
        const xx=Math.floor((a*p[0]+b*q[0]+c*r[0])*width),yy=Math.floor((a*p[1]+b*q[1]+c*r[1])*height);
        const value=xx<0||xx>=width||yy<0||yy>=height?0:rgba[4*(xx+yy*width)+3];
        if(alpha[slot]&&alpha[slot]!==value+1)fail('共享像素对应不同图层透明度，材质候选已取消');
        alpha[slot]=value+1;
      }
    }
  }
  const changes=[0,0,0,0];
  for(let j=0;j<alpha.length;j++){
    if((j&262143)===0&&performance.now()-tick>10){await yieldControl();revision();tick=performance.now();}
    const i=4*j;
    if(bytes[i+1]!==previous[i+1]||bytes[i+3]!==previous[i+3])fail('法线通道变化，已停止');
    const weight=alpha[j]?alpha[j]-1:0;
    for(let k=0;k<=2;k+=2){
      const p=previous[i+k],q=bytes[i+k];
      if(p!==q){bytes[i+k]=Math.round(p+(q-p)*weight/255);changes[k]+=+(bytes[i+k]!==p);}
    }
  }
  revision();return changes;
}
// Intersect the selected barycentric fragments with the nonempty source's
// enclosing rectangle before native ownership checks. Keep all original
// owner records. Exact alpha sampling below can only narrow this result.
export async function narrow(receivers,{rgba,width,height},revision){
  if(rgba.length!==width*height*4)fail('画布透明度长度无效');
  let l=width,t=height,r=0,b=0;
  for(let y=0;y<height;y++){
    if(!(y%512)){await yieldControl();revision();}
    for(let x=0,i=y*width*4+3;x<width;x++,i+=4)if(rgba[i]){
      if(x<l)l=x;if(x>=r)r=x+1;if(y<t)t=y;b=y+1;
    }
  }
  if(!r)fail('关联图层为空，没有材质变化');
  if(!l&&!t&&r===width&&b===height)return;
  const edges=[[0,l/width,1],[0,r/width,-1],[1,t/height,1],[1,b/height,-1]];
  let pieces=0;
  for(const f of receivers){
    if(!f.art)continue;
    const {designUv:uv,coverage}=f.art,cropped=[];
    for(let poly of coverage){
      for(const [k,limit,sign] of edges){
        if(poly.length<3)break;
        const d=p=>sign*(p[0]*uv[0][k]+p[1]*uv[1][k]+p[2]*uv[2][k]-limit);
        const out=[];
        let a=poly.at(-1),da=d(a);
        for(const c of poly){
          const dc=d(c);
          if(da*dc<0)out.push(a.map((v,i)=>v+(c[i]-v)*da/(da-dc)));
          if(dc>=0)out.push(c);
          a=c;da=dc;
        }
        poly=out;
      }
      for(let i=2;i<poly.length;i++){
        const a=poly[0],b=poly[i-1],c=poly[i];
        if(Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))>1e-14)cropped.push([a,b,c]);
      }
    }
    if(!cropped.length)delete f.art;
    else{f.art={designUv:uv,coverage:cropped};pieces+=cropped.length;}
  }
  if(!pieces||pieces>65536)fail('透明度范围与接收面没有交集或范围过于复杂');
}
