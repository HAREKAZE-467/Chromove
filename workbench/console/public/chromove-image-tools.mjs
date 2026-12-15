// SPDX-License-Identifier: GPL-3.0-only
// Only remove pixels connected to the canvas boundary. An enclosed patch of
// the same colour belongs to the artwork and retains its alpha.
export function removeBackdrop(rgba,width,height,tolerance){
  const size=width*height;
  const queue=new Uint32Array(size),seen=new Uint8Array(size);
  let head=0,tail=0,removed=0;
  const [r,g,b,a]=rgba;
  if(!a)throw Error('左上角已透明，请换用左上角带纯色背景的图片。');
  function visit(i){
    if(seen[i])return;
    seen[i]=1;
    const p=i*4;
    if(Math.max(Math.abs(rgba[p]-r),Math.abs(rgba[p+1]-g),Math.abs(rgba[p+2]-b))>tolerance)return;
    if(rgba[p+3])removed++;
    rgba[p+3]=0;
    queue[tail++]=i;
  }
  for(let x=0;x<width;x++){visit(x);visit(size-width+x);}
  for(let y=0;y<height;y++){visit(y*width);visit((y+1)*width-1);}
  while(head<tail){
    const i=queue[head++];
    if(i%width)visit(i-1);
    if(i%width!==width-1)visit(i+1);
    if(i>=width)visit(i-width);
    if(i<size-width)visit(i+width);
  }
  if(removed===size)throw Error('背景覆盖了整张图，请降低容差或换一张图片。');
  return removed;
}

export async function raster(url,kind,tolerance,signal){
  const r=await fetch(url,{signal});
  if(!r.ok)throw Error('无法读取工程图片');
  const src=await createImageBitmap(await r.blob());
  const scale=kind==='upscale'?2:kind==='cutout'?1:Math.min(1,(kind==='vision'?1024:2048)/Math.max(src.width,src.height));
  const canvas=document.createElement('canvas');
  try{
    const width=Math.max(1,Math.round(src.width*scale)),height=Math.max(1,Math.round(src.height*scale));
    if(width>4096||height>4096)throw Error('结果长边超过 4096 像素，请选用较小的素材。');
    canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d',{willReadFrequently:kind==='cutout'});
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(src,0,0,width,height);
    if(kind==='cutout'){
      const p=ctx.getImageData(0,0,width,height);
      removeBackdrop(p.data,width,height,tolerance);
      ctx.putImageData(p,0,0);
    }
    signal.throwIfAborted();
    const data=canvas.toDataURL('image/png').split(',')[1];
    if(!data||data.length>32*1024*1024)throw Error('图片过大，请选择较小的素材。');
    return {width,height,data};
  }finally{src.close();canvas.width=canvas.height=1;}
}
