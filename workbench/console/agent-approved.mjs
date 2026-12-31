// SPDX-License-Identifier: GPL-3.0-only
// Ticket payload stays in the server. A same-origin GUI can consume it once.
// The browser cannot provide substitute arguments or a fabricated result.
import {registeredAction} from './public/cli-assistant.mjs';
import {randomUUID} from 'node:crypto';

const tickets=new Map();
export function offer(live,project,workspace,current){
 const token=live.work.token;
 tickets.set(token,{project,live,workspace,current});
}
export function withdraw(token){tickets.delete(token)}
const identifier=s=>typeof s==='string'&&/^(?:(?:sel|draft|canvas|pixels|layer)-)?(?:[0-9a-f]{32,64}|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i.test(s)?s:undefined;
const cleanLayer=l=>({id:identifier(l.id),visible:l.visible,opacity:l.opacity,locked:l.locked,kind:['paint','fill','group','decal'].includes(l.kind)?l.kind:undefined});
const draft=d=>({selectionId:identifier(d.selectionId),designId:identifier(d.designId),imageDocumentId:identifier(d.imageDocumentId),
 layerId:identifier(d.layerId),width:d.width,height:d.height,version:d.version,faceCount:d.faceCount});
function summary(action,r){
 const result={action,revision:r.revision,...draft(r),documentId:identifier(r.documentId)};
 if(action==='design.targets'){
   result.targets=r.targets.slice(0,128).map(({id,documentId,modes})=>({id:identifier(id),documentId:identifier(documentId),modes}));
   result.bindings=r.saved?.bindings?.slice(0,128).map(({id,documentId,mode})=>({id:identifier(id),documentId:identifier(documentId),mode}));
   result.total=r.targets.length;
 }
 if(action==='design.round'||action==='design.status'){
   result.roundId=identifier(r.roundId);result.phase=r.phase;result.needsResume=r.needsResume;
   result.created=r.created?.map(identifier);result.changed=r.changed?.map(identifier);
   result.skipped=r.skipped?.map(({index})=>index);
   result.protectedIds=r.protectedIds?.map(identifier);result.preserved=r.preserved?.map(identifier);
 }
 if(action.startsWith('studio.')){
   if(r.rgba)result.rgba=r.rgba;
   if(r.clipboard!==undefined)result.clipboard=r.clipboard;
   if(r.selection!==undefined)result.selection=r.selection;
   result.asset=identifier(r.asset?.id??r.asset);
 }
 if(action==='edit.sequence'){
   result.atomic=false;
   result.results=r.results.map((step,index)=>step.error?{index,status:'failed'}:
     {index,status:'completed',revision:step.revision,...draft(step),created:step.createdLayers?.map(l=>identifier(l.id))});
   result.skipped=r.skipped;
 }
 if(r.triangles)Object.assign(result,{channel:r.channel,total:r.total,offset:r.offset,next:r.next,triangles:r.triangles.map(({id,uv})=>({id,uv}))});
 if(r.coverage)Object.assign(result,{count:r.count,truncated:r.truncated,faces:r.coverage.map(({id})=>id)});
 if(r.drafts)Object.assign(result,{drafts:r.drafts.slice(0,64).map(draft),selections:r.selections.slice(0,64).map(draft)});
 if(r.layer)result.layer=cleanLayer(r.layer);
 if(r.layers){
   result.layers=r.layers.slice(0,128).map(cleanLayer);
   if(r.layers.length>128)Object.assign(result,{layerCount:r.layers.length,truncated:true,fullResult:"ai run layer.list"});
 }
 if(r.createdLayers)result.created=r.createdLayers.map(l=>identifier(l.id));
 if(r.refs)result.refs=Object.fromEntries(Object.entries(r.refs).map(([k,v])=>[k,identifier(v)]));
 if(r.assets)result.assets=r.assets.slice(0,64).map(a=>({id:identifier(a.id),width:a.width,height:a.height}));
 if(r.canvases)result.canvases=r.canvases.slice(0,32).map(a=>({id:identifier(a.id),width:a.width,height:a.height,layers:a.layers.slice(0,64).map(cleanLayer)}));
 return JSON.parse(JSON.stringify(result));
}

export async function executeApproved(project,{token,revision},options){
 const entry=tickets.get(token);
 if(!entry||!entry.current()||entry.project!==project||!Number.isSafeInteger(revision))
   throw Object.assign(Error('inactive_approval'),{status:403});
 tickets.delete(token);
 const {live,current,workspace}=entry;
 const {action:name,input}=live.work.args;
 const def=registeredAction(name);
 if(!def)throw Object.assign(Error('not_registered'),{status:403});
 const {dispatch}=await import('./cli-dispatch.mjs');
 const allowed=()=>current()&&options.allowed();
 if(!allowed())throw Object.assign(Error('control_changed'),{status:409});
 const opts={...options,allowed};
 // Keep private pixel selection and clipboard state for one turn. No caller-provided session.
 if(name.startsWith('studio.')&&!workspace.session){
   const {session}=await dispatch(project,{name:'session.open',input:{revision}},opts);
   workspace.session=session;workspace.revision=revision;
   workspace.close=()=>{
     delete workspace.session;delete workspace.close;
     void dispatch(project,{name:'session.close',input:{session}},opts).catch(()=>{});
   };
   if(!allowed()){workspace.close();throw Object.assign(Error('session_closed'),{status:409});}
 }
 const r=await dispatch(project,{name,input:{...input,session:workspace.session,revision,requestId:randomUUID()}},opts);
 workspace.revision=r.revision;
 if(!current())throw Object.assign(Error('session_closed'),{status:409});
 live.confirmed=summary(name,r);
 live.writes=r.revision-revision;
 return {revision:r.revision,write:live.writes>0,writes:live.writes,
   ...(name==='edit.sequence'?{failed:live.confirmed.results.some(x=>x.status==='failed'),skipped:r.skipped}:{})};
}
