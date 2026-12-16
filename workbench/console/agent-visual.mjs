// SPDX-License-Identifier: GPL-3.0-only
import {check} from './task-record.mjs';

// Every attachment gets a fresh ephemeral thread. No path returned by an
// agent is opened. Only the matching, completed turn can supply a result.
export async function visualTurn(connect,{file,cwd},spec,signal){
  const vision=spec.kind==='vision',early=[];
  let turn,data,text='',pipe,issue;
  const result=Promise.withResolvers();
  const stop=()=>result.resolve(null);
  function item(value){
    if(value?.type==='imageGeneration'){
      if(value.failure?.type==='usageLimitExceeded')issue='rate_limit';
      if(value.status==='completed'){
        if(typeof value.result==='string'&&value.result.trim()){
          data=value.result.trim().replace(/^data:image\/png;base64,/i,'');
          if(issue==='image_reference_only')issue=undefined;
        }else if(!data&&!issue&&(value.savedPath||value.fileId))issue='image_reference_only';
      }
    }
    if(value?.type==='agentMessage'&&typeof value.text==='string')text=value.text;
  }
  function event(method,p){
    if(!p||!['item/completed','turn/completed'].includes(method))return;
    if(!turn){if(early.length<32)early.push([method,p]);else stop();return;}
    if(method==='turn/completed'){
      if(p.turn?.id!==turn)return;
      if(Array.isArray(p.turn.items))for(const value of p.turn.items)item(value);
      result.resolve(p.turn.status==='completed'?(vision?{text}:{data}):null);
    }else if(p.turnId===turn)item(p.item);
  }
  const cancel=()=>{stop();pipe?.close();};
  try{
    signal.throwIfAborted();
    signal.addEventListener('abort',cancel,{once:true});
    pipe=connect(file,cwd,{visual:true,onEvent:event,onClose:stop});
    check((await pipe.initialize()).login==='chatgpt','auth_required');
    await pipe.start();
    await pipe.verifyIsolation?.();
    signal.throwIfAborted();
    const instruction=vision?'Analyze the supplied PNG. Reply in text only.':
      spec.kind==='edit'?'Edit the supplied PNG. Return one PNG image.':'Generate one PNG image.';
    turn=await pipe.turn(instruction+'\n'+spec.prompt,spec);
    for(const e of early)event(...e);
    const answer=await result.promise;
    signal.throwIfAborted();
    if(issue)check(false,issue);
    if(!vision&&answer&&!answer.data)check(false,'image_missing');
    check(vision?answer?.text?.trim()&&answer.text.length<=32768:typeof answer?.data==='string','bad_reply');
    return answer;
  }catch(e){
    if(signal.aborted)check(false,signal.reason?.name==='TimeoutError'?'timeout':'cancelled');
    if(e.taskCode)throw e;
    if(e.message==='external_tools')check(false,'external_tools');
    check(false,'service_unavailable');
  }finally{signal.removeEventListener('abort',cancel);pipe?.close();}
}
