import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {asset,ensure,atomic,readJson,digest,compare,uuid,maxIndex} from './update-format.mjs';
import {verifyIndex,safeFile} from './desktop-runner.mjs';
const github='https://github.com/HAREKAZE-467/Chromove/releases/download/';
async function get(url,signal,headers={}){
 const res=await fetch(url,{signal,headers:{...headers,'Accept-Encoding':'identity'},credentials:'omit'});
 ensure(res.ok&&(!res.url||res.url.startsWith('https://')),'HTTP '+res.status);
 return res;
}
async function limited(res){
 const chunks=[];let total=0;
 for await(const chunk of res.body){total+=chunk.length;ensure(total<=maxIndex);chunks.push(chunk)}
 return Buffer.concat(chunks);
}
export async function lookup(host,channel,signal){
 const res=await get('https://api.github.com/repos/HAREKAZE-467/Chromove/releases?per_page=100',signal);
 const list=JSON.parse(await limited(res));
 const name=asset(channel,host.platform)+'.desktop.json';
 for(const row of list.filter(r=>!r.draft&&(!r.prerelease||channel==='preview')&&/^v\d+\.\d+\.\d+$/.test(r.tag_name)&&r.assets?.some(a=>a.name===name&&a.state==='uploaded')).sort((a,b)=>compare(b.tag_name.slice(1),a.tag_name.slice(1)))){
  const tag=row.tag_name;
  if(compare(tag.slice(1),host.version)<=0)continue;
  const base=github+tag+'/';
  const index=await limited(await get(base+name,signal));
  // Skip manifests for a different installation. Only use signed contents below.
  const hint=JSON.parse(JSON.parse(index).payload);
  if(hint.baseBuildId!==host.buildId)continue;
  const m=verifyIndex(index,host,channel);
  ensure(tag==='v'+m.version&&row.assets.some(a=>a.name===m.file&&a.state==='uploaded'&&a.size===m.size));
  return {m,index,url:base+m.file};
 }
}
export async function download(file,m,url,signal,progress){
 const info=await fs.lstat(file).catch(e=>{if(e.code!=='ENOENT')throw e});
 ensure(!info||info.isFile());
 let n=info?.size||0;
 if(n<m.size){
  const res=await get(url,signal,n?{Range:'bytes='+n+'-'}:{});
  if(res.status===200)n=0;
  else ensure(res.status===206&&res.headers.get('content-range')==='bytes '+n+'-'+(m.size-1)+'/'+m.size);
  await pipeline(res.body,async function*(stream){
   for await(const chunk of stream){n+=chunk.length;ensure(n<=m.size);progress(n);yield chunk}
  },createWriteStream(file,{flags:n?'a':'w'}),{signal});
 }
 ensure(n>=m.size,'Incomplete download');
 if(n!==m.size||await digest(file)!==m.hash){await fs.unlink(file);throw Error('Invalid ZIP checksum')}
}
export async function unpack(file,stage,m,signal){
 const next=path.join(stage,'next');
 await fs.mkdir(next);
 const {yauzl}=createRequire(import.meta.url)('./node_modules/playwright-core/lib/zipBundle.js');
 const zip=await new Promise((ok,no)=>yauzl.open(file,{lazyEntries:true,strictFileNames:true},(err,z)=>err?no(err):ok(z)));
 const seen=new Set(),prefix='Chromove-'+m.version+'-win-x64/';
 await new Promise((resolve,reject)=>{
  const fail=e=>{zip.close();reject(e)};
  zip.on('error',fail);zip.on('end',resolve);
  zip.on('entry',async e=>{
   try{
    signal.throwIfAborted();
    ensure(e.fileName.startsWith(prefix)&&((e.externalFileAttributes>>>16)&0xf000)!==0xa000);
    const name=e.fileName.slice(prefix.length);
    if(!e.fileName.endsWith('/')){
     ensure(Object.hasOwn(m.after,name)&&!seen.has(name)&&e.uncompressedSize<=512*1024**2,'Unexpected ZIP entry');
     seen.add(name);
     const p=await safeFile(next,name);
     await fs.mkdir(path.dirname(p),{recursive:true});
     const reader=await new Promise((ok,no)=>zip.openReadStream(e,(err,r)=>err?no(err):ok(r)));
     await pipeline(reader,createWriteStream(p,{flags:'wx'}),{signal});
     ensure(await digest(p)===m.after[name],'Invalid ZIP entry');
    }
    zip.readEntry();
   }catch(err){fail(err)}
  });
  zip.readEntry();
 });
 ensure(seen.size===Object.keys(m.after).length,'Incomplete ZIP');
}
export async function prepare(root,stage,m,host,index,signal){
 ensure(path.dirname(stage)===path.dirname(root)&&path.basename(stage)==='.Chromove-'+m.buildId);
 const bin=path.join(stage,'bin');await fs.mkdir(bin);
 for(const name of Object.keys(m.before).filter(n=>/^(Chromove\.exe|icudtl\.dat|v8_context_snapshot\.bin|snapshot_blob\.bin|[^/]+\.dll)$/i.test(n))){
  const p=await safeFile(root,name);ensure(await digest(p)===m.before[name],'Existing host changed');
  await fs.copyFile(p,path.join(bin,name),fs.constants.COPYFILE_EXCL);
 }
 for(const n of ['desktop-runner.mjs','update-format.mjs'])await fs.copyFile(path.join(import.meta.dirname,n),path.join(stage,n),fs.constants.COPYFILE_EXCL);
 await atomic(path.join(stage,'job.json'),{id:m.buildId,root,host,channel:m.channel});
 await fs.writeFile(path.join(stage,'index.json'),index,{flag:'wx'});
 await fs.writeFile(path.join(stage,'Recover.cmd'),'@echo off\r\nsetlocal\r\nset "ELECTRON_RUN_AS_NODE=1"\r\n"%~dp0bin\\Chromove.exe" "%~dp0desktop-runner.mjs" recover\r\n',{flag:'wx'});
 signal.throwIfAborted();
}
export function arm(stage){
 return new Promise((ok,no)=>{
  const helper=spawn(path.join(stage,'bin/Chromove.exe'),[path.join(stage,'desktop-runner.mjs'),'apply'],{cwd:stage,
   env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},windowsHide:true,detached:true,stdio:['ignore','ignore','ignore','ipc']});
  const t=setTimeout(()=>{if(helper.connected)helper.disconnect();no(Error('Helper timeout'))},12000);
  helper.once('error',e=>{clearTimeout(t);no(e)});
  helper.once('exit',()=>{clearTimeout(t);no(Error('Helper exited'))});
  helper.once('message',msg=>{clearTimeout(t);if(msg==='ready')ok(helper);else no(Error('Invalid helper'))});
 });
}
let busy=null,offer,helper,host,root,stage,channel;
const state={phase:'idle'};
function begin(phase,work){
 ensure(!busy);const task=new AbortController();busy=task;state.phase=phase;delete state.message;
 Promise.resolve().then(()=>work(task.signal)).catch(e=>{state.phase=task.signal.aborted?'paused':'error';state.message=e.message}).finally(()=>{busy=null});
}
export async function desktopAction(action){
 if(action==='status')return state;
 if(action==='pause'){busy?.abort();return state}
 if(action==='cancel'){
  if(helper?.connected)helper.disconnect();helper=null;
  if(state.phase==='armed')state.phase='ready';return state;
 }
 ensure(!busy&&!helper?.connected,'Update busy');
 if(action==='check-preview'||action==='check-stable'){
  if(state.phase==='ready')return state;
  const resources=process.env.CHROMOVE_HOST_RESOURCES;
  ensure(resources&&process.env.ARACHNE_SERVICE_STDIN==='1','Requires desktop');
  host=await readJson(path.join(resources,'build-info.json'));root=path.dirname(resources);
  ensure(uuid.test(host.buildId)&&path.resolve(root,'Chromove.exe').toLowerCase()===process.execPath.toLowerCase());
  channel=action.slice(6);offer=null;delete state.version;
  begin('checking',async signal=>{
   offer=await lookup(host,channel,AbortSignal.any([signal,AbortSignal.timeout(20000)]));
   state.phase=offer?'available':'current';
   if(offer)Object.assign(state,{version:offer.m.version,size:offer.m.size,path:root,received:0});
  });
 }else if(action==='download'){
  ensure(offer&&['paused','error','available'].includes(state.phase));
  begin('download',async signal=>{
   const {m,index,url}=offer;
   stage=path.join(path.dirname(root),'.Chromove-'+m.buildId);
   await fs.mkdir(stage,{recursive:true});
   ensure((await fs.lstat(stage)).isDirectory()&&path.resolve(await fs.realpath(stage)).toLowerCase()===stage.toLowerCase());
   const journal=path.join(stage,'journal.json');
   const last=await readJson(journal).catch(e=>{if(e.code!=='ENOENT')throw e});
   if(last){ensure(last.phase==='reverted','Check previous install');await fs.unlink(journal)}
   const file=path.join(stage,'desktop.zip');
   const space=await fs.statfs(stage);ensure(space.bavail*space.bsize>m.size+m.expanded+512*1024**2,'Insufficient disk space');
   await download(file,m,url,signal,n=>state.received=n);
   state.phase='verify';
   const scratch=await fs.mkdtemp(path.join(stage,'prepare-'));
   try{
    await unpack(file,scratch,m,signal);
    for(const item of ['next','bin','job.json','index.json','desktop-runner.mjs','update-format.mjs','Recover.cmd']){
     const dest=path.join(stage,item);
     const existing=await fs.lstat(dest).catch(e=>{if(e.code!=='ENOENT')throw e});
     if(existing){ensure(!existing.isSymbolicLink());await fs.rename(dest,path.join(scratch,'prior-'+item))}
    }
    await fs.rename(path.join(scratch,'next'),path.join(stage,'next'));
    await prepare(root,stage,m,host,index,signal);
    state.phase='ready';
   }finally{await fs.rm(scratch,{force:true,recursive:true})}
  });
 }else if(action==='arm'){
  ensure(state.phase==='ready'&&offer);
  const signed=await fs.readFile(path.join(stage,'index.json'));
  ensure(signed.equals(offer.index),'Desktop index changed');
  for(const n of ['desktop-runner.mjs','update-format.mjs'])ensure(await digest(path.join(stage,n))===await digest(path.join(import.meta.dirname,n)),'Helper changed');
  for(const f of await fs.readdir(path.join(stage,'bin'))){
   ensure(offer.m.before[f]&&await digest(path.join(stage,'bin',f))===offer.m.before[f],'Helper runtime changed');
  }
  await atomic(path.join(stage,'job.json'),{id:offer.m.buildId,root,host,channel,servicePid:process.pid,supervisorPid:process.ppid});
  helper=await arm(stage);state.phase='armed';
  const h=helper;h.once('exit',()=>{if(helper===h){helper=null;state.phase='ready'}});
 }else throw Error('Unknown action');
 return state;
}
export async function finishDesktopInstall(){
 if(state.phase!=='armed'||!helper?.connected)return;
 const h=helper;helper=null;
 await new Promise(resolve=>h.send('apply',()=>resolve())).catch(()=>{});
}
