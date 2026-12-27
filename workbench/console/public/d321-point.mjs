// SPDX-License-Identifier: GPL-3.0-only
// This data is scoped to one selection cache item. A pose or revision change
// discards the entire item, including the service-issued handle.
export function pointPacket(parts){
  if(!parts?.length||parts.length>4096||
     parts.reduce((n,p)=>n+p.positions.byteLength+(p.index?.byteLength??0),0)>15*1024*1024)return;
  function encode(a){
    const bytes=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);
    if(bytes.toBase64)return bytes.toBase64();
    let s='';
    for(let i=0;i<bytes.length;i+=24576)s+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)));
    return s;
  }
  const pieces=['['];
  for(const p of parts){
    if(pieces.length>1)pieces.push(',');
    pieces.push(JSON.stringify({id:p.id,start:p.start,count:p.count,matrix:p.matrix,
      width:p.positions.BYTES_PER_ELEMENT,positions:encode(p.positions),
      stride:p.index?.BYTES_PER_ELEMENT??0,index:p.index?encode(p.index):''}));
  }
  pieces.push(']');
  return new Blob(pieces,{type:'application/json'});
}

const fullCoverage=new WeakMap();
export function wholeRanges(rows){return fullCoverage.get(rows);}
export async function pointRequest(url,options,origin,item,abort,check){
  const {packet}=await item.result;
  const signal=AbortSignal.any([abort,item.controller.signal]);
  for(let pass=0;pass<2;pass++){
    signal.throwIfAborted();check();
    const token=item.token;
    const start=JSON.stringify({revision:origin.revision,operation:options}).slice(0,-1);
    const body=token?start+',"pointToken":'+JSON.stringify(token)+'}':
      new Blob([start,',"pointParts":',packet,'}'],{type:'application/json'});
    const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...(options.mode==='part'?{'X-Chromove-Part':'ranges-1'}:{})},body,signal});
    const result=await res.json();
    signal.throwIfAborted();check();
    if(res.status===410&&token&&result.code==='point-expired'&&!pass){
      if(item.token===token)item.token=null;
      continue;
    }
    if(!res.ok||result.error)throw Error(result.error||'表面计算失败');
    const next=res.headers.get('X-Chromove-Point');
    if(next)item.token=next;
    if(result.ranges){
      if(options.mode!=='part'||result.wholeNode!==item.node||!Array.isArray(result.ranges))throw Error('零件回执不匹配');
      const key=JSON.stringify(result.ranges);
      if(item.whole?.key===key)return item.whole.value;
      const coverage=[],triangles=[[[1,0,0],[0,1,0],[0,0,1]]];
      for(const [part,first,count] of result.ranges){
        if(![part,first,count].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=0xffffffff)||
           !count)throw Error('零件回执范围无效');
        for(let i=0;i<count;i++)coverage.push({id:[item.node,part,first+i],triangles});
      }
      fullCoverage.set(coverage,{node:item.node,ranges:result.ranges});
      const value={coverage};
      item.whole={key,value};
      return value;
    }
    return result;
  }
}