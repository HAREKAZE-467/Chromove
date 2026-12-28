// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {crc32} from 'node:zlib';
import {DATA,currentProjectRevision} from './store.mjs';

const limit=70*1024*1024;
const check=(ok,message='Invalid evidence',status=422)=>{
  if(!ok)throw Object.assign(Error(message),{status});
};
const locked=new Set();
export async function evidence({id,key,req,res,send,url}){
  const folder=path.join(DATA,'visual-evidence',id);
  const base='/api/projects/'+id+'/visual/';
  const record=async k=>JSON.parse(await fs.readFile(path.join(folder,k+'.json'),'utf8'));
  if(req.method==='GET'){
    if(!key){
      const files=await fs.readdir(folder).catch(e=>{if(e.code!=='ENOENT')throw e;return []});
      const entries=await Promise.all(files.filter(f=>/^[a-f0-9-]{36}\.json$/.test(f)).map(f=>record(f.slice(0,-5)).catch(()=>null)));
      return send(res,200,entries.filter(Boolean).sort((a,b)=>b.time-a.time));
    }
    const info=await record(key);
    if(!url.searchParams.has('png'))return send(res,200,info);
    const data=await fs.readFile(path.join(folder,key+'.png'));
    res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store','Content-Length':data.length,'X-Content-Type-Options':'nosniff'});
    return res.end(data);
  }
  check(!key&&req.method==='POST'&&req.headers.origin==='http://'+req.headers.host&&
    req.headers['content-type']==='application/octet-stream','Workbench only',403);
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
    await fs.mkdir(folder,{recursive:true});
    const files=await fs.readdir(folder,{withFileTypes:true});
    const records=(await Promise.all(files.filter(f=>f.isFile()&&/^[a-f0-9-]{36}\.json$/.test(f.name))
      .map(f=>record(f.name.slice(0,-5)).catch(()=>null)))).filter(Boolean).sort((a,b)=>a.time-b.time);
    let total=records.reduce((s,x)=>s+x.bytes,0);
    while(records.length>=120||total+data.length>512*1024*1024){
      const old=records.shift();
      check(old&&/^[a-f0-9-]{36}$/.test(old.id));
      await fs.unlink(path.join(folder,old.id+'.json'));
      await fs.rm(path.join(folder,old.id+'.png'),{force:true});
      total-=old.bytes;
    }
    const k=randomUUID(),file=path.join(folder,k);
    const result={id:k,project:id,revision,time:Date.now(),width,height,sha256:hash,bytes:data.length,meta,url:base+k+'?png'};
    await fs.writeFile(file+'.png',data,{flag:'wx'});
    try{
      check(currentProjectRevision(id)===revision,'Revision changed',409);
      await fs.writeFile(file+'.json',JSON.stringify(result),{flag:'wx'});
    }catch(e){await fs.rm(file+'.png',{force:true});throw e}
    send(res,201,result);
  }finally{locked.delete(id)}
}
