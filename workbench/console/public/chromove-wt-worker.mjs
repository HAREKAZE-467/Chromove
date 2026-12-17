// SPDX-License-Identifier: GPL-3.0-only
import {gameArchive} from './chromove-wt-archive.mjs';

function tile(bytes,width,height,channel){
  const w=Math.min(192,width),h=Math.min(192,height);
  const canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext('2d');
  const image=ctx.createImageData(w,h),out=image.data;
  for(let y=0,j=0;y<h;y++)for(let x=0;x<w;x++,j+=4){
    const p=4*(Math.floor(y*height/h)*width+Math.floor(x*width/w));
    for(let i=0;i<3;i++)out[j+i]=bytes[p+(channel??i)];
    out[j+3]=255;
  }
  ctx.putImageData(image,0,0);
  return canvas.transferToImageBitmap();
}
function preview(bytes,w,h,channels){
  for(const [name,c] of channels){
    const bitmap=tile(bytes,w,h,c);
    postMessage({bitmap,name},[bitmap]);
  }
}

const report=status=>postMessage({status});
async function bake(set,group,zip,show){
    const {designColor,packMaterial,pixels}=await import('./chromove-wt-maps.mjs');
    const {encodeDDS,checkDDS,referenceDDS}=await import('./chromove-dds.mjs');
    const {width:w,height:h,urls,hashes,base,write,strength,flipY,material}=set;
    const n=pixels(w,h);
    const canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext('2d',{willReadFrequently:true});
    async function read(key,gray=false){
      const url=new URL(urls[key],self.location.href);
      if(!urls[key]||url.origin!==location.origin)throw Error('缺少贴图 '+key);
      const response=await fetch(url);
      if(!response.ok)throw Error('无法读取当前 4K 预览，请重新生成');
      const blob=await response.blob(),hash=hashes?.[url.pathname.split('/').at(-1)];
      if(hash){
        const digest=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
        if(Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')!==hash)
          throw Error('预览文件校验失败，请重新生成');
      }
      const bitmap=await createImageBitmap(blob,{colorSpaceConversion:'none',premultiplyAlpha:'none'});
      try{
        if(bitmap.width!==w||bitmap.height!==h)throw Error('预览贴图尺寸不一致');
        ctx.globalCompositeOperation='copy';ctx.drawImage(bitmap,0,0);
      }finally{bitmap.close();}
      const bytes=ctx.getImageData(0,0,w,h).data;
      if(!gray)return bytes;
      const plane=new Uint8Array(n);
      for(let i=0;i<n;i++)plane[i]=bytes[i*4];
      return plane;
    }
    async function emit(rgba,index){
      if(!zip)return;
      report('正在编码并回读 '+group.files[index]);
      const bytes=encodeDDS(rgba,w,h);
      checkDDS(bytes,rgba,w,h,index?'_n':'_c');
      await zip.add(group.files[index],bytes);
    }
    report('正在读取 '+set.slot+' 的设计颜色与透明度…');
    {
      const color=designColor(w,h,await read('color'),await read('alpha',true));
      if(show)preview(color,w,h,[['设计颜色',null],['透明度',3]]);
      await emit(color,0);
    }
    if(material){
      report('正在合成材质通道…');
      const keep=!write.smooth||!write.metal||!write.normal;
      if(keep&&!base)throw Error('保留原通道时，请先选择同尺寸的原 _n.dds');
      if(keep&&base.size>128*1024*1024)throw Error('原 _n 文件超出 128 MiB');
      const packed=packMaterial(w,h,{
        base:keep?referenceDDS(new Uint8Array(await base.arrayBuffer()),w,h):null,
        roughness:write.smooth?await read('roughness',true):null,
        metallic:write.metal?await read('metallic',true):null,
        normal:write.normal?await read('normal'):null,
        height:write.normal&&strength?await read('height',true):null,
        strength:write.normal?strength:0,flipY,wtLayout:set.wtLayout
      });
      if(show)preview(packed,w,h,[['R · 光滑度',0],[set.wtLayout?'G · 法线 Y':'G · 法线 X',1],['B · 金属度',2],[set.wtLayout?'A · 法线 X':'A · 法线 Y',3]]);
      await emit(packed,1);
    }

    canvas.width=canvas.height=1;
}
self.onmessage=async({data})=>{
  try{
    // Install onmessage before awaiting WASM startup, including on a cold cache.
    const {checkSupplement}=await import('./chromove-dds.mjs');
    const {sets,plan,selected}=data,zip=plan&&gameArchive(plan);
    for(const [i,set] of sets.entries()){
      if(plan&&plan.groups[i].slot!==set.slot)throw Error('贴图组顺序已改变，请重新导出');
      await bake(set,plan?.groups[i],zip,selected===set.slot);
    }
    if(zip){
      for(const {to,file} of plan.supplements){
        report('正在检查补充文件 '+to);
        if(file.size>512*1024*1024)throw Error(to+' 超过 512 MiB');
        const bytes=new Uint8Array(await file.arrayBuffer());
        try{checkSupplement(bytes);}catch(e){throw Error(to+' · '+e.message);}
        await zip.add(to,bytes);
      }
      report('正在解压回读 ZIP，校验文件名和 CRC…');
    }
    const archive=zip?await zip.finish():null;
    postMessage({done:true,archive,file:plan?plan.name+'.zip':null});
  }catch(error){postMessage({error:error.message});}
};
