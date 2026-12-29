// SPDX-License-Identifier: GPL-3.0-only
// Responses are consumed in fixed-size chunks so a 4K, fifteen-channel frame
// need not coexist with all of the WebGL texture buffers.
export async function frameReply(doc,path,body,signal){
  const response=await fetch('/api/projects/'+encodeURIComponent(doc.id)+'/paint/'+path,
    {method:'POST',signal,cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:doc.revision,...body})});
  if(response.status===204||response.status===409)throw Error('visual_revision_changed');
  if(!response.ok)throw Error((await response.json()).error||'visual_composite_failed');
  if(response.headers.get('X-Paint-Revision')!==String(doc.revision)||
    (body.resolution&&response.headers.get('X-Paint-Resolution')!==String(body.resolution))){
    await response.body?.cancel();
    throw Error('visual_revision_changed');
  }
  return response;
}
// Only the read-only material route may retry an interrupted request.
export async function openPbr(doc,body,signal){
  try{
    return await frameReply(doc,'live',{...body,format:'pbr8'},signal);
  }catch(error){
    if(signal.aborted||!(error instanceof TypeError))throw error;
    return frameReply(doc,'live',{...body,format:'pbr8'},signal);
  }
}
export async function pbrBands(doc,body,signal,consume,prepared){
  const size=body.resolution,height=65536/size;
  const response=prepared??await openPbr(doc,body,signal);
  const reader=response.body.getReader(),band=new Uint8Array(65536*15);
  let row=0,used=0,yieldAt=performance.now()+25;
  try{
    for(;;){
      signal.throwIfAborted();
      const {done,value}=await reader.read();
      if(done)break;
      for(let i=0;i<value.length;){
        const length=Math.min(value.length-i,band.length-used);
        band.set(value.subarray(i,i+length),used);i+=length;used+=length;
        if(used!==band.length)continue;
        if(row>=size)throw Error('visual_frame_overflow');
        consume(band,row,height);used=0;row+=height;
        if(performance.now()>yieldAt){
          await new Promise(resolve=>setTimeout(resolve,0));
          signal.throwIfAborted();yieldAt=performance.now()+25;
        }
      }
    }
    if(row!==size||used)throw Error('visual_incomplete_frame');
  }finally{await reader.cancel().catch(()=>{});}
}
