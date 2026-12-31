// SPDX-License-Identifier: GPL-3.0-only
import {read,currentProjectRevision} from './store.mjs';
import {sizes} from './public/visual-sampling.mjs';
import {brief,batch} from './paint-batch.mjs';
import {visualRound} from './visual-round.mjs';

function requireWork(ok,error,status=422){
  if(!ok)throw Object.assign(Error(error),{status});
}
function roundReceipt(s,q){
  const {roundId,revision,phase,slot,created,skipped,preserved,protectedIds,needsResume,replayed,committedRevision}=s;
  const event=s.history?.find(e=>e.requestId===q.requestId);
  return {roundId,revision,phase,slot,created,skipped,preserved,protectedIds,needsResume,replayed,committedRevision,
    changed:event?.changed,requestId:q.requestId,locked:s.layers.filter(l=>l.locked).map(l=>l.id),
    ...(q.action==='status'?{goal:s.goal,scope:s.scope,layers:s.layers,latest:s.history?.at(-1),receipt:event??null}:{})};
}

// One write at most. Inspection is deliberately outside the commit boundary.
// The caller decides what to do with the evidence, including when capture fails.
export async function work(id,q,{origin,signal,allowed,onCommit,snapshot,meter}){
  const t=performance.now();
  requireWork(q&&typeof q==='object'&&!Array.isArray(q)&&
    Object.keys(q).every(k=>['round','operations','observe','revision','requestId','since','timing'].includes(k)),'work_fields');
  requireWork(!q.round||!q.operations,'work_choose_one');
  const canCommit=()=>!signal.aborted&&allowed();
  requireWork(canCommit(),'work_busy',409);
  const round=q.round,writing=q.operations!==undefined||round&&round.action!=='status';
  let result;
  if(round!=null){
    requireWork(typeof round.action==='string'&&q.revision===undefined,'work_round');
    if(round.action!=='apply'&&round.action!=='begin')requireWork(round.edits===undefined,'work_decide_separately');
    result=roundReceipt(await visualRound(id,round,{canCommit,signal}),round);
  }else if(q.operations!==undefined){
    const doc=snapshot??read(id);
    result=await batch(doc,q,canCommit);
    const {locks,risks}=brief(doc,{since:doc.revision});
    if(locks.length)result.locks=locks;
    if(risks.length)result.risks=risks;
  }else{
    result=brief(read(id),q);
    requireWork(q.revision==null||result.revision===q.revision,'work_revision',409);
  }
  const committed=!!writing&&!result.replayed;
  result.id=id;
  result.write=committed?'committed':result.replayed?'replayed':'none';
  const ready=performance.now();
  if(committed){meter?.phase('writeMs',ready-t);onCommit(result)}
  if(q.observe!==undefined){
    try{
      const rev=result.committedRevision??result.revision;
      requireWork(q.observe&&typeof q.observe==='object'&&!Array.isArray(q.observe),'work_observe');
      requireWork(currentProjectRevision(id)===rev&&
        (q.observe.revision==null||q.observe.revision===rev),'visual_revision_changed',409);
      const {observeProject}=await import('./visual-session.mjs');
      result.observation=await observeProject(id,{compact:true,...q.observe,revision:rev},{origin,signal,allowed:canCommit,meter});
    }catch(e){
      result.observation={error:e.message,revision:currentProjectRevision(id),retry:'observe_only'};
      if(['visual_texture_budget','visual_texture_unsupported','visual_render_failed'].includes(e.message))
        Object.assign(result.observation,{supportedTextureSizes:sizes,requestedTextureSize:q.observe.textureSize??q.observe.size??1024});
    }
  }
  if(q.timing)result.timing={commandMs:Math.round(ready-t),totalMs:Math.round(performance.now()-t)};
  return result;
}
