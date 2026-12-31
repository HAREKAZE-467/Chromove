// SPDX-License-Identifier: GPL-3.0-only
// One private, local inspection context per service. Never attach to a
// designer's interactive tab, import cookies or select an active document.
import path from 'node:path';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {renderHeaders,managedObservation,publishObservation,storedObservation} from './visual-evidence.mjs';
import {projectDir,readPreviewProject,currentProjectRevision} from './store.mjs';

const now=()=>Math.round(performance.now());
const digest=input=>createHash('sha256').update(input).digest('hex');
const idleMs=Math.max(1000,Math.min(300000,Number(process.env.CHROMOVE_VISUAL_IDLE_MS)||90000));
const jobs=new Map();
let active,tail=Promise.resolve(),idle,lastEnd;

function fail(message,status=409){throw Object.assign(Error(message),{status})}
function check(id,allowed,signal){
  signal.throwIfAborted();
  if(!allowed()||process.env.CHROMOVE_DECAL_PROJECT&&process.env.CHROMOVE_DECAL_PROJECT!==id)
    fail('visual_access_revoked',403);
}

// Identity includes the full document (including candidates, UV edits, color
// management and hidden layers) and registered input file generations. Asset
// restoration need not advance revision. Missing inputs never produce hits.
async function snapshot(id){
  const {document:doc}=readPreviewProject(id);
  if(doc.id!==id||!doc.paint)fail('visual_project');
  const hash=createHash('sha256').update(JSON.stringify(doc));
  const files=new Set([...Object.keys(doc.source.files??{}),doc.source.reviewSource].filter(Boolean));
  for(const asset of Object.values(doc.paint.assets??{})){
    if(typeof asset.file==='string'&&path.basename(asset.file)===asset.file)
      files.add(path.join(projectDir(id),'assets',asset.file));
  }
  let complete=true;
  for(const file of files){
    try{
      const s=await fs.stat(file,{bigint:true});
      if(!s.isFile())complete=false;
      hash.update([s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join('/'));
    }catch{complete=false}
  }
  return {revision:doc.revision,key:hash.digest('hex'),complete};
}
async function validEvidence(id,result){
  try{await managedObservation(id,result,{hit:true});return true}catch{return false}
}
// Cache small metadata only, including across renderer idle and project changes.
const recent=new Map();
let build;
async function generation(){
  return build??=Promise.all(['visual-session.mjs','public/app-version.mjs','public/visual-observe.mjs',
    'public/visual-capture.mjs','public/visual-analysis.mjs','public/chromove-studio-renderer.mjs'].map(async file=>{
    const s=await fs.stat(new URL(file,import.meta.url),{bigint:true});
    return [s.dev,s.ino,s.size,s.ctimeNs,s.mtimeNs].join('/');
  })).then(parts=>digest([process.env.ARACHNE_BUILD_ID,import.meta.url,...parts].join('|')));
}
const canonical=q=>JSON.stringify(q,(_,v)=>!v||typeof v!=='object'||Array.isArray(v)?v:
  Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0)));
function scheduleIdle(){
  clearTimeout(idle);
  if(!jobs.size&&active)idle=setTimeout(()=>void releaseRenderer(),idleMs).unref();
}
async function close(current){
  if(!current)return;
  if(current===active)active=undefined;
  return current.closing??=current.browser.close().catch(()=>{});
}
export async function releaseRenderer(id){
  const session=active;
  for(const job of jobs.values())if(!id||job.id===id)job.controller.abort(Error('visual_cancelled'));
  if(!id||session?.id===id)await close(session);
  if(!id)await tail;
}
async function open(id,origin,signal,t){
  if(active?.id===id&&active.origin===origin&&active.browser.isConnected()&&!active.page.isClosed())return active;
  await close(active);
  const start=now();
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({headless:true,...(process.env.CHROMOVE_BROWSER?
    {executablePath:process.env.CHROMOVE_BROWSER}:{channel:process.platform==='win32'?'msedge':'chrome'})});
  t.launch=now()-start;
  try{
    signal.throwIfAborted();
    const page=await browser.newPage({viewport:{width:1440,height:900},serviceWorkers:'block'});
    // Use the same import map and renderer as paint.html, without loading
    // the interactive workspace, author preferences or assistant.
    const html=await fs.readFile(new URL('./public/paint.html',import.meta.url),'utf8');
    const map=html.match(/<script type="importmap">[^]*?<\/script>/)?.[0];
    if(!map)fail('visual_imports',500);
    const url=origin+'/visual-render';
    await page.route('**/*',r=>{
      const value=r.request().url();
      if(value===url)return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8>'+map});
      const u=new URL(value);
      if(u.origin===origin&&u.pathname==='/api/projects/'+id+'/visual'&&r.request().method()==='POST')
        return r.continue({headers:{...r.request().headers(),...renderHeaders()}});
      return u.origin===origin&&(!u.pathname.startsWith('/api/')||u.pathname.startsWith('/api/projects/'+id+'/')||u.pathname==='/api/projects/'+id)?r.continue():r.abort();
    });
    await page.goto(url);
    await page.evaluate(async id=>{
      const {observer}=await import('/visual-observe.mjs');
      let doc={id},version;
      const scene={};
      const observe=observer({read:()=>doc,refresh:async()=>{},busy:()=>false,viewport:()=>null,scene});
      window.capture=async({options,key})=>{
        if(version!==key){
          const res=await fetch('/api/projects/'+id,{cache:'no-store'});
          if(!res.ok)throw Error('visual_project');
          doc=await res.json();
          if(doc.id!==id)throw Error('visual_project');
          version=key;
        }
        scene.input=key;
        return observe(options);
      };
    },id);
    signal.throwIfAborted();
    const session=active={id,origin,browser,page};
    page.once('crash',()=>void close(session));
    browser.once('disconnected',()=>{if(active===session)active=undefined});
    t.page=now()-start-t.launch;
    return session;
  }catch(e){await browser.close().catch(()=>{});throw e}
}
function compact(result){
  const frame=({id,url,width,height,sha256,bytes,revision,meta})=>({id,url,width,height,sha256,bytes,revision,
    meta:{kind:meta.kind,view:meta.view,textureSize:meta.textureSize,requestedTextureSize:meta.requestedTextureSize,samplingReason:meta.samplingReason,regions:meta.metrics?.regions?.filter(r=>r.notes?.length)}});
  return {...result,frames:result.frames.map(frame),contact:result.contact&&frame(result.contact)};
}
async function execute(job){
  const {id,q,origin,state,start,controller}=job,signal=AbortSignal.any([controller.signal,AbortSignal.timeout(240000)]);
  const verify=()=>{
    signal.throwIfAborted();
    if(![...job.clients].some(c=>c.allowed()&&!c.signal.aborted))fail('visual_access_revoked',403);
    if(currentProjectRevision(id)!==state.revision)fail('visual_revision_changed');
  };
  const t={queue:now()-job.queued,read:job.queued-start,wait:lastEnd==null?undefined:Math.max(0,start-lastEnd),
    launch:0,page:0,hit:false};
  verify();
  let session;
  const stop=()=>void close(session);
  try{
    const cacheable=state.complete&&!q.before?.length&&!q.bypass;
    const cacheKey=digest('texture-tier-v1'+await generation()+id+state.key+canonical({...q,fresh:undefined,timing:undefined,compact:undefined,revision:state.revision}));
    let result=cacheable&&!q.fresh&&(recent.get(cacheKey)??await storedObservation(id,cacheKey,state.revision).catch(()=>null));
    if(result&&await validEvidence(id,result))t.hit=true;
    else{
      session=await open(id,origin,signal,t);
      signal.addEventListener('abort',stop,{once:true});
      verify();
      const begin=now();
      result=await session.page.evaluate(payload=>window.capture(payload),{
        key:state.complete&&!q.bypass?state.key:crypto.randomUUID(),options:{...q,timing:!!job.meter||q.timing,revision:state.revision}});
      if(result.timing){
        Object.assign(t,result.timing);
        t.first+=begin-start;
        delete result.timing;
      }

    }
    const after=await snapshot(id);
    verify();
    if(after.key!==state.key||after.complete!==state.complete||result.revision!==state.revision||result.project!==id)
      fail('visual_inputs_changed');
    if(cacheable){
      if(!t.hit)await publishObservation(id,cacheKey,result).catch(()=>{});
      verify();
      if(recent.size>=24)recent.delete(recent.keys().next().value);
      recent.set(cacheKey,result);
    }
    const response=q.compact?compact(result):{...result};
    response.cached=t.hit;
    const meta=result.frames[0]?.meta;
    if(meta?.requestedTextureSize!=null)Object.assign(response,{textureSize:meta.textureSize,
      requestedTextureSize:meta.requestedTextureSize,samplingReason:meta.samplingReason});
    response.ms=now()-start;
    job.meter?.visual(t,response.ms);
    if(q.timing)response.timing={...t,ms:response.ms,first:t.first??response.ms};
    return response;
  }catch(e){
    await close(session);
    if(signal.aborted)throw signal.reason;
    // Playwright diagnostic stacks can contain local paths and process flags.
    const reason=e.message?.match(/visual_[a-z_]+(?:[: ][a-z0-9, -]{0,100})?/i)?.[0];
    fail(reason||'visual_renderer_unavailable',e.status??422);
  }finally{
    signal.removeEventListener('abort',stop);
    lastEnd=now();
  }
}
export async function observeProject(id,q,{origin,signal=new AbortController().signal,allowed,meter}){
  const start=now();
  check(id,allowed,signal);
  if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)||!/^[\w-]{1,100}$/.test(id)||!q||typeof q!=='object'||Array.isArray(q))
    fail('visual_invalid_request',422);
  if(q.views!==undefined&&!Array.isArray(q.views))fail('visual_invalid_request',422);
  if(['studio','viewport'].includes(q.kind)||q.view==='current'||q.views?.some(v=>v==='current'||v?.view==='current'))
    fail('visual_live_required',422);
  const state=await snapshot(id);
  check(id,allowed,signal);
  if(q.revision!=null&&q.revision!==state.revision)fail('visual_revision_changed');
  clearTimeout(idle);
  const key=digest(canonical([origin,id,state.key,q]));
  const client={signal,allowed};
  let job=jobs.get(key);
  if(!job||job.controller.signal.aborted){
    if(jobs.size>=16)fail('visual_queue_full',429);
    job={id,q,origin,state,start,meter,queued:now(),controller:new AbortController(),clients:new Set()};
    jobs.set(key,job);
    job.result=tail.then(()=>execute(job));
    const done=()=>{if(jobs.get(key)===job)jobs.delete(key);scheduleIdle()};
    tail=job.result.then(done,done);
  }
  job.clients.add(client);
  const cancel=()=>{
    job.clients.delete(client);
    if(!job.clients.size)job.controller.abort(Error('visual_cancelled'));
  };
  signal.addEventListener('abort',cancel,{once:true});
  try{
    const result=await job.result;
    check(id,allowed,signal);
    if(result.revision!==currentProjectRevision(id))fail('visual_revision_changed');
    return result;
  }finally{signal.removeEventListener('abort',cancel);job.clients.delete(client)}
}
