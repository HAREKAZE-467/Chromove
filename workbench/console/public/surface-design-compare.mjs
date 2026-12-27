// SPDX-License-Identifier: GPL-3.0-only
import {surfaceAgentRequest} from './surface-design-agent.mjs';
const modeNames={orthographic:'正交',fold:'主面折展',curved:'局部曲面',lowDistortion:'低变形（保角）'};
const views=[['front','前'],['back','后'],['left','左'],['right','右'],['top','上'],['bottom','下']];
const supportedEdges=new Set(['fold','lowDistortion']);
const add=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const button=(name,onclick)=>Object.assign(add('button',name),{type:'button',onclick});
const entry=(value,label)=>Object.assign(add('option',label),{value});
const select=(label,rows=[])=>{
  const el=add('select');el.setAttribute('aria-label',label);el.dataset.noCustomSelect='';
  el.append(...rows.map(([v,k])=>entry(v,k)));return el;
};
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const originEquals=(a,b)=>a&&b&&a.id===b.id&&a.revision===b.revision;
const box=(el,css)=>(Object.assign(el.style,css),el);
const status=(node,value)=>{node.value=value;};
export function compareGeometry(input,mode){
  const {revision,selectionId,view,resolution,seed,cutEdges,keepEdges,routes}=input;
  return {revision,selectionId,view,resolution,mode,...(seed&&mode!=='orthographic'?{seed}:{}),
    ...(supportedEdges.has(mode)&&cutEdges?.length?{cutEdges}:{}),...(supportedEdges.has(mode)&&keepEdges?.length?{keepEdges}:{}),
    ...(routes?.[mode]?{route:routes[mode]}:{})};
}
async function request(project,route,body,signal){
  const r=await fetch('/api/projects/'+encodeURIComponent(project)+'/surface-design/'+route,{method:'POST',
    headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(body),signal});
  const data=await r.json();
  if(!r.ok)throw Object.assign(Error(data.error||'未完成展开操作'),{status:r.status});
  return data;
}
function swatch(){
  const canvas=Object.assign(add('canvas'),{width:640,height:640}),c=canvas.getContext('2d');
  c.fillStyle='#3a7a8c';c.fillRect(0,0,640,640);
  c.fillStyle='#f4b75f';c.beginPath();c.moveTo(0,425);c.lineTo(640,170);c.lineTo(640,268);c.lineTo(0,515);c.fill();
  c.strokeStyle='#d0ecf1';c.lineWidth=2;
  for(let i=0;i<=640;i+=64){c.beginPath();c.moveTo(i,0);c.lineTo(i,640);c.moveTo(0,i);c.lineTo(640,i);c.stroke();}
  c.fillStyle='#163033';c.font='bold 106px sans-serif';c.fillText('R7 →',48,158);return canvas;
}
function paintPreview(canvas,row,resolution,art){
  const c=canvas.getContext('2d'),side=canvas.width-12,grid=row.drawable?.coverageGrid;
  const w=side*row.width/resolution,h=side*row.height/resolution,x=(canvas.width-w)/2,y=(canvas.height-h)/2;
  c.fillStyle='#171e28';c.fillRect(0,0,canvas.width,canvas.height);
  c.fillStyle='#29323e';c.fillRect(x,y,w,h);
  if(grid?.width===32&&grid?.height===32&&Array.isArray(grid.rows)){
    c.save();c.beginPath();
    for(let j=0;j<32;j++)for(let i=0;i<32;i++)if((grid.rows[j]>>>i)&1)c.rect(x+i*w/32,y+j*h/32,w/32,h/32);
    c.clip();c.drawImage(art,x,y,w,h);c.restore();
  }
  c.strokeStyle='#8999a6';c.strokeRect(x+.5,y+.5,w,h);
  for(const line of row.previewEdges?.lines??[]){
    if(!line.from||!line.to)continue;
    c.strokeStyle={cut:'#ff8c7f',fold:'#b3f6fd',virtual:'#faff93'}[line.kind]??'#94a3b8';
    c.setLineDash(line.kind==='cut'?[4,2]:line.kind==='virtual'?[1,2]:[]);
    c.beginPath();c.moveTo(x+line.from[0]*w,y+line.from[1]*h);c.lineTo(x+line.to[0]*w,y+line.to[1]*h);c.stroke();
  }
}
export function mountSurfaceDesignCompare({stage,view:viewportHost,signal,project,viewport,hints,onTrial,save,error}){
  const owner=Symbol('surface-unfold-comparison'),sample=swatch();
  let context=null,running=null,trial=null,chosen=null,camera=null,asset=null,saveKey=null,ignoreClose=false,closed=false,assetLoading=false,suggestedName='';
  const dialog=box(add('dialog'),{width:'min(930px,94vw)'});dialog.className='paint-form-dialog surface-design-compare';
  dialog.setAttribute('aria-label','比较展开方案');
  const header=add('header');header.append(add('h2','比较展开方案'));
  const section=add('div');section.className='paint-form-content';
  const advice=add('p','同一已存选区、视角、分辨率和素材；各稿以同一像素比例显示。3D 另锁定第一次试贴的实时视角，不回贴。');
  const selection=select('比较的已保存选区');
  const view=select('比较标准视角',views);
  const resolution=select('比较画幅上限',[[256,'256'],[512,'512'],[1024,'1024'],[2048,'2048'],[4096,'4096']]);resolution.value='512';
  const methodWrap=box(add('fieldset'),{display:'flex',flexWrap:'wrap',gap:'6px 16px',margin:'0'});
  methodWrap.append(add('legend','展开方式（最多 3 项）'));
  const methods=new Map(Object.entries(modeNames).map(([mode,title])=>{
    const field=Object.assign(add('input'),{type:'checkbox',checked:mode!=='lowDistortion'});
    const label=box(add('label'),{display:'inline-flex',alignItems:'center',gap:'5px'});
    label.append(field,document.createTextNode(title));methodWrap.append(label);return [mode,field];
  }));
  const summary=add('p'),board=box(add('div'),{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(175px,1fr))',gap:'10px'});
  const fine=add('p','示意图：32×32 可画范围，不是精确遮罩。红虚线切口，青线折边，黄点线虚拟对位。');
  const name=Object.assign(add('input'),{placeholder:'选定后给新稿命名',maxLength:80});name.setAttribute('aria-label','比较胜出的新稿名称');
  const assetFile=Object.assign(add('input'),{type:'file',accept:'image/png,image/jpeg,image/webp'});
  assetFile.setAttribute('aria-label','同一份本地比较素材');
  const assetLabel=box(add('label','比较用素材（不上传、不入图层；默认 R7 测试图）'),
    {display:'flex',flexWrap:'wrap',alignItems:'center',gap:'8px'});assetLabel.append(box(assetFile,{width:'min(300px,100%)'}));
  const info=add('output');info.setAttribute('role','status');
  const controls=box(add('div'),{display:'flex',gap:'8px',flexWrap:'wrap'});
  const stop=button('结束展开试贴并返回比较',()=>{clearTrial();open(true);});stop.hidden=true;
  const toggle=button('比较展开方案',()=>open(false));
  const begin=button('计算并排比较',()=>void compare());
  const cancel=button('取消比较计算',()=>running?.controller.abort());cancel.hidden=true;
  const reset=button('重置试贴视角',()=>{camera=null;status(info,'下次 3D 试贴将锁定当前工作台视角。');});
  const close=button('关闭比较',()=>dialog.close());
  const apply=button('只保存选中的空白设计稿',()=>void persist());
  controls.append(selection,view,resolution,begin,cancel,reset);
  const decisions=box(add('div'),{display:'flex',gap:'8px',flexWrap:'wrap',alignItems:'center'});
  decisions.append(box(name,{width:'min(255px,100%)'}),apply,close);
  section.append(advice,controls,methodWrap,assetLabel,summary,board,fine,decisions,info);
  dialog.append(header,section);stage.append(dialog);
  const art=()=>asset??sample;
  function clearTrial(){trial?.renderer.clearArt(owner);trial=null;stop.hidden=true;}
  function invalidate(message){
    if(running&&!running.persist)running.controller.abort();
    clearTrial();context=null;camera=null;chosen=null;saveKey=null;suggestedName='';board.replaceChildren();
    if(message)status(info,message);
  }
  function updateStatus(){
    const doc=project.document,record=doc?.paint?.surfaceSelections?.find(r=>r.id===selection.value);
    const hand=hints?.(),sameId=record&&hand?.draft?.id===record.id;
    const valid=sameId&&record.modelSha256===hand.draft.modelSha256&&hand.draft.faces.length===record.faces.length&&
      hand.draft.faces.every((r,i)=>r.id.join(':')===record.faces[i].id.join(':')&&
        JSON.stringify(r.coverage)===JSON.stringify(record.faces[i].coverage));
    const blocked=!!(sameId&&!valid&&(hand.edges?.length||hand.anchorFace));
    const edge=valid?hand.edges?.length??0:0;
    summary.textContent=record?(record.name+' · '+record.faces.length+' 原面'+
      (blocked?' · 当前已编辑选区不同于保存版本。请先重新保存，不能略去当前硬约束。':
        edge?' · 使用从 3D 挑选的 '+edge+' 条硬边（不支持的方法会明确拒绝）':
        !valid&&hand?.edges?.length?' · 当前点边提示属于另一份选区，不会混用':' · 未指定硬边')):'请先保存一个表面选区';
    return {record,hand:valid?hand:null,blocked};
  }
  function sync(){
    const locked=!!running,n=[...methods.values()].filter(e=>e.checked).length;
    for(const field of [selection,view,resolution,assetFile,name,...methods.values()])field.disabled=locked;
    const {blocked}=updateStatus();
    begin.disabled=locked||assetLoading||!!blocked||!selection.value||n<2||n>3;
    cancel.hidden=!locked||!!running?.persist;close.disabled=!!running?.persist;reset.disabled=locked||!camera;
    apply.disabled=locked||!chosen||!name.value.trim()||!save;
    for(const item of board.querySelectorAll('button'))item.disabled=locked;
  }
  function open(back){
    if(closed||dialog.open||running)return;
    const previous=selection.value,rows=(project.document?.paint?.surfaceSelections??[]).filter(r=>!r.id.startsWith('d4-trim-'));
    selection.replaceChildren(entry('','选择已保存的表面选区…'),...rows.map(r=>entry(r.id,r.name)));
    const preferred=[previous,hints?.()?.draft?.id,rows[0]?.id].find(id=>rows.some(r=>r.id===id));
    if(preferred)selection.value=preferred;
    if(!back)invalidate('选择两到三种展开方式后计算。没有一项会自动保存。');
    sync();dialog.showModal();
  }
  async function run(kind,before,fn){
    if(running)return;
    const work={controller:new AbortController(),persist:kind==='save'};
    const callSignal=AbortSignal.any([signal,work.controller.signal]);
    running=work;sync();status(info,before);
    try{await fn(callSignal,work);}
    catch(e){
      if(work!==running||closed)return;
      status(info,callSignal.aborted?'已取消，工程未写入。':e.message);
      if(!callSignal.aborted&&e.status===undefined)error?.(e);
    }finally{if(running===work){running=null;sync();}}
  }
  async function compare(){
    const at=project.origin(),{record,hand,blocked}=updateStatus();
    if(!at||!record||blocked)return;
    const modes=[...methods].filter(([,e])=>e.checked).map(([m])=>m);
    const edges=hand?.edges??[];
    if(modes.length<2||modes.length>3)return;
    const validSeed=hand?.anchorFace&&record.faces.some(r=>r.id.join(':')===hand.anchorFace.join(':'));
    if(hand?.anchorFace&&!validSeed)return status(info,'指定主面不在当前已保存选区，请重新选择主面。');
    const edgeKind=kind=>edges.filter(e=>e.kind===kind).map(({face,edge})=>({face,edge}));
    const body={op:'intent',revision:at.revision,selectionId:record.id,view:view.value,resolution:Number(resolution.value),modes,
      ...(validSeed?{seed:hand.anchorFace}:{}),...(edges.length?{cutEdges:edgeKind('cut'),keepEdges:edgeKind('keep')}:{}),
      ...(modes.includes('lowDistortion')?{routes:{lowDistortion:{kind:'lowDistortion',objective:'angle'}}}:{})};
    invalidate();
    return run('compare','正在对同一选区计算 '+modes.length+' 种方法…',async callSignal=>{
      const data=await surfaceAgentRequest(at.id,body,callSignal);
      callSignal.throwIfAborted();
      if(!originEquals(at,project.origin())||data.revision!==at.revision||data.selectionId!==record.id||data.view!==body.view||
         data.saved!==false||!Array.isArray(data.candidates)||data.candidates.map(c=>c.mode).join(':')!==modes.join(':'))
        throw Error('候选基准已变化，请重新计算');
      context={at,body};
      for(const row of data.candidates){
        const panel=box(add('article'),{border:'1px solid var(--studio-line,#607080)',padding:'8px',borderRadius:'6px',minWidth:'0'});
        panel.dataset.mode=row.mode;panel.dataset.result=row.status;
        panel.append(add('h3',modeNames[row.mode]??row.mode));
        const d=row.diagnostics??{},count=k=>d[k]?.count??0;
        if(row.status==='preview'&&digest(row.candidateFingerprint)){
          const preview=box(Object.assign(add('canvas'),{width:200,height:200}),
            {width:'100%',maxWidth:'235px',height:'auto',display:'block'});
          preview.setAttribute('aria-label',modeNames[row.mode]+'可画范围与共用素材');paintPreview(preview,row,body.resolution,art());
          const cuts=row.previewEdges?.cuts??0,folds=row.previewEdges?.folds??0,virtual=row.previewEdges?.virtual??0;
          panel.append(preview,add('p',row.width+' × '+row.height+' · '+row.drawable.faces+' 原面 / '+row.drawable.pieces+' 裁片'),
            add('p','高形变 '+count('highDistortion')+' · 翻面 '+count('flipped')+' · 重叠 '+count('overlap')+
              ' · 切 '+cuts+' / 折 '+folds+' / 虚拟 '+virtual));
          if(cuts+folds+virtual>(row.previewEdges?.lines?.length??0))panel.append(add('p','仅绘制前 128 条参考线。'));
          if(Number.isFinite(row.routeReport?.maxAbsoluteRelativeEdgeError))
            panel.append(add('p','最大相对边长差 '+(row.routeReport.maxAbsoluteRelativeEdgeError*100).toFixed(1)+'%'));
          const pick=button('选择 '+modeNames[row.mode],()=>{
            chosen=row;for(const b of board.querySelectorAll('[aria-pressed]'))b.setAttribute('aria-pressed',String(b===pick));
            const proposed=record.name+' · '+modeNames[row.mode];
            if(!name.value.trim()||name.value===suggestedName)name.value=proposed;
            suggestedName=proposed;
            status(info,'选中 '+modeNames[row.mode]+'。不会自动保存或应用。');sync();
          });pick.setAttribute('aria-pressed','false');
          panel.append(pick,button('3D 试贴 '+modeNames[row.mode],()=>void preview3d(row)));
        }else panel.append(add('p','不可创建：'+(row.error??'未得到可验证候选')),
          add('p',row.diagnostics?'翻面 '+count('flipped')+' · 重叠 '+count('overlap')+' · 退化 '+count('degenerate'):
            '未执行此方法；无形变或切口数据。'));
        board.append(panel);
      }
      status(info,data.warning??(data.status==='conflict'?'无可用候选，原选区保留。':'已并排比较。只有明确选择并保存才建稿。'));
    });
  }
  async function preview3d(row){
    const from=context,renderer=viewport();
    if(!from||!renderer||!originEquals(from.at,project.origin()))return;
    const token=renderer.identityToken(),angle=renderer.cameraFingerprint();
    try{renderer.frozenSnapshot({revision:from.at.revision,selection:null});}
    catch(e){return status(info,e.message);}
    if(!token||!angle)return status(info,'原模型视口尚未就绪。');
    if(camera&&camera!==angle)return status(info,'试贴相机已变化，请复原视角或显式重置试贴视角。');
    return run('trial','正在校验同一候选并生成实时工作台试贴…',async callSignal=>{
      const geometry=compareGeometry(from.body,row.mode);
      const data=await request(from.at.id,'create-trial',{...geometry,candidateFingerprint:row.candidateFingerprint},callSignal);
      const same=()=>context===from&&originEquals(from.at,project.origin())&&renderer.current(token)&&renderer.cameraFingerprint()===angle;
      if(callSignal.aborted||!same()||data.revision!==from.at.revision||data.candidateFingerprint!==row.candidateFingerprint||data.status!=='trial')
        throw Error('工程或相机已变化，未显示旧候选');
      await renderer.showArt(data.draft,art(),callSignal,owner);
      if(!same()||callSignal.aborted){renderer.clearArt(owner);throw Error('工程或相机已变化，未显示旧候选');}
      camera=angle;trial={renderer};stop.hidden=false;stop.textContent='结束展开试贴并返回比较';
      onTrial?.();
      stop.title=modeNames[row.mode]+' · 使用锁定对比视角；仅为临时 3D 覆盖，不回贴';
      ignoreClose=true;dialog.close();
    });
  }
  async function persist(){
    const from=context,row=chosen,title=name.value.trim();
    if(!save||!from||!row||!title||!originEquals(from.at,project.origin()))return;
    const geometry=compareGeometry(from.body,row.mode);
    const key=JSON.stringify([from.at.id,from.at.revision,geometry,row.candidateFingerprint,title]);
    if(saveKey?.key!==key)saveKey={key,requestId:crypto.randomUUID()};
    return run('save','正在重新校验选中的设计稿并独立保存…',async callSignal=>{
      const receipt=await save(from.at,{...geometry,candidateFingerprint:row.candidateFingerprint,requestId:saveKey.requestId,name:title},callSignal);
      if(receipt.status!=='created'||receipt.revision!==from.at.revision+1)throw Error('未收到独立建稿回执，请核对工程');
      invalidate();status(info,'已保存「'+title+'」。只建了一张可编辑空白稿，原贴图和比较素材未写入。');
    });
  }
  for(const node of [selection,view,resolution,...methods.values()])node.addEventListener('change',()=>{
    invalidate('比较条件已变化，请重新计算。');sync();
  });
  name.oninput=sync;
  assetFile.onchange=async()=>{
    const file=assetFile.files?.[0];asset?.close();asset=null;assetLoading=false;invalidate();sync();
    if(!file){status(info,'已恢复共用 R7 测试图。');return;}
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>16*1024*1024){
      assetFile.value='';status(info,'仅接受不超过 16 MiB 的 PNG、JPEG 或 WebP；已恢复 R7。');return;
    }
    assetLoading=true;sync();
    try{
      const decoded=await createImageBitmap(file);
      if(closed||assetFile.files?.[0]!==file){decoded.close();return;}
      if(decoded.width>4096||decoded.height>4096){decoded.close();throw Error('比较用图不得超过 4096 × 4096。');}
      asset=decoded;invalidate('本地比较用图已读取，请重新计算。');
    }catch(e){if(assetFile.files?.[0]===file){assetFile.value='';status(info,e.message+' 已恢复共用 R7。');}}
    finally{if(!assetFile.files?.[0]||assetFile.files[0]===file){assetLoading=false;sync();}}
  };
  viewportHost?.addEventListener('viewport-camera',()=>{
    if(!trial||trial.renderer.cameraFingerprint()===camera)return;
    trial.renderer.clearArt(owner);trial=null;
    stop.textContent='视角已变化：返回比较';
  },{signal});
  dialog.addEventListener('cancel',event=>{if(running?.persist)event.preventDefault();});
  dialog.addEventListener('close',()=>{if(ignoreClose){ignoreClose=false;return;}if(!running?.persist)invalidate();});
  const unsubscribe=project.subscribe(event=>{
    if(event.kind==='project'&&context&&!originEquals(context.at,project.origin())&&!running?.persist){
      invalidate('工程已变化，已丢弃旧候选，请重新比较。');sync();
    }
  });
  signal.addEventListener('abort',()=>{closed=true;running?.controller.abort();unsubscribe?.();clearTrial();asset?.close();dialog.remove();},{once:true});
  return {toggle,stop};
}
