const rate=48000;
const bytes=(n,size=1)=>Uint8Array.from({length:size},(_,i)=>Math.floor(n/256**(size-i-1))&255);
function element(id,body){
  const data=typeof body==='string'?new TextEncoder().encode(body):body;
  const length=data instanceof Blob?data.size:data.length;
  let n=1;
  while(length>=128**n-1)n++;
  return new Blob([bytes(id,Math.ceil(id.toString(16).length/2)),bytes(128**n+length,n),data]);
}
const group=(id,...children)=>element(id,new Blob(children));
const num=(id,n)=>element(id,bytes(n,Math.max(1,Math.ceil(n.toString(16).length/2))));
export function webm(width,height,fps,count,packets,durationFrames=count){
  const header=group(0x1a45dfa3,num(0x4286,1),num(0x42f7,1),num(0x42f2,4),num(0x42f3,8),
    element(0x4282,'webm'),num(0x4287,2),num(0x4285,2));
  const duration=new DataView(new ArrayBuffer(8));duration.setFloat64(0,durationFrames*1000/fps);
  const info=group(0x1549a966,num(0x2ad7b1,1000000),element(0x4d80,'Chromove'),element(0x5741,'Chromove'),
    element(0x4489,new Uint8Array(duration.buffer)));
  const sampleRate=new DataView(new ArrayBuffer(8));sampleRate.setFloat64(0,rate);
  const sound=packets.length?[group(0xae,num(0xd7,2),num(0x73c5,2),num(0x83,2),element(0x86,'A_OPUS'),
    element(0x63a2,Uint8Array.of(79,112,117,115,72,101,97,100,1,2,56,1,128,187,0,0,0,0,0)),
    num(0x56aa,6500000),num(0x56bb,80000000),group(0xe1,element(0xb5,new Uint8Array(sampleRate.buffer)),num(0x9f,2)))]:[];
  const tracks=group(0x1654ae6b,group(0xae,num(0xd7,1),num(0x73c5,1),num(0x83,1),num(0x23e383,Math.round(1e9/fps)),
    element(0x86,'V_VP8'),group(0xe0,num(0xb0,width),num(0xba,height))),...sound);
  const parts=[info,tracks],cues=[];
  let offset=info.size+tracks.size,blocks=[],start=0,written=0;
  let cursor=0;
  function drain(before){
    while(cursor<packets.length){
      const {data,time}=packets[cursor],ms=Math.round((time-packets[0].time)/1000);
      if(ms>=before)break;
      if(ms-start>30000){flush(false);start=ms;}
      blocks.push(element(0xa3,new Blob([bytes(130),bytes(ms-start,2),bytes(128),data])));
      cursor++;
    }
  }
  function flush(cue=true){
    if(!blocks.length)return;
    const cluster=group(0x1f43b675,num(0xe7,start),...blocks);
    parts.push(cluster);if(cue)cues.push(group(0xbb,num(0xb3,start),group(0xb7,num(0xf7,1),num(0xf1,offset))));
    offset+=cluster.size;blocks=[];
  }
  return {
    output(chunk){
      const time=Math.round(chunk.timestamp/1000),key=chunk.type==='key';
      drain(time);
      if(key){flush();start=time;}
      const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);
      blocks.push(element(0xa3,new Blob([bytes(129),bytes(time-start,2),bytes(key?128:0),data])));
      written++;
    },
    finish(){
      drain(Infinity);flush();
      if(written!==count)throw Error('视频编码丢帧，请改用 PNG 序列');
      return new Blob([header,group(0x18538067,...parts,group(0x1c53bb6b,...cues))],{type:'video/webm'});
    }
  };
}


// Capture rate need not equal playback rate. Keep real presentation timestamps
// even when a long WebGL frame stalls the compositor.
export async function lessonEncoder(width,height,fps=24){
  const config={codec:'vp8',width,height,framerate:fps,bitrate:7000000,latencyMode:'realtime'};
  if(!globalThis.VideoEncoder||!(await VideoEncoder.isConfigSupported(config)).supported)throw Error('浏览器不支持 VP8');
  let error,last=-1,size=0;
  const chunks=[],encoder=new VideoEncoder({output(c){
    size+=c.byteLength;
    if(size>256*1024*1024)error=Error('视频超过 256 MiB，请分段录制');
    else chunks.push(c);
  },error:e=>{error=e;}});
  encoder.configure(config);
  return {
    async add(source,time){
      if(error)throw error;
      const i=Math.round(time*fps/1000);
      if(i<=last)return;
      const frame=new VideoFrame(source,{timestamp:Math.round(i*1e6/fps)});
      try{encoder.encode(frame,{keyFrame:last<0||Math.floor(last/(2*fps))!==Math.floor(i/(2*fps))});}
      finally{frame.close();}
      last=i;
      if(encoder.encodeQueueSize>5)await encoder.flush();
    },
    close(){if(encoder.state!=='closed')encoder.close();},
    async finish(){
      try{await encoder.flush();}finally{this.close();}
      if(error||!chunks.length)throw error||Error('没有可用的视频帧');
      const mux=webm(width,height,fps,chunks.length,[],last+1);
      for(const c of chunks)mux.output(c);
      const a=document.createElement('a');
      a.href=URL.createObjectURL(mux.finish());a.download='lesson.webm';a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
      return a.href;
    }
  };
}
