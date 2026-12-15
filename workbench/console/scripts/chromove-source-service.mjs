// Source tree only. Keep the same desktop shell, project directory and close flow.
import {fork} from 'node:child_process';
import path from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

async function availablePort(){
  for(let port=18766;port<18796;port++){
    const socket=net.createServer();
    try{
      socket.listen(port,'127.0.0.1');
      await once(socket,'listening');
      await new Promise(resolve=>socket.close(resolve));
      return port;
    }catch(error){
      if(error.code!=='EADDRINUSE')throw error;
    }
  }
  throw Error('工作台端口已占用');
}

export async function sourceService({signal}){
  const port=await availablePort();
  signal.throwIfAborted();
  const cwd=path.resolve(import.meta.dirname,'..');
  const child=fork(path.join(cwd,'server.mjs'),['--port',String(port)],{
    cwd,execPath:process.env.CHROMOVE_NODE,execArgv:[],windowsHide:true,silent:true,
    env:{...process.env,CHROMOVE_SOURCE_HOST:'1',ARACHNE_ALLOW_EXTERNAL_DATA:'1',
      ARACHNE_DATA_DIR:path.join(process.env.ARACHNE_USER_DATA_DIR,'data')}
  });
  let failure='';
  child.stdout.resume();
  child.stderr.setEncoding('utf8').on('data',text=>{failure=(failure+text).slice(-1800);});
  const exit=new Promise(resolve=>{
    child.once('exit',resolve);
    child.once('error',()=>{if(!child.pid)resolve(1);});
  });
  const stop=()=>{if(child.connected)child.disconnect();return exit;};
  const cancel=AbortSignal.any([signal,AbortSignal.timeout(45000)]);
  try{
    const message=once(child,'message',{signal:cancel});
    const ready=await Promise.race([message,exit.then(()=>null)]);
    if(ready?.[0]?.chromovePort!==port)throw Error(failure||'开发工作台未能启动');
    return {url:'http://127.0.0.1:'+port+'/paint.html',owned:true,exit,stop};
  }catch(error){await stop();throw error;}
}
