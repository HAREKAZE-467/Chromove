// Executed by a separate copy of the verified host, outside the install tree.
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {createPublicKey,verify} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {checkPath,compare,ensure,atomic,readJson,digest,renameUpdate,uuid} from './update-format.mjs';
const stat=p=>fs.lstat(p).catch(e=>{if(e.code!=='ENOENT')throw e;return null});
export const series=v=>v.split('.').slice(0,2).join('.');
export function verifyIndex(bytes,host,channel){
 const {payload,signature}=JSON.parse(bytes);
 ensure(typeof payload==='string'&&verify(null,Buffer.from(payload),createPublicKey(host.updateKey),Buffer.from(signature,'base64')),'Invalid desktop signature');
 const m=JSON.parse(payload);
 ensure(m.kind==='chromove-desktop/1'&&m.platform==='windows-x64'&&m.platform===host.platform&&m.channel===channel&&['preview','stable'].includes(channel));
 ensure(m.baseBuildId===host.buildId&&uuid.test(m.buildId)&&m.buildId!==host.buildId&&m.baseVersion===host.version,'Different desktop baseline');
 ensure(compare(m.version,host.version)>0&&series(m.version)!==series(host.version)&&/^\d+\.\d+\.\d+$/.test(m.version),'Wrong version series');
 ensure(m.file==='Chromove-'+m.version+'-Windows-x64.zip'&&Number.isSafeInteger(m.size)&&m.size>0&&m.size<4*1024**3&&/^[a-f0-9]{64}$/.test(m.hash));
 ensure(Number.isSafeInteger(m.expanded)&&m.expanded>0&&m.expanded<=6*1024**3);
 const names=new Map();
 for(const map of [m.before,m.after]){
  ensure(map&&Object.keys(map).length<=40000);
  const seen=new Set();
  for(const [file,hash] of Object.entries(map)){
   checkPath(file);const key=file.normalize('NFC').toLowerCase();
   ensure(!seen.has(key)&&(!names.has(key)||names.get(key)===file)&&/^[a-f0-9]{64}$/.test(hash));
   ensure(!/(^|\/)(UserData|personal-library|UserSkins|\.git|\.env)(\/|$)|\.(pem|key|psd|blend)$/i.test(file)&&(!/\.arcd$/i.test(file)||file.startsWith('样例/')),'Protected user data');
   seen.add(key);names.set(key,file);
  }
  for(const name of ['Chromove.exe','resources/build-info.json','resources/app/native-service.mjs','resources/workspace/workbench/console/server.mjs'])ensure(map[name]);
 }
 return m;
}
export async function safeFile(root,file){
 checkPath(file);
 ensure((await fs.lstat(root)).isDirectory()&&path.resolve(await fs.realpath(root)).toLowerCase()===path.resolve(root).toLowerCase(),'Installation path redirected');
 let p=root;
 for(const part of file.split('/')){
  p=path.join(p,part);const st=await stat(p);
  ensure(!st||(!st.isSymbolicLink()&&(p===path.join(root,file)?st.isFile():st.isDirectory())),'Unexpected path '+file);
 }
 return p;
}
async function checked(root,name,hash){
 const p=await safeFile(root,name);
 ensure(await digest(p)===hash,'File changed: '+name);
 return p;
}
export async function preflight(root,stage,m){
 const old=path.join(stage,'old'),next=path.join(stage,'next');
 await fs.mkdir(old,{recursive:true});
 const changes=[];
 for(const file of new Set([...Object.keys(m.before),...Object.keys(m.after)])){
  const a=m.before[file],b=m.after[file];
  if(a)await checked(root,file,a);
  else ensure(!await stat(await safeFile(root,file)),'Name already used: '+file);
  if(b)await checked(next,file,b);
  if(a!==b)changes.push(file);
 }
 const info=await readJson(path.join(next,'resources/build-info.json'));
 ensure(info.version===m.version&&info.buildId===m.buildId&&info.platform===m.platform,'Desktop metadata mismatch');
 return changes;
}
async function move(from,to,name,hash){
 const source=await checked(from,name,hash),dest=await safeFile(to,name);
 ensure(!await stat(dest),'Refusing overwrite '+name);
 await fs.mkdir(path.dirname(dest),{recursive:true});
 await renameUpdate(source,dest);
}
export async function restore(root,stage,m,list){
 for(const name of [...list].reverse()){
  const a=m.before[name],b=m.after[name],old=path.join(stage,'old'),next=path.join(stage,'next');
  const backed=await stat(await safeFile(old,name));
  if(a&&!backed){await checked(root,name,a);continue}
  if(backed)await checked(old,name,a);
  if(b&&await stat(await safeFile(root,name)))await move(root,next,name,b);
  if(a)await move(old,root,name,a);
 }
 await atomic(path.join(stage,'journal.json'),{phase:'reverted'});
}
export async function install(root,stage,m,health,hook=()=>{}){
 const journal=path.join(stage,'journal.json');
 const changes=await preflight(root,stage,m);
 // The entire plan is durable before the first rename. Restore infers each step from the two trees.
 await atomic(journal,{phase:'applying',changes});
 try{
  for(const name of changes){
   if(m.before[name])await move(root,path.join(stage,'old'),name,m.before[name]);
   hook('backup',name);
   if(m.after[name])await move(path.join(stage,'next'),root,name,m.after[name]);
   hook('placement',name);
  }
  await health(root,m);
  await atomic(journal,{phase:'installed',version:m.version});
 }catch(e){await restore(root,stage,m,changes);throw e}
}
async function health(root,m){
 const user=path.join(import.meta.dirname,'trial');
 process.env.ARACHNE_USER_DATA_DIR=user;process.env.LOCALAPPDATA=user;
 delete process.env.ARACHNE_ALLOW_EXTERNAL_DATA;delete process.env.ARACHNE_DATA_DIR;
 const native=await checked(root,'resources/app/native-service.mjs',m.after['resources/app/native-service.mjs']);
 const {startNativeService}=await import(pathToFileURL(native));
 const svc=await startNativeService({signal:AbortSignal.timeout(70000)});
 try{ensure(svc.owned&&svc.version===m.version,'Desktop health check failed')}finally{await svc.stop()}
}
async function main(){
 const stage=import.meta.dirname,job=await readJson(path.join(stage,'job.json'));
 const {root,host,channel}=job;
 ensure(path.dirname(root)===path.dirname(stage)&&path.basename(stage)==='.Chromove-'+job.id&&uuid.test(job.id));
 const m=verifyIndex(await fs.readFile(path.join(stage,'index.json')),host,channel);
 ensure(m.buildId===job.id);
 const journal=path.join(stage,'journal.json');
 if(process.argv[2]==='recover'){
  const j=await readJson(journal);
  ensure(j.phase==='applying'&&j.changes.every(n=>Object.hasOwn(m.before,n)||Object.hasOwn(m.after,n)));
  await restore(root,stage,m,j.changes);
 }else{
  ensure(process.argv[2]==='apply'&&!await stat(journal));
  ensure(process.send);process.send('ready');
  const go=await new Promise(resolve=>{
   const t=setTimeout(()=>resolve(false),60000);
   process.once('message',msg=>{clearTimeout(t);resolve(msg==='apply')});
   process.once('disconnect',()=>{clearTimeout(t);resolve(false)});
  });
  if(!go)return;
  if(process.connected)process.disconnect();
  await wait(1800);
  // Wait for the previous service and its native supervisor to leave the process tree.
  for(const pid of [job.servicePid,job.supervisorPid]){
   if(!Number.isInteger(pid)||pid<2)continue;
   const until=Date.now()+30000;
   while(true){
    try{process.kill(pid,0)}catch(e){if(e.code==='ESRCH')break;throw e}
    ensure(Date.now()<until,'Previous service is still running');await wait(200);
   }
  }
  const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
  let failure;
  try{await install(root,stage,m,health)}
  catch(e){failure=e;await fs.writeFile(path.join(stage,'failure.txt'),e.message)}
  const state=await readJson(journal).catch(()=>null);
  if(state?.phase==='applying')throw failure;
  await checked(root,'Chromove.exe',(failure?m.before:m.after)['Chromove.exe']);
  const child=spawn(path.join(root,'Chromove.exe'),[],{cwd:root,detached:true,env,stdio:'ignore'});
  child.unref();
  if(!failure){
   const zip=path.join(stage,'desktop.zip');
   if((await stat(zip))?.isFile()&&await digest(zip)===m.hash)await fs.unlink(zip);
   // Remove only verified duplicates of unchanged files from the extraction area.
   const next=path.join(stage,'next');
   for(const [name,hash] of Object.entries(m.after)){
    if(m.before[name]===hash)await fs.unlink(await checked(next,name,hash));
   }
  }
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(async e=>{
 await fs.writeFile(path.join(import.meta.dirname,'failure.txt'),e.message).catch(()=>{});process.exitCode=1;
});
