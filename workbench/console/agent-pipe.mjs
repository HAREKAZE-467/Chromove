// SPDX-License-Identifier: GPL-3.0-only
import {spawn} from 'node:child_process';

// Private stdio only. Never relay stderr, account data or server error strings.
export function openPipe(file,args,cwd,{launch=spawn,timeout=15000,onClose=()=>{},onNotify=()=>{},onTool,maxBuffer=2*1024*1024,acp=false}={}){
  const child=launch(file,args,{cwd,windowsHide:true,shell:false,stdio:['pipe','pipe','ignore']});
  const pending=new Map();
  let next=0,closed=false,buffer='';
  child.stdout.setEncoding('utf8');
  function close(reason='closed'){
    if(closed)return;
    closed=true;
    for(const p of pending.values()){
      clearTimeout(p.timer);p.reject(Error(reason));
    }
    pending.clear();
    child.stdin.end();
    if(child.exitCode===null){
      const killer=setTimeout(()=>{if(child.exitCode===null)child.kill();},1500);
      killer.unref();
      child.once('close',()=>clearTimeout(killer));
    }
    onClose(reason);
  }
  function send(data){
    if(closed)throw Error('closed');
    child.stdin.write(JSON.stringify(acp?{jsonrpc:'2.0',...data}:data)+'\n');
  }
  function request(method,params,limit=timeout){
    if(closed)return Promise.reject(Error('closed'));
    return new Promise((resolve,reject)=>{
      const id=++next;
      const timer=setTimeout(()=>close('timeout'),limit);
      pending.set(id,{resolve,reject,timer});
      send({id,method,params});
    });
  }
  child.on('error',()=>close('launch_failed'));
  child.stdin.on('error',()=>close('pipe_failed'));
  child.stdout.on('error',()=>close('pipe_failed'));
  child.once('close',()=>close('exited'));
  child.stdout.on('data',chunk=>{
    if(closed)return;
    buffer+=chunk;
    if(buffer.length>maxBuffer)return close('oversized_response');
    let index;
    while((index=buffer.indexOf('\n'))>=0&&!closed){
      const line=buffer.slice(0,index).trim();
      buffer=buffer.slice(index+1);
      if(!line)continue;
      let data;
      try{data=JSON.parse(line);}catch{return close('protocol_error');}
      if(!data||typeof data!=='object'||Array.isArray(data))return close('protocol_error');
      if(acp&&data.jsonrpc!=='2.0')return close('protocol_error');
      if(typeof data.method==='string'){
        if(data.id!=null){
          if(!acp&&onTool&&data.method==='item/tool/call'){
            // An early callback can wait for the turn/start response. Keep
            // reading the pipe, and never deliver the reply to another pipe.
            const reply=result=>{if(!closed)send({id:data.id,result});};
            const reject=()=>{if(!closed)send({id:data.id,error:{code:-32602,message:'Invalid tool request'}});};
            try{
              const result=onTool(data.params);
              if(result instanceof Promise)result.then(reply,reject);
              else reply(result);
            }catch{reject();}
          }else if(acp&&data.method==='session/request_permission'){
            const options=data.params?.options;
            const deny=Array.isArray(options)&&options.find(o=>o?.kind==='reject_once'&&typeof o.optionId==='string');
            const outcome=deny?{outcome:'selected',optionId:deny.optionId}:{outcome:'cancelled'};
            send({id:data.id,result:{outcome}});
          }else send({id:data.id,error:{code:-32601,message:'Unsupported request'}});
        }else onNotify(data.method,data.params);
        continue;
      }
      const p=pending.get(data.id);
      if(!p)continue;
      clearTimeout(p.timer);pending.delete(data.id);
      if(acp&&data.error?.code===-32000)p.reject(Error('auth_required'));
      else if(data.error||!data.result||typeof data.result!=='object'||Array.isArray(data.result))p.reject(Error('rpc_failed'));
      else p.resolve(data.result);
    }
  });
  return {request,send,close};
}
