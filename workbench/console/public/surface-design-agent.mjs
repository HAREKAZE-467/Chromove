// SPDX-License-Identifier: GPL-3.0-only
export async function surfaceAgentRequest(project,body,signal){
  const r=await fetch('/api/projects/'+encodeURIComponent(project)+'/surface-design/agent',{
    method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(body),signal
  });
  const data=await r.json();
  if(!r.ok)throw Object.assign(Error(data.error||'设计操作未完成'),{code:r.status===409?'stale':'invalid',status:r.status});
  return data;
}
const el=(tag,label='')=>Object.assign(document.createElement(tag),{textContent:label});
const action=(label,run)=>Object.assign(el('button',label),{type:'button',onclick:run});
const number=(label,value)=>Object.assign(el('input'),{ariaLabel:label,type:'number',min:'0',max:'1',step:'0.001',value});
export function mountSurfaceAgentPanel({stage,signal,project,viewport,selected,capture,confirm,error}){
  let frozen=null,pending=null,candidate=null,thumbnailUrl=null,lastConfirmation=null;
  let previewViewport=null,shownCandidateId=null;const artOwner=Symbol('agent-candidate');
  const dialog=el('dialog');dialog.className='paint-form-dialog surface-design-agent';
  dialog.setAttribute('aria-label','设计视角接力');
  const title=el('header');title.append(el('h2','设计视角接力'));
  const content=el('div');content.className='paint-form-content';
  const info=el('output','未冻结。转到要交给 Agent 的三维角度。');info.setAttribute('role','status');
  const viewId=el('input');viewId.readOnly=true;viewId.setAttribute('aria-label','冻结视角编号');
  const x=number('横向位置',.5),y=number('纵向位置',.5);
  const candidateField=el('input');candidateField.setAttribute('aria-label','助理候选编号');
  candidateField.placeholder='粘贴助理的局部候选编号';
  const thumbnail=el('img');thumbnail.alt='尚未保存的助理候选平面稿';thumbnail.hidden=true;
  Object.assign(thumbnail.style,{display:'none',maxWidth:'100%',maxHeight:'284px',objectFit:'contain'});
  const stopPreview=action('结束候选试贴',stopArt);stopPreview.hidden=true;
  function stopArt(){previewViewport?.clearArt(artOwner);previewViewport=null;shownCandidateId=null;stopPreview.hidden=true;}
  function clearThumbnail(){
    if(thumbnailUrl)URL.revokeObjectURL(thumbnailUrl);
    thumbnailUrl=null;thumbnail.removeAttribute('src');thumbnail.hidden=true;thumbnail.style.display='none';
  }
  const controls=el('div');
  const progress=el('p','坐标以三维画面左上角为原点，范围 0–1。不包含工具栏。此功能不调用任何外部模型。');
  const toggle=action('设计视角接力',()=>dialog.showModal());
  const cancel=action('取消请求',()=>pending?.abort());cancel.hidden=true;
  async function run(label,operation){
    if(pending)return;
    const ctl=new AbortController();pending=ctl;freeze.disabled=inspect.disabled=true;cancel.hidden=false;
    info.value=label;
    try{const text=await operation(ctl.signal);if(!ctl.signal.aborted)info.value=text;}
    catch(e){info.value=ctl.signal.aborted?'已取消，本次未修改工程':e.message;if(!ctl.signal.aborted&&e.status===undefined)error?.(e);}
    finally{pending=null;freeze.disabled=false;inspect.disabled=!frozen;cancel.hidden=true;}
  }
  const freeze=action('冻结此视图',()=>{
    void run('正在核对视口与原模型…',async signal=>{
      const doc=project.document,pick=selected(),record=doc.paint.surfaceSelections?.find(s=>s.id===pick?.id);
      const saved=record&&record.faces.length===pick.faces.length&&record.faces.every((f,i)=>
        f.id.join(':')===pick.faces[i].id.join(':')&&JSON.stringify(f.coverage)===JSON.stringify(pick.faces[i].coverage));
      const renderer=viewport(),before=renderer.cameraFingerprint();
      const view=renderer.frozenSnapshot({revision:doc.revision,selection:{
        id:saved?pick.id:null,faceCount:pick?.faces?.length??0
      }});
      let imageJpeg;
      if(capture)try{imageJpeg=await capture();}catch{/* Numeric freeze remains possible if the frame is unavailable. */}
      signal.throwIfAborted();
      if(renderer.cameraFingerprint()!==before||project.document?.revision!==doc.revision)
        throw Error('冻结时画面或工程已变化，请停稳后重试');
      const imageOk=typeof imageJpeg==='string'&&imageJpeg.startsWith('data:image/jpeg;base64,')&&imageJpeg.length<=340000;
      const candidateId=renderer.ownsArt?.(artOwner)?shownCandidateId:null;
      frozen=await surfaceAgentRequest(doc.id,{op:'freeze-view',revision:doc.revision,view,
        ...imageOk&&{imageJpeg},...candidateId&&{candidateId}},signal);
      viewId.value=frozen.viewId;
      return '已冻结 r'+frozen.revision+' · '+frozen.viewport.width+'×'+frozen.viewport.height+
        ' · '+frozen.visibleNodes.count+' 个可见部件。可复制视角编号给 Agent。';
    });
  });
  const inspect=action('离线核对位置',()=>{
    void run('正在定位原模型表面…',async signal=>{
      const doc=project.document,receipt=await surfaceAgentRequest(doc.id,{op:'point',revision:doc.revision,
        viewId:frozen.viewId,point:[Number(x.value),Number(y.value)]},signal);
      return receipt.status==='hit'?'命中原面 '+receipt.face.join(':')+' · '+receipt.matches.length+' 个覆盖此位置的设计稿':
        '此坐标无可接收表面。未修改工程。';
    });
  });inspect.disabled=true;
  const inspectCandidate=action('读取候选',()=>void run('正在核对候选与当前稿件…',async signal=>{
    const d=project.document,revision=d.revision,candidateId=candidateField.value.trim();
    const record=await surfaceAgentRequest(d.id,{op:'candidate',revision,candidateId},signal);
    clearThumbnail();candidate=null;
    if(record.status!=='ready'||!record.image?.href)
      return '候选未就绪：'+(record.block?.message??record.conflict?.message??record.status);
    // Fetch only the image for this authorized local candidate.
    const href='/api/projects/'+encodeURIComponent(d.id)+'/surface-design/agent-image/'+candidateId;
    if(record.image.href!==href)throw Error('候选预览链接无效');
    const response=await fetch(href,{signal,cache:'no-store'});
    if(!response.ok)throw Error('候选预览已过期或稿件有新修改');
    const png=await response.blob();
    if(png.type!=='image/png')throw Error('候选预览不是 PNG');
    signal.throwIfAborted();
    thumbnailUrl=URL.createObjectURL(png);thumbnail.src=thumbnailUrl;thumbnail.hidden=false;thumbnail.style.display='block';
    candidate={record,png};
    preview3d.disabled=false;confirmCandidate.disabled=!confirm;
    return '已读取 r'+revision+' 的 2D 候选 · 未保存、未应用。核对保护图层和试贴后再确认。';
  }));
  const preview3d=action('在 3D 中试贴',()=>void run('正在按原模型位置显示临时候选…',async signal=>{
    const d=project.document,draft=d.paint.surfaceDesigns?.find(x=>x.id===candidate?.record.draftId);
    if(!draft||d.revision!==candidate.record.revision)throw Error('稿件有新修改，请重新预检');
    const renderer=viewport();
    await renderer.showArt(draft,candidate.png,signal,artOwner);
    previewViewport=renderer;shownCandidateId=candidate.record.candidateId;stopPreview.hidden=false;
    // A temporary view only. No project data is modified during an angle change.
    dialog.close();
    return '3D 临时试贴已显示';
  }));preview3d.disabled=true;
  const confirmCandidate=action('确认保存到源稿',()=>void run('正在保存候选，仅更改源稿…',async signal=>{
    const item=candidate?.record,origin=project.origin();
    if(!confirm||!item||item.revision!==origin.revision)throw Error('稿件或工作区已变化，请重新预检');
    const key=origin.id+':'+origin.revision+':'+item.candidateId;
    if(lastConfirmation?.key!==key)lastConfirmation={key,requestId:crypto.randomUUID()};
    const result=await confirm(origin,item.candidateId,lastConfirmation.requestId,signal);
    if(result.status!=='saved')throw Error('未收到确认回执');
    stopArt();clearThumbnail();candidate=null;preview3d.disabled=confirmCandidate.disabled=true;
    return '源稿已保存，可一次撤销。尚未回贴原 UV；如需应用，请返回设计稿确认。';
  }));confirmCandidate.disabled=true;
  candidateField.addEventListener('input',()=>{candidate=null;clearThumbnail();preview3d.disabled=confirmCandidate.disabled=true;});
  controls.append(freeze,inspect,cancel,action('关闭',()=>dialog.close()));
  content.append(progress,viewId,x,y,controls,candidateField,inspectCandidate,preview3d,confirmCandidate,thumbnail,info);dialog.append(title,content);stage.append(dialog);
  dialog.addEventListener('close',()=>pending?.abort());
  const unsubscribe=project.subscribe?.(()=>{
    if(candidate&&candidate.record.revision!==project.document?.revision){
      candidate=null;clearThumbnail();preview3d.disabled=confirmCandidate.disabled=true;stopArt();
    }
  });
  signal.addEventListener('abort',()=>{pending?.abort();unsubscribe?.();stopArt();clearThumbnail();dialog.remove();},{once:true});
  return {toggle,stopPreview};
}
