// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {crc32} from 'node:zlib';
import {DATA,currentProjectRevision,atomic} from './store.mjs';

const limit=70*1024*1024;
const check=(ok,message='Invalid evidence',status=422)=>{
  if(!ok)throw Object.assign(Error(message),{status});
};
const root=path.join(DATA,'visual-evidence');
const format='chromove-rebuildable-v1';
const uuid=value=>typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value);
const project=value=>typeof value==='string'&&/^[\w-]{1,100}$/.test(value);
const digest=b=>createHash('sha256').update(b).digest('hex');
const limits={count:120,local:512*1024**2,global:1536*1024**2,age:7*86400000,reserve:128*1024**2};
const locked=new Set(),leases=new Map();
const ownedRow=row=>row.storage===format&&!row.pinned;
const ref=(id,key)=>id+'/'+key;
const token=randomUUID();
// Only the service's private renderer can create disposable receipts. Imported,
// interactive, manually pinned and pre-upgrade evidence is never reclaimed.
export function renderHeaders(){return {'x-chromove-render':token}}
let queue=Promise.resolve(),index,lastScan=0;
function exclusive(fn){
  const next=queue.then(fn);
  queue=next.catch(()=>{});
  return next;
}
const missing=e=>{if(e.code!=='ENOENT')throw e;return null};
async function directory(dir,create=false){
  if(create)await fs.mkdir(dir,{recursive:true});
  const info=await fs.lstat(dir).catch(missing);
  if(info)check(info.isDirectory()&&!info.isSymbolicLink(),'visual_cache_path');
  return !!info;
}
async function folderFor(id,create=false){
  check(project(id));
  const dir=path.join(root,id);
  if(await directory(root,create))await directory(dir,create);
  return dir;
}
async function regular(file,max){
  const s=await fs.lstat(file);
  check(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&s.size<=max,'visual_cache_file');
  return s;
}
// The renderer validates a cache hit before returning it. The action dispatcher
// then asks for paths for the same response. Reuse only this short hand-off.
// Explicit reads, fresh cache hits, pins and eviction always verify the bytes.
const checked=new Map();
async function load(id,key,png=false){
  check(uuid(key));
  const base=path.join(await folderFor(id),key),record=base+'.json',file=base+'.png';
  await regular(record,2*1024*1024);
  const row=JSON.parse(await fs.readFile(record,'utf8'));
  check(row.id===key&&row.project===id&&Number.isSafeInteger(row.bytes)&&row.bytes>0&&row.bytes<=limit);
  if(!png)return row;
  const stat=await fs.lstat(file,{bigint:true});
  check(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1n&&stat.size===BigInt(row.bytes),'visual_cache_file');
  const handoff=png==='path'&&checked.get(file);
  if(handoff){
    checked.delete(file);
    if(handoff.sha===row.sha256&&performance.now()-handoff.start<2000&&
       ['dev','ino','size','ctimeNs','mtimeNs','birthtimeNs'].every(k=>stat[k]===handoff.stat[k]))
      return {row,file};
  }
  const bytes=await fs.readFile(file);
  check(digest(bytes)===row.sha256,'visual_cache_checksum',409);
  if(png==='hit'){
    if(checked.size>=32)checked.delete(checked.keys().next().value);
    checked.set(file,{sha:row.sha256,start:performance.now(),stat});
  }
  return {row,file,bytes};
}
function lease(id,key,ms=120000){
  leases.set(ref(id,key),Date.now()+ms);
}
function remember(row){
  if(!index||!ownedRow(row)||!Number.isSafeInteger(row.time))return;
  index.set(ref(row.project,row.id),{id:row.project,key:row.id,bytes:row.bytes,time:row.time,sha256:row.sha256,cacheKey:row.cacheKey,
    links:[row.meta?.before,...(Array.isArray(row.meta?.frames)?row.meta.frames:[])].filter(uuid)});
}
async function scan(){
  index=new Map();
  if(!await directory(root))return;
  for(const entry of await fs.readdir(root,{withFileTypes:true})){
    if(!entry.isDirectory()||!project(entry.name))continue;
    const id=entry.name,dir=await folderFor(id);
    const files=await fs.readdir(dir,{withFileTypes:true});
    for(const f of files){
      if(!f.isFile()||!/^[a-f0-9-]{36}\.json$/.test(f.name))continue;
      const row=await load(id,f.name.slice(0,-5)).catch(()=>null);
      if(row)remember(row);
    }
  }
  lastScan=Date.now();
}
async function trim(id='',incoming=0){
  const {count,local,global,age,reserve}=limits;
  const now=Date.now();
  for(const [k,until] of leases)if(until<=now)leases.delete(k);
  if(!index||now-lastScan>3600000)await scan();
  const entries=Array.from(index.values()).sort((a,b)=>a.time-b.time);
  const totals=new Map(),references=new Map();
  let total=0,freed=0,removed=0,pressure=0;
  if(incoming){
    const stats=await fs.statfs(root);
    pressure=Math.max(0,reserve+incoming+65536-stats.bavail*stats.bsize);
  }
  for(const x of entries){
    const acc=totals.get(x.id)??{bytes:0,count:0};
    acc.bytes+=x.bytes;acc.count++;
    totals.set(x.id,acc);total+=x.bytes;
    for(const key of x.links){
      const k=ref(x.id,key);
      references.set(k,(references.get(k)??0)+1);
    }
  }
  // Parents (contact sheets and comparisons) must be evicted before their sources.
  let changed;
  do{
    changed=false;
    for(const x of entries){
      const k=ref(x.id,x.key),acc=totals.get(x.id);
      const add=x.id===id?incoming:0;
      if(!index.has(k)||references.get(k)||leases.has(k))continue;
      if(now-x.time<age&&total+incoming<=global&&acc.bytes+add<=local&&acc.count+Number(!!add)<=count&&freed>=pressure)continue;
      try{
        const {row,file}=await load(x.id,x.key,true);
        if(row.storage!==format||row.pinned||row.sha256!==x.sha256||row.time!==x.time)continue;
        await fs.unlink(file);
        await fs.unlink(file.slice(0,-4)+'.json');
      }catch{continue}
      index.delete(k);total-=x.bytes;acc.count--;acc.bytes-=x.bytes;
      freed+=x.bytes;removed++;changed=true;
      for(const key of x.links){
        const link=ref(x.id,key);references.set(link,references.get(link)-1);
      }
    }
  }while(changed&&references.size);
  const acc=totals.get(id)??{bytes:0,count:0};
  check(freed>=pressure,'visual_low_disk',507);
  check(!incoming||total+incoming<=global&&acc.bytes+incoming<=local&&acc.count<count,'visual_cache_busy',429);
  return {removed,freed,bytes:total,files:index.size};
}
export function sweepEvidence(){return exclusive(async()=>{await scan();return trim()})}
// Only publish completed requests after the second input snapshot. A record
// lacking this stamp after a crash can still be viewed but cannot yield a hit.
export function publishObservation(id,cacheKey,result){
  return exclusive(async()=>{
    const head=result.contact??result.frames[0];
    if(result.warnings?.length||!head||!result.contact&&result.frames.length!==1)return;
    const row=await load(id,head.id);
    if(!ownedRow(row)||row.sha256!==head.sha256||row.revision!==result.revision)return;
    row.cacheKey=cacheKey;
    atomic(path.join(root,id,row.id+'.json'),row);
    remember(row);
  });
}
export function storedObservation(id,cacheKey,revision){
  return exclusive(async()=>{
    if(!index)await scan();
    const entry=Array.from(index.values()).filter(x=>x.id===id&&x.cacheKey===cacheKey&&Date.now()-x.time<limits.age)
      .sort((x,y)=>y.time-x.time)[0];
    if(!entry)return;
    const head=await load(id,entry.key);
    if(head.revision!==revision||head.cacheKey!==cacheKey)return;
    const contact=head.meta.kind==='sheet'?head:undefined;
    const frames=contact?await Promise.all(contact.meta.frames.map(key=>load(id,key))):[head];
    if(!frames.length||frames.some(f=>f.revision!==revision))return;
    for(const row of [head,...frames])lease(id,row.id);
    return {project:id,revision,frames,contact,warnings:[]};
  });
}
export async function managedObservation(id,observation,{hit=false}={}){
  if(!observation?.frames?.length)return observation;
  return exclusive(async()=>{
    const attach=async frame=>{
      const {row,file}=await load(id,frame.id,hit?'hit':'path');
      if(hit){
        const age=Date.now()-row.time;
        check(Number.isSafeInteger(row.time)&&age>=0&&age<limits.age,'visual_cache_expired',409);
      }
      check(row.sha256===frame.sha256&&row.revision===frame.revision&&row.revision===observation.revision,'visual_cache_mismatch',409);
      lease(id,row.id);
      return {...frame,file};
    };
    const frames=[];
    for(const item of observation.frames)frames.push(await attach(item));
    const contact=observation.contact&&await attach(observation.contact);
    return {...observation,frames,contact,file:(contact??frames[0]).file};
  });
}
export function withEvidenceRead(fn){return exclusive(fn)}
export function pinEvidence(id,keys,optional=false){
  return exclusive(async()=>{
    const seen=new Set(),rows=[];
    for(const key of keys){
      if(seen.has(key))continue;
      seen.add(key);
      const item=await load(id,key,true).catch(e=>{if(!optional||e.code!=='ENOENT')throw e});
      if(!item)continue;
      const {row}=item;
      if(row.storage!==format||row.pinned)continue;
      rows.push(item);
      if(Array.isArray(row.meta?.frames))keys.push(...row.meta.frames.filter(uuid));
      if(uuid(row.meta?.before))keys.push(row.meta.before);
    }
    for(const {file,row} of rows.reverse()){
      atomic(file.slice(0,-4)+'.json',{...row,pinned:true});
      index?.delete(ref(id,row.id));
    }
    return {pinned:rows.length};
  });
}
export async function evidence({id,key,req,res,send,url}){
  const base='/api/projects/'+id+'/visual/';
  if(req.method==='GET')return exclusive(async()=>{
    if(!key){
      const files=await fs.readdir(await folderFor(id)).catch(e=>missing(e)??[]);
      const entries=await Promise.all(files.filter(f=>/^[a-f0-9-]{36}\.json$/.test(f)).map(f=>load(id,f.slice(0,-5)).catch(()=>null)));
      return send(res,200,entries.filter(Boolean).sort((a,b)=>b.time-a.time));
    }
    if(!url.searchParams.has('png')){
      const row=await load(id,key);lease(id,key);
      return send(res,200,row);
    }
    const {bytes:data}=await load(id,key,true);
    lease(id,key);
    res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store','Content-Length':data.length,'X-Content-Type-Options':'nosniff'});
    return res.end(data);
  });
  check(!key&&req.method==='POST'&&req.headers.origin==='http://'+req.headers.host&&
    req.headers['content-type']==='application/octet-stream','Workbench only',403);
  if(url.searchParams.has('pin')){
    const keys=url.searchParams.get('pin').split(',');
    check(keys.length<=12&&keys.every(uuid)&&req.headers['x-chromove-workspace']==='visual');
    req.resume();
    return send(res,200,await pinEvidence(id,keys));
  }
  check(!locked.has(id),'Busy',429);
  locked.add(id);
  try{
    // A length-prefixed UTF-8 record followed by raw PNG. Never JSON-encode a 4K image.
    const size=Number(req.headers['content-length']);
    check(size>40&&size<=limit);
    const bytes=Buffer.allocUnsafe(size);
    let offset=0;
    for await(const chunk of req){check(offset+chunk.length<=size);chunk.copy(bytes,offset);offset+=chunk.length}
    check(offset===size);
    const end=4+bytes.readUInt32BE(0);
    check(end<65540&&size-end>32);
    const meta=JSON.parse(bytes.toString('utf8',4,end)),data=bytes.subarray(end);
    check(data.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&data.toString('ascii',12,16)==='IHDR');
    const width=data.readUInt32BE(16),height=data.readUInt32BE(20);
    check(width&&height&&width<=4096&&height<=4096);
    let complete=false,seen=false;
    for(let i=8,count=0;i+12<=data.length&&count++<16384;){
      const j=i+8+data.readUInt32BE(i),type=data.toString('ascii',i+4,i+8);
      check(j+4<=data.length&&crc32(data.subarray(i+4,j))===data.readUInt32BE(j));
      seen ||= type==='IDAT';
      if(type==='IEND'){complete=seen&&j+4===data.length;break}
      i=j+4;
    }
    check(complete);
    const revision=currentProjectRevision(id);
    check(meta?.revision===revision,'Revision changed',409);
    const hash=createHash('sha256').update(data).digest('hex');
    return await exclusive(async()=>{
      const folder=await folderFor(id,true);
      await trim(id,data.length);
      const k=randomUUID(),file=path.join(folder,k);
      const result={id:k,project:id,revision,time:Date.now(),width,height,sha256:hash,bytes:data.length,meta,url:base+k+'?png'};
      if(req.headers['x-chromove-render']===token)result.storage=format;
      await fs.writeFile(file+'.png',data,{flag:'wx'});
      try{
        check(currentProjectRevision(id)===revision,'Revision changed',409);
        await fs.writeFile(file+'.json',JSON.stringify(result),{flag:'wx'});
      }catch(e){await fs.unlink(file+'.png');throw e}
      remember(result);lease(id,k);
      send(res,201,result);
    });
  }finally{locked.delete(id)}
}
