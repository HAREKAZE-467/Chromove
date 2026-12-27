// SPDX-License-Identifier: GPL-3.0-only
// The caller already checked the project revision and resolution. Never
// change the displayed canvas while a newer preview may still supersede it.
export function restoreImageTiles(packet,header,previous,width,height,areas){
  const [id,w,h,parts]=JSON.parse(header);
  if(!previous?.tag||previous.tag!==id||w!==width||h!==height||
     !Array.isArray(parts)||parts.length>16||previous.pixels.length!==4*w*h)throw Error('画布局部回执已过期');
  let expected=0;
  const cells=new Set();
  for(const part of parts){
    if(!Array.isArray(part)||part.length!==4)throw Error('画布局部范围无效');
    const [x,y,c,r]=part,cell=Math.floor(y/1024)*4+Math.floor(x/1024);
    if(![x,y,c,r].every(Number.isInteger)||x<0||y<0||c<1||r<1||
      c>Math.min(1024-x%1024,w-x)||r>Math.min(1024-y%1024,h-y)||cells.has(cell))throw Error('画布局部范围无效');
    cells.add(cell);expected+=4*c*r;
  }
  if(expected!==packet.length)throw Error('画布局部长度无效');
  areas?.push(...parts);
  if(!parts.length)return previous.pixels;
  const next=new Uint8Array(previous.pixels);
  let offset=0;
  for(const [x,y,c,r] of parts)for(let i=0;i<r;i++){
    next.set(packet.subarray(offset,offset+c*4),((y+i)*w+x)*4);offset+=c*4;
  }
  return next;
}