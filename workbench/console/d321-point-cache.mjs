// SPDX-License-Identifier: GPL-3.0-only
// Private read-only point geometry cache. Never used for saved bindings.

const limit=24*1024*1024;
let current,evict;
const invalid=msg=>{throw Error(msg)};
const uint=n=>Number.isSafeInteger(n)&&n>=0&&n<=0xffffffff;
function decode(text,T){
  if(!T||typeof text!=='string'||!text.length||text.length%4)invalid('点选数据格式无效');
  const buf=Buffer.from(text,'base64');
  if(buf.byteLength%T.BYTES_PER_ELEMENT||buf.toString('base64')!==text)invalid('点选数据长度无效');
  return new T(buf.buffer,buf.byteOffset,buf.byteLength/T.BYTES_PER_ELEMENT);
}
function prepare(data,node){
  if(!Array.isArray(data)||!data.length||data.length>4096)invalid('点选零件数量无效');
  let corners=0;
  const parts=data.map(p=>{
    const {id,start,count,matrix,width,stride}=p;
    if(!Array.isArray(id)||id.length!==2||id[0]!==node||!uint(id[1])||
       !uint(start)||!uint(count)||!count||start%3||count%3||!Number.isSafeInteger(corners+=count)||
       !Array.isArray(matrix)||matrix.length!==16||!matrix.every(Number.isFinite)||
       ![4,8].includes(width)||![0,1,2,4].includes(stride)||(!stride&&p.index!==''))invalid('点选范围或姿态无效');
    const positions=decode(p.positions,width===4?Float32Array:Float64Array);
    const index=stride?decode(p.index,({1:Uint8Array,2:Uint16Array,4:Uint32Array})[stride]):null;
    if(positions.length%3||start+count>(index?.length??positions.length/3))invalid('点选范围超界');
    if(index)for(let i=start;i<start+count;i++)if(index[i]>=positions.length/3)invalid('点选顶点超界');
    return {id,start,count,matrix,positions,index};
  });
  const n=corners/3,identity=new Uint32Array(n*2);
  const ranges=new Map(),blocks=[];
  const xyz=new Float64Array(corners*3),cornersOf=new Uint32Array(corners);
  const parent=new Int32Array(corners);
  let size=1;
  while(size<corners*2)size*=2;
  const slots=new Uint32Array(size),bits=new Float64Array(3),words=new Uint32Array(bits.buffer);
  let cursor=0,unique=0;
  function root(x){
    while(parent[x]!==x){parent[x]=parent[parent[x]];x=parent[x];}
    return x;
  }
  // Vertex attributes are already scoped to one posed node. Compare the full
  // transformed double-precision triplet after hashing, including UV seams.
  function weld(x,y,z){
    if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z))invalid('点选坐标无效');
    bits[0]=x||0;bits[1]=y||0;bits[2]=z||0;
    let h=node;
    for(let i=0;i<6;i++)h=Math.imul(h^words[i],16777619);
    let k=(h^(h>>>16))&(size-1);
    while(slots[k]){
      const id=slots[k]-1,p=id*3;
      if(xyz[p]===x&&xyz[p+1]===y&&xyz[p+2]===z)return id;
      k=(k+1)&(size-1);
    }
    const id=unique++,p=id*3;
    xyz[p]=x;xyz[p+1]=y;xyz[p+2]=z;
    parent[id]=id;slots[k]=id+1;
    return id;
  }
  for(const {id:[,part],positions:p,index,start,count,matrix:m} of parts){
    if(ranges.has(part))invalid('存在重复的零件编号');
    ranges.set(part,{first:cursor/3,offset:start/3});
    blocks.push([part,start/3,count/3]);
    const ids=index?new Uint32Array(p.length/3):null;
    for(let j=start;j<start+count;j++){
      const v=index?index[j]:j;
      let vk=ids?ids[v]:0;
      if(!vk){
        const t=v*3,x=p[t],y=p[t+1],z=p[t+2];
        const w=1/(m[3]*x+m[7]*y+m[11]*z+m[15]);
        vk=1+weld((m[0]*x+m[4]*y+m[8]*z+m[12])*w,
          (m[1]*x+m[5]*y+m[9]*z+m[13])*w,(m[2]*x+m[6]*y+m[10]*z+m[14])*w);
        if(ids)ids[v]=vk;
      }
      cornersOf[cursor++]=vk-1;
      if(cursor%3)continue;
      const off=cursor/3-1;
      identity[off*2]=part;identity[off*2+1]=(j-2)/3;
      const leader=root(cornersOf[cursor-2]);
      parent[root(cornersOf[cursor-3])]=leader;
      parent[root(cornersOf[cursor-1])]=leader;
    }
  }
  const next=new Int32Array(n),heads=new Int32Array(n*3).fill(-1),first=new Int32Array(n);
  for(let i=n-1;i>=0;i--){
    const key=root(cornersOf[3*i]);next[i]=heads[key];heads[key]=i;
  }
  for(let i=0;i<n;i++)first[i]=heads[root(cornersOf[3*i])];
  function face(i){
    const v=[cornersOf[3*i],cornersOf[3*i+1],cornersOf[3*i+2]];
    return {id:[node,identity[2*i],identity[2*i+1]],positions:v.map(k=>[xyz[3*k],xyz[3*k+1],xyz[3*k+2]]),vertices:v};
  }
  function locate(seed){
    const range=ranges.get(seed[1]);
    const i=range?range.first+seed[2]-range.offset:-1;
    if(i<0||i>=n||identity[2*i]!==seed[1]||identity[2*i+1]!==seed[2])invalid('种子面不属于当前节点');
    return i;
  }
  function geometry({seed,mode}){
    const i=locate(seed);
    const faces=[];
    if(mode==='triangle')faces.push(face(i));
    else if(mode==='plane'||mode==='curved'){
      for(let j=first[i];j!==-1;j=next[j])faces.push(face(j));
    }else for(let j=0;j<n;j++)faces.push(face(j));
    return Buffer.from(JSON.stringify(faces)+'}');
  }
  // Lossless range representation is only admitted after a complete native
  // response matches the exact ordered face sequence and full coverage.
  function compact(output){
    if(output[0]!==0||output.length>8*1024*1024)return;
    const raw=Buffer.from(output.buffer,output.byteOffset,output.byteLength);
    const start='{"coverage":[';
    if(raw.toString('utf8',1,1+start.length)!==start)return;
    const mask=raw.toString('utf8',0,190).includes('[[[1.0,0.0,0.0]')?
      '[[[1.0,0.0,0.0],[0.0,1.0,0.0],[0.0,0.0,1.0]]]':'[[[1,0,0],[0,1,0],[0,0,1]]]';
    let pos=1+start.length;
    for(let i=0;i<n;i+=2048){
      let batch='';
      for(let j=i;j<Math.min(n,i+2048);j++)
        batch+=(j?',':'')+'{"id":['+node+','+identity[2*j]+','+identity[2*j+1]+'],"triangles":'+mask+'}';
      if(raw.toString('utf8',pos,pos+batch.length)!==batch)return;
      pos+=batch.length;
    }
    if(raw.toString('utf8',pos)!==']}')return;
    return Buffer.from('\x00'+JSON.stringify({wholeNode:node,ranges:blocks}));
  }
  return {locate,geometry,compact};
}
export function pointBuffers({scope,token,parts,options,allowRanges}){
  const node=options.seed[0];
  if(parts!==undefined){
    const faces=prepare(parts,node);
    current={scope,token,node,faces,answers:new Map(),bytes:0};
  }
  if(!current||current.scope!==scope||current.token!==token||current.node!==node)return null;
  clearTimeout(evict);evict=setTimeout(()=>{current=null;},30000).unref();
  const cache=current,key=JSON.stringify(options);
  const prefix=Buffer.from(key.slice(0,-1)+',"faces":');
  const whole=allowRanges&&options.mode==='part';
  const wholeKey=whole?JSON.stringify({...options,seed:node}):null;
  if(whole)cache.faces.locate(options.seed);
  const answer=whole&&cache.whole?.key===wholeKey?cache.whole.reply:cache.answers.get(key);
  const faces=answer?Buffer.alloc(0):cache.faces.geometry(options);
  if(prefix.length+faces.length>limit)invalid('当前候选面数据过大，请分批选择');
  return {prefix,faces,answer,
    save(output){
      if(whole&&cache===current){
        const reply=cache.faces.compact(output);
        if(reply){cache.whole={key:wholeKey,reply};return Uint8Array.from(reply).buffer;}
      }
      if(cache!==current||output.length>262144||output[0]!==0||cache.answers.has(key))return;
      while(cache.answers.size>=32||cache.bytes+output.length>2097152){
        const first=cache.answers.keys().next().value;
        cache.bytes-=cache.answers.get(first).length;cache.answers.delete(first);
      }
      cache.answers.set(key,Buffer.from(output));cache.bytes+=output.length;
    }};
}
