// The compositor serializes material work. Bound the requests from all
// editors together and leave a server slot free for direct click probes.
// Full-size document and material renders use the same detail worker.
export function materialScheduler(send,limit=3){
  let active=0;
  const pending=[];
  function pump(){
    while(pending.length&&active<limit){
      const task=pending.shift();
      task.started=true;active++;
      // Start immediately so the live view owns the transport in this turn.
      // Once headers arrive, streaming belongs to the original caller.
      try{Promise.resolve(send(task.url,task.init)).then(task.done,task.failed);}
      catch(error){task.failed(error);}
    }
  }
  return function request(url,init,priority=0){
    return new Promise((resolve,reject)=>{
      const {signal}=init;
      if(signal?.aborted){reject(signal.reason);return;}
      let settled=false;
      const task={url,init,priority,started:false};
      function settle(complete,value){
        if(settled)return;
        settled=true;signal?.removeEventListener('abort',cancel);
        if(task.started)active--;
        else pending.splice(pending.indexOf(task),1);
        complete(value);
        pump();
      }
      const cancel=()=>settle(reject,signal.reason??new DOMException('已取消','AbortError'));
      task.done=value=>settle(resolve,value);
      task.failed=error=>settle(reject,error);
      const at=pending.findIndex(t=>priority>t.priority);
      pending.splice(at<0?pending.length:at,0,task);
      signal?.addEventListener('abort',cancel,{once:true});
      pump();
    });
  };
}
// The 4K compositor also serves document export and selection. Keep one
// detail render in flight across all visible views and texture sets.
export const requestMaterialDetail=materialScheduler((url,init)=>fetch(url,init),1);
export const requestMaterial=materialScheduler((url,init)=>fetch(url,init));

// Only coalesce identical, saved 512px requests from the board and viewport.
// Each consumer can cancel independently. No frame is cached across revisions.
export function sharedPreview(send){
  const pending=new Map();
  return (url,init,priority)=>{
    const {signal,body}=init;
    if(signal?.aborted)return Promise.reject(signal.reason);
    const key=url+'\n'+body;
    let task=pending.get(key);
    if(!task){
      const controller=new AbortController(),clients=new Set();
      task={controller,clients};pending.set(key,task);
      const finish=(response,error)=>{
        if(pending.get(key)===task)pending.delete(key);
        for(const client of clients){
          clients.delete(client);client.detach();
          if(error)client.reject(error);
          else try{client.resolve(clients.size?response.clone():response);}
          catch(e){client.reject(e);}
        }
      };
      Promise.resolve().then(()=>send(url,{...init,signal:controller.signal},priority))
        .then(r=>finish(r),e=>finish(null,e));
    }
    return new Promise((resolve,reject)=>{
      const cancel=()=>{
        task.clients.delete(client);reject(signal.reason);
        if(!task.clients.size){
          pending.delete(key);task.controller.abort();
        }
      };
      const client={resolve,reject,detach:()=>signal?.removeEventListener('abort',cancel)};
      task.clients.add(client);
      signal?.addEventListener('abort',cancel,{once:true});
    });
  };
}
export const requestSavedPreview=sharedPreview(requestMaterial);
