// SPDX-License-Identifier: GPL-3.0-only
import {createHash,randomUUID} from 'node:crypto';
import {DISPLAY_VERSION} from './public/app-version.mjs';
import {read,currentProjectRevision} from './store.mjs';
import {brief} from './paint-batch.mjs';
import {work} from './creative-work.mjs';
import {perform} from './cli-operations.mjs';
import {requireAction as check,target,validate} from './cli-edits.mjs';

// Short-lived handles only. No automatic rebind after restart, takeover or project switch.
const sessions=new Map(),recent=new Map(),pending=new Set();
export function sessionTarget(key){
  const link=typeof key==='string'&&sessions.get(key);
  if(link&&link.expires>Date.now())return {project:link.project,readOnly:link.readOnly,view:link.view,viewLayer:link.viewLayer,slot:link.slot};
}
function drop(key){sessions.get(key)?.disposeStudio?.();sessions.delete(key)}
setInterval(()=>{for(const [key,s] of sessions)if(s.expires<=Date.now())drop(key)},60000).unref();
const hash=x=>createHash('sha256').update(JSON.stringify(x,(_,v)=>
  !v||typeof v!=='object'||Array.isArray(v)?v:Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])))).digest('hex');
function retain(map,key,value,max){
  map.set(key,value);
  if(map.size>max){const first=map.keys().next().value;if(map===sessions)drop(first);else map.delete(first)}
}
const changes=(doc,since)=>{
  const {delta,layers}=brief(doc,{since});
  return delta?{changed:layers.map(({slot,id})=>({slot,id}))}:{resync:true};
};
const writes=d=>['edit','write','job'].includes(d.mode);
function context(project,doc,requestId,selected,options){
  const {origin,signal,allowed}=options;
  const call=async(route,body)=>{
    check(allowed(),'control_changed',409);
    check(/^\/(paint|jobs|viewport|dependencies|surface-design|visual|ui)(?:[/?]|$)/.test(route)&&
      !/[\\#%]|\.\./.test(route),'invalid_project_route',403);
    const r=await fetch(origin+'/api/projects/'+project+route,{signal,redirect:'error',
      method:body===undefined?'GET':'POST',body:JSON.stringify(body),
      headers:{'X-Arachne-Client':'arachne-cli','Content-Type':'application/json'}});
    if(route.endsWith('/log')&&r.ok)return (await r.text()).slice(-8192);
    const data=await r.json();
    check(r.ok,data.error??data.message??data.code??'project_error',r.status,
      {currentRevision:data.currentRevision,...(data.retry?{code:data.code,retry:data.retry}:{})});
    return data;
  };
  return {project,doc,revision:doc.revision,requestId,selected,call,signal,allowed,work:b=>work(project,b,{...options,snapshot:doc})};
}
async function sequence(steps,ctx,options){
  check(Array.isArray(steps)&&steps.length&&steps.length<=128,'expected_1_to_128_steps');
  let revision=ctx.revision;
  const results=[];
  for(const [i,step] of steps.entries()){
    const requestId=hash([ctx.requestId,i]);
    try{
      const {action,args={}}=step,def=validate(action,args);
      check(!['session','handoff'].includes(def.mode)&&!['design.round','edit.sequence'].includes(action),'separate_decision');
      const doc=read(ctx.project);
      check(doc.revision===revision&&ctx.allowed(),'revision_conflict',409);
      const result=await perform(def,args,{...context(ctx.project,doc,requestId,ctx.selected,options),sessionState:ctx.sessionState});
      revision=result.revision??revision;
      results.push({action,requestId,...result,revision});
      if(result.observation?.error||result.error)break;
    }catch(e){results.push({step:i,requestId,error:e.message,...e.details});break}
  }
  const failed=results.some(x=>x.error||x.observation?.error);
  const last=results.at(-1);
  return {atomic:false,results,revision,write:failed?'stopped':'completed',skipped:steps.length-results.length,
    completed:results.length-Number(failed),...(failed?{failedStep:results.length-1,
      retry:last.observation?.error?'observe_only':'review_completed_steps'}:{})};
}

export async function dispatch(project,q,options){
  const {name,input={}}=q??{};
  check(input&&typeof input==='object'&&!Array.isArray(input),'expected_object');
  const {session,revision:expected,requestId=randomUUID(),observe,...a}=input;
  check(typeof requestId==='string'&&/^[\w.:-]{1,128}$/.test(requestId),'invalid_request_id');
  const def=validate(name,name==='session.sync'?{...a,revision:expected}:a);
  const writing=writes(def),{control,allowed}=options;
  const doc=read(project),revision=doc.revision,key=project+'/'+requestId;
  check(doc.paint,'paint_project_required');
  const link=sessions.get(session);
  if(link?.expires<=Date.now()||link&&link.control!==control&&link.project===project){
    drop(session);check(false,'invalid_session',409,{open:'session.open'});
  }
  if(link?.project===project)link.expires=Date.now()+1800000;
  if(session!==undefined)check(link&&link.project===project&&link.control===control,'invalid_session',409,{open:'session.open'});
  if(link?.readOnly||process.env.CHROMOVE_AI_READ_ONLY==='1'){
    check(def.mode==='read'||['session.open','session.close','session.sync'].includes(name),'read_only',403);
  }
  const ctx=context(project,doc,requestId,link?.selected??options.selection,options);
  ctx.sessionState=link;
  const status={project,revision,version:DISPLAY_VERSION,build:process.env.ARACHNE_BUILD_ID,slot:doc.source.material,
    available:allowed(),permissions:'local project only',protocol:1};
  if(name==='project.status')return status;
  if(name==='session.close'){check(link,'invalid_session');drop(session);return {project,closed:true}}
  check(allowed(),'project_reserved_or_taken_over',409);
  if(name==='project.receipt'){
    const k=project+'/'+a.key,r=recent.get(k)?.result??brief(doc,{requestId:a.key,since:revision}).receipt;
    return {revision,state:pending.has(k)?'pending':r?'recorded':'unknown',receipt:r?{...r,...(r.revision===revision?{}:{undo:null,stale:true})}:null};
  }
  const signature=writing?hash([name,session,expected,a]):null;
  if(writing&&recent.has(key)){
    const prior=recent.get(key);
    check(prior.signature===signature,'request_conflict',409);
    return {...prior.result,write:'replayed',replayed:true,currentRevision:revision,...(prior.result.revision===revision?{}:{undo:null,stale:true})};
  }
  if(name==='session.sync')check(link&&expected===revision,'confirm_current_revision',409,{currentRevision:revision});
  else if(expected!=null&&expected!==revision||link&&link.revision!==revision)
    check(false,'revision_conflict',409,{currentRevision:revision,...changes(doc,link?.revision??expected),retry:'review then session.sync'});
  if(name==='session.sync'){drop(session);sessions.set(session,{project,control,revision,expires:link.expires,readOnly:link.readOnly,view:link.view,viewLayer:link.viewLayer,slot:link.slot});return status}
  if(name==='session.open'||name==='layer.select'){
    const token=name==='session.open'?randomUUID():session;
    check(token,'session_required');
    const ref=a.id==null?null:target(a,ctx),selected=ref?{id:ref.id,slot:ref.slot}:undefined;
    retain(sessions,token,Object.assign(name==='session.open'?{}:link,{project,control,revision,selected,expires:Date.now()+1800000,...(name==='session.open'?{readOnly:options.readOnly,view:options.view,viewLayer:options.viewLayer,slot:options.slot}:{})}),256);
    return {...status,session:token,selected};
  }
  if(writing){
    check(link||expected===revision,'revision_required',409,{missing:['revision'],alternative:'session.open'});
    check(!pending.has(key),'request_pending',409,{requestId});
    if(name!=='design.round'&&def.mode!=='edit'&&name!=='edit.batch')
      check(!brief(doc,{since:revision}).round,'use_active_round',409);
    check(!doc.paintBatchReceipts?.some(r=>r.requestId===requestId),'check_existing_receipt',409,{requestId});
    pending.add(key);
  }
  try{
    const result=name==='edit.sequence'?await sequence(a.steps,ctx,options):await perform(def,a,ctx);
    const rev=result.revision??revision;
    if(!writing){
      check(name==='observe.release'||currentProjectRevision(project)===revision,'revision_conflict',409);
      return {...result,revision:rev};
    }
    const response={...result,revision:rev,requestId,...(name==='edit.batch'?{atomic:true}:{})};
    if(def.undo&&rev===revision+1&&!Object.hasOwn(response,'undo')&&name!=='design.round'&&!name.startsWith('history.'))
      response.undo={revision:rev,steps:1,manualOnly:!!doc.paint.designSystem?.layerLocks?.length};
    if(link&&link.revision===revision&&options.allowed())link.revision=rev;
    const compact={...response};
    delete compact.observation;
    const {write,atomic,completed,failedStep,skipped,retry}=response;
    retain(recent,key,{signature,result:JSON.stringify(compact).length<=32768?compact:
      {revision:rev,requestId,write,atomic,completed,failedStep,skipped,retry,summaryOnly:true}},256);
    if(observe!==undefined&&response.write!=='stopped'){
      try{response.observation=(await ctx.work({revision:rev,since:rev,observe})).observation}
      catch(e){response.observation={error:e.message,retry:'observe_only'}}
      if(response.observation?.error)response.observation.retry='observe_only';
    }
    return response;
  }catch(e){
    const currentRevision=currentProjectRevision(project);
    e.details={...e.details,requestId,currentRevision,...(name==='edit.batch'?{atomic:true}:{}),
      ...(writing&&currentRevision!==revision?{check:'project.receipt',state:'unknown'}:{})};
    throw e;
  }finally{if(writing)pending.delete(key)}
}
