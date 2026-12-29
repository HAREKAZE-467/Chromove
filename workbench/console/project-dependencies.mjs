// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {DATA,projectDir,currentProjectRevision} from './store.mjs';
import {requireRange as check} from './surface-range.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const exists=async file=>fs.lstat(file).catch(e=>{if(e.code!=='ENOENT')throw e});
const visuals=id=>path.join(DATA,'visual-evidence',id);
const assetPath=(doc,id)=>path.join(projectDir(doc.id),'assets','paint-'+id+'.png');
const pngKey=id=>/^[0-9a-f]{64}$/.test(id);
const evidenceKey=id=>typeof id==='string'&&/^[0-9a-f-]{36}$/.test(id);
async function safeAsset(doc,id){
  check(pngKey(id)&&doc.paint.assets?.[id]?.file==='paint-'+id+'.png','invalid_asset');
  const file=assetPath(doc,id);
  for(const dir of [projectDir(doc.id),path.dirname(file)])check((await exists(dir))?.isDirectory(),'asset_folder');
  return file;
}
async function identity(file){
  const sha=createHash('sha256');
  const handle=await fs.open(file,'r');
  try{for await(const chunk of handle.createReadStream({autoClose:false}))sha.update(chunk)}
  finally{await handle.close()}
  return sha.digest('hex');
}
export async function inventory(doc,jobs){
  const resources=[],{id,paint}=doc,assets=paint.assets??{},refs=new Map(),fonts=new Set();
  function walk(node,owner){
    if(typeof node==='string'){
      if(Object.hasOwn(assets,node)){
        if(!refs.has(node))refs.set(node,new Set());
        refs.get(node).add(owner);
      }
      return;
    }
    if(!node||typeof node!=='object')return;
    if(node.font&&typeof node.font==='string')fonts.add(node.font);
    for(const [key,value] of Object.entries(node)){
      if(node===paint&&key==='assets')continue;
      walk(value,owner+'/'+(value?.name||value?.id||key));
    }
  }
  walk(paint,'paint');
  for(const [key,asset] of Object.entries(assets)){
    const row={kind:'asset',key,name:asset.name,owners:[...(refs.get(key)??[])],status:'external'};
    resources.push(row);
    if(!pngKey(key)||asset.file!=='paint-'+key+'.png')continue;
    const file=await safeAsset(doc,key),stat=await exists(file);
    row.bytes=stat?.size??0;
    row.status=!stat?'missing':stat.isFile()&&await identity(file)===key?'ready':'mismatch';
  }
  for(const board of paint.designSystem?.boards??[]){
    if(board.items.some(i=>i.text||i.masterId))fonts.add('plexMono');
    for(const master of board.masters??[])resources.push({kind:'master',key:master.id,name:master.text,
      owners:[...board.items,...board.prints].filter(i=>i.masterId===master.id).map(i=>(i.role??'model')+'/'+i.id),status:'embedded'});
    for(const i of board.items)resources.push({kind:'instance',key:i.id,owners:board.outputs.filter(o=>o.itemId===i.id).map(o=>o.slot+'/'+o.id),status:'embedded'});
  }
  for(const key of fonts)resources.push({kind:'font',key,status:['plexMono','sourceHan'].includes(key)?'runtime':'external'});
  const model=doc.source.reviewSource;
  if(model)resources.push({kind:'model',key:doc.source.files?.[model],name:path.basename(model),
    status:(await exists(model))?.isFile()?'registered':'missing',owners:[doc.source.material,...Object.keys(paint.textureSets??{})]});
  for(const job of jobs.filter(j=>j.status==='completed'&&j.archiveUrl))resources.push({kind:'export',key:job.id,name:job.type,status:'local',revision:job.revision});
  const dir=visuals(id);
  if((await exists(dir))?.isDirectory())for(const entry of await fs.readdir(dir,{withFileTypes:true})){
    if(!entry.isFile()||!entry.name.endsWith('.json')||!evidenceKey(entry.name.slice(0,-5)))continue;
    const key=entry.name.slice(0,-5),image=await exists(path.join(dir,key+'.png'));
    const record=JSON.parse(await fs.readFile(path.join(dir,entry.name),'utf8'));
    resources.push({kind:'evidence',key,name:record.meta?.view,revision:record.revision,bytes:image?.size,status:image?.isFile()?'local':'missing'});
  }
  let bytes=0,count=0;
  const cache=path.join(DATA,'.texture-cache-v1');
  if((await exists(cache))?.isDirectory())for(const name of await fs.readdir(cache)){
    if(!/^[a-f0-9]{64}\.gz$/.test(name))continue;
    const stat=await exists(path.join(cache,name));
    if(stat?.isFile()){count++;bytes+=stat.size}
  }
  check(currentProjectRevision(id)===doc.revision,'revision_changed',409);
  return {revision:doc.revision,resources,cache:{scope:'runtime',count,bytes}};
}

// Repair missing content only. No user-supplied destination or overwrite.
export async function rebind(doc,key,req,allowed){
  const file=await safeAsset(doc,key);
  check(!await exists(file),'already_present',409);
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;check(size<=128*1024**2,'asset_size');chunks.push(chunk)}
  const bytes=Buffer.concat(chunks);
  check(hash(bytes)===key,'content_mismatch');
  const temp=path.join(path.dirname(file),randomUUID()+'.tmp');
  await fs.writeFile(temp,bytes,{flag:'wx'});
  try{
    check(allowed()&&currentProjectRevision(doc.id)===doc.revision,'revision_changed',409);
    await fs.link(temp,file);
  }finally{await fs.unlink(temp)}
  return {revision:doc.revision,key,restored:true};
}

export async function portable(doc,jobs,ids=[]){
  const {withEvidenceRead}=await import('./visual-evidence.mjs');
  return withEvidenceRead(()=>collectPortable(doc,jobs,ids));
}
async function collectPortable(doc,jobs,ids){
  check(Array.isArray(ids)&&ids.length<=12&&ids.every(evidenceKey),'invalid_evidence');
  const {resources}=await inventory(doc,jobs);
  const evidence=[],seen=new Set();
  let bytes=0;
  for(const key of ids){
    const row=resources.find(r=>r.kind==='evidence'&&r.key===key);
    check(row?.status==='local'&&(bytes+=row.bytes)<=8*1024**2,'evidence_limit');
    const base=path.join(visuals(doc.id),key);
    const info=JSON.parse(await fs.readFile(base+'.json','utf8')),data=await fs.readFile(base+'.png');
    check(info.project===doc.id&&hash(data)===info.sha256,'invalid_evidence');
    if(seen.has(info.sha256))continue;
    seen.add(info.sha256);
    evidence.push({revision:info.revision,meta:info.meta,time:info.time,sha256:info.sha256,data:data.toString('base64')});
  }
  return {resources:resources.filter(r=>!['export','evidence'].includes(r.kind)),evidence};
}
export function verifyEvidence(records=[]){
  check(Array.isArray(records)&&records.length<=12,'invalid_evidence');
  for(const row of records){
    const data=Buffer.from(row.data,'base64');
    check(hash(data)===row.sha256&&data.length>=33&&data.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&
      data.readUInt32BE(16)<=4096&&data.readUInt32BE(20)<=4096&&Number.isInteger(row.revision),'invalid_evidence');
  }
}
export async function restoreEvidence(doc,records=[]){
  if(!records.length)return;
  const folder=visuals(doc.id);
  await fs.mkdir(folder,{recursive:true});
  for(const row of records){
    const key=randomUUID(),data=Buffer.from(row.data,'base64');
    const info={id:key,project:doc.id,revision:doc.revision,originalRevision:row.revision,time:row.time,sha256:row.sha256,
      width:data.readUInt32BE(16),height:data.readUInt32BE(20),bytes:data.length,meta:row.meta,url:'/api/projects/'+doc.id+'/visual/'+key+'?png'};
    await fs.writeFile(path.join(folder,key+'.png'),data,{flag:'wx'});
    await fs.writeFile(path.join(folder,key+'.json'),JSON.stringify(info),{flag:'wx'});
  }
}
