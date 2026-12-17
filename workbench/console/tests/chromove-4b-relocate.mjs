import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import net from 'node:net';
import {createTestRun} from './test-run-directory.mjs';
import path from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
await using runDirectory=await createTestRun('chromove-relocate-');
const dir=runDirectory.path;
const cwd=path.resolve(import.meta.dirname,'..');
const socket=net.createServer().listen(0,'127.0.0.1');await once(socket,'listening');
const port=socket.address().port;await new Promise(r=>socket.close(r));
const base='http://127.0.0.1:'+port;
let server;
async function start(){
 server=spawn(process.execPath,['server.mjs','--port',String(port)],{cwd,env,stdio:['pipe','inherit','inherit']});
 await wait(()=>{
  if(server.exitCode!==null)throw Error('服务启动失败，退出码 '+server.exitCode);
  return fetch(base+'/api/health').then(r=>r.ok,()=>false);
 },'start');
}
async function stop(){
 if(server.exitCode===null&&server.signalCode===null){
  // Match the desktop supervisor. Ending stdin lets the service flush its
  // projects and release the profile before the next process opens it.
  const done=once(server,'exit');
  server.stdin.end();
  const [code,signal]=await done;
  assert.equal(code,0,'工作台退出异常 · '+(signal??code));
 }
 server=null;
}
async function wait(read,label){
 for(let i=0;i<6000;i++){const r=await read();if(r)return r;await sleep(100);}
 throw Error(label);
}
async function api(route,body,status=200){
 const response=await fetch(base+route,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify(body)});
 const value=await response.json();assert.equal(response.status,status,JSON.stringify(value).slice(0,450));return value;
}
const project=doc=>'/api/projects/'+doc.id,paint=doc=>project(doc)+'/paint';
const job=(doc,id)=>api(project(doc)+'/jobs/'+id);
const queue=(doc,kind,extra={})=>api(paint(doc)+'/'+kind,{revision:doc.revision,requestId:randomUUID(),...extra},202);
const completed=(doc,id)=>wait(async()=>{const j=await job(doc,id);if(['failed','cancelled','interrupted'].includes(j.status))throw Error(j.error||j.stage);return j.status==='completed'&&j;},'job '+id);
const digest=b=>createHash('sha256').update(b).digest('hex');
const env={...process.env,ARACHNE_SERVICE_STDIN:'1',ARACHNE_HOST_RESOURCES:'',ARACHNE_REGRESSION_RENDER:'1',ARACHNE_DATA_DIR:dir,ARACHNE_ALLOW_EXTERNAL_DATA:'1'};
async function open(bytes,preview=false){
 const response=await fetch(base+(preview?'/api/archive-inspect':'/api/projects/paint-import'),{
   method:'POST',headers:{'Content-Type':'application/zip',Origin:base},body:bytes});
 const doc=await response.json();
 assert.equal(response.status,preview?200:201,doc.error);
 return doc;
}
import {tmpdir} from 'node:os';
const transfer=await fs.mkdtemp(path.join(tmpdir(),'chromove-transfer-'));
const file=path.join(transfer,'copy.arcd');
const source=path.join(dir,'source');
const archived=path.join(dir,'offline');
const sample=path.resolve(process.env.CHROMOVE_TEST_EXAMPLES??path.resolve(cwd,'../../examples'),'tide-station-r17.zip');
const initial=digest(await fs.readFile(sample));
async function snapshot(doc){
  const index=await api(paint(doc)+'/design-index');
  const hashes={};
  for(const id of Object.keys(doc.paint.assets)){
    const response=await fetch(base+paint(doc)+'/assets/'+id);
    assert.equal(response.status,200);
    hashes[id]=digest(Buffer.from(await response.arrayBuffer()));assert.equal(hashes[id],id);
  }
  const frame=await fetch(base+paint(doc)+'/live',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},
    body:JSON.stringify({revision:doc.revision,resolution:256,format:'pbr8'})});
  assert.equal(frame.status,200);
  const pixels=Buffer.from(await frame.arrayBuffer());assert.ok(pixels.length>256*256);
  return {paint:doc.paint,modeling:doc.modeling,semantic:index.semanticSha256,count:index.logicalCount,hashes,pixels:digest(pixels)};
}
try{
  await fs.mkdir(source);
  env.ARACHNE_DATA_DIR=source;
  await start();
  const doc=await open(await fs.readFile(sample));
  const before=await snapshot(doc);
  const backup=await completed(doc,(await queue(doc,'backup')).id);
  const response=await fetch(base+backup.archiveUrl);
  assert.equal(response.status,200);
  await fs.writeFile(file,Buffer.from(await response.arrayBuffer()),{flag:'wx'});
  await stop();
  await fs.rename(source,archived);
  env.ARACHNE_DATA_DIR=path.join(dir,'restored');
  await fs.mkdir(env.ARACHNE_DATA_DIR);
  await start();
  const copy=await open(await fs.readFile(file));
  const after=await snapshot(copy);
  assert.equal(after.pixels,before.pixels);
  assert.equal(after.semantic,before.semantic);
  assert.deepEqual(after,before);
  assert.equal(digest(await fs.readFile(sample)),initial);
  console.log('PASS isolated',path.parse(source).root,'via',path.parse(file).root,'reopen',after.count,Object.keys(after.hashes).length,after.pixels);
}finally{
  if(server)await stop();
  await fs.rm(file,{force:true});
  await fs.rmdir(transfer);
}
