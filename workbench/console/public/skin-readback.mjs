// SPDX-License-Identifier: GPL-3.0-only
import {parseBLK} from './chromove-wt-plan.mjs';
import {crc} from './chromove-wt-archive.mjs';
import {layout,readLevel} from './chromove-dds.mjs';

const decode=new TextDecoder('utf-8',{fatal:true});
const lower=s=>s.toLowerCase(),key=s=>lower(s.replace(/\*$/,''));
const check=(condition,message)=>{if(!condition)throw Error(message)};
const limit=128*1024*1024;
const view=async(blob,offset,n)=>new DataView(await blob.slice(offset,offset+n).arrayBuffer());

// Read an entry into bounded memory. No archive path is ever extracted.
export async function skinFiles(files){
  const members=new Map();
  let total=0;
  function add(path,size,get){
    const name=path.split('/').pop();
    if(!/\.(blk|dds)$/i.test(name))return;
    check(size<=(/\.blk$/i.test(name)?1048576:limit)&&(total+=size)<=2**31&&members.size<512,'size_limit');
    check(!members.has(lower(name)),'duplicate_file '+name);
    members.set(lower(name),get);
  }
  if(files.length===1&&/\.zip$/i.test(files[0].name)){
    const zip=files[0],end=await view(zip,zip.size-22,22);
    check(zip.size>=22&&end.getUint32(0,true)===0x06054b50&&!end.getUint32(4,true),'invalid_zip');
    const length=end.getUint32(12,true),at=end.getUint32(16,true);
    check(at+length===zip.size-22&&length<1048576,'invalid_directory');
    const dir=await view(zip,at,length);
    let i=0;
    for(let n=0;n<end.getUint16(10,true);n++){
      const word=j=>dir.getUint16(i+j,true),uint=j=>dir.getUint32(i+j,true);
      check(uint(0)===0x02014b50&&!(word(8)&1)&&[0,8].includes(word(10)),'zip_method');
      const offset=uint(42),size=uint(24),packed=uint(20),checksum=uint(16),method=word(10);
      const name=decode.decode(new Uint8Array(dir.buffer,i+46,word(28)));
      i+=46+word(28)+word(30)+word(32);
      add(name,size,async()=>{
        const head=await view(zip,offset,30);
        const begin=offset+30+head.getUint16(26,true)+head.getUint16(28,true);
        check(head.getUint32(0,true)===0x04034b50&&head.getUint16(8,true)===method&&begin+packed<=at,'zip_entry');
        let stream=zip.slice(begin,begin+packed).stream();
        if(method)stream=stream.pipeThrough(new DecompressionStream('deflate-raw'));
        const result=new Uint8Array(size);
        let pos=0;
        for await(const chunk of stream){check(pos+chunk.length<=size,'zip_size');result.set(chunk,pos);pos+=chunk.length}
        check(pos===size&&crc(result)===checksum,'zip_crc '+name);
        return result;
      });
    }
    check(i===length,'zip_count');
  }else for(const f of files)add(f.webkitRelativePath||f.name,f.size,async()=>new Uint8Array(await f.arrayBuffer()));
  const blks=[...members.keys()].filter(n=>n.endsWith('.blk'));
  check(blks.length===1,'single_blk_required');
  const warnings=[],refs=parseBLK(decode.decode(await members.get(blks[0])()),warnings);
  check(!warnings.length&&refs.length<=512,'ambiguous_blk');
  const map=new Map();
  for(const ref of refs){
    const k=key(ref.from);
    check(!map.has(k),'duplicate_source '+k);
    map.set(k,ref);
  }
  return {name:blks[0],map,get:name=>members.get(lower(name))?.()};
}
function describe(bytes){
  const info=layout(bytes),{bc3,bgra,count}=info;
  let {w,h}=info,offset=128;
  const levels=[];
  for(;;){
    const length=bc3?Math.ceil(w/4)*Math.ceil(h/4)*16:w*h*4;
    if(offset+length>bytes.length)break;
    levels.push({offset,w,h,length});offset+=length;
    if(w===1&&h===1)break;
    w=Math.max(1,w>>1);h=Math.max(1,h>>1);
  }
  return {...info,format:bc3?'DXT5':bgra?'BGRA8':'RGBA8',levels,
    complete:count===levels.length&&offset===bytes.length&&levels.at(-1)?.length===(bc3?16:4)&&levels.at(-1).w===1&&levels.at(-1).h===1};
}
async function compare(bytes,info,ref,base,signal){
  const diffs=[];
  for(const [mip,level] of info.levels.entries()){
    const other=base.levels[mip];
    if(!other)break;
    const {w,h,offset,length}=level;
    const a=readLevel(bytes,info,level),b=readLevel(ref,base,other);
    const channels=[0,0,0,0],first=[],bounds=[w,h,-1,-1];
    let blocks=0,inverted=0,changed=0;
    if(info.bc3)for(let i=0;i<length;i+=16)for(let j=0;j<16;j++){
      if(bytes[offset+i+j]!==ref[other.offset+i+j]){blocks++;break}
    }
    for(let y=0;y<h;y++){
      if(!(y%512)){signal?.throwIfAborted();await new Promise(resolve=>setTimeout(resolve,0))}
      for(let x=0,i=y*w*4;x<w;x++,i+=4){
        if(a[i]===b[i]&&a[i+1]===b[i+1]&&a[i+2]===b[i+2]&&a[i+3]===b[i+3])continue;
        changed++;
        bounds[0]=Math.min(x,bounds[0]);bounds[1]=Math.min(y,bounds[1]);
        bounds[2]=Math.max(x,bounds[2]);bounds[3]=y;
        for(let j=0;j<4;j++)if(a[i+j]!==b[i+j]){
          channels[j]++;first[j]??=[x,y,a[i+j],b[i+j]];
          if(j===1&&a[i+1]+b[i+1]===255)inverted++;
        }
      }
    }
    diffs.push({mip,channels,changed,first,bounds:changed?bounds:null,blocks:info.bc3?blocks:null,inverted});
  }
  return diffs;
}
export async function inspectSkin(files,{reference,binding,signal}={}){
  const actual=await skinFiles(files),control=reference?.length?await skinFiles(reference):null;
  const expected=new Map(),rows=[];
  for(const group of binding?.textureSets??[]){
    for(const role of ['color','material']){
      const file=group.expected?.[role],from=group.sources?.[role]??file?.replace(/\.dds$/i,'');
      if(!from)continue;
      check(!expected.has(key(from)),'ambiguous_binding');
      expected.set(key(from),{slot:group.slot,role,nodes:group.receiverNodes,file});
    }
  }
  for(const k of new Set([...expected.keys(),...actual.map.keys(),...control?.map.keys()??[]])){
    signal?.throwIfAborted();
    const target=expected.get(k),entry=actual.map.get(k),baseline=control?.map.get(k);
    const row={...target,source:k,from:entry?.from,to:entry?.to,issues:[]};
    rows.push(row);
    if(!entry){row.issues.push('missing_source');continue}
    if(expected.size&&!target)row.issues.push('unmapped_source');
    if(target?.file&&lower(entry.to)!==lower(target.file))row.issues.push('wrong_binding');
    if(control&&!baseline)row.issues.push('no_reference');
    if(baseline&&(lower(entry.to)!==lower(baseline.to)||entry.type!==baseline.type||entry.param!==baseline.param||lower(entry.from)!==lower(baseline.from)))row.issues.push('reference_binding');
    try{
      const bytes=await actual.get(entry.to);
      if(!bytes){row.issues.push('missing_file');continue}
      const info=describe(bytes),{w,h,count,format,complete}=info;
      Object.assign(row,{w,h,count,format,alpha:true,levels:info.levels.length});
      if(!complete)row.issues.push('mip_chain');
      if(binding?.side&&(w!==binding.side||h!==binding.side))row.issues.push('dimensions');
      if(!baseline)continue;
      const ref=await control.get(baseline.to);
      check(ref,'reference_file');
      const base=describe(ref);
      if(!base.complete||base.w!==w||base.h!==h||format!==base.format){row.issues.push('reference_format');continue}
      row.diff=await compare(bytes,info,ref,base,signal);
      if(row.diff.some(d=>d.changed||d.blocks))row.issues.push('content');
      const d=row.diff[0];
      if(row.role==='material'&&d.channels[1]&&d.inverted===d.channels[1])row.issues.push('normal_y_inverted');
    }catch(e){signal?.throwIfAborted();row.issues.push('decode');row.detail=e.message}
  }
  const report={blk:actual.name,rows,checkedContent:!!control&&rows.every(r=>!!r.diff),
    verified:!!control&&!!expected.size&&rows.every(r=>r.diff&&!r.issues.length)};
  return {report,async paint(slot,maps,size){
    const pair=rows.filter(r=>r.slot===slot);
    check(pair.some(r=>r.role==='color'),'unbound '+slot);
    for(const r of pair){
      const bytes=await actual.get(r.to),info=describe(bytes);
      check(info.w===size&&info.h===size,'render_size '+slot);
      const data=readLevel(bytes,info,info.levels[0]);
      if(r.role==='color'){maps.color.image.data.set(data);continue}
      const scalar=maps.scalar.image.data,normal=maps.normal.image.data;
      for(let i=0;i<data.length;i+=4){
        const x=data[i+3],y=255-data[i+1];
        scalar[i]=scalar[i+3]=255;scalar[i+1]=255-data[i];scalar[i+2]=data[i+2];
        normal[i]=x;normal[i+1]=y;normal[i+3]=255;
        normal[i+2]=Math.round(127.5*(1+Math.sqrt(Math.max(0,1-(x/127.5-1)**2-(y/127.5-1)**2))));
      }
    }
  }};
}
