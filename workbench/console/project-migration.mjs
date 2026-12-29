// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs';
import path from 'node:path';
import {crc32} from 'node:zlib';
import {createHash,randomUUID} from 'node:crypto';
import {pipeline} from 'node:stream/promises';

// Canonical two-entry STORE archive. The inner ARCD is already compressed.
// Never extract arbitrary paths, follow archive links or inflate the outer ZIP.
const manifestName='chromove-migration.json',payloadName='project.arcd';
const invalid=()=>{throw Error('个人迁移包损坏或版本不兼容，请使用原始迁移包');};
const maxManifest=16*1024*1024;
function layout(manifest,size,crc){
  let offset=0;
  const directory=[];
  function entry(name,length,checksum){
    const header=Buffer.alloc(30+name.length);
    header.writeUInt32LE(0x04034b50);header.writeUInt16LE(20,4);header.writeUInt16LE(33,12);
    header.writeUInt32LE(checksum,14);header.writeUInt32LE(length,18);header.writeUInt32LE(length,22);
    header.writeUInt16LE(name.length,26);header.write(name,30);
    const central=Buffer.alloc(46+name.length);
    central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);
    header.copy(central,6,4,30);central.writeUInt32LE(offset,42);central.write(name,46);
    directory.push(central);offset+=header.length+length;
    return header;
  }
  const head=Buffer.concat([entry(manifestName,manifest.length,crc32(manifest)),manifest,entry(payloadName,size,crc)]);
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(2,8);end.writeUInt16LE(2,10);
  end.writeUInt32LE(directory[0].length+directory[1].length,12);end.writeUInt32LE(offset,16);
  return {head,tail:Buffer.concat([...directory,end])};
}
async function checksum(file){
  const hash=createHash('sha256');
  let size=0,crc=0;
  for await(const chunk of fs.createReadStream(file)){
    size+=chunk.length;hash.update(chunk);crc=crc32(chunk,crc);
  }
  return {size,crc,sha256:hash.digest('hex')};
}
export async function makeMigration(folder,links,dependencies){
  const source=path.join(folder,'backup','project.zip');
  const {size,crc,sha256}=await checksum(source);
  const manifest=Buffer.from(JSON.stringify({schema:1,kind:'chromove-project',sha256,links,dependencies}));
  if(manifest.length>maxManifest)throw Error('回贴记录过大');
  const {head,tail}=layout(manifest,size,crc);
  if(head.length+size+tail.length>1024**3)throw Error('个人迁移包超过 1 GiB');
  const filename='migration-'+randomUUID()+'.zip',dest=path.join(folder,filename);
  async function* chunks(){
    yield head;
    yield* fs.createReadStream(source);
    yield tail;
  }
  try{await pipeline(chunks(),fs.createWriteStream(dest,{flags:'wx'}));}
  catch(e){await fs.promises.rm(dest,{force:true});throw e;}
  return filename;
}
export async function openMigration(archive,scratch){
  const input=await fs.promises.open(archive,'r');
  let data,head,tail,size,crc;
  try{
    const total=(await input.stat()).size;
    async function read(start,n){
      if(start<0||start+n>total)invalid();
      const b=Buffer.alloc(n);
      if((await input.read(b,0,n,start)).bytesRead!==n)invalid();
      return b;
    }
    const offset=30+manifestName.length;
    if(total<offset)return null;
    const first=await read(0,offset);
    if(first.readUInt16LE(26)!==manifestName.length||first.toString('utf8',30)!==manifestName)return null;
    const n=first.readUInt32LE(18);
    if(n>maxManifest)invalid();
    const manifest=await read(offset,n);
    const project=await read(offset+n,30);
    size=project.readUInt32LE(18);crc=project.readUInt32LE(14);
    ({head,tail}=layout(manifest,size,crc));
    if(size<22||head.length+size+tail.length!==total||!head.equals(await read(0,head.length))||
       !tail.equals(await read(total-tail.length,tail.length)))invalid();
    try{data=JSON.parse(manifest);}catch{invalid();}
    if(data?.schema!==1||data.kind!=='chromove-project'||!Array.isArray(data.links)||
       data.links.length>2048||!/^([a-f0-9]{64})$/.test(data.sha256))invalid();
  }finally{await input.close();}
  const file=path.join(scratch,payloadName);
  await pipeline(fs.createReadStream(archive,{start:head.length,end:head.length+size-1}),
    fs.createWriteStream(file,{flags:'wx'}));
  const actual=await checksum(file);
  if(actual.sha256!==data.sha256||actual.crc!==crc||actual.size!==size)invalid();
  return {file,links:data.links,evidence:data.dependencies?.evidence};
}
