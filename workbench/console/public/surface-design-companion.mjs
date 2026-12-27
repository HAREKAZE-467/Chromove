// SPDX-License-Identifier: GPL-3.0-only
import {renderChannel} from './paint-live-raster.mjs';
import {mountChartQuality} from './surface-design-quality.mjs';
import {mountChartVisibility} from './surface-design-visibility.mjs';
import {mountReferencePack} from './surface-design-reference-pack.mjs';
const node=(tag,label='')=>Object.assign(document.createElement(tag),{textContent:label});
const control=(label,onclick)=>Object.assign(node('button',label),{type:'button',onclick});
const option=(label,value)=>Object.assign(node('option',label),{value});
function shape(ctx,points,w,h){
  ctx.beginPath();
  points.forEach(([u,v],i)=>i?ctx.lineTo(u*w,v*h):ctx.moveTo(u*w,v*h));
  ctx.closePath();
}
// Plot saved clipped triangles for presentation; no mapping, coverage or protection is computed here.
const samplePiece=(piece,uv)=>piece.map(weights=>[0,1].map(axis=>
  weights.reduce((sum,n,i)=>sum+n*uv[i][axis],0)));
function outline(canvas,draft){
  const max=Math.min(680/draft.width,460/draft.height,1);
  const w=canvas.width=Math.max(1,Math.round(draft.width*max));
  const h=canvas.height=Math.max(1,Math.round(draft.height*max)),ctx=canvas.getContext('2d');
  ctx.fillStyle='#22252b';ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#285b73';ctx.strokeStyle='#75d9ff';ctx.lineWidth=1;
  for(const face of draft.faces)for(const piece of face.coverage){
    shape(ctx,samplePiece(piece,face.designUv),w,h);ctx.fill();ctx.stroke();
  }
  for(const edge of draft.edges??[]){
    ctx.setLineDash(edge.kind==='fold'?[]:[5,4]);
    ctx.strokeStyle=edge.kind==='fold'?'#ffb55d':edge.kind==='virtual'?'#82e1a1':'#cfb0ff';
    ctx.beginPath();ctx.moveTo(edge.from[0]*w,edge.from[1]*h);ctx.lineTo(edge.to[0]*w,edge.to[1]*h);ctx.stroke();
  }
}
async function json(response){
  const value=await response.json();
  if(!response.ok)throw Error(value.error||'参考不可用');
  return value;
}
function cropRegions(ctx,draft,slot,size){
  ctx.strokeStyle='#68f5e0';ctx.lineWidth=2;let clipped=false;
  for(const face of draft.faces)if(face.target===slot)for(const piece of face.coverage){
    const points=samplePiece(piece,face.gameUv);
    if(points.flat().some(n=>n<0||n>1)){clipped=true;continue;} // reference is not a tiled view
    shape(ctx,points,size,size);ctx.stroke();
  }
  return clipped;
}
export function mountSurfaceDesignCompanion({ctx,bridge,stage,board,canSwitch,signal,refresh}){
  const {project,host,tools}=ctx;
  const modes=node('span');modes.setAttribute('role','group');modes.setAttribute('aria-label','二维视图');
  Object.assign(modes.style,{display:'inline-flex',gap:'4px'});
  const original=control('原始 UV',()=>switchTo('uv'));
  const designs=control('表面设计稿',()=>switchTo('draft'));
  modes.append(original,board.toggle,designs);tools.prepend(modes);
  board.toggle.onclick=()=>switchTo(board.open()?'uv':'board');
  original.title='在原游戏 UV 上显示及编辑当前贴图组';
  const panel=node('section');panel.className='surface-design-companion';panel.hidden=true;
  panel.setAttribute('aria-label','二维表面设计稿');
  Object.assign(panel.style,{flex:'1',minHeight:'0',overflow:'auto',padding:'9px'});
  host.insertBefore(panel,stage);
  const bar=node('div');bar.className='editor-toolbar';
  const pick=node('select');pick.setAttribute('aria-label','二维设计稿');pick.dataset.noCustomSelect='';
  const currentRef=node('select');currentRef.setAttribute('aria-label','参考贴图组');currentRef.dataset.noCustomSelect='';
  const showRef=control('读取原 UV 参考',()=>void loadReference());
  const open=control('打开选中稿件',()=>{const d=current();if(d)void bridge.reopenSurfaceDesign?.(d.id).catch(ctx.error);});
  bar.append(pick,open,currentRef,showRef);
  const note=node('output');note.setAttribute('role','status');
  const scheme=node('p','浅蓝可画范围 · 橙色真实折边 · 紫色虚线指定切边 · 绿色虚线虚拟对位 · 空白无接收面');
  const chart=node('canvas');chart.setAttribute('aria-label','二维源稿轮廓');
  const ref=node('figure');ref.hidden=true;ref.style.margin='8px 0';
  const texture=node('canvas');texture.setAttribute('aria-label','当前游戏 UV 颜色和保护参考');
  for(const c of [chart,texture])Object.assign(c.style,{display:'block',maxWidth:'100%',width:'auto',height:'auto',marginInline:'auto'});
  const refLegend=node('figcaption');
  ref.append(texture,refLegend);panel.append(bar,note,scheme,chart,ref);
  let mode='uv',seen=null,activeId=null,shown=true,drawn=null,references=null,request=null,token=null;
  const list=()=>project.document?.paint.surfaceDesigns??[];
  const current=()=>list().find(d=>d.id===activeId);
  const visibleDraft=()=>shown&&mode==='draft';
  const quality=mountChartQuality({panel,bar,chart,project,current,visible:visibleDraft,signal,outline});
  const visibility=mountChartVisibility({panel,bar,project,current,visible:visibleDraft,signal,
    pose:bridge.surfaceVisibilityPose,locate:bridge.locateSurfaceVisibilityFace});
  const referencesIO=mountReferencePack({panel,bar,project,current,visible:visibleDraft,signal,commit:bridge.commitSurfaceReferenceLayer});
  function dropReference(){
    request?.abort();request=null;references=null;ref.hidden=true;texture.width=texture.height=1;
  }
  function prime(){
    if(!shown||mode!=='draft')return;
    const now=project.origin();
    if(now?.id!==seen){seen=now?.id;activeId=null;drawn=null;dropReference();}
    if(!current())activeId=list()[0]?.id??null;
    const d=current();quality.reconcile(d,now?.revision);referencesIO.reconcile(d,now?.revision);visibility.reconcile(d,now?.revision);
    const rows=JSON.stringify(list().map(x=>[x.id,x.name,x.version]));
    if(rows!==token){
      token=rows;pick.replaceChildren(...list().map(x=>option(x.name+' · v'+x.version,x.id)));
    }
    pick.value=activeId??'';pick.disabled=!d;open.disabled=!d||!bridge.reopenSurfaceDesign;
    chart.hidden=scheme.hidden=!d;
    const mapKey=d&&[d.id,d.version].join(':');
    if(mapKey!==drawn){
      drawn=mapKey;dropReference();
      if(d){outline(chart,d);currentRef.replaceChildren(...[...new Set(d.faces.map(f=>f.target))].map(t=>option(t,t)));}
    }
    currentRef.disabled=showRef.disabled=!d||!currentRef.value;
    if(references&&references.revision!==now?.revision)dropReference();
    if(!request)note.textContent=!d?'还没有保存的设计稿。可在三维选区中展开并保存。':
      d.width+' × '+d.height+' · '+(d.outputs?.length?'已有回贴':'未应用草稿')+' · 这里只预览，不操作原贴图';
  }
  function switchTo(next){
    if(next===mode)return;
    if(!canSwitch()||board.busy()){ctx.error(Error('请先完成或取消当前编辑'));return;}
    if(!board.setOpen(next==='board'))return;
    mode=next;
    panel.hidden=next!=='draft';stage.hidden=next!=='uv';
    host.dataset.surfaceCompanionMode=mode;
    original.setAttribute('aria-pressed',String(next==='uv'));
    designs.setAttribute('aria-pressed',String(next==='draft'));
    if(next!=='draft'){dropReference();quality.clear();referencesIO.clear();visibility.clear();}
    prime();refresh();
  }
  host.dataset.surfaceCompanionMode=mode;
  original.setAttribute('aria-pressed','true');designs.setAttribute('aria-pressed','false');
  pick.onchange=()=>{activeId=pick.value;prime();};
  currentRef.onchange=dropReference;
  async function loadReference(){
    const draft=current(),origin=project.origin(),slot=currentRef.value;
    if(!draft||!slot||!origin||mode!=='draft')return;
    dropReference();
    const work=request=new AbortController();
    const live=()=>shown&&mode==='draft'&&request===work&&!work.signal.aborted&&
      project.origin()?.id===origin.id&&project.origin().revision===origin.revision&&current()?.id===draft.id;
    const base='/api/projects/'+encodeURIComponent(origin.id);
    try{
      note.textContent='正在核验原模型和 UV 指纹…';
      const binding=await json(await fetch(base+'/surface-design/binding',{signal:work.signal}));
      if(!live())return;
      if(binding.revision!==origin.revision||binding.modelSha256!==draft.modelSha256||binding.uvSha256!==draft.uvSha256)
        throw Error('原模型或 UV 已变化，不能给旧稿显示新模型纹理');
      const side=256;
      const reply=await fetch(base+'/paint/live',{method:'POST',headers:{'Content-Type':'application/json'},signal:work.signal,
        body:JSON.stringify({revision:origin.revision,resolution:side,textureSet:slot,tileBase:true,format:'pbr8'})});
      if(!reply.ok||reply.headers.get('X-Paint-Revision')!==String(origin.revision))throw Error('未取得同修订的贴图颜色');
      const pixels=new Uint8Array(await reply.arrayBuffer());
      if(pixels.length!==side*side*15)throw Error('贴图颜色尺寸不一致');
      if(!live())return;
      let protection=null;
      // The exact, material-bound original atlas is read through Rust.
      // If that scoped registration isn't available, keep the color preview.
      try{
        const params=new URLSearchParams({revision:String(origin.revision),draftId:draft.id,target:slot});
        const g=await fetch(base+'/surface-design/reference-guide?'+params,{signal:work.signal});
        if(g.ok&&g.headers.get('X-Paint-Revision')===String(origin.revision)&&
            g.headers.get('X-Model-Sha256')===draft.modelSha256&&g.headers.get('X-UV-Sha256')===draft.uvSha256){
          protection=await createImageBitmap(await g.blob());
          if(protection.width!==1024||protection.height!==1024){protection.close();protection=null;}
        }
      }catch{if(!live())return;}
      if(!live()){protection?.close();return;}
      texture.width=texture.height=512;
      const source=node('canvas');source.width=source.height=side;
      const c=source.getContext('2d');c.putImageData(new ImageData(renderChannel(pixels,side,'color'),side,side),0,0);
      const out=texture.getContext('2d');out.drawImage(source,0,0,512,512);
      const clipped=cropRegions(out,draft,slot,512);
      if(protection){out.drawImage(protection,0,0,512,512);protection.close();}
      refLegend.textContent=slot+' · 当前工作台颜色（R'+origin.revision+'） · 青线为本稿在原 UV 的范围'+(clipped?'（跨平铺边界未画）':'')
        +(protection?' · 橙色为登记 UV 保护区，红色为共享冲突候选':' · 此贴图组没有可核实的保护图，不能视为可写');
      ref.dataset.verifiedProtection=String(!!protection);ref.hidden=false;
      references={revision:origin.revision};note.textContent='原 UV 参考仅供查看，不改贴图，也不替代应用冲突检查';
    }catch(error){if(live())note.textContent=error.message;}
    finally{if(request===work)request=null;}
  }
  function visible(value){shown=value;if(!shown){dropReference();quality.clear();referencesIO.clear();visibility.clear();}else prime();}
  signal.addEventListener('abort',dropReference,{once:true});
  return {active:()=>mode==='draft',prime,visible};
}
