// SPDX-License-Identifier: GPL-3.0-only
import {deflateSync} from 'node:zlib';
import {guardedTargets} from './d5-tile-guard.mjs';
import {key,validInk} from './public/d4-base.mjs';
// Small uniform sRGB swatch, no game colour or PBR channels enter this source.
function chunk(tag,data){
  const buf=Buffer.alloc(data.length+12);
  buf.writeUInt32BE(data.length);buf.write(tag,4);data.copy(buf,8);
  let sum=-1;
  for(const b of buf.subarray(4,-4)){
    sum^=b;
    for(let bit=0;bit<8;bit++)sum=(sum>>>1)^((sum&1)?0xedb88320:0);
  }
  buf.writeUInt32BE((~sum)>>>0,buf.length-4);
  return buf;
}
export function swatch(color,side){
  if(!validInk(color)||!Number.isInteger(side)||side<1||side>4096)throw Error('无效的小件底色');
  const row=Buffer.alloc(side*4+1);
  row.fill(Buffer.from(color.slice(1)+'ff','hex'),1);
  const ih=Buffer.alloc(13);
  ih.writeUInt32BE(side,0);ih.writeUInt32BE(side,4);ih[8]=8;ih[9]=6;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ih),
    chunk('IDAT',deflateSync(Buffer.alloc(row.length*side,row),{level:1})),chunk('IEND',Buffer.alloc(0))]).toString('base64');
}
export async function prepareTrim(doc,plan,binding,real,guard,signal){
  const {faces,color}=plan.trim;
  const [target]=plan.targets;
  const count=faces.length,cols=Math.ceil(Math.sqrt(count)),cell=Math.min(128,Math.floor(4096/cols)),side=cols*cell;
  if(count>32768)throw Error('小件数量超限');
  const selected=new Map();
  for(const [i,f] of faces.entries()){
    const id=key(f.id),source=real.get(id);
    if(!source?.gameUv||!plan.targets.has(source.material)||plan.selected.has(id))throw Error('小件的原始材质已变化，请重新选区');
    // One independent triangle per cell, with padding so a shared UV cannot
    // punch a hole through the artwork or the other pieces' flat colour.
    const x=cell*(i%cols)+5,y=cell*Math.floor(i/cols)+5;
    selected.set(id,{...f,designUv:[[x/side,y/side],[(x+cell-10)/side,y/side],[x/side,(y+cell-10)/side]]});
  }
  const png=swatch(color,side);
  let masked,rows;
  if(guard||plan.targets.size===1&&!doc.paint.textureLayout?.[target]?.tiles?.length){
    const separate={draft:{width:side,height:side},selected,targets:plan.targets};
    const result=await guardedTargets(doc,separate,binding,png,signal,{trim:true});
    rows=result.rows;
    masked=result.trimArt;
  }
  let omittedCount=0,riskCount=0;
  plan.trimLookup=new Map();
  for(const [id,f] of selected){
    const {owner,material}=real.get(id),row=rows?.get(material);
    if(row?.omit.has(owner)){omittedCount++;continue;}
    const image=row?.risky.has(owner)?1:0;
    riskCount+=image;
    plan.trimLookup.set(id,{...f,image});
  }
  plan.trimImages=masked&&riskCount?[png,masked]:[png];
  return {color,faces:count,omitted:omittedCount,guarded:riskCount};
}
