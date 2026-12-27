// SPDX-License-Identifier: GPL-3.0-only
// Portable design references and read-only, size-checked candidate inspection.
import {checkedArchive} from './chromove-wt-archive.mjs';
import {canvas,download} from './chromove-design-io.mjs';

const encoder=new TextEncoder();
const maxSide=4096,maxPng=64*1024*1024;
const sig=[137,80,78,71,13,10,26,10];
const noPaths=/^[a-zA-Z0-9_-]{1,100}$/;
const dimensions=(w,h)=>Number.isInteger(w)&&Number.isInteger(h)&&w>=4&&h>=4&&w<=maxSide&&h<=maxSide;
export async function referenceDigest(bytes){
  const value=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(value),x=>x.toString(16).padStart(2,'0')).join('');
}
const digest=value=>referenceDigest(encoder.encode(JSON.stringify(value)));

export async function referenceManifest(origin,draft){
  if(!noPaths.test(origin.id)||!noPaths.test(draft.id)||!dimensions(draft.width,draft.height)||
      !Number.isSafeInteger(origin.revision)||origin.revision<0||!Number.isSafeInteger(draft.version)||draft.version<1)
    throw Error('参考包需要稳定的工程、已保存稿件与画布尺寸');
  const mapping=await digest([draft.modelSha256,draft.uvSha256,draft.width,draft.height,draft.frame,
    draft.edges??[],draft.faces.map(x=>[x.id,x.target,x.designUv,x.coverage])]);
  return {schema:'Chromove.SurfaceDesign.Reference/v1',project:origin.id,revision:origin.revision,
    draft:draft.id,draftVersion:draft.version,canvas:[draft.width,draft.height],mapping,
    model:draft.modelSha256,uv:draft.uvSha256,origin:'top-left',extent:[0,0,draft.width,draft.height],
    replacement:'replacement.png',maskMeaning:'selected-surface-footprint-not-write-permit',
    placement:{crop:[0,0,draft.width,draft.height],output:[draft.width,draft.height],padding:[0,0,0,0]}};
}

function region(value,n){return Array.isArray(value)&&value.length===n&&value.every(Number.isSafeInteger);}
export function candidatePlacement(manifest,active,pngSize){
  const fields=['schema','project','revision','draft','draftVersion','mapping','canvas','model','uv','origin','extent'];
  if(fields.some(key=>JSON.stringify(manifest?.[key])!==JSON.stringify(active[key])))
    throw Error('参考包对应旧修订、其他稿件或不同映射，不可覆盖当前稿');
  const {crop,output,padding}=manifest.placement??{},[w,h]=active.canvas;
  if(!region(crop,4)||!region(output,2)||!region(padding,4))throw Error('缺少明确的裁切、缩放或补边记录');
  const [x,y,cw,ch]=crop,[ow,oh]=output,[l,t,r,b]=padding;
  if(cw<=0||ch<=0||x<0||y<0||x+cw>w||y+ch>h||!dimensions(ow,oh)||padding.some(n=>n<0||n>maxSide)||
     !region(pngSize,2)||pngSize[0]!==ow||pngSize[1]!==oh||ow-l-r<=0||oh-t-b<=0)
    throw Error('导回图片尺寸或画幅范围不符合参考包；不会自动拉伸');
  const uw=ow-l-r,vh=oh-t-b;
  if(Math.abs(uw*ch-vh*cw)>Math.max(cw,ch))throw Error('导回图片比例改变，不能恢复到原画面');
  return {source:[l,t,uw,vh],dest:crop,cropped:crop.some((v,i)=>v!==active.extent[i])};
}

export async function pngSize(blob){
  if(blob.size>maxPng||blob.size<33)throw Error('导回 PNG 大小不在范围内');
  const data=new Uint8Array(await blob.slice(0,33).arrayBuffer());
  if(sig.some((n,i)=>data[i]!==n)||data.slice(12,16).join(',')!=='73,72,68,82')throw Error('请使用原尺寸 PNG');
  const v=new DataView(data.buffer),size=[v.getUint32(16),v.getUint32(20)];
  if(v.getUint32(8)!==13||!dimensions(...size))throw Error('PNG 尺寸不受支持');
  return size;
}

async function singlePngBytes(blob){
  // A preview is one PNG, never the first frame of an APNG nor a prefix of
  // concatenated images. Canvas decode validates image bytes afterward.
  const bytes=await blob.arrayBuffer(),v=new DataView(bytes);
  let chunks=0;
  for(let at=8;at+12<=v.byteLength;){
    const size=v.getUint32(at),kind=v.getUint32(at+4),end=at+size+12;
    if(++chunks>4096||end>v.byteLength||[0x6163544c,0x6663544c,0x66644154].includes(kind))break;
    if(kind===0x49454e44){
      if(size===0&&end===v.byteLength)return bytes;
      break;
    }
    at=end;
  }
  throw Error('请提供一张完整的静态 PNG，不接受多帧、拼接或多图文件');
}

function plot(ctx,draft,piece,uv){
  piece.forEach((weights,i)=>{
    const u=weights.reduce((n,w,j)=>n+w*uv[j][0],0)*draft.width;
    const v=weights.reduce((n,w,j)=>n+w*uv[j][1],0)*draft.height;
    i?ctx.lineTo(u,v):ctx.moveTo(u,v);
  });ctx.closePath();
}
function geometries(draft){
  const mask=canvas(draft.width,draft.height),m=mask.getContext('2d');
  const lettering=canvas(draft.width,draft.height),g=lettering.getContext('2d');
  m.fillStyle='white';
  for(const f of draft.faces){
    for(const piece of f.coverage){m.beginPath();plot(m,draft,piece,f.designUv);m.fill();}
  }
  g.lineWidth=Math.min(4,Math.max(1,draft.width/1024));
  for(const e of draft.edges??[]){
    g.strokeStyle=e.kind==='fold'?'#f4ad53':e.kind==='virtual'?'#26bd9a':'#9955d4';
    g.setLineDash(e.kind==='fold'?[]:[g.lineWidth*3,g.lineWidth*2]);
    g.beginPath();g.moveTo(e.from[0]*draft.width,e.from[1]*draft.height);
    g.lineTo(e.to[0]*draft.width,e.to[1]*draft.height);g.stroke();
  }
  return {mask,lettering};
}
async function bytesOf(image){
  const blob=await new Promise(resolve=>image.toBlob(resolve,'image/png'));
  if(!blob)throw Error('参考图 PNG 编码失败');
  return new Uint8Array(await blob.arrayBuffer());
}
export async function downloadReferencePack(origin,draft,{signal}={}){
  const manifest=await referenceManifest(origin,draft);
  signal?.throwIfAborted();
  const {mask,lettering}=geometries(draft);
  const template=canvas(draft.width,draft.height),ctx=template.getContext('2d');
  ctx.drawImage(mask,0,0);
  ctx.globalCompositeOperation='source-in';ctx.fillStyle='#bed8df';ctx.fillRect(0,0,draft.width,draft.height);
  ctx.globalCompositeOperation='source-over';ctx.drawImage(lettering,0,0);
  const response=await fetch('/api/projects/'+encodeURIComponent(origin.id)+'/paint/image-export',{method:'POST',
    signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:origin.revision,documentId:draft.imageDocumentId,outputSpace:'srgb'})});
  if(!response.ok)throw Error('未能读取同修订的无光照源稿');
  const png=await response.blob();
  const size=await pngSize(png);
  if(JSON.stringify(size)!==JSON.stringify(manifest.canvas))throw Error('参考包源稿未保留准确画布尺寸');
  const names=['manifest.json','design-srgb.png','template.png','selection-alpha.png','folds-and-guides.png','README.txt'];
  const zip=checkedArchive(names);
  await zip.add(names[0],encoder.encode(JSON.stringify(manifest,null,2)));
  await zip.add(names[1],new Uint8Array(await png.arrayBuffer()));
  await zip.add(names[2],await bytesOf(template));
  await zip.add(names[3],await bytesOf(mask));
  await zip.add(names[4],await bytesOf(lettering));
  await zip.add(names[5],encoder.encode('保留 manifest.json 和当前工程修订。可选一张 replacement.png 做读回检查。透明选区仅指原面覆盖，不代表共享／保护已清除，也不是游戏材质 Alpha。\n'));
  signal?.throwIfAborted();
  const archive=await zip.finish();
  signal?.throwIfAborted();
  download(archive,'Chromove-D2-'+draft.id+'-reference.zip');
  return manifest;
}

export async function inspectReferenceCandidate(origin,draft,manifest,png){
  const sourceSize=await pngSize(png),active=await referenceManifest(origin,draft),placement=candidatePlacement(manifest,active,sourceSize);
  const sourceSha256=await referenceDigest(await singlePngBytes(png));
  // Crop in source pixels before resizing. drawImage's source rectangle alone
  // lets interpolation sample the discarded padding at the scaled crop edge.
  const {mask}=geometries(draft),image=await createImageBitmap(png,...placement.source);
  try{
    const restored=canvas(...active.canvas),ctx=restored.getContext('2d');
    ctx.drawImage(image,...placement.dest);
    ctx.globalCompositeOperation='destination-in';ctx.drawImage(mask,0,0);
    const rgba=ctx.getImageData(0,0,...active.canvas).data;
    let visible=0;
    for(let i=3;i<rgba.length;i+=4)if(rgba[i])++visible;
    if(!visible)throw Error('图全透明或与可画选区没有交集，不可覆盖');
    return {placement,visible,preview:restored,sourceSize,sourceSha256};
  }finally{image.close();}
}

function pngBase64(blob){
  return new Promise((yes,no)=>{
    const reader=new FileReader();reader.onload=()=>yes(String(reader.result).split(',')[1]);
    reader.onerror=()=>no(Error('读取回读图失败'));reader.readAsDataURL(blob);
  });
}
async function verifiedReferencePreview(origin,manifest,candidate,{signal}){
  const blob=await new Promise(resolve=>candidate.preview.toBlob(resolve,'image/png'));
  if(!blob||blob.size>24*1024*1024)throw Error('回读图无法保存为 24 MiB 内的独立 PNG');
  const [restoredSha256,data]=await Promise.all([blob.arrayBuffer().then(referenceDigest),pngBase64(blob)]);
  signal?.throwIfAborted();
  const request={revision:origin.revision,manifest,sourceSize:candidate.sourceSize,sourceSha256:candidate.sourceSha256,restoredSha256,data};
  const response=await fetch('/api/projects/'+encodeURIComponent(origin.id)+'/surface-design/reference-verify',{
    method:'POST',headers:{'Content-Type':'application/json','X-Chromove-Reference':'verify-preview'},body:JSON.stringify(request),signal,
  });
  if(!response.ok)throw Error((await response.json()).error||'只读预览无法与当前工程核验');
  const verification=response.headers.get('X-Chromove-Reference-Verification'),approved=await response.blob();
  if(!verification||response.headers.get('X-Paint-Revision')!==String(origin.revision)||
     response.headers.get('X-Restored-Sha256')!==restoredSha256||approved.size!==blob.size||
     Number(response.headers.get('X-Restored-Visible-Pixels'))!==candidate.visible||
     await referenceDigest(await approved.arrayBuffer())!==restoredSha256)
    throw Error('返回的回读预览与本地候选不符，未新增图层');
  signal?.throwIfAborted();
  return {request,verification,approved};
}

export function mountReferencePack({panel,bar,project,current,visible,signal,commit}){
  const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
  const button=(text,fn)=>Object.assign(node('button',text),{type:'button',onclick:fn});
  const select=Object.assign(node('input'),{type:'file',accept:'.json,.png,application/json,image/png',multiple:true,hidden:true});
  select.setAttribute('aria-label','参考包回读文件');
  const note=node('output');note.setAttribute('role','status');
  const shown=node('figure');shown.hidden=true;shown.style.margin='6px 0';
  let active=null,token=null,reviewed=null,applying=false;
  const start=button('导出设计参考包',()=>void operation('export'));
  const read=button('回读参考换稿',()=>{select.value='';select.click();});
  const apply=button('确认新增回读图层',()=>void save());
  const name=Object.assign(node('input'),{type:'text',maxLength:64});
  name.setAttribute('aria-label','回读图层名称');
  const approval=node('div');approval.hidden=true;
  approval.append(name,apply,node('p','只新增一张可移动图层，放在现有图层下方；不覆盖锁定内容，不改变游戏贴图。仅使用单幅图，先在外部拆开拼图。'));
  bar.append(start,read,select);panel.append(note,shown,approval);
  select.onchange=()=>void operation('inspect');
  function clear(){
    active?.abort();active=null;token=null;reviewed=null;approval.hidden=true;
    shown.replaceChildren();shown.hidden=true;note.textContent='';
  }
  function reconcile(draft,revision){
    start.disabled=read.disabled=!draft?.imageDocumentId||applying;
    if(token&&(!draft||token!==[draft.id,draft.version,revision].join(':')))clear();
  }
  async function save(){
    if(!reviewed||!commit||applying||!visible())return;
    const row=reviewed,origin=project.origin(),d=current(),label=name.value.trim();
    if(!label){note.textContent='请填写回读图层名称';return;}
    if(!d||origin?.id!==row.origin.id||origin.revision!==row.origin.revision||d.id!==row.draftId||d.version!==row.version){
      clear();note.textContent='工程或参考稿已变化，请重新导出并回读';return;
    }
    applying=true;start.disabled=read.disabled=apply.disabled=name.disabled=true;
    note.textContent='正在核对同一 PNG、修订与选区，并新增一张可编辑图层…';
    try{
      if(reviewed!==row||!visible())throw Error('回读预览已关闭，未新增图层');
      const result=await commit(row.origin,{...row.request,verification:row.verification,name:label,confirmed:true});
      if(result?.saved!==true||result.applied!==false||result.restoredSha256!==row.request.restoredSha256||
         result.draftId!==row.draftId||result.document?.revision!==row.origin.revision+1||!result.layerId)
        throw Error('未收到确切新增回执，请核对当前稿和历史记录，不要重复提交');
      if(visible()&&project.origin()?.id===row.origin.id&&current()?.id===row.draftId){
        clear();note.textContent='已新增「'+label+'」· 可编辑，可一次撤销；未回贴到游戏贴图。';
      }
    }catch(error){
      if(visible()&&project.origin()?.id===row.origin.id&&current()?.id===row.draftId)
        note.textContent=error.message||'回读图层未能保存';
    }finally{
      applying=false;apply.disabled=name.disabled=false;reconcile(current(),project.origin()?.revision);
    }
  }
  async function operation(kind){
    const d=current(),o=project.origin();
    if(!d||!o||!visible()||applying)return;
    clear();
    const signalHolder=active=new AbortController();
    token=[d.id,d.version,o.revision].join(':');
    const canReport=()=>active===signalHolder&&visible()&&project.origin()?.id===o.id&&project.origin()?.revision===o.revision&&current()?.id===d.id;
    note.textContent=kind==='export'?'生成同尺寸参考包…':'核对参考稿的尺寸、修订及选区…';
    try{
      if(kind==='export'){
        await downloadReferencePack(o,d,{signal:signalHolder.signal});
        if(canReport())note.textContent='已整理参考 ZIP：含同修订 PNG、画布定位和独立选区。';
      }else{
        const files=Array.from(select.files??[]);
        const m=files.find(f=>f.name==='manifest.json'),p=files.find(f=>/\.png$/i.test(f.name));
        if(files.length!==2||!m||!p||m.size>32*1024)throw Error('解压参考包，选择 manifest.json 和一张替换 PNG。');
        const manifest=JSON.parse(await m.text()),candidate=await inspectReferenceCandidate(o,d,manifest,p);
        const label=node('figcaption',`回读预览 · ${candidate.visible} 个非透明像素位于选区。未修改设计稿或游戏贴图。`);
        if(!canReport())return;
        if(commit){
          const verified=await verifiedReferencePreview(o,manifest,candidate,{signal:signalHolder.signal});
          if(!canReport())return;
          const image=await createImageBitmap(verified.approved);
          try{
            if(!canReport())return;
            const c=candidate.preview.getContext('2d');c.globalCompositeOperation='source-over';
            c.clearRect(0,0,candidate.preview.width,candidate.preview.height);c.drawImage(image,0,0);
          }finally{image.close();}
          reviewed={origin:o,draftId:d.id,version:d.version,request:verified.request,verification:verified.verification};
          name.value='回读 · '+(String(d.name??'设计稿')).slice(0,58);approval.hidden=false;
        }
        Object.assign(candidate.preview.style,{display:'block',maxWidth:'100%',maxHeight:'260px'});
        shown.replaceChildren(candidate.preview,label);shown.hidden=false;
        note.textContent='比例与修订匹配。未写入工程'+(reviewed?'；如需保留，先明确确认新增图层。':'。');
      }
    }catch(error){if(canReport())note.textContent=error.message||'设计参考处理失败';}
    finally{if(active===signalHolder)active=null;}
  }
  signal.addEventListener('abort',clear,{once:true});
  return {clear,reconcile};
}
