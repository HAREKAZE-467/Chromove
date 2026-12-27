// SPDX-License-Identifier: GPL-3.0-only
// Reuse the existing texture-cache budget, validation, purge and LRU.
// Only previously verified, completed, saved sRGB frames enter this path.
import {createGzip,gunzip} from 'node:zlib';
import {promisify} from 'node:util';
import {freemem} from 'node:os';
import {createHash} from 'node:crypto';
const inflate=promisify(gunzip);
const idOf=s=>createHash('sha256').update(JSON.stringify(['d324-saved-v1',s.scope,s.keys])).digest('hex');
export function savedPreviews(disk){
  let timer,writer,epoch=0;
  const enabled=disk&&process.env.CHROMOVE_PREVIEW_DISK!=='0';
  function cancel(){
    clearTimeout(timer);
    epoch++;
    writer?.destroy();
    writer=null;
  }
  async function read(stamp,signal){
    if(!enabled||freemem()<1024**3)return;
    const rev=epoch;
    const packet=await disk.read(idOf(stamp));
    signal.throwIfAborted();
    if(!packet||packet.length>72*1024*1024||rev!==epoch)return;
    const length=stamp.width*stamp.height*4;
    const raw=await inflate(packet,{maxOutputLength:length,chunkSize:256*1024}).catch(()=>null);
    signal.throwIfAborted();
    if(raw?.length!==length||rev!==epoch)return;
    return {chunks:[raw],length,tileStamp:stamp};
  }
  function schedule(frame){
    if(!enabled||!frame.tileStamp||freemem()<1536*1024**2)return;
    cancel();
    const rev=epoch;
    timer=setTimeout(()=>{
      timer=null;
      if(rev!==epoch||freemem()<1536*1024**2)return;
      const stream=writer=createGzip({level:1,chunkSize:256*1024});
      const blocks=[];
      stream.on('error',()=>{if(writer===stream)writer=null;});
      stream.on('data',block=>blocks.push(block));
      stream.once('end',()=>{
        if(rev!==epoch)return;
        writer=null;
        void disk.save(idOf(frame.tileStamp),Buffer.concat(blocks));
      });
      let i=0;
      function feed(){
        if(rev!==epoch)return;
        while(i<frame.chunks.length){
          if(!stream.write(frame.chunks[i++])){
            stream.once('drain',feed);return;
          }
        }
        stream.end();
      }
      feed();
    },2000).unref();
  }
  return {read,schedule,cancel};
}