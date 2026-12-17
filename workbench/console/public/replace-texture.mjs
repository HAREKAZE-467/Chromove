// SPDX-License-Identifier: GPL-3.0-only
// The selected channel alone is replaced. Decode DDS before multipart intake.
export async function mapFile(file,channel){
  if(!/\.dds$/i.test(file.name))return file;
  if(file.size>128*1024*1024||file.size<128)throw Error('DDS 文件大小无效');
  const {referenceDDS}=await import('./chromove-dds.mjs');
  const bytes=new Uint8Array(await file.arrayBuffer()),header=new DataView(bytes.buffer);
  const w=header.getUint32(16,true),h=header.getUint32(12,true);
  const rgba=referenceDDS(bytes,w,h);
  const canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext('2d'),image=ctx.createImageData(w,h);
  const packed=/_n(?:_dmg)?\.dds$/i.test(file.name);
  if(packed&&!['normal','metallic','roughness'].includes(channel))
    throw Error('WT 材质 DDS 请选择法线、金属度或粗糙度通道');
  const out=image.data;
  for(let i=0;i<rgba.length;i+=4){
    const r=rgba[i],g=rgba[i+1],b=rgba[i+2],a=rgba[i+3];
    if(packed&&channel==='normal'){
      const x=a/127.5-1,y=1-g/127.5;
      out[i]=a;out[i+1]=255-g;out[i+2]=Math.sqrt(Math.max(0,1-x*x-y*y))*127.5+127.5;
    }else if(packed||channel==='alpha'){
      out[i]=out[i+1]=out[i+2]=packed?(channel==='roughness'?255-r:b):a;
    }else{out[i]=r;out[i+1]=g;out[i+2]=b;}
    out[i+3]=255;
  }
  ctx.putImageData(image,0,0);
  const png=await canvas.convertToBlob({type:'image/png'});
  return new File([png],file.name.slice(0,-4).slice(0,60)+'-'+channel+'.png',{type:'image/png'});
}
