import {parentPort, workerData} from 'node:worker_threads';
import {spawn} from 'node:child_process';

const {mode, executable, signalBuffer, replyPort} = workerData;
const signal = new Int32Array(signalBuffer);

let child = null;
let frame = null, offset = 0;
const header = Buffer.alloc(4);
let pending = null;

function stopChild() {
  if (!child) return;
  const target = child;
  child = null;
  Atomics.store(signal, 2, 0);
  try { target.stdin.end(); } catch {}
  try { target.kill(); } catch {}
}

function failPending(message) {
  if (!pending) return;
  const current = pending;
  pending = null;
  replyPort.postMessage({id: current.id, ok: false, error: message});
  Atomics.store(signal, 0, 2);
  Atomics.notify(signal, 0, 1);
}

// A reply may span many pipe reads. Allocate once and transfer its backing store.
function pumpStdout(chunk) {
  if(!pending)return;
  if(!frame){
    const n=chunk.copy(header,offset,0,4-offset);
    offset+=n;
    if(offset<4)return;
    const size=header.readUInt32BE();
    if(mode==='compute-worker'&&size>64*1024*1024+1){
      stopChild();failPending('计算结果过大');return;
    }
    frame=Buffer.allocUnsafeSlow(size);offset=0;
    chunk=chunk.subarray(n);
  }
  offset+=chunk.copy(frame,offset);
  if(offset!==frame.length)return;
  const output=frame.buffer;
  frame=null;offset=0;
  replyPort.postMessage({id:pending.id,ok:true,output},[output]);
  pending=null;
  Atomics.store(signal,0,1);
  Atomics.notify(signal,0,1);
}

function ensureChild() {
  if (child && !child.killed && child.exitCode === null) return child;
  frame=null;offset=0;
  const proc = spawn(executable, [mode], {
    stdio: ['pipe', 'pipe', 'inherit'],
    windowsHide: true,
  });
  child = proc;
  Atomics.store(signal, 2, proc.pid || 0);
  proc.stdout.on('data', chunk => {
    if(child!==proc)return;
    pumpStdout(chunk);
  });
  proc.on('error', err => {
    if (child !== proc) return;
    { child = null; Atomics.store(signal, 2, 0); }
    failPending(err?.message || mode+' error');
  });
  proc.stdin.on('error', () => {});
  proc.on('exit', code => {
    if (child !== proc) return;
    { child = null; Atomics.store(signal, 2, 0); }
    failPending(mode+' exited (' + code + ')');
  });
  return proc;
}

parentPort.on('message', msg => {
  if (msg.stop) {
    stopChild();
    process.exit(0);
  }
  try {
    const proc = ensureChild();
    const folderBuf = Buffer.from(msg.folder, 'utf8');
    const payloadBuf = Buffer.isBuffer(msg.payload) ? msg.payload : Buffer.from(msg.payload, 'utf8');
    const header1 = Buffer.allocUnsafe(4);
    header1.writeUInt32BE(folderBuf.length, 0);
    const header2 = Buffer.allocUnsafe(4);
    header2.writeUInt32BE(payloadBuf.length, 0);
    pending = {id: msg.id};
    proc.stdin.write(Buffer.concat([header1, folderBuf, header2, payloadBuf]));
  } catch (err) {
    stopChild();
    failPending(err?.message || 'project-storage-worker write failed');
  }
});
