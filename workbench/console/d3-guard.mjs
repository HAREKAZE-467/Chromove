// SPDX-License-Identifier: GPL-3.0-only
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {pipeline} from 'node:stream/promises';
import {setImmediate as yieldLoop} from 'node:timers/promises';

// Use the trusted binding including unselected owners. Stream bounded chunks so
// a dense model never creates one blocking JSON.stringify on the event loop.
// Overlap graph in projection space. Coincident edges alone do not imply
// stacked panels. Cap the search and the number of raster layers. A collision
// after the cap can only add protection, never relax native UV validation.
function separates(a,b){
  for(let i=0;i<3;i++){
    const [x,y]=a[i],[u,v]=a[(i+1)%3],dx=u-x,dy=v-y;
    const dist=p=>dx*(p[1]-y)-dy*(p[0]-x);
    const sign=Math.sign(dist(a[(i+2)%3]));
    if(b.every(p=>sign*dist(p)<=1e-13))return true;
  }
  return false;
}
export function partition(rows){
  const groups=new Map(),bins=new Map();
  let budget=350000;
  for(const face of rows){
    const t=face.designUv,key=face.id.join(':');
    const lo=k=>Math.max(0,Math.floor(32*Math.min(...t.map(v=>v[k]))));
    const hi=k=>Math.min(31,Math.floor(32*Math.max(...t.map(v=>v[k]))));
    const x0=lo(0),y0=lo(1),x1=hi(0),y1=hi(1);
    const near=new Set(),cells=[];
    if(budget>0){
      for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){
        const bin=x+32*y;
        if(!bins.has(bin))bins.set(bin,[]);
        const cell=bins.get(bin);cells.push(cell);
        for(const item of cell){if(--budget<=0)break;near.add(item);}
      }
    }
    let blocked=0;
    for(const other of near){
      if(!(blocked&(1<<other.group))&&!separates(t,other.t)&&!separates(other.t,t))
        blocked|=1<<other.group;
    }
    let group=0;
    while(group<3&&(blocked&(1<<group)))group++;
    const entry={group,t};groups.set(key,group);
    for(const cell of cells)cell.push(entry);
  }
  return groups;
}

// One sequential local process and one geometry slot. All inputs come from
// registered bindings. Never trust a renderer-provided cache handle.
const executable=fileURLToPath(new URL('./d3-uv-mask.exe',import.meta.url));
const limit=110*1024*1024;
let active=null,busy=false;
const queue=[];
function reserve(signal){
  signal?.throwIfAborted();
  if(!busy){busy=true;return Promise.resolve();}
  if(queue.length>=3)throw Error('共享 UV 队列繁忙，请稍后重试');
  return new Promise((resolve,reject)=>{
    const waiting={signal,resolve,abort(){
      const index=queue.indexOf(waiting);
      if(index>=0)queue.splice(index,1);
      reject(signal.reason??Error('共享 UV 已取消'));
    }};
    queue.push(waiting);
    signal?.addEventListener('abort',waiting.abort,{once:true});
  });
}
function release(){
  const next=queue.shift();
  if(!next){busy=false;return;}
  next.signal?.removeEventListener('abort',next.abort);
  next.resolve();
}

function dispose(w,err){
  if(!w||w.stopped)return;
  w.stopped=true;
  if(active===w)active=null;
  clearTimeout(w.idle);
  w.reject?.(err??Error('共享 UV 工作进程已停止'));
  w.child.stdin.destroy();
  w.child.kill();
}
export function stopGuardWorker(){dispose(active);}
process.once('exit',stopGuardWorker);

function ref(w,on){
  for(const handle of [w.child,w.child.stdin,w.child.stdout,w.child.stderr]){
    if(on)handle.ref?.();else handle.unref?.();
  }
}
function worker(){
  if(active){clearTimeout(active.idle);ref(active,true);return active;}
  const child=spawn(executable,['--worker-v1'],{windowsHide:true,stdio:['pipe','pipe','pipe']});
  const w=active={child,key:null,reject:null,stopped:false};
  let stderr='';
  child.stderr.on('data',b=>{if(stderr.length<2048)stderr+=b.toString()});
  const failed=e=>dispose(w,e);
  for(const handle of [child,child.stdin,child.stdout,child.stderr])handle.on('error',failed);
  child.once('close',()=>failed(Error(stderr.trim()||'共享 UV 工作进程未返回完整结果')));
  return w;
}
async function prepare(doc,plan,binding,signal,side,target,groups){
  const {width,height}=plan.draft,selected=[],chunks=[];
  let n=0,filled=0;
  const hash=createHash('sha256');
  const chunkSize=4096*56;
  let buf=Buffer.allocUnsafe(chunkSize);
  function flush(){
    const slice=buf.subarray(0,filled);
    hash.update(slice);chunks.push(slice);filled=0;
  }
  for(let i=0;i<binding.faces.length;i++){
    if(i&&!(i%4096))await yieldLoop(undefined,{signal});
    const f=binding.faces[i];
    if(f.material!==target||!f.gameUv)continue;
    n++;
    const id=f.id.join(':'),mapped=plan.selected.get(id);
    if(!Number.isSafeInteger(f.owner)||f.owner<0)throw Error('无效的 UV 所有者编号');
    if(mapped){
      const group=groups.get(id);
      plan.groups.set(f.owner,group);
      selected.push({id:f.owner,group,gameUv:f.gameUv,designUv:mapped.designUv,coverage:mapped.coverage});
      continue;
    }
    if(filled===chunkSize){flush();buf=Buffer.allocUnsafe(chunkSize);}
    buf.writeUInt32LE(f.owner>>>0,filled);
    buf.writeUInt32LE(Math.floor(f.owner/4294967296),filled+4);
    filled+=8;
    if(f.gameUv.length!==3)throw Error('无效的 UV 三角面');
    for(const uv of f.gameUv){
      if(uv.length!==2||!Number.isFinite(uv[0])||!Number.isFinite(uv[1]))throw Error('无效的 UV 坐标');
      buf.writeDoubleLE(uv[0],filled);buf.writeDoubleLE(uv[1],filled+8);filled+=16;
    }
  }
  if(filled)flush();
  if(selected.length!==plan.selected.size)throw Error('选区未能匹配全部登记面。');
  const meta=Buffer.from(JSON.stringify({width,height,side,omitFullyShared:plan.omitFullyShared!==false,padding:4,faces:selected}));
  hash.update(meta);
  hash.update(JSON.stringify([doc.id,binding.modelSha256,binding.uvSha256,target,n]));
  return {key:hash.digest('hex'),meta,chunks,rows:n-selected.length};
}

function exchange(w,packet,art,signal){
  return new Promise((resolve,reject)=>{
    const hit=w.key===packet.key;
    const header=Buffer.alloc(12);
    if(!hit){header.writeUInt32LE(packet.meta.length,0);header.writeUInt32LE(packet.rows,4)}
    const artBytes=Buffer.from(art,'utf8');
    header.writeUInt32LE(artBytes.length,8);
    const lengths=Buffer.alloc(4),chunks=[];
    let used=0,expected=0,total=0;
    function fail(err){
      cleanup();
      reject(err);
    }
    function aborted(){dispose(w,signal.reason??Error('共享 UV 已取消'))}
    function cleanup(){
      clearTimeout(timer);signal?.removeEventListener('abort',aborted);
      w.child.stdout.off('data',onData);w.reject=null;
    }
    function onData(chunk){
      if(used<4){
        const amount=Math.min(4-used,chunk.length);
        chunk.copy(lengths,used,0,amount);used+=amount;chunk=chunk.subarray(amount);
        if(used<4)return;
        expected=lengths.readUInt32LE();
        if(!expected||expected>limit)return dispose(w,Error('UV 输出长度异常'));
      }
      total+=chunk.length;
      if(total>expected)return dispose(w,Error('UV 输出内容超出预期'));
      chunks.push(chunk);
      if(total!==expected)return;
      try{
        const result=JSON.parse(Buffer.concat(chunks,total).toString('utf8'));
        if(result.cachedGeometry!==hit)throw Error('UV 缓存未同步');
        result.transportBytes=header.length+artBytes.length+(hit?0:packet.meta.length+56*packet.rows);
        cleanup();w.key=packet.key;resolve(result);
      }catch(e){dispose(w,e)}
    }
    const timer=setTimeout(()=>dispose(w,Error('共享 UV 工作进程超时')),90000);
    signal?.addEventListener('abort',aborted,{once:true});
    w.reject=fail;
    w.child.stdout.on('data',onData);
    w.child.stdin.write(header);
    if(!hit){
      w.child.stdin.write(packet.meta);
      for(const chunk of packet.chunks)w.child.stdin.write(chunk);
    }
    if(artBytes.length)w.child.stdin.write(artBytes);
  });
}
async function resident(doc,plan,binding,art,signal,side,target,groups){
  await reserve(signal);
  try{
    signal?.throwIfAborted();
    const packet=await prepare(doc,plan,binding,signal,side,target,groups);
    signal?.throwIfAborted();
    const w=worker();
    try{
      return await exchange(w,packet,art,signal);
    }catch(e){dispose(w,e);throw e;}
    finally{
      if(!w.stopped){
        ref(w,false);w.idle=setTimeout(()=>dispose(w),30000);w.idle.unref();
      }
    }
  }finally{release()}
}

export async function guardedCanvas(doc,plan,binding,artPng,signal){
  if(plan.targets.size!==1)throw Error('避让预检暂只支持单一贴图组，请按材质分稿。');
  const [target]=plan.targets,layout=doc.paint.textureLayout?.[target];
  if(layout?.tiles?.length)throw Error('平铺贴图请使用普通预检。');
  const side=layout?.size??4096,{width,height}=plan.draft;
  const groups=plan.groupsOverride??partition(plan.selected.values());
  plan.groups=new Map();
  async function* input(){
    yield '{"width":'+width+',"height":'+height+',"side":'+side+',"omitFullyShared":'+(plan.omitFullyShared!==false)+',"padding":4,"faces":[';
    let count=0,block=[],seen=0;
    for(const face of binding.faces){
      if(face.material!==target||!face.gameUv)continue;
      const mapped=plan.selected.get(face.id.join(':'));
      const group=mapped?groups.get(face.id.join(':')):undefined;
      if(mapped){seen++;plan.groups.set(face.owner,group);}
      block.push(JSON.stringify({id:face.owner,group,gameUv:face.gameUv,
        designUv:mapped?.designUv,coverage:mapped?.coverage}));
      if(block.length===2048){
        yield (count?',':'')+block.join(',');count+=block.length;block=[];
        await yieldLoop(undefined,{signal});
      }
    }
    if(seen!==plan.selected.size)throw Error('选区未能匹配全部登记面。');
    if(block.length)yield (count?',':'')+block.join(',');
    yield '],"artPng":"'+artPng+'"}';
  }
  signal?.throwIfAborted();
  async function single(){
  const child=spawn(fileURLToPath(new URL('./d3-uv-mask.exe',import.meta.url)),[],
    {windowsHide:true,stdio:['pipe','pipe','pipe'],signal,timeout:90000});
  let error='',size=0;const chunks=[];
  child.stderr.on('data',b=>{if(error.length<2048)error+=b.toString();});
  child.stdout.on('data',b=>{size+=b.length;if(size>112*1024*1024)child.kill();else chunks.push(b);});
  const done=new Promise((resolve,reject)=>{
    child.once('error',reject);
    child.once('close',code=>code===0?resolve():reject(Error(error||'共享 UV 分析未完成。')));
  });
  try{await Promise.all([done,pipeline(input(),child.stdin,{signal})]);}
  catch(e){child.kill();signal?.throwIfAborted();throw Error('共享 UV 避让失败。'+(error||e.message));}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }
  const result=process.env.CHROMOVE_D32_MASK_ONESHOT==='1'
    ?await single()
    :await resident(doc,plan,binding,artPng,signal,side,target,groups);
  const images=result.groupedPng??[result.maskedPng];
  let expected=1;for(const n of groups.values())expected=Math.max(expected,n+1);
  if(!Array.isArray(images)||images.length!==expected||images.some(p=>typeof p!=='string'||!p.length))throw Error('未获得完整的分层避让结果。');
  plan.inks=images;
  if(!Array.isArray(result.omittedOwners)||!Array.isArray(result.riskyOwners)||!result.maskPng||!Number.isSafeInteger(result.riskPixels))throw Error('共享 UV 结果不完整。');
  return result;
}
