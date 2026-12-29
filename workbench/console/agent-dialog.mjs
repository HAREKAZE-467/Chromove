// SPDX-License-Identifier: GPL-3.0-only
import {offer,withdraw} from './agent-approved.mjs';
import {validateContext,stage,toolReply} from './agent-studio.mjs';
import {assistantHelp,assistantRequest} from './public/cli-assistant.mjs';
import {workbenchTool,validAction} from './public/chromove-workbench-tools.mjs';
import {createHash,randomUUID,randomInt} from 'node:crypto';
import {check} from './task-record.mjs';

// The client never specifies a provider, thread, tool or turn. Each ticket
// binds the displayed text to this in-memory session and conversation.
const fields={receipt:['id','token','result','evidence'],read:['after'],preview:['project','maxWrites','canvasOnly','text','model','effort','context','attachment'],send:['ticket','acceptUsage','png'],reject:['ticket'],interrupt:['id']};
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
const signature=(name,args)=>createHash('sha256').update(JSON.stringify([name,args])).digest('hex');
function validReport(r){
  const int=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e8;
  const vector=a=>Array.isArray(a)&&a.length<=128&&a.every(int);
  return !!r&&typeof r==='object'&&Object.keys(r).length===11&&Number.isSafeInteger(r.writesLeft)&&r.writesLeft>=0&&int(r.revision)&&int(r.objectCount)&&
    int(r.slotCount)&&int(r.assets)&&int(r.activeSlot)&&typeof r.starter==='boolean'&&typeof r.editable==='boolean'&&
    ['modeling','drawing','material','other'].includes(r.area)&&vector(r.layers)&&Array.isArray(r.objects)&&
    r.objects.length<=128&&r.objects.every(o=>Array.isArray(o)&&o.length===2&&int(o[0])&&vector(o[1]))&&
    JSON.stringify(r).length<=12000;
}
export function createDialog(pipe,model,{now=Date.now,deadline=300000,provider='codex',usage,models=[],onTiming}={}){
  let draft=null,running=null,closed=false,blocked=false;
  const rounds=[],finished=new Set();
  const session=randomUUID();
  const state=after=>{
    // Only merge a known, completed prefix. A stale or foreign cursor gets a full snapshot.
    const offset=rounds.length>=2&&after===rounds.at(-2).id?rounds.length-1:0;
    return {...(running?.pending?{work:structuredClone(running.pending.work)}:{}),session,provider,model,
      ...(offset?{offset}:{}),rounds:structuredClone(rounds.slice(offset)),draft:draft&&{...draft},blocked};
  };
  function dispose(){
    closed=true;
    if(running)finish('unknown');
    clearTimeout(running?.timer);
    draft=running=null;
    rounds.length=0;
  }
  function releaseWork(){
    if(!running?.pending)return;
    withdraw(running.pending.work.token);
    running.pending.resolve(toolReply(false,'Turn closed. Do not retry. Check project state.'));
    running.pending=null;
  }
  function mark(run,phase,ms=now()-run.row.startedAt){
    if(!onTiming)return;
    try{onTiming({id:run.row.id,phase,ms:Math.max(0,Math.round(ms))})}catch{}
  }
  function first(run){
    if(!run.firstResponse){run.firstResponse=true;mark(run,'firstResponse')}
  }
  function finish(status){
    mark(running,'turn');
    releaseWork();
    running.workspace.close?.();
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
    first(run);
    if(run.calls.has(request.callId))return run.calls.get(request.callId);
    let reply;
    if(run.row.context?.workbench)run.timer.refresh();
    if(run.halted)return toolReply(false,'Workbench halted. Do not retry.');
    let registered=false;
    const checked=request.tool==='chromove_checked_call';
    if(run.visual?.steering)return toolReply(false,'Wait for the view delivery receipt.');
    if(checked||['chromove_call','chromove_discover'].includes(request.tool)){
      const args=request.arguments;
      if(!run.row.context?.workbench||request.namespace!=null||run.staged||run.pending||
         !args||typeof args!=='object'||Array.isArray(args))return toolReply(false,'Unavailable or pending approval.');
      if(request.tool==='chromove_discover'){
        if(Object.keys(args).length!==1||typeof args.query!=='string'||!args.query.trim()||args.query.length>100)
          return toolReply(false,'Expected a keyword, action ID or *.');
        reply=toolReply(true,JSON.stringify(assistantHelp(args.query,run.scope)));
        run.calls.set(request.callId,reply);
        return reply;
      }
      if(checked&&(!Object.hasOwn(args,'code')||!Number.isInteger(args.code)||args.code<10000||args.code>99999))return toolReply(false,'Expected five digits.');
      if(Object.keys(args).length!==(checked?3:2)||!Object.hasOwn(args,'action')||!Object.hasOwn(args,'input'))
        return toolReply(false,'Expected action and input only.');
      const resolved=assistantRequest(args,run.scope);
      if(resolved.error)return toolReply(false,resolved.error);
      if(checked&&resolved.tool==='chromove_view_check')return toolReply(false,'Expected an action after verification.');
      registered=resolved.tool==='chromove_registered';
      if(registered&&!run.project)return toolReply(false,'Reopen an authorized workbench conversation.');
      request={...request,...resolved,...(checked?{imageCode:args.code}:{})};
    }
    if(registered||workbenchTool(request.tool)){
      if(!run.row.context?.workbench||request.namespace!=null||run.staged||run.pending||
         (!registered&&!validAction(request.tool,request.arguments)))return toolReply(false,'Invalid action or unavailable. Use one reviewed workbench command at a time.');
      if(!registered&&run.scope){
        const service=assistantHelp(request.tool,run.scope);
        if(service.error)return toolReply(false,service.error);
      }
      if(checked||request.tool==='chromove_view_check'){
        const pending=run.visual;
        if(!pending)return toolReply(false,'No pending visual check.');
        delete run.visual;
        const ok=(checked?request.imageCode:request.arguments.code)===pending.code;
        const review=pending.model?run.row.modelReview:null;
        run.row.visualStatus.readable=ok;
        if(ok)run.row.visualStatus.delivery='confirmed';
        if(review)review.readable=ok;
        if(ok&&review)review.readRevision=pending.revision;
        if(pending.sheet&&review)review.currentSheet=ok;
        if(!checked||!ok){
          reply=toolReply(ok,ok?'View read confirmed. Compare actual visible features before correcting.':'Image not verified. Do not claim visual review. Continue with numerical checks or ask the user.');
          run.calls.set(request.callId,reply);
          return reply;
        }
      }
      // The GUI validates the live target when executing. Never auto-replay an identical rejection.
      if(run.rejected&&run.rejected===signature(request.tool,request.arguments))return toolReply(false,'Rejected unchanged input. Correct it or check the target.');
      delete run.visual;
      const work={...(['chromove_element_sheet','chromove_canvas_view','chromove_view'].includes(request.tool)?{visualCode:randomInt(10000,100000)}:{}),id:run.row.id,token:randomUUID(),name:request.tool,args:structuredClone(request.arguments)};
      run.row.stage='workbench';
      reply=new Promise(resolve=>{run.pending={work,resolve,started:onTiming?now():0};});
      if(registered){
        const live=run.pending;
        offer(live,run.project,run.workspace,()=>running===run&&running.pending===live&&run.row.status!=='stopping'&&!closed);
      }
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
    if(method==='item/agentMessage/delta'||method==='item/completed'&&data.item?.type==='agentMessage')first(run);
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
  async function begin(run,image){
    try{
      const id=await pipe.turn(run.row.text,image?{...run.row.selection,image}:run.row.selection);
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
    if(q.action==='read')return state(q.after);
    if(q.action==='receipt'){
      const live=running?.pending;
      check(live&&live.work.token===q.token&&running.row.id===q.id,'turn_changed',409);
      if(onTiming)mark(running,'toolReceipt',now()-live.started);
      const result=q.result;
      const name=live.work.name;
      const evidence=q.evidence;
      if(name==='chromove_registered'){
        withdraw(q.token);
        if(result==='confirmed'){
          check(live.confirmed&&evidence===undefined,'invalid_request');
          running.pending=null;running.timer.refresh();running.row.stage='working';
          delete running.rejected;
          if(running.scope?.maxWrites!==undefined)running.scope.maxWrites=Math.max(0,running.scope.maxWrites-live.writes);
          if(running.row.modelReview&&running.row.modelReview.sheetRevision!==live.confirmed.revision)running.row.modelReview.currentSheet=false;
          (running.row.actions??=[]).push({name:live.work.args.action,revision:live.confirmed.revision});
          live.resolve(toolReply(true,JSON.stringify(live.confirmed)));return state();
        }
        check(typeof result==='string'&&(!live.confirmed||result==='uncertain'||result==='cancelled'),'invalid_request');
      }
      if(['chromove_surface_query','chromove_surface_plan','chromove_surface_stage'].includes(name)&&typeof result==='object'&&result!==null){
        const goodInt=x=>Number.isSafeInteger(x)&&x>=0&&x<=0xffffffff;
        const a=live.work.args;
        const operation=name==='chromove_surface_plan'?'plan':name==='chromove_surface_stage'?'stage':a.operation;
        const fields=operation==='discover'?['operation','revision','drafts','selections','viewCount','visibleNodes']:
          operation==='plan'?['operation','revision','placements']:
          operation==='stage'?['operation','revision','status','candidateId','impacted','hasImage']:
          ['operation','revision','face','matchCount'];
        check(result.operation===operation&&Object.keys(result).length===fields.length&&
          fields.every(k=>Object.hasOwn(result,k))&&goodInt(result.revision)&&evidence===undefined,'invalid_request');
        if(operation==='discover')check([result.drafts,result.selections,result.viewCount].every(goodInt)&&
          (result.visibleNodes===null||goodInt(result.visibleNodes)),'invalid_request');
        else if(operation==='plan')check(Array.isArray(result.placements)&&result.placements.length===a.elements.length&&
          result.placements.every(r=>r===null||Array.isArray(r)&&r.length===4&&r.every(x=>typeof x==='number'&&x>=0&&x<=1)),'invalid_request');
        else if(operation==='stage')check(['ready','blocked','conflict'].includes(result.status)&&
          typeof result.candidateId==='string'&&/^layer-[a-f0-9]{40}$/.test(result.candidateId)&&
          goodInt(result.impacted)&&result.impacted<=256&&typeof result.hasImage==='boolean','invalid_request');
        else check(goodInt(result.matchCount)&&result.matchCount<=12&&(result.face===null||
          Array.isArray(result.face)&&result.face.length===3&&result.face.every(goodInt)),'invalid_request');
        running.pending=null;running.timer.refresh();running.row.stage='working';
        (running.row.actions??=[]).push({name,revision:result.revision});
        live.resolve(toolReply(true,JSON.stringify(result)));return state();
      }

      const image=['chromove_element_sheet','chromove_canvas_view','chromove_view'].includes(name)&&typeof evidence==='string';
      const page=['chromove_elements','chromove_element_info','chromove_element_preview','chromove_index','chromove_geometry','chromove_gap'].includes(name)&&Array.isArray(evidence);
      // Do not relay renderer strings, identifiers, object names or server errors.
      const recoverable=['revise','resync','wait'].includes(result);
      const failure=recoverable||['cancelled','stale','busy','limit','invalid','uncertain'].includes(result);
      check(failure||validReport(result),'invalid_request');
      if(evidence!==undefined){
        check(!failure&&(image||page),'invalid_request');
        if(image){
          check(evidence.length<600000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(evidence)&&
            Buffer.from(evidence.slice(23),'base64').subarray(-2).toString('hex')==='ffd9','invalid_request');
        }else{
          if(name==='chromove_gap'){
            const {pairs}=live.work.args;
            check(evidence.length===pairs.length&&evidence.every((r,i)=>Array.isArray(r)&&r.length===6&&
              r[0]===pairs[i][0]&&r[1]===pairs[i][1]&&r[2]>=0),'invalid_request');
          }
          const num=x=>Number.isFinite(x)&&Math.abs(x)<=1e10;
          check(evidence.length<=26&&evidence.every(a=>num(a)||Array.isArray(a)&&a.length<=36&&a.every(num))&&
            JSON.stringify(evidence).length<=12000,'invalid_request');
        }
      }
      check(failure||!['chromove_elements','chromove_element_info','chromove_element_preview','chromove_index','chromove_geometry','chromove_gap','chromove_view','chromove_element_sheet','chromove_canvas_view'].includes(name)||image||page,'invalid_request');
      running.pending=null;
      if(running.row.context?.workbench)running.timer.refresh();
      running.row.stage='working';
      if(recoverable){
        running.rejected=result==='revise'?signature(name,live.work.args):null;
        running.row.recoveries=(running.row.recoveries??0)+1;
        if(running.row.modelReview)running.row.modelReview.currentSheet=false;
      }else if(failure)running.halted=true;
      else{
        delete running.rejected;
        const row=running.row,revision=result.revision;
        if(running.scope?.maxWrites!==undefined)running.scope.maxWrites=Math.min(running.scope.maxWrites,result.writesLeft);
        if(running.workspace.revision!==revision)running.workspace.close?.();
        (row.actions??=[]).push({name,revision});
        // Only track reference assembly and explicit advanced modeling calls.
        // A view belongs to exactly one revision. It is never a quality score.
        const sheet=image&&live.work.args.camera==='turnaround';
        if(image&&name==='chromove_view'||name==='chromove_loft'||name==='chromove_build'&&row.picture)row.modelReview??={};
        if(image)row.visualStatus={revision,generated:true,delivery:'unconfirmed',readable:null,judgment:'unverified'};
        if(image)running.visual={steering:!!pipe.reviewView,code:live.work.visualCode,revision,sheet,model:name==='chromove_view'};
        if(row.modelReview){
          if(image&&name==='chromove_view'){
            row.modelReview.readable=null;
            row.modelReview.sentRevision=revision;
          }
          if(sheet){row.modelReview.sheetRevision=revision;row.modelReview.currentSheet=false;}
          if(name==='chromove_gap')row.modelReview.gapRevision=revision;
          if(['chromove_brush','chromove_decal','chromove_paint'].includes(name))row.modelReview.lastPaintRevision=revision;
          if(row.modelReview.sheetRevision!==revision)row.modelReview.currentSheet=false;
        }
      }
      const report=running.row.modelReview?{...result,modelReview:running.row.modelReview}:result;
      const reason={resync:'Display shading changed. Recompute the action on the new revision.',
        wait:'Editor busy. Wait for it to settle.',revise:'Action rejected. Correct parameters or use a different approach. Do not repeat the same invalid arguments.'};
      const reply=toolReply(!failure,recoverable?'No write. '+reason[result]:
        failure?'Stopped: '+result+'. Do not retry.':JSON.stringify(page?{...report,page:evidence}:report));
      if(image&&pipe.reviewView){
        const run=running;
        // Single delivery. Do not resend a view or start a second turn if
        // the provider rejects steering or the response is lost.
        live.resolve(pipe.reviewView(run.turnId,evidence).then(()=>{
          if(run!==running||run.row.status==='stopping')return toolReply(false,'Stopped.');
          if(run.visual?.code===live.work.visualCode){run.visual.steering=false;run.row.visualStatus.delivery='confirmed';}
          reply.contentItems.push({type:'inputText',text:'View supplied as an image in this turn. Verify via chromove_view_check (0 if unreadable) or chromove_checked_call.'});
          return reply;
        },()=>{
          if(run.row.modelReview)run.row.modelReview.readable=false;
          run.row.visualStatus.readable=false;
          delete run.visual;
          return toolReply(false,'View delivery unconfirmed. Do not resend it. Use numerical checks and disclose that visual inspection is unavailable.');
        }));
      }else{
        if(image)reply.contentItems.push({type:'inputImage',imageUrl:evidence},
          {type:'inputText',text:'Read the five digits in the top strip via chromove_checked_call or chromove_view_check (0 if unavailable).'});
        live.resolve(reply);
      }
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
      if(q.project!==undefined)check(context?.workbench&&typeof q.project==='string'&&/^[\w-]{1,100}$/.test(q.project),'invalid_request');
      if(q.maxWrites!==undefined)check(q.project&&Number.isSafeInteger(q.maxWrites)&&q.maxWrites>=0,'invalid_request');
      if(q.canvasOnly!==undefined)check(q.project&&typeof q.canvasOnly==='boolean','invalid_request');
      const a=q.attachment;
      if(a!==undefined){
        check(context?.reference&&provider==='codex'&&a&&Object.keys(a).length===3&&
          typeof a.digest==='string'&&/^[a-f0-9]{64}$/.test(a.digest)&&[a.width,a.height].every(v=>Number.isSafeInteger(v)&&v>=1&&v<=4096),'invalid_request');
        check(models.some(m=>m.model===(q.model??model)&&m.vision),'capability_unavailable');
      }
      const budget=usage?.quote(provider,'chat');
      draft={...(q.project?{project:q.project,scope:{maxWrites:q.maxWrites,canvasOnly:q.canvasOnly}}:{}),...a&&{attachment:{...a}},...(context?{context}:{}),selection:selectModel(models,q),text:q.text,ticket:randomUUID(),expires:now()+60000,budget};
    }else{
      check(draft&&q.ticket===draft.ticket,'review_expired',409);
      if(q.action==='send'){
        check(q.acceptUsage===true,'usage_required');
        const a=draft.attachment;
        let image;
        if(a){
          check(typeof q.png==='string'&&q.png.length<=32*1024*1024,'invalid_request');
          const b=Buffer.from(q.png,'base64');
          check(b.length>32&&b.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&
            b.readUInt32BE(16)===a.width&&b.readUInt32BE(20)===a.height&&
            createHash('sha256').update(b).digest('hex')===a.digest,'invalid_request');
          image={b};
        }else check(q.png===undefined,'invalid_request');
        const row={...a&&{picture:[a.width,a.height]},...(draft.context?{context:draft.context}:{}),selection:draft.selection,id:randomUUID(),text:draft.text,reply:'',startedAt:now(),status:'sending',tokens:null};
        const {budget,project,scope}=draft;
        draft=null;
        const charge=usage?.start({provider,kind:'chat',chars:row.text.length,budget});
        rounds.push(row);
        running={row,charge,project,scope,workspace:{},earlyTools:[],calls:new Map(),timer:setTimeout(abort,row.context?.workbench&&deadline===300000?900000:deadline),queue:[],queued:0,items:new Map()};
        running.timer.unref();
        void begin(running,image);
      }else draft=null;
    }
    return state();
  }
  return {session,event,handle,dispose,tool,get busy(){return !!running;}};
}
