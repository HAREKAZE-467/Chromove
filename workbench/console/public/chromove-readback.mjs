// SPDX-License-Identifier: GPL-3.0-only
import {referenceDDS,checkSupplement} from './chromove-dds.mjs';
import {buildSkinPlan,parseBLK} from './chromove-wt-plan.mjs';

export function checkColorName(name,slot,template,choices){
  if(!/\.dds$/i.test(name)||/_n(?:_dmg)?\.dds$/i.test(name))throw Error('请选择颜色 DDS，不接受材质通道');
  if(!template.trim())return;
  const target=buildSkinPlan([{...slot,material:false}],{template,choices,omit:true});
  const from=target.maps[0].from.toLowerCase().replace(/\*$/,'');
  if(!parseBLK(template).some(m=>m.from.toLowerCase().replace(/\*$/,'')===from)||
      target.files[0].toLowerCase()!==name.toLowerCase())throw Error('DDS 与当前贴图组的 BLK 颜色映射不符');
}

export async function colorFiles(file,slot,template,choices){
  checkColorName(file.name,slot,template,choices);
  if(file.size>128*1024*1024)throw Error('DDS 超过 128 MiB');
  const bytes=new Uint8Array(await file.arrayBuffer());
  checkSupplement(bytes);
  const side=4096,view=new DataView(bytes.buffer);
  if(view.getUint32(12,true)!==side||view.getUint32(16,true)!==side)
    throw Error('请选取 4096 × 4096 颜色 DDS');
  const rgba=referenceDDS(bytes,side,side);
  // Store alpha as an independent plane so fully transparent pixels retain RGB.
  const canvas=new OffscreenCanvas(side,side),ctx=canvas.getContext('2d');
  const image=ctx.createImageData(side,side),out=image.data;
  const result=[];
  for(const channel of ['color','alpha']){
    for(let i=0;i<out.length;i+=4){
      if(channel==='color'){out[i]=rgba[i];out[i+1]=rgba[i+1];out[i+2]=rgba[i+2];}
      else out[i]=out[i+1]=out[i+2]=rgba[i+3];
      out[i+3]=255;
    }
    ctx.putImageData(image,0,0);
    const blob=await canvas.convertToBlob({type:'image/png'});
    result.push(new File([blob],file.name.slice(0,64)+'-'+channel+'.png',{type:'image/png'}));
  }
  return result;
}
