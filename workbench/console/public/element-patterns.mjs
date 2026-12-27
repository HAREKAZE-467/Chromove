// SPDX-License-Identifier: GPL-3.0-only
export const color=value=>({type:'color',default:value});
export const integer=(value,min,max)=>({type:'integer',default:value,min,max});
export const tau=2*Math.PI;
export function def(id,category,title,viewBox,params,tags=[]){
 const [zh,en,ja]=title.split('|');
 return {format:'chromove-element/1',id:'builtin.'+category+'.'+id,category,name:{'zh-CN':zh,en,ja},viewBox,params,tags,version:1,recipe:id};
}
export function draw(){
 const nodes=[];
 const add=node=>nodes.push({key:'part'+nodes.length,...node});
 const poly=(points,fill,opacity=1)=>add({kind:'polygon',points,fill,opacity});
 const rect=(x,y,w,h,fill,angle=0,opacity=1)=>add({kind:'rect',box:[x,y,w,h],fill,angle,opacity});
 const dot=(x,y,rx,ry,fill,angle=0,opacity=1)=>add({kind:'ellipse',box:[x-rx,y-ry,rx*2,ry*2],fill,angle,opacity});
 const line=(a,b,t,fill,o=1)=>{
  const [x,y]=a,[u,v]=b,l=Math.hypot(u-x,v-y);if(l<.001)return;
  const dx=(v-y)*t/l/2,dy=(x-u)*t/l/2;
  poly([[x+dx,y+dy],[u+dx,v+dy],[u-dx,v-dy],[x-dx,y-dy]],fill,o);
 };
 const word=(content,x,y,w,h,fill,font='plexMono',tracking=0,opacity=1,weight=700)=>add({kind:'text',box:[x,y,w,h],content,fill,font,tracking,opacity,weight});
 return {nodes,poly,rect,dot,line,word};
}
export const polar=(x,y,r,a)=>[x+Math.cos(a)*r,y+Math.sin(a)*r];
export const radial=(x,y,r,n,phase=-Math.PI/2,inner=1)=>Array.from({length:n},(_,i)=>polar(x,y,i%2?r*inner:r,phase+tau*i/n));
export function stamp(d,m,x,y,r,a,color,alpha=1){
 if(m==='dot')d.dot(x,y,r,r,color,0,alpha);
 else if(m==='petal')d.dot(x,y,r*.53,r,color,a*360/tau,alpha);
 else d.poly(radial(x,y,r,m==='star'?10:m==='hex'?6:4,a,m==='star'?.44:1),color,alpha);
}
const names=[
'点阵|Dot matrix|ドット配列','半调渐变|Halftone|ハーフトーン','透明渐隐|Opacity fade|濃淡グラデーション','棋盘格|Checker tiles|市松模様','渐细排线|Tapered lines|テーパー線','警示斜纹|Hazard stripes|警戒ストライプ','波形刻度|Wave meter|波形目盛り','正弦路径|Sine path|正弦曲線','圆弧路径|Arc path|円弧配列','环形阵列|Ring array|円形配列','放射光线|Sunburst|放射線','螺旋星轨|Spiral trail|渦巻き','花瓣散布|Petal drift|花びら散布','渐密星尘|Stardust|星くず','无缝纹样|Seamless tile|シームレスタイル'];
export const patterns=names.map((title,i)=>{
 const matrix=i<4||i===14,round=i>=9&&i<=11;
 const params={base:color('#F5DCB2'),accent:color('#D55B43'),count:integer(matrix?8:16,3,matrix?12:36)};
 if(matrix)params.rows=integer(4,2,8);
 if(i!==3)params.size=integer(72,15,100);
 if([0,1,2,7,8,9,11,12,13,14].includes(i))params.motif={type:'choice',default:i===12?'petal':i===13?'star':i===14?'hex':'dot',choices:['dot','diamond','star','hex','petal']};
 if(i===12||i===13)params.seed=integer(21,0,99999);
 if(i===7||i===8)params.bend=integer(70,0,100);
 return def('pattern-'+i,'pattern',title,[1000,round?1000:500],params,['阵列','图案','pattern','repeat','繰り返し']);
});
export function generatePattern(def,v){
 const i=patterns.indexOf(def),d=draw(),{base,accent,count:n,rows,size,seed,motif}=v;
 let state=seed||0;
 const rand=()=>((state=(1664525*state+1013904223)>>>0)/4294967296);
 const s=size/100;
 for(let j=0;j<n;j++){
  const x=(j+.5)*1000/n,f=j/(n-1),a=tau*j/n,ink=j%3?base:accent;
  if(rows){
   const w=1000/n,h=500/rows,r=.46*Math.min(w,h)*s;
   for(let k=0;k<rows;k++){
    const y=(k+.5)*h,c=(k+j)%2?base:accent;
    if(i===3)d.rect(j*w,k*h,w,h,c);
    else stamp(d,motif,x,y,r*(i===1?1-.84*f:1),i===14?(k+j)%2*tau/12:0,c,i===2?1-.92*f:1);
   }
  }else if(i===4)d.rect(x-300/n,40,600/n*s*(1-.88*f),420,ink,0,1-.75*f);
  else if(i===5){
   const l=800*j/n,w=750/n*s;
   d.poly([[l,500],[l+w,500],[l+w+200,0],[l+200,0]],j%2?base:accent);
  }else if(i===6){
   const h=46+380*Math.abs(Math.sin(a*2)*Math.cos(a*1.5));
   d.rect(x-390*s/n,250-h/2,780*s/n,h,ink);
  }else if(i===7||i===8){
   const y=i===7?250+Math.sin(f*tau)*1.8*v.bend:400-Math.sin(f*Math.PI)*3*v.bend;
   stamp(d,motif,x,y,Math.min(65,425/n)*s,a,ink);
  }else if(i===9||i===11){
   const b=i===9?a:2*a-Math.PI/2,[u,y]=polar(500,500,i===9?365:75+350*f,b);
   stamp(d,motif,u,y,Math.min(64,930/n)*s*(i===11?.3+.7*f:1),b,ink);
  }else if(i===10){
   const w=tau/n*s*.38;
   d.poly([polar(500,500,110,a-w/2),polar(500,500,480,a-w),polar(500,500,480,a+w),polar(500,500,110,a+w/2)],ink);
  }else{
   const r=(8+rand()*42)*s;
   stamp(d,motif,60+880*(i===13?f*f:rand()),60+380*rand(),r,rand()*tau,ink,.28+rand()*.72);
  }
 }
 return d.nodes;
}
