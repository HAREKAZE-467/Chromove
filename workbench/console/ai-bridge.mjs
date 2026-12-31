// SPDX-License-Identifier: GPL-3.0-only
// Local transport for the native CLI. All operations still enter the B6 dispatcher.
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,realpathSync} from 'node:fs';
import {list,read,DATA} from './store.mjs';
import {DISPLAY_VERSION} from './public/app-version.mjs';
import {dispatch,sessionTarget} from './cli-dispatch.mjs';
import {describeAction} from './public/cli-actions.mjs';
import {lookup,catalogDigest,requiredFields} from './ai-catalog.mjs';
import {requireAction as check} from './cli-edits.mjs';
import {managedObservation} from './visual-evidence.mjs';
import {compact} from './cli-stream.mjs';

const instance=randomUUID(),questions=new Map();
let identity;
function installedCandidate(){
  const dev=new URL('../../../../../',import.meta.url);
  if(!dev.pathname.endsWith('/Integration/'))return process.env.ARACHNE_BUILD_ID??null;
  const meta=JSON.parse(readFileSync(new URL('DEV.json',dev),'utf8').replace(/^\uFEFF/,''));
  check(meta.nativeBuildId===process.env.ARACHNE_BUILD_ID,'integration_mismatch',409);
  return meta.candidate;
}
function describeInstance(){
  return identity??={product:'Chromove',protocol:7,instance,pid:process.pid,data:realpathSync(DATA),
    version:DISPLAY_VERSION,candidate:installedCandidate(),build:process.env.ARACHNE_BUILD_ID??null,catalog:catalogDigest,
    cli:createHash('sha256').update(readFileSync(new URL(process.platform==='win32'?'arachne.exe':'arachne',import.meta.url))).digest('hex')};
}
export function answerContext(answer){
  const state=questions.get(answer?.key);
  if(state&&answer.project===state.project)state.finish(answer);
}
function ask(listener){
  return new Promise(resolve=>{
    const {res,project}=listener,key=randomUUID();
    listener.aiId??=randomUUID();
    const finish=answer=>{questions.delete(key);clearTimeout(timer);resolve(answer)};
    const timer=setTimeout(()=>finish(null),1800);
    questions.set(key,{project,finish});
    res.write('event: ai-context\ndata: '+JSON.stringify({key})+'\n\n');
  });
}
const idOk=id=>typeof id==='string'&&/^[\w-]{1,100}$/.test(id);
function identify(project,scope,listeners){
  if(project!=null){
    check(idOk(project)&&(!scope||scope===project),'project_scope',403);
    return project;
  }
  if(scope)return scope;
  const live=[...new Set(listeners.map(x=>x.project))];
  if(live.length===1)return live[0];
  const matches=live.length?live.map(id=>({id})):list({flush:false}).map(({id,name})=>({id,name}));
  if(matches.length===1)return matches[0].id;
  check(false,matches.length?'choose_project':'no_project',409,
    {missing:['project'],projects:matches.slice(0,8),count:matches.length});
}
async function image(project,shot,detail){
  if(!shot?.frames?.length||shot.error)return shot;
  try{
    const result=await managedObservation(project,shot);
    if(detail)return result;
    const {id,width,height,file}=result.contact??result.frames[0];
    return {id,revision:result.revision,width,height,file,format:'png',cached:!!result.cached,
      ...(result.requestedTextureSize!=null?{requestedTextureSize:result.requestedTextureSize,textureSize:result.textureSize,samplingReason:result.samplingReason}:{}),
      ...(result.warnings?.length?{warnings:result.warnings.slice(0,3)}:{}),
      ...(result.contact?{views:result.frames.length}:{})};
  }catch(e){return {error:e.message,retry:'observe_only'}}
}
export async function aiRequest(q,{peers,options,signal,meter,activity}){
  const meta=describeInstance();
  check(q?.protocol===7&&q.pid===meta.pid&&q.cli===meta.cli&&q.build===meta.build,
    'build_mismatch',409,{protocol:7,build:meta.build});
  // No target, grant or action arrives on this fast path.
  if(q.op==='hello'){
    if(q.connect!==true)return meta;
    q={op:'connect',readOnly:q.readOnly===true};
  }else check(q.instance===instance&&q.catalog===catalogDigest,'instance_changed',409);
  const {op,query,language,detail=false,input={}}=q;
  check(input&&typeof input==='object'&&!Array.isArray(input),'expected_object');
  if(Object.hasOwn(input,'id'))check(typeof input.id==='string'&&input.id.length>0,'invalid_target',422);
  const token=input.session;
  const link=sessionTarget(token);
  if(token!==undefined){
    check(link,'invalid_session',409,{open:'ai connect'});
    check(q.project==null||q.project===link.project,'session_project_mismatch',409);
  }
  const scope=process.env.CHROMOVE_DECAL_PROJECT;
  const explicit=link?.project??q.project;
  const readOnly=!!(link?.readOnly||q.readOnly||process.env.CHROMOVE_AI_READ_ONLY==='1');
  if(op==='stats'){
    check(activity&&!token&&explicit==null,'stats_local_only',403);
    check(['summary','show','clear','on','off'].includes(query),'stats_action');
    check(!readOnly||['summary','show'].includes(query),'read_only',403);
    return activity.command(query);
  }
  if(op==='find'||op==='describe'){
    if(explicit!=null)check(idOk(explicit)&&(!scope||scope===explicit),'project_scope',403);
    return lookup({op,query,language,readOnly:readOnly||!!(explicit&&!options(explicit).allowed())});
  }
  check(op==='connect'||op==='run','unknown_operation');
  const name=op==='connect'?'session.open':q.name,def=describeAction(name);
  check(def,'unknown_action',404,{name,help:'ai find KEYWORD'});
  if(readOnly)check(def.mode==='read'||['session.close','session.open','session.sync'].includes(name),'read_only',403);
  const listeners=[...peers].filter(x=>x.context&&!x.res.destroyed);
  const project=identify(explicit,scope,listeners),settings=options(project);
  const writing=def.requiresRevision,connecting=name==='session.open';
  const pages=listeners.filter(x=>x.project===project);
  const needsView=connecting||writing||(!link&&!input.id&&['layer.get','observe.layer'].includes(name));
  let selection,view,viewLayer,slot;
  if(needsView){
    check(!link?.view||pages.some(x=>x.aiId===link.view),'view_changed',409);
    if(pages.length){
      const states=await Promise.all(pages.map(ask));
      check(states.every(Boolean),'view_unavailable',409,{project,retry:'ai connect --project '+project});
      check(states.every(s=>!s.pending),'unsaved_edits',409,{project,review:'save_or_finish_manual_edit'});
      const current=states[0];
      if(pages.length>1&&(link?.view||!input.id&&!link))check(false,'choose_view',409,{missing:['id']});
      if(pages.length===1){
        view=pages[0].aiId;slot=current.slot;
        check(!link?.slot||link.slot===slot,'material_changed',409);
        // Only a session which inherited the UI selection follows that view.
        // Explicit stable IDs remain usable when the artist selects another row.
        if(writing&&link?.viewLayer&&!input.id)
          check(current.layer===link.viewLayer,'selection_changed',409,{project,retry:'ai connect --project '+project});
        if(!link&&!Object.hasOwn(input,'id')&&current.layer){
          check(current.revision===read(project).revision,'view_outdated',409);
          selection={id:current.layer,slot};
          if(connecting){
            check(input.slot==null||input.slot===slot,'material_changed',409);
            viewLayer=current.layer;
            Object.assign(input,selection);
          }
          else if(writing&&q.project==null&&name==='layer.opacity')input.revision??=current.revision;
        }
      }
    }
  }
  if(connecting){
    check(!token,'already_connected');
    if(input.slot&&!input.id)check(false,'select_layer',422,{missing:['id']});
    if(!settings.allowed())return {...meta,project,revision:read(project).revision,available:false,permissions:'held'};
  }
  signal.throwIfAborted();
  let result;
  try{
    result=await dispatch(project,{name,input},{...settings,selection,view,viewLayer,slot,readOnly,signal,meter});
  }catch(e){
    if(e.message==='unknown_action')e.details={...e.details,help:'ai find KEYWORD'};
    if(e.message==='action_parameters'&&e.details?.name===name){
      const missing=requiredFields(name,input);
      e.details={...e.details,missing,help:'ai describe '+name};
    }
    throw e;
  }
  if(name==='project.status')Object.assign(result,{protocol:7,instance,candidate:meta.candidate,permissions:readOnly?'read':'local project'});
  if(connecting)return {...meta,project,revision:result.revision,slot:result.selected?.slot??slot??result.slot,
    selected:result.selected??null,session:result.session,permissions:readOnly?'read':'local project',available:true};
  for(const item of [result,...(Array.isArray(result.results)?result.results:[])]){
    if(item?.observation)item.observation=await image(project,item.observation,detail);
  }
  if(name==='edit.batch')result.atomic=true;
  if(name==='edit.sequence')result.atomic=false;
  if(name==='export.backup'||name==='job.status')result.project=project;
  return detail?result:compact(result);
}
