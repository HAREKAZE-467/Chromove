// SPDX-License-Identifier: GPL-3.0-only
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {createReadStream,createWriteStream} from 'node:fs';
import {stat,unlink} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

export async function stdinJSON(){
  const chunks=[];let size=0;
  for await(const chunk of process.stdin){
    if((size+=chunk.length)>65*1024*1024)throw Error('Input exceeds 65 MiB');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/,''));
}
export function compact(r){
  if(!r||r.error||r.stale||r.replayed||r.skipped!=null||r.observation||r.results||
    !['committed','completed'].includes(r.write))return r;
  const {previousRevision,currentRevision,id,...keep}=r;
  if(currentRevision!==r.revision)keep.currentRevision=currentRevision;
  return keep;
}
// The connection is bound to one project. A failed bind never falls back to an older selection.
export async function pipe(call,{session,detail=false,idle=900000}={}){
  const reader=createInterface({input:process.stdin,crlfDelay:Infinity});
  let own=false,timer,expired=false;
  const arm=()=>timer=setTimeout(()=>{expired=true;reader.close();process.stdin.destroy()},idle);
  async function close(){
    if(own&&session)await call({name:'session.close',input:{session}}).catch(()=>{});
    own=false;session=undefined;
  }
  const refs=new Map();
  function remember(r){
    for(const k of ['selectionId','designId','imageDocumentId','documentId','asset','layerId'])
      if(typeof r[k]==='string')refs.set(k,r[k]);
    if(typeof r.asset?.id==='string')refs.set('asset',r.asset.id);
    if(r.createdLayers?.length===1)refs.set('layerId',r.createdLayers[0].id);
    if(r.job?.id)refs.set('jobId',r.job.id);
  }
  arm();
  try{
    for await(const line of reader){
      clearTimeout(timer);if(expired)break;
      if(!line.trim()){arm();continue}
      let out,requestId;
      try{
        if(Buffer.byteLength(line)>65*1024*1024)throw Error('Line too large');
        const {name,input={},use=[]}=JSON.parse(line.replace(/^\uFEFF/,''));
        if(typeof name!=='string'||!input||Array.isArray(input)||typeof input!=='object'||!Array.isArray(use))throw Error('Expected {name,input?,use?}');
        if(name==='session.open'){await close();refs.clear()}
        if(input.session!==undefined&&input.session!==session)refs.clear();
        if(session&&name!=='session.open'&&input.session===undefined)input.session=session;
        for(const key of use){
          const source=key==='id'?'layerId':key==='image'?'asset':key;
          if(!refs.has(source)||Object.hasOwn(input,key))throw Error('Invalid reference: '+key);
          input[key]=refs.get(source);
        }
        requestId=input.requestId??=randomUUID();
        const r=await call({name,input});
        if(name==='session.open'){session=r.session;own=true}
        if(name==='session.sync'||name==='session.close')refs.clear();
        if(name==='session.close'&&input.session===session){session=undefined;own=false}
        if(!r.replayed&&!r.stale&&session&&input.session===session)remember(r);
        out=detail?r:compact(r);
      }catch(e){out={requestId,...e.details,error:e.details?.error??e.message}}
      if(!process.stdout.write(JSON.stringify(out)+'\n'))await once(process.stdout,'drain');
      arm();
    }
  }finally{clearTimeout(timer);reader.close();await close()}
}
export async function openLocal(origin,file,command,material,project,revision,save){
  const model=command!=='open',attach=command==='attach-glb',probe=command==='check-glb';
  if(attach&&(!/^[\w-]{1,100}$/.test(project??'')||!/^\d+$/.test(revision??'')))throw Error('Expected attach-glb FILE PROJECT --revision N');
  if(save&&(!probe||! /\.glb$/i.test(save)))throw Error('Use check-glb FILE --save COPY.glb for an unwrapped copy');
  const info=await stat(file);
  if(!info.isFile()||!(model?/\.glb$/i:/\.(arcd|zip)$/i).test(file))throw Error('Expected an editable project archive or GLB');
  const route=attach?project+'/paint/canvas-model?revision='+revision:probe?'model-check'+(save?'?copy=unwrap':''):model?'model-import?'+new URLSearchParams({name:path.basename(file),material:material??'0'}):'paint-import';
  const r=await fetch(origin+'/api/projects/'+route,{method:'POST',redirect:'error',duplex:'half',
    headers:{'X-Arachne-Client':'arachne-cli','Content-Length':String(info.size),'Content-Type':model?'model/gltf-binary':'application/zip'},
    body:createReadStream(file),signal:AbortSignal.timeout(240000)});
  if(r.ok&&save)return saveStream(r,save);
  const d=await r.json();if(!r.ok)throw Error(d.error??'Import failed');
  if(probe)return d;
  return {project:d.id,revision:d.revision,slot:d.source?.material};
}
export async function saveProject(origin,base,job,output,call){
  const id=job?.id;
  if(!/^[a-f0-9-]{36}$/.test(id)||!output||!(/\.(arcd|zip)$/i.test(output)))throw Error('Expected backup job and --save <project.arcd>');
  const stop=Date.now()+240000;
  while(['queued','running','pending'].includes(job.status)&&Date.now()<stop){
    await delay(400);job=(await call(base+'action',{name:'job.status',input:{jobId:id}})).job;
  }
  const route=base+'jobs/'+id+'/files/backup/project.zip';
  if(job.status!=='completed'||job.type!=='paint-backup'||job.archiveUrl!==route)throw Error('Check job.status '+id);
  const r=await fetch(origin+route,{redirect:'error',headers:{'X-Arachne-Client':'arachne-cli'},signal:AbortSignal.timeout(240000)});
  if(!r.ok)throw Error('Backup unavailable');
  return {...await saveStream(r,output),jobId:id,revision:job.revision};
}
async function saveStream(r,output){
  const dest=createWriteStream(output,{flags:'wx'});
  let opened=false;dest.once('open',()=>{opened=true});
  try{await pipeline(r.body,dest)}catch(e){if(opened)await unlink(output).catch(()=>{});throw e}
  return {file:path.resolve(output),bytes:dest.bytesWritten};
}

export async function importFolder(origin,folder,choice,material){
  const {realpath,readdir}=await import('node:fs/promises');
  const {openAsBlob}=await import('node:fs');
  const {modelNames,collectModel}=await import('./public/chromove-model-bundle.mjs');
  const root=await realpath(folder),entries=[];
  let visited=0;
  async function scan(sub,depth){
    if(depth>32)throw Error('Folder too deep');
    for(const e of await readdir(path.join(root,sub),{withFileTypes:true})){
      if(++visited>20000)throw Error('Select a smaller model folder');
      if(e.isSymbolicLink()||e.name.startsWith('.'))continue;
      const name=sub?sub+'/'+e.name:e.name;
      if(e.isDirectory())await scan(name,depth+1);
      else if(e.isFile()&&/\.(glb|gltf|obj|bin|png|jpe?g|webp|mtl)$/i.test(name)){
        const file=path.resolve(root,name);
        entries.push({name,async get(){
          if(await realpath(file)!==file)throw Error('Model path changed');
          return new File([await openAsBlob(file)],e.name);
        }});
      }
    }
  }
  await scan('',0);
  const models=modelNames(entries),selected=choice??(models.length===1?models[0]:null);
  if(!selected||!models.includes(selected))return {models,missing:['--model']};
  const [main,...rest]=await collectModel(entries,selected);
  const format=selected.split('.').at(-1).toLowerCase();
  if(format==='glb')return openLocal(origin,path.resolve(root,selected),'import-glb',material);
  const body=new FormData(),query=new URLSearchParams({name:main.name});
  if(material!=null)query.set('material',material);
  if(format==='obj')query.set('up','y');
  body.append('model',main);
  for(const f of rest)body.append('attachment',f);
  const response=await fetch(origin+'/api/projects/'+format+'-import?'+query,{
    method:'POST',body,headers:{'X-Arachne-Client':'arachne-cli'},redirect:'error',signal:AbortSignal.timeout(240000)});
  const d=await response.json();
  if(!response.ok)throw Error(d.error??'Import failed');
  return {project:d.id,revision:d.revision,slot:d.source?.material,attachments:rest.map(f=>f.name)};
}
