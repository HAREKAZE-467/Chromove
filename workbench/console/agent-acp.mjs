// SPDX-License-Identifier: GPL-3.0-only
import {randomUUID} from 'node:crypto';
import {openPipe} from './agent-pipe.mjs';

const commands={
  antigravity:['acp','--process-per-session','--sandbox','--disable-telemetry'],
  dsh:['--profile','acp']
};

// ACP keeps a prompt request open while streaming session/update messages.
// Give our task UI its own per-turn id and never surface provider session ids.
export function openACP(file,cwd,{provider,launch,timeout,onClose,onEvent=()=>{}}={}){
  if(!Object.hasOwn(commands,provider))throw Error('protocol_error');
  const args=commands[provider];
  const npm=provider==='dsh'&&/\.[cm]?js$/i.test(file);
  let sessionId,run,closing=false,canClose=false;
  const pipe=openPipe(npm?process.execPath:file,npm?[file,...args]:args,cwd,{
    acp:true,launch,timeout,onClose,
    onNotify(method,params){
      if(closing||method!=='session/update'||!run||run.cancelled||params?.sessionId!==sessionId)return;
      const update=params.update;
      if(update?.sessionUpdate==='agent_message_chunk'&&update.content?.type==='text'&&typeof update.content.text==='string'){
        onEvent('item/agentMessage/delta',{turnId:run.id,itemId:'message',delta:update.content.text});
      }
    }
  });
  function cancel(){
    if(!run||run.cancelled)return;
    run.cancelled=true;
    pipe.send({method:'session/cancel',params:{sessionId}});
  }
  function complete(turn,reason){
    if(closing||run!==turn)return;
    run=null;
    const status=reason==='cancelled'?'interrupted':reason==='end_turn'?'completed':'failed';
    onEvent('turn/completed',{turn:{id:turn.id,status}});
  }
  return {
    async initialize(){
      const result=await pipe.request('initialize',{
        protocolVersion:1,clientCapabilities:{},clientInfo:{name:'chromove',version:'0.1.1'}
      });
      if(result.protocolVersion!==1)throw Error('protocol_error');
      const caps=result.agentCapabilities;
      canClose=!!caps?.sessionCapabilities?.close;
      const raw=result.agentInfo?.version;
      const version=typeof raw==='string'?raw.match(/^v?(\d+\.\d+\.\d+)(?:[-+].*)?$/)?.[1]??null:null;
      let login='unknown';
      if(caps?.auth?.status){
        const auth=await pipe.request('auth/status',{});
        if(auth.state==='authenticated')login='authenticated';
        if(auth.state==='unauthenticated')login='signed_out';
        if(auth.state==='not_required')login='not_required';
      }
      return {login,version};
    },
    async start(){
      const session=await pipe.request('session/new',{cwd,mcpServers:[]});
      if(typeof session.sessionId!=='string'||!session.sessionId.trim())throw Error('session_unverified');
      sessionId=session.sessionId;
      const options=Array.isArray(session.configOptions)?session.configOptions:[];
      const model=options.find(o=>o?.category==='model'||o?.id==='model')?.currentValue??session.models?.currentModelId;
      return {model:typeof model==='string'&&/^[a-z0-9._:/-]{1,96}$/i.test(model)?model:'客户端默认模型'};
    },
    turn(text){
      if(!sessionId||closing||run)throw Error('session_unverified');
      const turn=run={id:randomUUID(),cancelled:false};
      pipe.request('session/prompt',{sessionId,prompt:[{type:'text',text}]},125000)
        .then(result=>complete(turn,result.stopReason),()=>complete(turn,'failed'));
      return turn.id;
    },
    interrupt(turnId){
      if(run?.id!==turnId)throw Error('session_unverified');
      cancel();
    },
    close(){
      if(closing)return;
      closing=true;
      try{
        cancel();
        if(sessionId&&canClose){
          pipe.request('session/close',{sessionId},1500).then(()=>pipe.close(),()=>pipe.close());
          return;
        }
      }catch{/* The child may have exited already. */}
      pipe.close();
    }
  };
}
