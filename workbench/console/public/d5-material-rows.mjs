// SPDX-License-Identifier: GPL-3.0-only
// Each changed row has one ordered [startPixel,count] + raw, unassociated
// RGBA run. Keep the original full-frame protocol for dense updates.
export async function encodeRows(previous,bytes,side,tick){
  if(previous.length!==4*side*side||bytes.length!==previous.length)throw Error('材质输入尺寸无效');
  const rows=[];
  let size=0;
  for(let y=0;y<side;y++){
    if(!(y%256))await tick();
    let first=-1,last=0;
    for(let p=y*side;p<(y+1)*side;p++){
      const i=4*p;
      if(bytes[i]===previous[i]&&bytes[i+1]===previous[i+1]&&bytes[i+2]===previous[i+2]&&bytes[i+3]===previous[i+3])continue;
      if(first<0)first=p;
      last=p;
    }
    if(first<0)continue;
    const count=last-first+1;
    size+=8+4*count;
    if(size>bytes.length*.8)return null;
    rows.push([first,count]);
  }
  const out=new Uint8Array(size),v=new DataView(out.buffer);
  let i=0;
  for(const [p,n] of rows){
    v.setUint32(i,p,true);v.setUint32(i+4,n,true);
    out.set(bytes.subarray(4*p,4*(p+n)),i+8);i+=8+4*n;
  }
  return out;
}
export function decodeRows(previous,patch,side){
  if(previous.length!==4*side*side||patch.length>previous.length)throw Error('材质增量尺寸无效');
  const out=new Uint8Array(previous),v=new DataView(patch.buffer,patch.byteOffset,patch.length);
  let row=-1;
  for(let i=0;i<patch.length;){
    if(i+8>patch.length)throw Error('材质增量数据不完整');
    const p=v.getUint32(i,true),n=v.getUint32(i+4,true),y=Math.floor(p/side);
    if(y<=row||y>=side||!n||p+n>(y+1)*side||i+8+4*n>patch.length)throw Error('材质增量范围无效');
    row=y;i+=8;
    out.set(patch.subarray(i,i+4*n),4*p);i+=4*n;
  }
  return out;
}
