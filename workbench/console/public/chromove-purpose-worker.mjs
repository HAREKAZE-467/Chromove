// SPDX-License-Identifier: GPL-3.0-only
import {checkedArchive,crc} from './chromove-wt-archive.mjs';
import {planFiles,safeStem} from './chromove-export-plan.mjs';
const status=message=>postMessage({message});
const bytes=async blob=>new Uint8Array(await blob.arrayBuffer());
function chunk(type,body){
  const data=new Uint8Array(body.length+12),v=new DataView(data.buffer);
  v.setUint32(0,body.length);data.set(new TextEncoder().encode(type),4);data.set(body,8);
  v.setUint32(data.length-4,crc(data.subarray(4,-4)));
  return data;
}
// Write straight-channel RGBA. Canvas round-trips would lose RGB when alpha is zero.
async function encode(size,raw,kind){
  const header=new Uint8Array(13),v=new DataView(header.buffer);
  v.setUint32(0,size);v.setUint32(4,size);
  header[8]=kind==='height'?16:8;header[9]=kind==='height'?0:6;
  const packed=await bytes(new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))));
  return bytes(new Blob([new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',packed),chunk('IEND',new Uint8Array())]));
}
async function retrieve(url,hash){
  if(!url||new URL(url,location.href).origin!==location.origin)throw Error('缺少预览贴图，请重新生成');
  const r=await fetch(url);
  if(!r.ok)throw Error('无法读取贴图，请重新生成预览');
  const data=await bytes(r);
  if(hash){
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
    if(Array.from(digest,v=>v.toString(16).padStart(2,'0')).join('')!==hash)throw Error('贴图校验失败，请重新生成');
  }
  return data;
}
async function texture(file,size,rgba){
  const {urls,hashes}=file.source;
  const get=async key=>{
    const url=urls[key],data=await retrieve(url,hashes?.[url?.split('/').at(-1)]);
    if(data[24]!==8)throw Error('未知的烘焙位深');
    return data;
  };
  const ctx=new OffscreenCanvas(4096,4096).getContext('2d',{willReadFrequently:true});
  async function pixels(key){
    const im=await createImageBitmap(new Blob([await get(key)]),{colorSpaceConversion:'none',premultiplyAlpha:'none'});
    try{
      if(im.width!==4096||im.height!==4096)throw Error('需要 4K 烘焙');
      ctx.drawImage(im,0,0);
      return ctx.getImageData(0,0,4096,4096).data;
    }finally{im.close();}
  }
  const kind=file.key,step=4096/size;
  if(kind!=='rgba'&&kind!=='height'&&step===1)return get(kind);
  const gray=kind==='height',stride=1+size*(gray?2:4),raw=new Uint8Array(size*stride);
  if(kind==='rgba'){
    for(const key of new Set(rgba)){
      const channels=rgba.flatMap((k,i)=>key===k?[i]:[]);
      const data=['white','black'].includes(key)?null:await pixels(key);
      for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        let sum=0;
        if(data)for(let j=0;j<step;j++)for(let i=0;i<step;i++)sum+=data[4*((y*step+j)*4096+x*step+i)];
        const val=data?Math.round(sum/(step*step)):key==='white'?255:0;
        const p=y*stride+1+x*4;
        for(const c of channels)raw[p+c]=val;
      }
    }
  }else{
    const data=await pixels(kind);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      let r=0,g=0,b=0;
      for(let j=0;j<step;j++)for(let i=0;i<step;i++){
        const pos=4*((y*step+j)*4096+x*step+i);
        r+=data[pos];g+=data[pos+1];b+=data[pos+2];
      }
      const p=y*stride+1+x*(gray?2:4),n=step*step;
      if(gray){
        const v=Math.round(r*257/n);raw[p]=v>>8;raw[p+1]=v&255;
      }else{
        r/=n;g/=n;b/=n;
        if(kind==='normal'){
          const scale=127.5/(Math.hypot(r-127.5,g-127.5,b-127.5)||1);
          r=127.5+(r-127.5)*scale;g=127.5+(g-127.5)*scale;b=127.5+(b-127.5)*scale;
        }
        raw[p]=Math.round(r);raw[p+1]=Math.round(g);raw[p+2]=Math.round(b);raw[p+3]=255;
      }
    }
  }
  ctx.canvas.width=1;
  return encode(size,raw,kind);
}
async function imageFile({id,revision},source){
  const r=await fetch('/api/projects/'+id+'/paint/image-export',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({revision,documentId:source.id,outputSpace:'srgb'})});
  if(!r.ok||r.status===204)throw Error('请确认画布及工程修订后重试');
  return bytes(r);
}
self.onmessage=async({data:o})=>{
  try{
    const files=planFiles(o),single=files.length===1&&o.task==='image';
    const zip=single?null:checkedArchive([...files.map(f=>f.name),'manifest.json']);
    const manifest={revision:o.revision,task:o.task,files:[]};
    let blob;
    for(const f of files){
      status('正在导出 '+(manifest.files.length+1)+' / '+files.length+' · '+f.name);
      const data=f.key?await texture(f,o.size,o.rgba):await imageFile(o,f.source);
      const im=await createImageBitmap(new Blob([data]));
      const {width,height}=im;im.close();
      if(width!==(f.key?o.size:f.source.width)||height!==(f.key?o.size:f.source.height)||
          (f.key==='height'&&(data[24]!==16||data[25]!==0)))throw Error('图片尺寸或位深校验失败');
      manifest.files.push({file:f.name,source:f.source.name,width,height,bits:data[24],channel:f.key,
        components:f.key==='rgba'?o.rgba:undefined,sourceBits:f.key==='height'?8:undefined,fonts:f.source.fonts});
      if(zip)await zip.add(f.name,data);else blob=new Blob([data],{type:'image/png'});
    }
    if(zip){
      status('回读 ZIP 并核对文件…');
      await zip.add('manifest.json',new TextEncoder().encode(JSON.stringify(manifest,null,2)));
      blob=await zip.finish();
    }
    postMessage({blob,name:single?files[0].name:safeStem(o.prefix||o.task)+'-r'+o.revision+'.zip',count:files.length});
  }catch(error){postMessage({error:error.message});}
};