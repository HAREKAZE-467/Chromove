// SPDX-License-Identifier: GPL-3.0-only
// The browser proposes an already restored, clipped PNG. This contract
// independently bounds it and checks alpha; it does not grant game UV writes.
import {inflateSync} from 'node:zlib';
import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {candidatePlacement,referenceManifest} from './public/surface-design-reference-pack.mjs';

export const referencePngLimit=24*1024*1024;
export const referenceRestoreLimit=referencePngLimit*4/3+40*1024;
const digest=/^[a-f0-9]{64}$/;
const stale=text=>Object.assign(Error(text),{status:409});
const invalid=text=>Object.assign(Error(text),{status:422});
export function referenceRestoreRequest(input,{commit=false}={}){
  const keys=['revision','manifest','sourceSize','sourceSha256','restoredSha256','data',
    ...(commit?['name','confirmed','verification']:[])];
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==keys.length||
     !keys.every(key=>Object.hasOwn(input,key))||!Number.isSafeInteger(input.revision)||input.revision<0||
     commit&&(input.confirmed!==true||typeof input.name!=='string'||!input.name.trim()||input.name.trim().length>64||
       /[\u0000-\u001f\u007f]/.test(input.name)||typeof input.verification!=='string')||
     typeof input.sourceSha256!=='string'||!digest.test(input.sourceSha256)||
     typeof input.restoredSha256!=='string'||!digest.test(input.restoredSha256)||
     typeof input.data!=='string'||input.data.length>referencePngLimit*4/3||input.data.length%4!==0)
    throw invalid('须明确确认新增图层，提供受限回读 PNG、画布记录及有效图层名称；不能指定或覆盖旧图层');
  const bytes=Buffer.from(input.data,'base64');
  if(!bytes.length||bytes.length>referencePngLimit||bytes.toString('base64')!==input.data||
      createHash('sha256').update(bytes).digest('hex')!==input.restoredSha256)
    throw invalid('回读 PNG 与已预览指纹不符或超过 24 MiB');
  const manifest=input.manifest;
  if(!manifest||typeof manifest!=='object'||Array.isArray(manifest)||typeof manifest.draft!=='string'||
     JSON.stringify(manifest).length>32*1024)
    throw invalid('没有有效的参考包清单');
  return {...input,...(commit?{name:input.name.trim()}:{}),bytes};
}

// Stateless, expiring receipt for the exact locally previewed asset. It does
// not authorize a write by itself: the commit still rechecks document state.
const receiptKey=randomBytes(32),windowMs=10*60*1000;
const signed=(id,request,expires)=>createHmac('sha256',receiptKey).update(JSON.stringify([
  'chromove.reference-readback.v1',id,request.revision,request.manifest,request.sourceSize,request.sourceSha256,
  request.restoredSha256,expires,
])).digest();
export function issueReferenceVerification(id,request){
  const expires=Date.now()+windowMs;
  return expires+'.'+signed(id,request,expires).toString('hex');
}
export function requireReferenceVerification(id,request){
  const token=/^([0-9]{13})\.([a-f0-9]{64})$/.exec(request.verification);
  if(!token)throw stale('没有有效的只读回读核验，请重新预览');
  const expires=Number(token[1]),now=Date.now();
  if(expires<now||expires>now+windowMs||!timingSafeEqual(Buffer.from(token[2],'hex'),signed(id,request,expires)))
    throw stale('回读核验已过期、候选像素已变化或不属于此稿，请重新预览');
}

function leftPaeth(a,b,c){
  const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);
  return pa<=pb&&pa<=pc?a:pb<=pc?b:c;
}

// Browser's restored canvas is always RGBA8, non-interlaced. Decode only
// alpha: the PNG byte filters predict each channel from that same channel.
// Rust intake separately verifies the complete PNG (CRC, structure and digest).
function alphaPlane(bytes,w,h){
  if(!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||bytes.length<45||
     bytes.readUInt32BE(8)!==13||bytes.toString('ascii',12,16)!=='IHDR'||
     bytes.readUInt32BE(16)!==w||bytes.readUInt32BE(20)!==h||
     bytes[24]!==8||bytes[25]!==6||bytes[26]!==0||bytes[27]!==0||bytes[28]!==0)
    throw invalid('回读后应为原画布尺寸、无交错的 RGBA PNG');
  const packed=[];
  let terminal=false,idatClosed=false;
  for(let at=33;at+12<=bytes.length;){
    const n=bytes.readUInt32BE(at),end=at+n+12,t=bytes.toString('ascii',at+4,at+8);
    if(end>bytes.length||['IHDR','acTL','fcTL','fdAT'].includes(t))throw invalid('不能回读多帧、拼接或损坏的 PNG');
    if(t==='IEND'){
      terminal=n===0&&end===bytes.length&&packed.length>0;
      break;
    }
    if(t==='IDAT'){
      if(idatClosed||packed.length>=4096)throw invalid('回读 PNG 数据分块次序异常或分块过多');
      packed.push(bytes.subarray(at+8,at+8+n));
    }else if(packed.length)idatClosed=true;
    at=end;
  }
  if(!terminal)throw invalid('回读 PNG 缺少有效且唯一的文件末尾标记');
  const row=w*4+1,expected=row*h;
  let data;
  try{data=inflateSync(Buffer.concat(packed),{maxOutputLength:expected});}
  catch{throw invalid('不能解码回读图的 Alpha');}
  if(data.length!==expected)throw invalid('回读图的像素数据长度异常');
  const alpha=new Uint8Array(w*h);
  for(let y=0;y<h;y++){
    const start=y*row,mode=data[start],at=y*w;
    if(mode>4)throw invalid('回读图的像素过滤器无效');
    for(let x=0;x<w;x++){
      const a=x?alpha[at+x-1]:0,b=y?alpha[at+x-w]:0,c=x&&y?alpha[at+x-w-1]:0;
      const predicted=mode===1?a:mode===2?b:mode===3?((a+b)>>1):mode===4?leftPaeth(a,b,c):0;
      alpha[at+x]=(data[start+x*4+4]+predicted)&255;
    }
  }
  return alpha;
}

// Rasterize per-row conservative footprints of the registered clipped draft
// triangles. A one-pixel boundary tolerance permits fractional Canvas alpha;
// no fill through gaps/seams or claims about UV protection is inferred.
function outlineFootprint(draft,w,h){
  const covered=new Uint8Array(w*h);let budget=0,pixels=0;
  for(const f of draft.faces)for(const piece of f.coverage){
    const q=piece.map(b=>[0,1].map(axis=>[w,h][axis]*b.reduce((n,v,i)=>n+v*f.designUv[i][axis],0)));
    const minY=Math.max(0,Math.floor(Math.min(...q.map(p=>p[1]))-.01));
    const maxY=Math.min(h-1,Math.ceil(Math.max(...q.map(p=>p[1]))+.01));
    budget+=maxY-minY+1;
    if(budget>4_194_304)throw invalid('稿件覆盖超出回读检查预算，请拆成多个稿件');
    for(let y=minY;y<=maxY;y++){
      const l=y-.01,r=y+1.01,x=[];
      for(let i=0;i<q.length;i++){
        const a=q[i],b=q[(i+1)%q.length];
        if(a[1]>=l&&a[1]<=r)x.push(a[0]);
        for(const t of [l,r])if((a[1]<t&&b[1]>t)||(a[1]>t&&b[1]<t))
          x.push(a[0]+((b[0]-a[0])*(t-a[1]))/(b[1]-a[1]));
      }
      if(!x.length)continue;
      const left=Math.max(0,Math.floor(Math.min(...x)-.01)),right=Math.min(w,Math.ceil(Math.max(...x)+.01));
      if(right>left){
        pixels+=right-left;
        if(pixels>134_217_728)throw invalid('稿件覆盖重叠超出回读检查预算，请拆成多个稿件');
        covered.fill(1,y*w+left,y*w+right);
      }
    }
  }
  return covered;
}

export async function verifyReferenceRestore(doc,input){
  if(doc.revision!==input.revision)throw stale('工程修订已变化，请导出新参考包后重新回读');
  const draft=doc.paint?.surfaceDesigns?.find(d=>d.id===input.manifest.draft);
  if(!draft?.imageDocumentId)throw stale('设计稿不存在或尚未绑定可编辑画布');
  const active=await referenceManifest(doc,draft);
  let placement;
  try{placement=candidatePlacement(input.manifest,active,input.sourceSize);}
  catch(error){throw stale(error.message);}
  const [w,h]=active.canvas,[l,t,cw,ch]=placement.dest;
  const alpha=alphaPlane(input.bytes,w,h),allowed=outlineFootprint(draft,w,h);
  let visible=0;
  for(let i=0;i<alpha.length;i++)if(alpha[i]){
    const x=i%w,y=Math.floor(i/w);
    if(x<l||x>=l+cw||y<t||y>=t+ch||!allowed[i])throw invalid('回读图在确认的画幅或原面选区之外，未新增图层');
    visible++;
  }
  if(!visible)throw invalid('图全透明或与可画选区没有交集，不可新增图层');
  return {draft,visible,placement,active};
}
