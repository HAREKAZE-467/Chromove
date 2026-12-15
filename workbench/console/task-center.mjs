// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {check,loadLocal,saveLocal} from './task-record.mjs';
import {snapshot,asset,permissions,validId,validatePlan,node,finished,invalidate} from './task-plan.mjs';
import {checkOutboundText} from './agent-dialog.mjs';
import {routeSkill} from './skill-registry.mjs';

const modes=['manual','collaborative','autonomous'];
const terminal=t=>['done','stopped'].includes(t.state);
const hash=value=>createHash('sha256').update(value).digest('hex');
const find=(t,id)=>t.nodes.find(n=>n.spec.id===id);
const next=t=>t.nodes.find(n=>!finished(n));
const writing=s=>['transform','capture'].includes(s.type);
const plan=t=>t.nodes.map(n=>n.spec);
const codeOf=e=>e.taskCode??e.decalCode??(e.status===409?'conflict':'operation_failed');

export function createTaskCenter({folder,read,decal,library,catalog,notify=()=>{},schedule=setImmediate}){
  const session=randomUUID();
  function file(project){
    check(typeof project==='string'&&/^[-\w]{1,100}$/.test(project),'invalid_project');
    return path.join(folder,'tasks',hash(project)+'.json');
  }
  function persist(t,event,info={}){
    t.version++;
    t.session=session;
    const entry={version:t.version,at:Date.now(),event,state:t.state,revision:t.revision,...info};
    t.events.push(entry);
    if(t.events.length>96)t.events.shift();
    saveLocal(file(t.project),t);
    const node=t.nodes.find(n=>n.spec.id===entry.step);
    notify({project:t.project,task:t.id,proposed:!!t.proposal,slot:t.context.slot,
      layerId:node?.spec.moves?.[0]?.id??t.context.layers[0],...entry});
  }
  function load(project){
    const t=loadLocal(file(project));
    if(!t)return null;
    check(t.project===project&&t.schema===1,'invalid_local_record');
    if(t.session!==session&&!terminal(t)){
      // An interrupted commit could have reached the document or library.
      // Never automatically repeat it. Require a decision based on live state.
      t.state=t.intent?'uncertain':'paused';
      t.approval=null;
      t.once=false;
      persist(t,'reopened');
    }
    return t;
  }
  function document(project){
    const doc=read(project);
    check(doc?.id===project&&doc.paint,'missing_project',404);
    return doc;
  }
  function verify(t){
    const doc=document(t.project);
    check(doc.revision===t.revision,'conflict',409);
    snapshot(doc,t.context);
    return doc;
  }
  function arm(t){
    if(t.state!=='running')return;
    const {project,id,version}=t;
    const dispatch=t.policy.pace?fn=>setTimeout(fn,t.policy.pace):schedule;
    dispatch(()=>{
      try{
        const live=load(project);
        if(live?.id===id&&live.version===version&&live.state==='running')tick(live);
      }catch{
        // A storage error must also stop the queue and keep the last durable intent.
        notify({project,task:id,event:'storage_error'});
      }
    });
  }
  function done(t,n,output){
    n.output={...output,revision:t.revision};
    n.state='done';
    t.state=!next(t)?'done':t.once?'paused':'running';
    t.once=false;
    t.approval=null;
    delete t.intent;
    delete t.error;
    persist(t,'completed',{step:n.spec.id,kind:n.spec.type,
      changes:n.receipt?.changes?.slice(0,8),selection:n.output.selection,
      layers:n.output.layers?.slice(0,4),added:n.receipt?.added});
    arm(t);
  }
  function prepare(t,n,doc){
    const s=n.spec,inputs=(s.needs??[]).map(id=>find(t,id));
    const from=()=>asset(doc,s.useAsset?find(t,s.useAsset).output?.asset:s.asset);
    switch(s.type){
      case 'source':return {asset:from(),role:s.role};
      case 'combine':return {sources:inputs.filter(v=>v.state==='done').map(v=>({
        id:v.spec.id,asset:v.output.asset,role:v.output.role,attempt:v.attempts
      }))};
      case 'inspect':{
        if(t.context.selection&&!t.context.layers.length)return {selection:t.context.selection};
        const {layers}=decal(t.project,{action:'list',slot:t.context.slot});
        return {layers:layers.filter(l=>t.context.layers.includes(l.id)).map(({id,blocked,image,space,x,y,scale,center,size})=>
          ({id,blocked,image,space,x,y,scale,center,size}))};
      }
      case 'handoff':{
        // Registration is a capability description only. An explicit adoption
        // of a project asset completes this step, never a provider's message.
        const choice=routeSkill(catalog(),{...s,pin:n.pin??s.pin});
        if(choice.selected)n.pin=choice.selected;
        n.route={selected:choice.selected??n.route?.selected??null,skipped:choice.skipped.slice(0,16),
          issues:choice.issues.slice(0,16).map(({key,code})=>({key,code}))};
        check(choice.selected,'capability_unavailable');
        return null;
      }
      case 'capture':return {asset:from()};
      case 'transform':{
        const moves=s.moves.map(m=>s.useAsset?{...m,image:from()}:m);
        const request={action:'transform',slot:t.context.slot,revision:t.revision,requestId:randomUUID(),moves};
        decal(t.project,{...request,dryRun:true});
        return request;
      }
    }
    check(false,'invalid_step');
  }
  function tick(t){
    const n=next(t),s=n.spec;
    let output;
    try{
      const doc=verify(t);
      validatePlan(doc,t.context,plan(t));
      n.attempts++;
      output=prepare(t,n,doc);
      if(writing(s))check(t.writes<t.policy.maxWrites,'write_limit',403);
      const approval=s.stop||writing(s)&&(t.mode!=='autonomous'||
        (s.type==='capture'?!t.policy.allowCapture:output.moves.some(m=>m.image)&&!t.policy.allowReplace));
      if(s.type==='handoff'||approval&&t.approval!==s.id){
        n.state='prepared';
        t.state=s.type==='handoff'?'awaiting_asset':'awaiting_approval';
        persist(t,'prepared',{step:s.id});
        return;
      }
      if(writing(s)){
        t.intent={id:s.id,requestId:output.requestId??randomUUID(),revision:t.revision};
        persist(t,'committing',{step:s.id});
        if(s.type==='transform'){
          const receipt=decal(t.project,output);
          t.revision=receipt.revision;
          n.receipt={requestId:receipt.requestId,revision:receipt.revision,changes:receipt.changes};
          output={layerIds:receipt.layerIds};
        }else{
          const saved=library.saveImages({projectId:t.project,projectRevision:t.revision,
            revision:library.read().revision,patches:{[output.asset]:{favorite:false}}});
          n.receipt={libraryRevision:saved.state.revision,ids:saved.ids,added:saved.added};
        }
        t.writes++;
      }
    }catch(e){
      t.error=codeOf(e);
      t.approval=null;
      t.once=false;
      n.state='failed';
      // Only known precondition rejections can be retried without reconciliation.
      if(e.decalCode||e.taskCode||e.status===409)delete t.intent;
      t.state=t.intent?'uncertain':t.error==='conflict'?'paused':'failed';
      persist(t,'blocked',{step:s.id,code:t.error});
      return;
    }
    done(t,n,output);
  }

  // A proposal may prepare a local task but cannot resume, authorize or export it.
  function proposal(project,q){
    const prior=load(project);
    const lookup=q?.action==='progress';
    check((lookup||q?.action==='propose')&&validId(q.requestId)&&
      Object.keys(q).every(k=>(lookup?['action','requestId']:['action','requestId','revision','moves','slot']).includes(k)),'invalid_request');
    const summarize=t=>({project,slot:t.context.slot,requestId:t.proposal.id,task:t.id,version:t.version,
      mode:t.mode,state:t.state,revision:t.revision,initialRevision:t.initialRevision,
      writes:t.writes,error:t.error??null,steps:t.nodes.map(({spec,state,receipt})=>({
        type:spec.type,state,layerId:spec.moves?.[0].id,revision:receipt?.revision
      }))});
    if(lookup){
      check(prior?.proposal?.id===q.requestId,'proposal_missing',404);
      return summarize(prior);
    }
    const stamp=hash(JSON.stringify(q));
    if(prior?.proposal?.id===q.requestId){
      check(prior.proposal.stamp===stamp,'request_conflict',409);
      return {...summarize(prior),replayed:true};
    }
    check(!prior||terminal(prior),'task_exists',409);
    const {moves,revision,slot=document(project).source.material}=q;
    check(Array.isArray(moves)&&moves.length>0&&moves.length<=16&&moves.every(m=>validId(m?.id)),'invalid_plan');
    check(document(project).revision===revision,'conflict',409);
    decal(project,{action:'transform',slot,revision,requestId:randomUUID(),moves,dryRun:true});
    const steps=[{id:'before',type:'inspect'}];
    for(const move of moves)steps.push({id:'change-'+steps.length,type:'transform',moves:[move],needs:[steps.at(-1).id]});
    steps.push({id:'after',type:'inspect',needs:[steps.at(-1).id]});
    const task=command(project,{action:'create',requestId:randomUUID(),task:prior?.id,version:prior?.version,
      revision,mode:'collaborative',steps,context:{slot,view:'both',layers:moves.map(m=>m.id)},
      policy:{maxWrites:moves.length,pace:650}}, {id:q.requestId,stamp});
    return summarize(task);
  }
  function command(project,q,origin){
    const t=load(project);
    if(q?.action==='status')return t;
    check(validId(q?.requestId),'request_id_required');
    const stamp=hash(JSON.stringify(q));
    if(t?.last?.id===q.requestId){
      check(stamp===t.last.stamp,'request_conflict',409);
      return t;
    }
    const last={id:q.requestId,stamp};
    if(q.action==='create'){
      check(!t||terminal(t)&&q.task===t.id&&q.version===t.version,'task_exists',409);
      const doc=document(project);
      check(doc.revision===q.revision,'conflict',409);
      const context=snapshot(doc,q.context);
      const mode=q.mode??'manual';
      check(modes.includes(mode),'invalid_mode');
      validatePlan(doc,context,q.steps);
      const task={schema:1,project,...(origin?{proposal:origin}:{}),id:randomUUID(),version:0,state:'paused',mode,
        context,initialRevision:doc.revision,revision:doc.revision,policy:permissions(q.policy),
        nodes:q.steps.map(node),events:[],notes:[],writes:0,last};
      persist(task,'created');
      return task;
    }
    // Stop controls can arrive one or more events behind a fast queue.
    // They may halt only the identified task, never authorize further work.
    const halt=['pause','takeover','stop'].includes(q.action)&&Number.isSafeInteger(q.version)&&q.version>0&&q.version<=t?.version;
    check(t&&t.id===q.task&&(halt||t.version===q.version),'stale_task',409);
    check(t.state!=='stopped','stopped',409);
    const current=next(t);
    const target=find(t,q.step);
    const running=t.state==='running';
    const info={};
    t.last=last;
    if(t.intent)check(['resolve','stop'].includes(q.action),'review_required',409);
    if(running)check(['pause','takeover','stop','mode','note'].includes(q.action),'busy',409);
    if(['approve','adopt','undo'].includes(q.action)){
      check(q.revision===t.revision,'review_revision',409);
    }
    switch(q.action){
      case 'pause':
      case 'takeover':
      case 'mode':
        if(q.action==='mode'){
          check(modes.includes(q.mode),'invalid_mode');
          t.mode=q.mode;
        }
        if(q.action==='takeover')t.mode='manual';
        t.state=current?'paused':'done';
        t.approval=null;
        t.once=false;
        break;
      case 'stop':
        for(const n of t.nodes)if(!finished(n))n.state='cancelled';
        t.state='stopped';
        t.approval=null;
        break;
      case 'note':
        check(typeof q.text==='string'&&q.text.trim()&&q.text.length<=1024&&t.notes.length<48,'invalid_note');
        checkOutboundText(q.text);
        t.once=false;
        t.notes.push({text:q.text,step:current?.spec.id??null,version:t.version});
        // Local commands do not interpret natural language. Review before resuming.
        if(current)t.state='paused';
        t.approval=null;
        info.effect='review';
        break;
      case 'resolve':
        check(t.intent&&current?.spec.id===t.intent.id&&q.reviewed===true,'review_required');
        check(document(project).revision===q.revision,'conflict',409);
        current.state='skipped';
        t.writes++;
        info.step=current.spec.id;
        info.reviewedRevision=q.revision;
        delete t.intent;
        t.state=next(t)?'paused':'done';
        break;
      case 'resume':
      case 'once':
        check(current,'no_pending_step');
        check(t.mode!=='manual'||q.action==='once','manual_mode',403);
        check(q.revision===document(project).revision,'conflict',409);
        if(t.revision!==q.revision){
          check(q.rebase===true,'review_revision',409);
          info.previousRevision=t.revision;
          t.revision=q.revision;
          for(const n of t.nodes)if(n.spec.type==='inspect'&&n.output)n.output.historical=true;
        }
        verify(t);
        t.once=q.action==='once';
        t.state='running';
        t.approval=null;
        delete t.error;
        break;
      case 'approve':
        check(t.state==='awaiting_approval'&&target===current&&current,'not_awaiting',409);
        verify(t);
        t.approval=q.step;
        t.state='running';
        break;
      case 'adopt':
        check(t.state==='awaiting_asset'&&target===current&&current,'not_awaiting',409);
        check(routeSkill(catalog(),{...current.spec,pin:current.pin}).selected,'capability_unavailable');
        asset(verify(t),q.asset);
        done(t,current,{asset:q.asset,origin:'manual'});
        return t;
      case 'extend':{
        check(Array.isArray(q.steps)&&q.steps.length,'invalid_plan');
        validatePlan(verify(t),t.context,[...plan(t),...q.steps]);
        t.nodes.push(...q.steps.map(node));
        t.state='paused';
        break;
      }
      case 'retry':
      case 'replace':
      case 'skip':
        check(target,'missing_step');
        info.step=q.step;
        info.affected=invalidate(t.nodes,q.step);
        if(q.action==='replace'){
          check(q.spec?.id===q.step,'wrong_step');
          target.spec=q.spec;
          delete target.pin;
          validatePlan(verify(t),t.context,plan(t));
        }
        if(q.action==='skip')target.state='skipped';
        t.state=next(t)?'paused':'done';
        t.once=false;
        t.approval=null;
        delete t.error;
        break;
      case 'undo':{
        check(target?.spec.type==='transform'&&target.receipt?.revision===t.revision,'unsafe_undo',409);
        verify(t);
        const {requestId}=target.receipt;
        const draft=structuredClone(t.nodes);
        delete draft.find(n=>n.spec.id===q.step).receipt;
        info.affected=invalidate(draft,q.step);
        const receipt=decal(project,{action:'undo',requestId,revision:t.revision});
        t.nodes=draft;
        t.revision=receipt.revision;
        t.state='paused';
        info.step=q.step;
        break;
      }
      default:check(false,'unknown_action');
    }
    persist(t,q.action,info);
    arm(t);
    return t;
  }
  function reserved(project){
    const t=load(project);
    return !!t&&!terminal(t)&&(t.mode!=='manual'||t.once||t.state==='running'||!!t.intent);
  }
  return {command,reserved,proposal};
}
