// SPDX-License-Identifier: GPL-3.0-only
// Read the Unicode cmap of bundled fonts only. No project or user paths.
import fs from 'node:fs';
import {faces} from './public/element-fonts.mjs';
const cached=new Map();
function coverage(file){
 if(cached.has(file))return cached.get(file);
 const b=fs.readFileSync(new URL(file,import.meta.url));
 const u16=i=>b.readUInt16BE(i),u32=i=>b.readUInt32BE(i);
 let cmap=0;
 for(let i=0;i<u16(4);i++){
  const o=12+16*i;
  if(b.toString('ascii',o,o+4)==='cmap'){cmap=u32(o+8);break;}
 }
 if(!cmap)throw Error('无效的内置字体');
 const points=new Set();
 for(let i=0;i<u16(cmap+2);i++){
  const record=cmap+4+8*i, platform=u16(record),encoding=u16(record+2);
  if(platform!==0&&!(platform===3&&(encoding===1||encoding===10)))continue;
  const t=cmap+u32(record+4);
  if(u16(t)===12){
   for(let j=0;j<u32(t+12);j++){
    const at=t+16+12*j;
    const start=u32(at),end=Math.min(0x10ffff,u32(at+4));
    for(let c=start+(u32(at+8)===0?1:0);c<=end;c++)points.add(c);
   }
  }else if(u16(t)===4){
   const bytes=u16(t+6);
   for(let j=0;j<bytes;j+=2){
    const at=t+14+j,first=u16(at+bytes+2),end=u16(at);
    const delta=u16(at+bytes*2+2),ptr=at+bytes*3+2,offset=u16(ptr);
    for(let c=first;c<=end&&c!==65535;c++){
     const glyph=offset?u16(ptr+offset+2*(c-first)):c;
     if((!offset||glyph)&&((glyph+delta)&65535))points.add(c);
    }
   }
  }
 }
 if(!points.size)throw Error('无法读取内置字库');
 cached.set(file,points);
 return points;
}
const han='./public/SourceHanSansSC-VF.ttf';
export function glyphWarnings(nodes){
 const missing=new Set(),fallback=new Set();
 for(const {style} of nodes){
  if(!style)continue;
  const font=style.font;
  const file=font==='sourceHan'?han:font==='plexMono'?
   './public/fonts/ibm-plex-mono/IBMPlexMono-'+(style.weight===700?'Bold':'Regular')+'.ttf':
   './element-fonts/'+faces[font].input;
  const codes=coverage(file);
  for(const char of style.content){
   const c=char.codePointAt(0);
   if(!codes.has(c))(coverage(han).has(c)?fallback:missing).add(char);
  }
 }
 return {missing:[...missing],fallback:[...fallback]};
}
