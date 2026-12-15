// SPDX-License-Identifier: GPL-3.0-only
// All pixel buffers are straight RGBA. A region owns whole source pixels,
// including their alpha, so rebuilding never double blends a soft edge.
export function raster(width,height,data){
  if(![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=4096)||data&&data.length!==width*height*4)
    throw Error('画布长宽须在 1 至 4096 像素之间');
  return {width,height,data:data??new Uint8ClampedArray(width*height*4)};
}
const copy=a=>raster(a.width,a.height,a.data.slice());
const size=a=>a.width*a.height;
const pixels=a=>new Uint32Array(a.data.buffer,a.data.byteOffset,size(a));
function same(a,b){
  if(a.width!==b.width||a.height!==b.height)throw Error('尺寸不一致，请先对齐画布');
}
export function rectMask(a,[x,y,x2,y2]){
  const {width:w,height:h}=a,m=new Uint8Array(w*h);
  if(x>=1||x2<=0||y>=1||y2<=0)return m;
  for(let j=Math.max(0,Math.floor(y*h));j<Math.min(h,Math.ceil(y2*h));j++)
    m.fill(1,j*w+Math.max(0,Math.floor(x*w)),j*w+Math.min(w,Math.ceil(x2*w)));
  return m;
}
export function region(a,{selection,protect,area}={}){
  const out=new Uint8Array(size(a));
  for(const m of [selection,protect,area])if(m&&m.length!==out.length)throw Error('蒙版尺寸不一致');
  for(let i=0;i<out.length;i++)out[i]=+(!protect?.[i]&&(!area||area[i])&&(!selection||selection[i]));
  if(!out.includes(1))throw Error('没有可编辑像素，请检查选区和保护区');
  return out;
}
export function colorMask(a,seed,tolerance,connected=false){
  const n=size(a),d=a.data,m=new Uint8Array(n),w=a.width;
  if(!Number.isInteger(seed)||seed<0||seed>=n)throw Error('请在图内取色');
  const k=seed*4;
  for(let i=0;i<n;i++){
    const p=i*4;
    m[i]=d[k+3]?+(d[p+3]>0&&Math.max(Math.abs(d[p]-d[k]),Math.abs(d[p+1]-d[k+1]),Math.abs(d[p+2]-d[k+2]))<=tolerance):+(d[p+3]===0);
  }
  if(!connected)return m;
  const out=new Uint8Array(n),q=new Uint32Array(n);let head=0,end=0;
  function visit(i){if(m[i]&&!out[i]){out[i]=1;q[end++]=i;}}
  visit(seed);
  while(head<end){
    const i=q[head++];
    if(i%w)visit(i-1);
    if(i%w<w-1)visit(i+1);
    visit(i-w);visit(i+w);
  }
  return out;
}
export function combine(a,b,m){
  same(a,b);
  const out=copy(a),p=pixels(out),q=pixels(b);
  for(let i=0;i<p.length;i++)if(m[i])p[i]=q[i];
  return out;
}
export function extract(a,m){
  const out=raster(a.width,a.height),p=pixels(out),q=pixels(a);
  for(let i=0;i<p.length;i++)if(m[i])p[i]=q[i];
  return out;
}
export function repaint(a,m,rgb,amount){
  const out=copy(a);
  for(let i=0;i<m.length;i++)if(m[i]&&a.data[i*4+3])
    for(let c=0;c<3;c++)out.data[i*4+c]=a.data[i*4+c]*(1-amount)+amount*rgb[c];
  return out;
}
// Propagate only from known neighbours. Do not sample project textures,
// other candidates or the hidden pixels inside the region being repaired.
export function repair(a,holes){
  const {width:w,height:h}=a,n=w*h,out=copy(a),p=pixels(out);
  const queue=new Uint32Array(n),pending=holes.slice();
  let front=0,end=0;
  function seed(i,j){
    if(pending[j]===1){pending[j]=2;queue[end++]=j;p[j]=p[i];}
  }
  function spread(i){
    if(i%w)seed(i,i-1);
    if(i%w<w-1)seed(i,i+1);
    seed(i,i-w);seed(i,i+w);
  }
  for(let i=0;i<n;i++)if(!pending[i]&&a.data[i*4+3])spread(i);
  if(!end&&holes.includes(1))throw Error('没有相邻的可见像素用于推断，请缩小范围');
  while(front<end)spread(queue[front++]);
  return out;
}
export function extend(a,border){
  const {width:w,height:h}=a,out=raster(w+2*border,h+2*border);
  const p=pixels(out),q=pixels(a),edge=(v,n)=>Math.max(0,Math.min(n-1,v-border));
  for(let y=0;y<out.height;y++)for(let x=0;x<out.width;x++)p[y*out.width+x]=q[edge(y,h)*w+edge(x,w)];
  return out;
}
export function autoRegions(a,count,allowed){
  const buckets=new Map(),d=a.data,n=size(a);
  const cell=k=>((d[k]>>5)<<6)|((d[k+1]>>5)<<3)|(d[k+2]>>5);
  for(let i=0;i<n;i++)if(d[i*4+3]&&(!allowed||allowed[i])){
    const b=cell(i*4);buckets.set(b,(buckets.get(b)??0)+1);
  }
  const ranked=[...buckets].sort((a,b)=>b[1]-a[1]);
  const colors=ranked.slice(0,count).map(v=>v[0]);
  const dist=(a,b)=>((a>>6)-(b>>6))**2+((a>>3&7)-(b>>3&7))**2+((a&7)-(b&7))**2;
  const groups=colors.map(()=>new Uint8Array(n));
  for(const [c] of ranked)buckets.set(c,colors.indexOf(colors.reduce((x,y)=>dist(c,x)<dist(c,y)?x:y)));
  for(let i=0;i<n;i++)if(d[i*4+3]&&(!allowed||allowed[i]))groups[buckets.get(cell(i*4))][i]=1;
  // The dominant region belongs to the base layer.
  return groups.slice(1);
}
export function split(a,layers,fill=true){
  const n=size(a),owner=new Uint8Array(n),holes=new Uint8Array(n),edges=new Uint8Array(n);
  if(layers.length>15)throw Error('最多可拆出 15 个前景层');
  for(const [l,layer] of layers.entries()){
    if(layer.mask.length!==n)throw Error('图层坐标不匹配');
    for(let i=0;i<n;i++)if(layer.mask[i]&&a.data[i*4+3])owner[i]=l+1;
  }
  let uncertain=0,inferred=0;
  const masks=Array.from({length:layers.length+1},()=>new Uint8Array(n));
  for(let i=0;i<n;i++){
    const alpha=a.data[i*4+3];
    if(!alpha)continue;
    masks[owner[i]][i]=1;
    if(owner[i]&&alpha===255&&fill){holes[i]=1;inferred++;}
    if(alpha<255||(i%a.width&&owner[i-1]!==owner[i])||(i>=a.width&&owner[i-a.width]!==owner[i])){
      edges[i]=1;uncertain++;
    }
  }
  const rows=[{name:'底图',visible:true},...layers].map((l,i)=>({
    name:l.name,visible:l.visible!==false,mask:masks[i],
    ...(i?{source:a,get image(){return extract(a,masks[i]);}}:{image:extract(a,masks[i])})
  }));
  if(inferred){
    rows[0].image=repair(rows[0].image,holes);
    for(let i=0;i<n;i++)if(holes[i])rows[0].mask[i]=1;
  }
  return {rows,edges,holes,uncertain,inferred};
}
export function stack(rows,all=false){
  const {width,height}=rows[0].image,out=raster(width,height),p=pixels(out);
  for(const row of rows){
    const image=row.source??row.image;
    same(out,image);
    if(!all&&!row.visible)continue;
    const q=pixels(image);
    for(let i=0;i<p.length;i++)if(row.mask[i])p[i]=q[i];
  }
  return out;
}
export function audit(a,b,allowed){
  same(a,b);
  const diff=raster(a.width,a.height),x=a.data,y=b.data;
  let changed=0,alpha=0,outline=0,outside=0,first=null;
  for(let i=0;i<x.length;i+=4){
    if(!x[i+3]&&!y[i+3])continue;
    if(x[i+3]!==y[i+3])alpha++;
    if(!x[i+3]!==!y[i+3])outline++;
    if(x[i]===y[i]&&x[i+1]===y[i+1]&&x[i+2]===y[i+2]&&x[i+3]===y[i+3])continue;
    changed++;if(allowed&&!allowed[i/4])outside++;
    first??=[i/4%a.width,Math.floor(i/4/a.width)];
    diff.data.set([255,56,99,255],i);
  }
  return {diff,changed,alpha,outline,outside,first};
}
