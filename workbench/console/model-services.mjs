// SPDX-License-Identifier: GPL-3.0-only
import {randomUUID,createHash} from 'node:crypto';
import {crc32} from 'node:zlib';
import {check} from './task-record.mjs';
import {checkOutboundText} from './agent-dialog.mjs';

const kinds=['chat','vision','generate','edit'];
const modelId=s=>typeof s==='string'&&/^[A-Za-z0-9][\w.:/-]{0,127}$/.test(s);
const maxBytes=24*1024*1024;
const digest=data=>createHash('sha256').update(data).digest('hex');

// Targets and credentials are paired at process startup. The browser cannot
// supply a URL, headers, a key name or a filesystem path.
function profiles(env){
  return ['local','openai','compat'].map(id=>{
    const prefix='CHROMOVE_'+id.toUpperCase()+'_';
    const key=env[prefix+'KEY']||'';
    const raw=id==='openai'?'https://api.openai.com/v1':env[prefix+'URL'];
    const models={};
    for(const kind of kinds){
      const model=env[prefix+kind.toUpperCase()];
      if(modelId(model))models[kind]=model;
    }
    const row={id,models,base:'',state:'missing'};
    if(!raw)return row;
    let u;
    try{u=new URL(raw);}catch{return {...row,state:'invalid'};}
    const local=['127.0.0.1','[::1]','localhost'].includes(u.hostname);
    if(u.username||u.password||u.search||u.hash||!/^[/a-zA-Z0-9_.-]+$/.test(u.pathname)||
       (id==='local'?(!local||!['http:','https:'].includes(u.protocol)):(local||u.protocol!=='https:')))
      return {...row,state:'invalid'};
    row.base=u.href.replace(/\/+$/,'');
    row.state=id==='openai'&&!key?'key_required':'ready';
    return {...row,key};
  });
}

export function png(data,maxSide,limit){
  check(typeof data==='string'&&data.length>60&&data.length<=(limit*4/3+4)&&
    /^[A-Za-z0-9+/]+={0,2}$/.test(data),'invalid_png');
  const b=Buffer.from(data,'base64');
  check(b.length<=limit&&b.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&
    b.readUInt32BE(8)===13&&b.toString('ascii',12,16)==='IHDR','invalid_png');
  const width=b.readUInt32BE(16),height=b.readUInt32BE(20);
  check(width&&height&&width<=maxSide&&height<=maxSide,'invalid_dimensions');
  let image=false;
  for(let offset=8,parts=0;offset+12<=b.length&&parts++<8192;){
    const end=offset+8+b.readUInt32BE(offset),kind=b.toString('ascii',offset+4,offset+8);
    check(end+4<=b.length&&crc32(b.subarray(offset+4,end))===b.readUInt32BE(end),'invalid_png');
    if(kind==='IDAT')image=true;
    if(kind==='IEND'){
      check(image&&end+4===b.length&&end===offset+8,'invalid_png');
      return {b,width,height};
    }
    offset=end+4;
  }
  check(false,'invalid_png');
}
async function json(response,limit){
  if(!response.ok){
    await response.body?.cancel();
    check(false,[401,403].includes(response.status)?'auth_failed':response.status===429?'rate_limit':'service_rejected');
  }
  check(response.body,'bad_reply');
  const parts=[];
  let size=0;
  for await(const part of response.body){
    size+=part.length;check(size<=limit,'reply_large');parts.push(part);
  }
  try{return JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{check(false,'bad_reply');}
}
async function invoke(profile,spec,signal,transport){
  const headers={Accept:'application/json'};
  if(profile.key)headers.Authorization='Bearer '+profile.key;
  let endpoint='/models',body;
  if(spec){
    const {kind,model,prompt,image}=spec;
    if(kind==='edit'){
      endpoint='/images/edits';
      body=new FormData();
      body.set('model',model);body.set('prompt',prompt);
      body.set(profile.id==='openai'?'image[]':'image',new Blob([image.b],{type:'image/png'}),'reference.png');
    }else{
      headers['Content-Type']='application/json';
      endpoint=['chat','vision'].includes(kind)?'/chat/completions':'/images/generations';
      body=JSON.stringify(kind==='chat'?{model,messages:[{role:'user',content:prompt}]}:kind==='generate'?{model,prompt,n:1}:{model,messages:[{role:'user',content:[
        {type:'text',text:prompt},{type:'image_url',image_url:{url:'data:image/png;base64,'+image.b.toString('base64')}}
      ]}]});
    }
  }
  try{
    const response=await transport(profile.base+endpoint,{method:spec?'POST':'GET',headers,body,
      signal,redirect:'error',credentials:'omit',cache:'no-store'});
    const data=await json(response,!spec||['vision','chat'].includes(spec.kind)?2*1024*1024:34*1024*1024);
    signal.throwIfAborted();
    if(!spec){
      check(Array.isArray(data?.data),'bad_reply');
      return {models:[...new Set(data.data.map(x=>x?.id).filter(modelId))].slice(0,500)};
    }
    const usage=data?.usage,input=usage?.input_tokens??usage?.prompt_tokens,output=usage?.output_tokens??usage?.completion_tokens;
    const tokens=[input,output].every(v=>Number.isSafeInteger(v)&&v>=0)?{input,output}:null;
    if(['vision','chat'].includes(spec.kind)){
      const text=data?.choices?.[0]?.message?.content;
      check(typeof text==='string'&&text.trim()&&text.length<=32768,'bad_reply');
      return {text,tokens};
    }
    const result=data?.data?.[0]?.b64_json;
    const {width,height}=png(result,4096,maxBytes);
    return {data:result,width,height,tokens};
  }catch(e){
    if(signal.aborted)check(false,signal.reason?.name==='TimeoutError'?'timeout':'cancelled');
    if(e.taskCode)throw e;
    check(false,'service_unavailable');
  }
}

export function createImageServices({read,env=process.env,transport=fetch,now=Date.now,timeout,usage,vault,agents,approved}={}){
  const services=profiles(env),pending=new Map(),running=new Map(),verified=new Set();
  const changing=new Set();
  function describe(profile){
    const {id,models,base}=profile;
    const credential=vault?.status(profile)??(profile.key?'environment':'none');
    let state=profile.state;
    if(credential==='unavailable'||approved&&vault&&credential==='none')state='locked';
    else if(state==='key_required'&&credential!=='none')state='ready';
    return {id,models,state,base,credential,canStore:vault?.supported??false,
      verified:[...verified].filter(k=>k.startsWith(id+'|')).map(k=>k.split('|').slice(1))};
  }
  const catalog=()=>services.filter(p=>!approved||approved===p.id).map(describe);
  async function credentials(q){
    const profile=services.find(p=>p.id===q?.provider);
    check(vault&&profile&&['save','forget'].includes(q.action)&&q.base===profile.base&&
      Object.keys(q).every(k=>['action','provider','base','secret','storage','confirmed'].includes(k))&&
      q.confirmed===true,'invalid_request');
    check(!profile.key,'environment_key');
    check(!changing.has(profile)&&![...running.values()].some(v=>v.profile===profile),'request_busy',409);
    changing.add(profile);
    try{
      await vault.update(profile,q);
      for(const [owner,spec] of pending)if(spec.profile===profile)forget(owner);
      for(const key of verified)if(key.startsWith(profile.id+'|'))verified.delete(key);
      return {credential:vault.status(profile)};
    }finally{changing.delete(profile);}
  }
  function forget(owner){
    clearTimeout(pending.get(owner)?.timer);
    pending.delete(owner);
  }
  function dispose(){
    for(const owner of pending.keys())forget(owner);
    for(const item of running.values())item.controller.abort();
    vault?.clearSession();
  }
  function current(q){
    check(typeof q.project==='string'&&/^[\w-]{1,100}$/.test(q.project)&&Number.isSafeInteger(q.revision),'invalid_project');
    const doc=read(q.project);
    check(doc?.id===q.project&&doc.revision===q.revision,'project_changed',409);
    return doc;
  }
  async function handle(q,signal){
    const fields={catalog:[],probe:['provider'],preview:['provider','agentOwner','session','effort','kind','model','prompt','asset','design','studioSource','data','project','revision'],
      send:['ticket','acceptUsage'],cancel:['ticket']};
    check(q&&typeof q.owner==='string'&&/^[\da-f-]{36}$/.test(q.owner)&&Object.hasOwn(fields,q.action)&&
      Object.keys(q).every(k=>['owner','action',...fields[q.action]].includes(k)),'invalid_request');
    const {owner,action}=q;
    if(action==='catalog')return {services:catalog()};
    if(action==='cancel'){
      check(typeof q.ticket==='string','invalid_request');
      if(pending.get(owner)?.ticket===q.ticket)forget(owner);
      const job=running.get(owner);
      if(job?.ticket===q.ticket)job.controller.abort();
      return {cancelled:true};
    }
    check(!running.has(owner),'request_busy',409);
    if(action==='send'){
      const spec=pending.get(owner);
      check(spec&&spec.ticket===q.ticket&&spec.expires>now(),'review_expired',409);
      check(q.acceptUsage===true,'usage_required');
      forget(owner);
      current(spec);
      const controller=new AbortController();
      const limit=timeout??(spec.profile.id==='codex'&&['generate','edit'].includes(spec.kind)?480000:180000);
      const combined=AbortSignal.any([controller.signal,AbortSignal.timeout(limit),...(signal?[signal]:[])]);
      check(!changing.has(spec.profile),'request_busy',409);
      running.set(owner,{ticket:spec.ticket,controller,profile:spec.profile});
      let charge;
      try{
        const codex=spec.profile.id==='codex';
        const key=codex?null:vault?await vault.key(spec.profile):spec.profile.key;
        check(!approved||!vault||codex||key,'service_unconfigured');
        check(!combined.aborted,'cancelled');
        current(spec);
        charge=usage?.start({provider:spec.profile.id,kind:spec.kind,chars:spec.prompt.length,image:spec.image,budget:spec.budget});
        const result=codex?await agents.render(spec,combined):await invoke({...spec.profile,key},spec,combined,transport);
        if(codex&&spec.kind!=='vision'){
          const {width,height}=png(result.data,4096,maxBytes);
          Object.assign(result,{width,height});
        }
        usage?.finish(charge,'completed',result.tokens);
        verified.add([spec.profile.id,spec.kind,spec.model].join('|'));
        return result;
      }catch(error){
        if(charge)usage.finish(charge,error.taskCode||'unknown');
        throw error;
      }finally{running.delete(owner);}
    }
    const codex=!!agents&&q.provider==='codex'&&action==='preview'&&q.kind!=='chat';
    check(!approved||codex||q.provider===approved,'capability_unavailable',403);
    const profile=codex?agents.visualProfile(q):services.find(s=>s.id===q.provider);
    check(profile&&(codex||describe(profile).state==='ready'),'service_unconfigured');
    check(!changing.has(profile),'request_busy',409);
    if(action==='probe'){
      const s=AbortSignal.any([AbortSignal.timeout(10000),...(signal?[signal]:[])]);
      const credential=vault?await vault.key(profile):profile.key;
      check(!approved||!vault||credential,'service_unconfigured');
      return invoke({...profile,key:credential},null,s,transport);
    }
    const {kind,model,prompt,asset,project,revision}=q;
    check(kinds.includes(kind)&&modelId(model),'invalid_model');
    checkOutboundText(prompt);
    const doc=current(q);
    let image=null;
    if(kind==='generate'||kind==='chat')check(!Object.hasOwn(q,'studioSource')&&!Object.hasOwn(q,'design')&&!Object.hasOwn(q,'data')&&!Object.hasOwn(q,'asset'),'unexpected_reference');
    else{
      if(Object.hasOwn(q,'studioSource')){
        const valid=q.studioSource==='library'&&kind==='vision'||q.studioSource==='region'||
          q.studioSource==='poster'&&Object.keys(doc.paint.imageDocuments??{}).length>0;
        check(valid&&!Object.hasOwn(q,'asset')&&!Object.hasOwn(q,'design'),'unexpected_reference');
      }else if(Object.hasOwn(q,'design')){
        check(kind==='edit'&&!Object.hasOwn(q,'asset')&&typeof q.design==='string'&&
          (q.design==='top'||Object.hasOwn(doc.paint.imageDocuments??{},q.design)),'missing_asset');
      }else check(typeof asset==='string'&&/^[a-f0-9]{64}$/.test(asset)&&doc.paint.assets[asset]&&
        doc.paint.assets[asset].purpose!=='selection','missing_asset');
      image=png(q.data,kind==='vision'?1024:2048,16*1024*1024);
    }
    const budget=usage?.quote(profile.id,kind);
    check(pending.size<4||pending.has(owner),'request_busy');
    forget(owner);
    const ticket=randomUUID(),expires=now()+60000,timer=setTimeout(()=>forget(owner),60000);
    timer.unref();
    pending.set(owner,{ticket,expires,timer,profile,kind,model,...(codex?{agentOwner:q.agentOwner,session:q.session,effort:q.effort}:{}),prompt,image,project,revision,budget});
    return {ticket,expires,budget,provider:profile.id,base:profile.base,kind,model,prompt,
      reference:image?{width:image.width,height:image.height,bytes:image.b.length,sha256:digest(image.b)}:null};
  }
  return {handle,credentials,dispose};
}
