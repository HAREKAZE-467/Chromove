// SPDX-License-Identifier: GPL-3.0-only
// Point selection is a whole-node operation. The geometry worker receives
// copies of compact position and index buffers, never the live GPU attributes.
export function pointRows(parts){
  const count=parts.reduce((n,p)=>n+p.count/3,0),rows=new Array(count);
  let size=1;
  while(size<count*6)size*=2;
  const slots=new Uint32Array(size),coords=[],nodes=[];
  const bits=new Float64Array(3),u32=new Uint32Array(bits.buffer);
  // Duplicate vertices split across primitives or UV seams must receive
  // identical IDs. Hash all coordinate bits and resolve collisions exactly.
  function weld(node,x,y,z){
    bits[0]=x||0;bits[1]=y||0;bits[2]=z||0;
    let h=node;
    for(let i=0;i<6;i++)h=Math.imul(h^u32[i],16777619);
    let k=(h^(h>>>16))&(size-1);
    while(slots[k]){
      const id=slots[k]-1,p=coords[id];
      if(node===nodes[id]&&p[0]===x&&p[1]===y&&p[2]===z)return id;
      k=(k+1)&(size-1);
    }
    const id=coords.length;
    coords.push([x,y,z]);nodes.push(node);slots[k]=id+1;
    return id;
  }
  let offset=0;
  for(const {id:[node,part],positions:p,index,start,count,matrix:m,mask} of parts){
    const cache=index?new Uint32Array(p.length/3):null;
    function corner(i){
      const row=index?index[i]:i;
      if(cache&&cache[row])return cache[row]-1;
      const j=row*3,x=p[j],y=p[j+1],z=p[j+2];
      const w=1/(m[3]*x+m[7]*y+m[11]*z+m[15]);
      const id=weld(node,(m[0]*x+m[4]*y+m[8]*z+m[12])*w,
        (m[1]*x+m[5]*y+m[9]*z+m[13])*w,(m[2]*x+m[6]*y+m[10]*z+m[14])*w);
      if(cache)cache[row]=id+1;
      return id;
    }
    for(let i=start;i<start+count;i+=3){
      if(mask?.[(i-start)/3])continue;
      const a=corner(i),b=corner(i+1),c=corner(i+2);
      rows[offset++]={id:[node,part,i/3],positions:[coords[a],coords[b],coords[c]],vertices:[a,b,c]};
    }
  }
  rows.length=offset;return rows;
}

// At most one idle worker per renderer. An aborted in-flight worker is
// discarded, so its reply can never complete another selection.
let idleWorker,expiry;
function createWorker(){
  return new Worker(new URL('./d32-pick-worker.mjs',import.meta.url),{type:'module'});
}
function releaseIdle(){
  clearTimeout(expiry);
  idleWorker?.terminate();idleWorker=null;
}
function park(worker){
  if(idleWorker){worker.terminate();return;}
  idleWorker=worker;worker.onmessage=worker.onmessageerror=null;
  worker.onerror=()=>{if(idleWorker===worker)releaseIdle();};
  expiry=setTimeout(releaseIdle,15000);
}
export function preheatPointWorker(){
  if(!idleWorker&&typeof Worker==='function')try{park(createWorker());}catch{}
}
export {releaseIdle};

// Buffer ownership is transferred only for snapshots returned by pointParts.
// Keep a single pending job per cached node; a switch or project close cancels it.
export function pointPayload(view,node,controller,wire=false){
  const fallback=()=>new Blob([JSON.stringify(view.readTriangles('point',node))],{type:'application/json'});
  if(!view.pointParts||typeof Worker!=='function')return fallback();
  const parts=view.pointParts(node,true);
  if(!parts)return fallback();
  if(parts.reduce((sum,p)=>sum+p.count,0)<=4096*3)
    return new Blob([JSON.stringify(pointRows(parts))],{type:'application/json'});
  return new Promise((resolve,reject)=>{
    let worker,timer;
    const signal=controller.signal;
    function close(){
      clearTimeout(timer);signal.removeEventListener('abort',abort);
      worker?.terminate();worker=null;
    }
    function abort(){close();reject(signal.reason);}
    function retry(){
      if(signal.aborted)return;
      close();
      try{resolve(fallback());}catch(e){reject(e);}
    }
    try{
      clearTimeout(expiry);worker=idleWorker??createWorker();idleWorker=null;
      signal.addEventListener('abort',abort,{once:true});
      worker.onmessage=({data})=>{
        if(!worker||signal.aborted)return;
        park(worker);worker=null;close();
        if(data.packet instanceof Blob)resolve({packet:data.packet});
        else if(data.json instanceof Blob)resolve(data.json);
        else reject(Error(data.error||'点选计算没有返回可用几何'));
      };
      worker.onerror=e=>{e.preventDefault();retry();};
      worker.onmessageerror=retry;
      timer=setTimeout(()=>{close();reject(Error('点选几何计算超时，请缩小可见范围'));},20000);
      const buffers=[];
      for(const part of parts){
        buffers.push(part.positions.buffer);
        if(part.index)buffers.push(part.index.buffer);
      }
      worker.postMessage(wire?{parts}:parts,buffers);
    }catch{retry();}
  });
}