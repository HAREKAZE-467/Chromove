import {MessageChannel, Worker, receiveMessageOnPort} from 'node:worker_threads';
import {paintToolsExecutable} from './paint-tools.mjs';

const workerUrl = new URL('./project-storage-worker-thread.mjs', import.meta.url);

// Storage and pure computation have independent queues and lifetimes.
export function createNativeChannel(mode) {
  if(!['project-storage-worker','compute-worker'].includes(mode))throw Error('未知服务');
  let state = null;
  let sequence = 0;

  function killChildPid(signal) {
    const pid = signal ? Atomics.load(signal, 2) : 0;
    if (pid > 0) {
      Atomics.store(signal, 2, 0);
      try { process.kill(pid); } catch {}
    }
  }

  function stopProjectStorageWorker() {
    if (!state) return;
    const current = state;
    state = null;
    killChildPid(current.signal);
    try { current.worker.postMessage({stop: true}); } catch {}
    try { current.port.close(); } catch {}
    void current.worker.terminate().catch(() => {});
  }

  let exitHooked = false;
  function ensureExitHook() {
    if (exitHooked) return;
    exitHooked = true;
    process.on('beforeExit', () => {
      if (state) stopProjectStorageWorker();
    });
    process.once('exit', () => {
      if (state) killChildPid(state.signal);
    });
  }

  function getWorker() {
    if (state) return state;
    const executable = paintToolsExecutable();
    const signalBuffer = new SharedArrayBuffer(16);
    const signal = new Int32Array(signalBuffer);
    const channel = new MessageChannel();
    const worker = new Worker(workerUrl, {
      execArgv: [],
      workerData: {mode, executable, signalBuffer, replyPort: channel.port2},
      transferList: [channel.port2],
    });
    worker.unref();
    channel.port1.unref();
    const failWaiter = () => {
      if (Atomics.compareExchange(signal, 0, 0, 2) === 0) {
        Atomics.notify(signal, 0, 1);
      }
    };
    worker.on('error', () => {
      failWaiter();
      if (state?.worker === worker) {
        killChildPid(state.signal);
        state = null;
      }
    });
    worker.on('exit', () => {
      failWaiter();
      if (state?.worker === worker) {
        killChildPid(state.signal);
        state = null;
      }
    });
    ensureExitHook();
    state = {worker, signal, port: channel.port1, executable};
    return state;
  }

  function runStorageViaWorker(folder, input, timeoutMs = 30000) {
    const current = getWorker();
    const id = ++sequence;
    Atomics.store(current.signal, 0, 0);
    current.worker.postMessage({id, folder, payload: input});
    const waited = Atomics.wait(current.signal, 0, 0, timeoutMs);
    if (waited === 'timed-out') {
      stopProjectStorageWorker();
      return null;
    }
    let msg = receiveMessageOnPort(current.port)?.message;
    while (msg && msg.id !== id) {
      msg = receiveMessageOnPort(current.port)?.message;
    }
    if (!msg || !msg.ok) {
      stopProjectStorageWorker();
      return null;
    }
    return Buffer.from(msg.output);
  }
  // Independent async channel for assistant plans. A slow plan must not block HTTP.
  let queue=Promise.resolve();
  function request(command,payload,timeoutMs,{detailed=false,signal,cancelActive=false}={}){
    const task=queue.then(async()=>{
      signal?.throwIfAborted();
      const current=getWorker(),id=++sequence;
      current.worker.ref();
      const cancel=()=>{
        if(current!==state)return;
        Atomics.store(current.signal,0,2);
        Atomics.notify(current.signal,0,1);
        stopProjectStorageWorker();
      };
      if(cancelActive)signal?.addEventListener('abort',cancel,{once:true});
      try{
        signal?.throwIfAborted();
        Atomics.store(current.signal,0,0);
        current.worker.postMessage({id,folder:command,payload});
        const wait=Atomics.waitAsync(current.signal,0,0,timeoutMs);
        const result=wait.async?await wait.value:wait.value;
        const msg=receiveMessageOnPort(current.port)?.message;
        if(result!=='timed-out'&&msg?.id===id&&msg.ok){
          signal?.throwIfAborted();
          const data=Buffer.from(msg.output);
          return detailed?{ok:true,data}:data;
        }
        if(current===state)stopProjectStorageWorker();
        signal?.throwIfAborted();
        if(!detailed)return null;
        const reason=result==='timed-out'?'timeout':msg?.id===id&&msg.reason==='result-too-large'?'result-too-large':'transport';
        return {ok:false,reason};
      }finally{if(cancelActive)signal?.removeEventListener('abort',cancel);current.worker.unref();}
    });
    queue=task.catch(()=>{});
    return task;
  }
  return {call:runStorageViaWorker,request,stop:stopProjectStorageWorker};
}
const storage=createNativeChannel('project-storage-worker');
export const runStorageViaWorker=storage.call;
export const stopProjectStorageWorker=storage.stop;
