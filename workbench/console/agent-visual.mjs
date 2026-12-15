// SPDX-License-Identifier: GPL-3.0-only
import {check} from './task-record.mjs';

// Every attachment gets a fresh ephemeral thread. No path returned by an
// agent is opened. Only the matching, completed turn can supply a result.
export async function visualTurn(connect,{file,cwd},spec,signal){
  const vision=spec.kind==='vision',early=[];
  let turn,data,text='',pipe,issue;
  const result=Promise.withResolvers();
  const stop=()=>result.resolve(null);
  function event(method,p){
    if(!['item/completed','turn/completed'].includes(method))return;
    if(!turn){if(early.length<32)early.push([method,p]);else stop();return;}
    if(method==='turn/completed'){
      if(p.turn?.id===turn)result.resolve(p.turn.status==='completed'?(vision?{text}:{data}):null);
    }else if(p.turnId===turn){
      if(p.item?.type==='imageGeneration'){
        if(p.item.failure?.type==='usageLimitExceeded')issue='rate_limit';
        if(p.item.status==='completed'){
          data=p.item.result;
          if(!data&&(p.item.savedPath||p.item.fileId))issue='image_reference_only';
        }
      }
      if(p.item?.type==='agentMessage')text=String(p.item.text||'');
    }
  }
  const cancel=()=>{stop();pipe?.close();};
  try{
    signal.throwIfAborted();
    signal.addEventListener('abort',cancel,{once:true});
    pipe=connect(file,cwd,{visual:true,onEvent:event,onClose:stop});
    check((await pipe.initialize()).login==='chatgpt','auth_required');
    await pipe.start();
    signal.throwIfAborted();
    const instruction=vision?'Analyze the supplied PNG. Reply in text only.':
      spec.kind==='edit'?'Edit the supplied PNG. Return one PNG image.':'Generate one PNG image.';
    turn=await pipe.turn(instruction+'\n'+spec.prompt,spec);
    for(const e of early)event(...e);
    const answer=await result.promise;
    signal.throwIfAborted();
    if(issue)check(false,issue);
    check(vision?answer?.text?.trim()&&answer.text.length<=32768:typeof answer?.data==='string','bad_reply');
    return answer;
  }catch(e){
    if(signal.aborted)check(false,signal.reason?.name==='TimeoutError'?'timeout':'cancelled');
    if(e.taskCode)throw e;
    check(false,'service_unavailable');
  }finally{signal.removeEventListener('abort',cancel);pipe?.close();}
}
