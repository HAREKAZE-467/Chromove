// SPDX-License-Identifier: GPL-3.0-only
import {validateContext,stage,toolReply} from './agent-studio.mjs';
import {workbenchTool,validAction} from './public/chromove-workbench-tools.mjs';
import {randomUUID} from 'node:crypto';
import {check} from './task-record.mjs';

// The client never specifies a provider, thread, tool or turn. Each ticket
// binds the displayed text to this in-memory session and conversation.
const fields={receipt:['id','token','result'],read:[],preview:['text','model','effort','context'],send:['ticket','acceptUsage'],reject:['ticket'],interrupt:['id']};
const restricted=/(?:\b(?:sk-|gh[pousr]_|github_pat_|AKIA)[\w-]{12,}|-----BEGIN [^-\n]*PRIVATE KEY-----|(?:api[_ -]?key|password|authorization|access[_ -]?token|密钥|密码)\s*[:=：]|Bearer\s+\S{8,}|(?:[a-z]:[\\/]|\\\\[^\\\s]+\\|\/(?:Users|home|root)\/))/i;
export function checkOutboundText(text){
  check(typeof text==='string'&&text.trim()&&text.length<=2048&&
    !/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(text),'invalid_text');
  check(!restricted.test(text.normalize('NFKC')),'sensitive_text');
}
export function selectModel(models,{model,effort}){
  if(model===undefined&&effort===undefined)return {};
  const found=models.find(x=>x.model===model);
  check(found&&(!effort||found.levels.includes(effort)),'invalid_model');
  return {model,...(effort?{effort}:{})};
}
function validReport(r){
  const int=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e8;
  const vector=a=>Array.isArray(a)&&a.length<=128&&a.every(int);
  return !!r&&typeof r==='object'&&Object.keys(r).length===11&&int(r.writesLeft)&&r.writesLeft<=64&&int(r.revision)&&int(r.objectCount)&&
    int(r.slotCount)&&int(r.assets)&&int(r.activeSlot)&&typeof r.starter==='boolean'&&typeof r.editable==='boolean'&&
    ['modeling','drawing','material','other'].includes(r.area)&&vector(r.layers)&&Array.isArray(r.objects)&&
    r.objects.length<=128&&r.objects.every(o=>Array.isArray(o)&&o.length===2&&int(o[0])&&vector(o[1]))&&
    JSON.stringify(r).length<=12000;
}
export function createDialog(pipe,model,{now=Date.now,deadline=300000,provider='codex',usage,models=[]}={}){
  let draft=null,running=null,closed=false,blocked=false;
  const rounds=[],finished=new Set();
  const session=randomUUID();
  const state=()=>({...(running?.pending?{work:structuredClone(running.pending.work)}:{}),session,provider,model,rounds:structuredClone(rounds),draft:draft&&{...draft},blocked});
  function dispose(){
    closed=true;
    if(running)finish('unknown');
    clearTimeout(running?.timer);
    draft=running=null;
    rounds.length=0;
  }
  function releaseWork(){
    if(!running?.pending)return;
    running.pending.resolve(toolReply(false,'Turn closed. Do not retry. Check project state.'));
    running.pending=null;
  }
  function finish(status){
    releaseWork();
    const {row,turnId,timer}=running;
    for(const pending of running.earlyTools.splice(0))pending.resolve(toolReply(false,'Inactive turn.'));
    clearTimeout(timer);
    if(turnId)finished.add(turnId);
    row.elapsedMs=Math.max(0,now()-row.startedAt);
    row.status=status;
    usage?.finish(running.charge,status,row.tokens);
    running=null;
  }
  function abort(){
    if(!running)return;
    blocked=true;
    finish('unknown');
    pipe.close();
  }
  function tool(request){
    const run=running;
    if(!run||closed||!request||run.row.status==='stopping'||
      typeof request.callId!=='string'||!request.callId||request.callId.length>200)
      return toolReply(false,'Inactive turn.');
    // The RPC response and the first tool call can arrive in one stdio
    // chunk, before await turn() resumes. Defer validation until we have
    // the real turn id; never trust an id supplied by the callback itself.
    if(!run.turnId){
      if(run.earlyTools.length>=16)return toolReply(false,'Too many early calls.');
      return new Promise(resolve=>run.earlyTools.push({request,resolve}));
    }
    if(request.turnId!==run.turnId)return toolReply(false,'Inactive turn.');
    if(run.calls.has(request.callId))return run.calls.get(request.callId);
    let reply;
    if(run.calls.size>=16)return toolReply(false,'Tool limit reached. Stop here.');
    if(run.halted)return toolReply(false,'Workbench halted. Do not retry.');
    if(workbenchTool(request.tool)){
      if(!run.row.context?.workbench||request.namespace!=null||run.staged||run.pending||
         !validAction(request.tool,request.arguments))return toolReply(false,'Invalid action or unavailable. Use one reviewed workbench command at a time.');
      if(request.tool!=='chromove_scene'&&!run.inspected)return toolReply(false,'Call chromove_scene first.');
      const work={id:run.row.id,token:randomUUID(),name:request.tool,args:structuredClone(request.arguments)};
      run.row.stage='workbench';
      reply=new Promise(resolve=>{run.pending={work,resolve};});
    }else if(run.pending)return toolReply(false,'Wait for the workbench receipt first.');
    else reply=stage(run,request,checkOutboundText);
    run.calls.set(request.callId,reply);
    return reply;
  }
  function event(method,data){
    const run=running;
    if(!run||closed||!data)return;
    const id=data.turnId??data.turn?.id;
    if(!id||finished.has(id))return;
    if(!run.turnId){
      // Some providers emit notifications before acknowledging turn/start.
      if(!['item/agentMessage/delta','item/completed','thread/tokenUsage/updated','turn/completed'].includes(method))return;
      if(run.queue.length>=256||(run.queued+=JSON.stringify(data).length)>131072)return abort();
      run.queue.push([method,data]);return;
    }
    if(id!==run.turnId)return;
    const row=run.row;
    if(method==='turn/completed'){
      const status=data.turn?.status;
      if(row.status==='stopping'||status==='interrupted'){
        if(status!=='interrupted')blocked=true;
        finish(status==='interrupted'?'interrupted':'unknown');
      }else if(status==='completed'&&(row.reply.trim()||run.staged||row.actions?.length)){
        if(run.staged)row.proposal=run.staged;
        finish('completed');
      }else{
        blocked=true;
        finish('failed');
      }
      return;
    }
    if(method==='item/started'&&row.status!=='stopping'&&data.item?.type==='dynamicToolCall')row.stage='working';
    if(method==='thread/tokenUsage/updated'){
      const usage=data.tokenUsage?.last;
      if(usage&&['inputTokens','outputTokens'].every(k=>Number.isSafeInteger(usage[k])&&usage[k]>=0))
        row.tokens={input:usage.inputTokens,output:usage.outputTokens};
      return;
    }
    if(row.status==='stopping')return;
    const full=method==='item/completed'&&data.item?.type==='agentMessage';
    if(!full&&method!=='item/agentMessage/delta')return;
    const text=full?data.item.text:data.delta;
    const item=full?data.item.id:data.itemId;
    if(typeof text!=='string'||typeof item!=='string')return;
    if(run.items.size>=32&&!run.items.has(item))return abort();
    run.items.set(item,full?text:(run.items.get(item)??'')+text);
    const value=[...run.items.values()].join('\n\n');
    if(value.length>16384)return abort();
    row.reply=value;
    row.status='responding';
  }
  async function stop(run){
    if(!run.turnId||running!==run||run.interruptSent)return;
    run.interruptSent=true;
    try{await pipe.interrupt(run.turnId);}
    catch{if(running===run)abort();}
  }
  async function begin(run){
    try{
      const id=await pipe.turn(run.row.text,run.row.selection);
      if(running!==run)return;
      if(!id||finished.has(id))return abort();
      run.turnId=id;
      for(const pending of run.earlyTools.splice(0))pending.resolve(tool(pending.request));
      for(const args of run.queue.splice(0))event(...args);
      if(run.row.status==='stopping')void stop(run);
    }catch{if(running===run)abort();}
  }
  function handle(q){
    check(!closed&&q?.session===session,'session_changed',409);
    check(Object.hasOwn(fields,q.action)&&Object.keys(q).every(k=>
      ['action','owner','session',...fields[q.action]].includes(k)),'invalid_request');
    if(draft&&draft.expires<=now())draft=null;
    if(q.action==='read')return state();
    if(q.action==='receipt'){
      const live=running?.pending;
      check(live&&live.work.token===q.token&&running.row.id===q.id,'turn_changed',409);
      const result=q.result;
      // Do not relay renderer strings, identifiers, object names or server errors.
      const failure=['cancelled','stale','busy','limit','invalid','uncertain'].includes(result);
      check(failure||validReport(result),'invalid_request');
      running.pending=null;
      const name=live.work.name;
      running.row.stage='working';
      if(failure)running.halted=true;
      else{
        running.inspected=true;
        (running.row.actions??=[]).push({name,revision:result.revision});
      }
      live.resolve(toolReply(!failure,failure?'Stopped: '+result+'. Do not retry.':JSON.stringify(result)));
      return state();
    }
    if(q.action==='interrupt'){
      check(running&&q.id===running.row.id,'turn_changed',409);
      if(running.row.status!=='stopping'){
        releaseWork();running.row.status='stopping';
        clearTimeout(running.timer);
        running.timer=setTimeout(abort,12000);
        running.timer.unref();
        void stop(running);
      }
      return state();
    }
    check(!running&&!blocked,'dialog_busy',409);
    if(q.action==='preview'){
      check(!draft,'pending_review',409);
      check(rounds.length<64,'turn_limit');
      checkOutboundText(q.text);
      const context=q.context&&validateContext(q.context);
      check(q.context===undefined||provider==='codex'&&context,'invalid_request');
      const budget=usage?.quote(provider,'chat');
      draft={...(context?{context}:{}),selection:selectModel(models,q),text:q.text,ticket:randomUUID(),expires:now()+60000,budget};
    }else{
      check(draft&&q.ticket===draft.ticket,'review_expired',409);
      if(q.action==='send'){
        check(q.acceptUsage===true,'usage_required');
        const row={...(draft.context?{context:draft.context}:{}),selection:draft.selection,id:randomUUID(),text:draft.text,reply:'',startedAt:now(),status:'sending',tokens:null};
        const {budget}=draft;
        draft=null;
        const charge=usage?.start({provider,kind:'chat',chars:row.text.length,budget});
        rounds.push(row);
        running={row,charge,earlyTools:[],calls:new Map(),timer:setTimeout(abort,deadline),queue:[],queued:0,items:new Map()};
        running.timer.unref();
        void begin(running);
      }else draft=null;
    }
    return state();
  }
  return {session,event,handle,dispose,tool,get busy(){return !!running;}};
}
