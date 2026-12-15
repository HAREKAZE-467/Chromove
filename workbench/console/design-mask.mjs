// SPDX-License-Identifier: GPL-3.0-only
import {deflate,crc32} from 'node:zlib';
import {promisify} from 'node:util';
const compress=promisify(deflate);
function chunk(type,bytes){
  const buf=Buffer.alloc(12+bytes.length);
  buf.writeUInt32BE(bytes.length);buf.write(type,4,'ascii');bytes.copy(buf,8);
  buf.writeUInt32BE(crc32(buf.subarray(4,-4)),buf.length-4);
  return buf;
}
// The drawing engine samples coverage on its original square editing grid.
export async function coveragePng(bits,[x,y,w,h]){
  const raw=Buffer.alloc(4097*4096);
  if(typeof bits!=='string'||bits.length>2800000)throw Error('蒙版数据无效');
  const packed=Buffer.from(bits,'base64');
  if(packed.length!==Math.ceil(w*h/8)||packed.toString('base64')!==bits)throw Error('蒙版画幅不一致');
  for(let j=0,k=0;j<h;j++){
    const start=(y+j)*4097+1+x;
    for(let i=0;i<w;i++,k++)if(packed[k>>3]&(1<<(k&7)))raw[start+i]=255;
  }
  const hdr=Buffer.alloc(13);hdr.writeUInt32BE(4096);hdr.writeUInt32BE(4096,4);hdr[8]=8;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',hdr),
    chunk('IDAT',await compress(raw,{level:1})),chunk('IEND',Buffer.alloc(0))]);
}
