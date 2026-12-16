// SPDX-License-Identifier: GPL-3.0-only
// Model parameters never own the destination. Keep the complete target snapshot
// in the renderer; only {target,reference} is disclosed after review.
import {textureIntent,surfaceTarget,sameSurface,surfaceName,loadSurfaceTargets} from './chromove-texture-intent.mjs';
import {previewFrame} from './chromove-candidate.mjs';
const element=(tag,text,cls)=>{
  const e=document.createElement(tag);
  if(text)e.textContent=text;
  if(cls)e.className=cls;
  return e;
};
const enc=c=>c.toDataURL('image/png').split(',')[1];
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
export function pattern(p,aspect){
  const side=1024,w=Math.max(1,Math.round(side*Math.min(1,aspect))),h=Math.max(1,Math.round(side*Math.min(1,1/aspect)));
  const c=canvas(w,h),g=c.getContext('2d'),s=side/p.count;
  g.fillStyle=p.background;g.fillRect(0,0,w,h);
  g.beginPath();g.rect(0,0,w*(1-p.quietRight),h);g.clip();
  g.translate(w/2,h/2);g.rotate(p.angle*Math.PI/180);
  g.fillStyle=g.strokeStyle=p.foreground;
  const n=p.count+1;
  if(p.style==='solid')g.fillRect(-side,-side,side*2,side*2);
  if(p.style==='chevron'){
    g.lineWidth=s*.35;g.lineJoin='bevel';
    for(let i=-2*n;i<=2*n;i++){
      g.beginPath();g.moveTo(-side,i*s-side*.55);g.lineTo(0,i*s);
      g.lineTo(side,i*s-side*.55);g.stroke();
    }
  }else for(let i=-n;i<=n;i++){
    const x=i*s;
    if(p.style==='stripes')g.fillRect(x,-side,s/2,2*side);
    if(p.style==='grid'){
      g.fillRect(x,-side,s*.065,side*2);g.fillRect(-side,x,side*2,s*.065);
    }
    if(['checker','dots'].includes(p.style))for(let j=-n;j<=n;j++){
      if(p.style==='checker'&&(i+j)%2===0)g.fillRect(x,j*s,s+.15,s+.15);
      if(p.style==='dots'){g.beginPath();g.arc(x,j*s,s*.27,0,2*Math.PI);g.fill();}
    }
  }
  return c;
}
const validBounds=b=>Array.isArray(b)&&b.length===4&&b.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&b[2]>b[0]&&b[3]>b[1];
export function destination(hooks,layer,asset,file,text=''){
  const d=hooks.read();
  const b=hooks.selection?.();
  const bounds=validBounds(b)&&hooks.view?.()!=='asset'?[...b]:null;
  // Never expand an active selection to an entire surface.
  const intent=!bounds&&hooks.view?.()!=='asset'&&textureIntent(text);
  if(intent){
    const surface=surfaceTarget(d,intent);
    if(!surface)throw Error('请等待模型的可绘贴图加载完成，或明确指定当前贴图。');
    return {project:d.id,revision:d.revision,textureSet:d.textureSetName,surface,aspect:1,file,
      context:{target:intent,reference:!!file}};
  }
  const decal=!bounds&&layer?.image&&!layer.text?{id:layer.id,image:layer.image,name:layer.name}:null;
  const ref=decal?.image||(!bounds?asset:null);
  const picture=d.paint.assets[ref];
  return {project:d.id,revision:d.revision,textureSet:d.textureSetName,bounds,decal,ref,file,
    aspect:bounds?(b[2]-b[0])/(b[3]-b[1]):picture?.width&&picture.height?picture.width/picture.height:1,
    context:{target:bounds?'region':decal?'decal':'library',reference:!!(ref||file)}};
}
export function currentTarget(hooks,goal){
  const d=hooks.read();
  if(!d||d.id!==goal.project||d.revision!==goal.revision||d.textureSetName!==goal.textureSet)return false;
  if(goal.surface)return !hooks.selection?.()&&hooks.view?.()!=='asset'&&sameSurface(d,goal.surface);
  if(goal.bounds)return hooks.view?.()!=='asset'&&JSON.stringify(hooks.selection())===JSON.stringify(goal.bounds);
  if(goal.decal)return hooks.layer()===goal.decal.id&&d.paint.layers.some(l=>l.id===goal.decal.id&&l.image===goal.decal.image);
  return true;
}
export function regionPlacement(source,bounds){
  const [l,t,r,b]=bounds,w=r-l,h=b-t,side=Math.max(w,h);
  if(side<1/4096)throw Error('选区过小，候选仍可保存到素材库');
  const left=Math.min(l,1-side),top=Math.min(t,1-side),size=Math.max(source.width,source.height);
  const out=canvas(size,size);
  out.getContext('2d').drawImage(source,(l-left)/side*size,(t-top)/side*size,w/side*size,h/side*size);
  return {placement:{x:left+side/2,y:top+side/2,scale:side},data:enc(out)};
}
export function installCandidates(hooks){
  let preview=null,latest=null,writing=false;
  const retained=new Map();
  function clear(){
    if(preview)hooks.candidate(null);
    preview=null;latest=null;retained.clear();
  }
  function snap(file,text){
    const current=hooks.read().paint.layers.find(l=>l.id===hooks.layer()&&l.kind==='decal'&&!l.text);
    const goal=destination(hooks,current,hooks.asset?.()||null,file,text);
    if(!file&&latest&&currentTarget(hooks,latest.goal)&&latest.goal.context.target===goal.context.target&&
      latest.goal.ref===goal.ref&&JSON.stringify(latest.goal.bounds)===JSON.stringify(goal.bounds)){
      goal.prior=latest.source;goal.context.reference=true;
    }
    return goal;
  }
  function receive(card,goal,proposal){
    const note=element('p'),actions=element('div',null,'buttons');
    const ui=()=>card.isConnected&&hooks.read()?.id===goal.project;
    card.append(note,actions);
    function button(label,onclick,primary=false){
      const b=element('button',label,primary?'primary':'');
      b.type='button';actions.append(b);
      b.onclick=async()=>{
        if(!ui()||writing||b.disabled)return;
        b.disabled=true;
        try{await onclick();}catch(e){note.textContent=e.message||'本次操作未完成';}
        finally{b.disabled=false;}
      };
      return b;
    }
    function display(source,data,auto=false){
      if(!ui())return;
      if(preview)hooks.candidate(null);
      preview=null;
      const thumb=element('img');thumb.alt='贴图候选';thumb.src='data:image/png;base64,'+data;
      card.prepend(thumb);actions.replaceChildren();
      const label=goal.surface?surfaceName(goal.surface):goal.bounds?'选区外接矩形':goal.decal?'贴花副本':'工程素材';
      const aspectOK=!goal.decal||Math.abs(Math.log((source.width/source.height)/goal.aspect))<.015;
      const canCopy=!goal.decal||!goal.textureSet; // Native duplicate supports primary stack only.
      const status=source.width+' × '+source.height+' · '+label;
      note.textContent=status+' · 仅候选，尚未写入';
      // Do not retain a chain of prior full-size bitmaps with every turn.
      goal.prior=goal.file=null;
      latest={source,goal};
      const release=()=>{
        retained.delete(card);
        if(preview===card){hooks.candidate(null);preview=null;}
        if(latest?.source===source)latest=null;
      };
      retained.set(card,()=>{
        release();card.replaceChildren(element('p','较早的候选已释放，仅保留最近四张未保存的图片。'));
      });
      if(retained.size>4)retained.values().next().value();
      function validate(){
        if(!currentTarget(hooks,goal))throw Error('工程或目标已变更，未回填。可将候选另存为素材。');
        if(hooks.blocked()||hooks.editing())throw Error('请先结束编辑或正在进行的任务');
      }
      async function save(apply,scope){
        if(scope==='model')await loadSurfaceTargets(hooks.read);
        if(!ui()||writing||!retained.has(card))return;
        if(apply)validate();
        else if(hooks.editing()||hooks.blocked())throw Error('请先结束编辑或正在进行的任务');
        const d=hooks.read();
        if(d?.id!==goal.project)throw Error('工程已切换');
        const body={revision:d.revision,name:'AI 候选.png',data};
        if(scope){
          if(hooks.selection?.()||hooks.view?.()==='asset')throw Error('请先退出选区或素材编辑');
          body.uvTarget=surfaceTarget(d,scope);
          if(!body.uvTarget)throw Error('未找到可绘贴图，请重新核对模型');
          body.name='AI 贴图.png';
        }else if(apply&&goal.bounds){
          Object.assign(body,regionPlacement(source,goal.bounds));
          if(goal.textureSet)body.textureSet=goal.textureSet;
        }else if(apply&&goal.decal)body.decalTarget={id:goal.decal.id,image:goal.decal.image,copy:true};
        writing=true;
        try{
          const result=await hooks.write(goal.project,body,false,goal.decal);
          if(!result?.asset?.id)throw Error('未拿到素材回执，请先核对工程，勿重复提交。');
          release();actions.replaceChildren();
          // Keep only a thumbnail once the original bytes live in the project.
          const scale=Math.min(1,420/Math.max(source.width,source.height));
          if(scale<1){
            const small=canvas(Math.max(1,Math.round(source.width*scale)),Math.max(1,Math.round(source.height*scale)));
            small.getContext('2d').drawImage(source,0,0,small.width,small.height);thumb.src=small.toDataURL('image/png');
          }
          if(scope){
            note.textContent='已应用到'+surfaceName(body.uvTarget)+' · 独立图层，可一步撤销';
            return;
          }
          note.textContent=(apply?'已新增独立图层':'已存入工程素材')+' · '+result.asset.id.slice(0,8);
        }finally{writing=false;}
      }
      if(goal.bounds&&hooks.candidate)button('对照预览',()=>{
        validate();
        if(preview===card){hooks.candidate(null);preview=null;note.textContent=status+' · 已恢复原图';return;}
        if(preview)hooks.candidate(null);
        preview=card;
        if(!hooks.candidate(previewFrame(source,goal.bounds))){
          preview=null;hooks.candidate(null);throw Error('当前视图无法预览，请查看缩略图');
        }
        note.textContent=status+' · 预览中，再点一次恢复原图';
      });
      if((goal.bounds||goal.decal)&&aspectOK&&canCopy)button('应用为新图层',()=>save(true),true);
      if(!aspectOK)note.textContent='候选与原贴花比例不同，仅允许另存素材';
      if(!canCopy)note.textContent='非主材质的贴花暂不能自动复制，可先另存素材。';
      if(!goal.bounds&&!goal.decal&&hooks.view?.()!=='asset'){
        for(const scope of ['uv','model']){
          const preferred=goal.surface?.scope===scope;
          const b=button(scope==='uv'?'铺满当前贴图':'铺满所有贴图',()=>save(true,scope),preferred);
          if(preferred&&auto&&goal.auto&&hooks.autonomous()&&hooks.visible())b.click();
        }
      }
      button('存入素材库',()=>save(false),!goal.surface&&!goal.decal&&!goal.bounds);
      button('丢弃',()=>{release();card.replaceChildren(element('p','已丢弃候选，没有改动工程。'));});
    }
    if(proposal.kind==='pattern'){
      const c=pattern(proposal,goal.aspect);
      display(c,enc(c),true);return;
    }
    function importLocal(){
      // The app-server may return an opaque fileId or a savedPath with no
      // inline bytes. Never open an agent-supplied path. The user explicitly
      // picks the PNG, which is decoded locally and reviewed before writing.
      const picker=element('input');picker.type='file';picker.accept='image/png';
      picker.onchange=async()=>{
        const file=picker.files?.[0];
        if(!file||!ui())return;
        try{
          if(file.type!=='image/png'||file.size>24*1024*1024||file.size<33)throw Error('请选择不超过 24 MiB 的 PNG。');
          const head=new DataView(await file.slice(0,24).arrayBuffer());
          if(head.getUint32(0)!==0x89504e47||head.getUint32(4)!==0x0d0a1a0a||
             head.getUint32(12)!==0x49484452||Math.max(head.getUint32(16),head.getUint32(20))>4096)
            throw Error('请使用长边不超过 4096 像素的 PNG。');
          const im=await createImageBitmap(file);
          try{
            const c=canvas(im.width,im.height);c.getContext('2d').drawImage(im,0,0);
            const data=enc(c);if(data.length>32*1024*1024)throw Error('转换后的 PNG 过大。');
            if(ui()&&actions.contains(pick))display(c,data);
          }finally{im.close();}
        }catch(e){if(ui())note.textContent=e.message||'无法读取 PNG';}
      };
      const pick=button('选择本机 PNG 作为候选',()=>picker.click(),true);
    }
    const show=async()=>{
      if(!ui())return;
      if(!currentTarget(hooks,goal))throw Error('工程或目标已变化，请重新提交要求。');
      if(hooks.busy())throw Error('请先完成上一项图像请求。');
      const ref=proposal.operation==='generate'?null:goal.prior||goal.file||goal.ref;
      if(proposal.operation!=='generate'&&!ref)throw Error('未指定参考图，请选择或粘贴图片。');
      note.textContent='正在准备图像请求…';
      const ready=await hooks.stage({...proposal,ref,goal,valid:()=>ui()&&currentTarget(hooks,goal),
        async complete(result,auto){
          if(!ui())return;
          if(result.text){note.textContent=result.text;actions.replaceChildren();return;}
          const im=element('img');im.src='data:image/png;base64,'+result.data;await im.decode();
          const c=canvas(result.width,result.height);c.getContext('2d').drawImage(im,0,0);display(c,result.data,auto);
        },status:(text,code)=>{
          if(!ui())return;
          note.textContent=text;
          if(code==='image_reference_only'){
            note.textContent+='。再次发送前请到「用量、预算与隐私」核对并恢复。';
            importLocal();
          }else if(code==='review_cancelled'){actions.replaceChildren(review);review.hidden=false;}
        }});
      if(ready)review.remove();
      else throw Error('所选模型未报告图像能力。请核对连接和模型，或改用本地几何纹样。');
    };
    note.textContent='已准备图像要求，尚未调用图像服务。';
    const review=button('核对图像请求',show,true);
    if(hooks.visible()&&!hooks.busy())review.click();
  }
  return {snap,receive,clear,hide(){if(preview)hooks.candidate(null);preview=null;},refresh(){
    if(preview&&(!latest||!currentTarget(hooks,latest.goal))){hooks.candidate(null);preview=null;}
  }};
}
