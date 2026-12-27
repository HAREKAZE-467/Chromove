// SPDX-License-Identifier: GPL-3.0-only
// Preview only. The worker writes indexed 1bpp transparent/red masks.
import {inflateSync,deflateSync,crc32} from 'node:zlib';
export function mergeRiskMasks(masks,width,height){
  if(masks.length===1)return masks[0];
  const pitch=1+Math.ceil(width/8),out=Buffer.alloc(pitch*height);
  let header,end;
  for(const mask of masks){
    const buf=Buffer.from(mask,'base64');
    if(buf.readUInt32BE(16)!==width||buf.readUInt32BE(20)!==height||buf[24]!==1||buf[25]!==3||buf[28])
      throw Error('原生风险图尺寸或格式异常');
    const parts=[];
    for(let pos=8;pos+12<=buf.length;){
      const n=buf.readUInt32BE(pos),tag=buf.toString('ascii',pos+4,pos+8);
      if(tag==='IDAT'){header??=buf.subarray(0,pos);parts.push(buf.subarray(pos+8,pos+8+n));}
      if(tag==='IEND')end=buf.subarray(pos);
      pos+=n+12;
    }
    const src=inflateSync(Buffer.concat(parts),{maxOutputLength:out.length});
    if(src.length!==out.length)throw Error('风险图数据长度异常');
    for(let i=0;i<src.length;i+=pitch){
      const kind=src[i];
      if(kind>4)throw Error('风险图 PNG 行过滤器异常');
      for(let j=i+1;j<i+pitch;j++){
        const a=j===i+1?0:src[j-1],b=i?src[j-pitch]:0,c=i&&j>i+1?src[j-pitch-1]:0;
        const x=Math.abs(b-c),y=Math.abs(a-c),z=Math.abs(a+b-2*c);
        src[j]+=kind===0?0:kind===1?a:kind===2?b:kind===3?(a+b)>>1:x<=y&&x<=z?a:y<=z?b:c;
        out[j]|=src[j];
      }
    }
  }
  const compressed=deflateSync(out,{level:1}),chunk=Buffer.alloc(compressed.length+12);
  chunk.writeUInt32BE(compressed.length);chunk.write('IDAT',4);compressed.copy(chunk,8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4,-4)),chunk.length-4);
  return Buffer.concat([header,chunk,end]).toString('base64');
}
