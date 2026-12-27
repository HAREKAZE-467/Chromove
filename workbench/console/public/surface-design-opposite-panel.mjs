// SPDX-License-Identifier: GPL-3.0-only
// User chooses both registered sides and layer roles. Suggestions never select
// a target or infer a vehicle's symmetry axis.
import {layoutKey} from './surface-design-layout-math.mjs';
const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const button=(label,onclick)=>Object.assign(node('button',label),{type:'button',onclick});
const option=(label,value)=>Object.assign(node('option',label),{value});
const selector=name=>{
  const result=node('select');result.dataset.noCustomSelect='';result.setAttribute('aria-label',name);return result;
};
function panelLabel(panel,i){
  return '板块 '+(i+1)+' · 原面 '+panel.anchor.join('/')+' · '+panel.targets.join(' / ')+' · '+panel.count+' 面';
}
const idLabel=id=>id.join('/');
const descriptor=({anchor,membership})=>({anchor,membership});
async function rpc(at,operation,input,signal){
  const r=await fetch('/api/projects/'+encodeURIComponent(at.id)+'/surface-design/opposite-'+operation,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),signal});
  const result=await r.json();
  if(!r.ok)throw Error(result.error||'未能核对对侧稿');
  return result;
}
export function mountSurfaceOppositePanel({readDraft,readProject,callOrigin,run,commit}){
  const root=node('section');root.hidden=true;root.setAttribute('role','region');root.setAttribute('aria-label','对侧设计稿复制');
  root.className='surface-design-opposite-panel';
  const help=node('p','先另建并保存目标侧的设计稿。在这里明确配对两个真实板块，选择可编辑图层。不会自动推断车辆左右轴，不会写现有稿件或原游戏贴图。');
  const targetDraft=selector('对侧目标设计稿'),source=selector('对侧源板块'),target=selector('对侧目标板块');
  const relation=selector('对侧板块对应方式');
  relation.append(option('左右位置互换（图层朝向另选）','switch-sides'),option('保持同向位置','same'));
  const name=Object.assign(node('input'),{maxLength:80,placeholder:'独立对侧稿名称'});
  name.setAttribute('aria-label','独立对侧稿名称');
  const available=node('output');available.setAttribute('aria-label','匹配与缺项');
  const selectionNote=node('p');
  const layers=node('fieldset');layers.append(node('legend','选择要复制的素材图层'));
  const list=node('div');layers.append(list);
  const read=button('核对两稿板块',()=>void run(load));
  const stage=button('预览对侧复制计划',()=>void run(preview));
  const save=button('另存对侧独立稿',()=>void run(apply));
  const status=node('output');status.setAttribute('role','status');
  const controls=node('div');Object.assign(controls.style,{display:'flex',gap:'6px',flexWrap:'wrap'});
  controls.append(targetDraft,read,source,target,relation,name);
  const footer=node('div');Object.assign(footer.style,{display:'flex',gap:'6px',flexWrap:'wrap'});
  footer.append(stage,save,status);
  root.append(help,controls,available,selectionNote,layers,footer);
  let locked=false,at=null,draft=null,data=null,other=null,candidate=null,rows=[];
  function refresh(){
    read.disabled=locked||!targetDraft.value;
    targetDraft.disabled=locked||targetDraft.options.length<2;
    for(const control of [source,target,relation,name])control.disabled=locked||!data;
    for(const row of rows){
      row.use.disabled=locked||row.unavailable;
      row.role.disabled=locked||row.unavailable||!row.use.checked||row.kind==='text';
      row.mirror.disabled=locked||row.unavailable||!row.use.checked||row.kind==='text';
    }
    stage.disabled=locked||!data||!source.value||!target.value||!name.value.trim()||!rows.some(r=>r.use.checked&&!r.unavailable);
    save.disabled=locked||!candidate;
  }
  function resetStatus(message='复制计划未提交。'){
    candidate=null;status.value=message;refresh();
  }
  function state(){
    const before=data?.source.find(x=>layoutKey(x.anchor)===source.value);
    const after=data?.target.find(x=>layoutKey(x.anchor)===target.value);
    if(!data){selectionNote.textContent='';return;}
    const match=before?.match.filter(x=>x.relation===relation.value)??[];
    selectionNote.textContent=!before?'先明确选择源板块和目标板块。':
      !after?(match.length===0?'未找到满足当前对应方式的板块，换方向或另建对侧稿。':
        '有 '+match.length+' 个板块匹配当前方向，请亲自选择目标。'):
      match.some(x=>layoutKey(x.target)===target.value)?'明确配对：'+idLabel(before.anchor)+' → '+idLabel(after.anchor):
      '当前配对未通过边界核对。可以换方向或重新选目标，不会自动选择。';
    stage.disabled ||= Boolean(before&&after&&!match.some(x=>layoutKey(x.target)===target.value));
  }
  function change(){
    resetStatus();state();
  }
  for(const control of [source,target,relation,name])control.addEventListener(control===name?'input':'change',change);
  targetDraft.onchange=()=>{
    data=null;rows=[];candidate=null;other=null;resetStatus('目标稿已改变。先核对两份稿件的真实板块。');
    source.replaceChildren();target.replaceChildren();list.replaceChildren();available.value='';state();
  };
  function start(){
    at=callOrigin();draft=readDraft();data=null;rows=[];candidate=null;other=null;
    if(!draft?.imageDocumentId)throw Error('先保存带素材画布的设计稿');
    targetDraft.replaceChildren(option('明确选择目标稿…',''),...(readProject()?.paint?.surfaceDesigns??[])
      .filter(d=>d.id!==draft.id&&d.imageDocumentId&&d.modelSha256===draft.modelSha256&&d.uvSha256===draft.uvSha256)
      .map(d=>option(d.name+' · v'+d.version,d.id)));
    targetDraft.value='';
    name.value=draft.name.slice(0,64)+' · 对侧';
    source.replaceChildren();target.replaceChildren();list.replaceChildren();available.value='';selectionNote.textContent='';
    resetStatus(targetDraft.options.length>1?'先选择目标稿件，再核对板块。':'先用现有展开工具保存另一侧设计稿。');
    root.hidden=false;
    return status.value;
  }
  function base(){
    const now=callOrigin(),current=readDraft();
    if(!at||now.id!==at.id||now.revision!==at.revision||current?.id!==draft?.id||current?.version!==draft?.version)
      throw Error('工程已变化，请重开对侧设计稿复制');
    if(!other)throw Error('请先选择真实的目标稿件');
    return {revision:at.revision,designId:draft.id,baseVersion:draft.version,targetDesignId:other.id,targetVersion:other.version};
  }
  async function load(signal){
    other=readProject()?.paint?.surfaceDesigns?.find(d=>d.id===targetDraft.value);
    if(!other)throw Error('请明确选择目标稿件');
    const request=base();
    const result=await rpc(at,'inspect',request,signal);
    if(result.revision!==at.revision||result.saved!==false)throw Error('追加区域配对已过期');
    data=result;
    source.replaceChildren(option('明确选源板块…',''),...result.source.map((p,i)=>option(panelLabel(p,i),layoutKey(p.anchor))));
    target.replaceChildren(option('明确选目标板块…',''),...result.target.map((p,i)=>option(panelLabel(p,i),layoutKey(p.anchor))));
    available.value=[
      result.unmatchedSource.length?'未匹配源板块：'+result.unmatchedSource.map(idLabel).join('、'):null,
      result.unmatchedTarget.length?'未匹配目标板块：'+result.unmatchedTarget.map(idLabel).join('、'):null,
      result.ambiguousSource.length?'歧义源板块（须人工选）：'+result.ambiguousSource.map(idLabel).join('、'):null
    ].filter(Boolean).join(' · ')||'没有单靠边界就能确认的缺项；请人工选择要配对的具体板块。';
    list.replaceChildren();
    rows=result.layers.map(record=>{
      const item=node('div');Object.assign(item.style,{display:'flex',gap:'8px',flexWrap:'wrap',alignItems:'center',margin:'4px 0'});
      const use=Object.assign(node('input'),{type:'checkbox'});
      const group=node('label');group.append(use,node('span',record.name));use.setAttribute('aria-label','复制图层 '+record.name);
      const role=selector('图层角色 '+record.name);
      if(record.kind==='text')role.append(option('文字 · 始终正读','text'));
      else role.append(option('背景','background'),option('人物或主体','portrait'));
      const mirror=Object.assign(node('input'),{type:'checkbox'}),mirrored=node('label');
      mirror.setAttribute('aria-label','镜像此图层 '+record.name);mirrored.append(mirror,node('span','镜像此图层'));
      use.onchange=mirror.onchange=role.onchange=change;
      item.append(group,role,mirrored);
      if(record.unavailable)item.append(node('small',record.unavailable));
      list.append(item);
      return {...record,use,role,mirror};
    });
    change();
    return '已核对板块候选；仍须手动配对和选择素材。';
  }
  async function preview(signal){
    const from=data?.source.find(x=>layoutKey(x.anchor)===source.value),to=data?.target.find(x=>layoutKey(x.anchor)===target.value);
    if(!from||!to)throw Error('请先配对两块真实板件');
    const selected=rows.filter(r=>r.use.checked&&!r.unavailable).map(r=>({id:r.id,
      role:r.role.value,mirror:r.kind!=='text'&&r.mirror.checked}));
    const body={...base(),sourcePanel:descriptor(from),targetPanel:descriptor(to),name:name.value.trim(),relation:relation.value,layers:selected};
    const result=await rpc(at,'preview',body,signal);
    if(!result.fingerprint||result.saved!==false||result.revision!==at.revision)throw Error('没有可核实的对侧复制计划');
    candidate={...body,fingerprint:result.fingerprint};const copied=result.copied.map(l=>l.name).join('、');
    status.value='将另存 '+result.faces+' 个真实接收面 · '+result.affectedTargets.join(' / ')+' · '+copied+
      (result.sharedMaterialWarning?' · 两侧含相同目标材质，正式回贴仍须原 UV 冲突检查。':'。')+
      (result.discardedGuidesCount?' 原目标稿的对位线未复制，原稿保留。':'');
    refresh();return status.value;
  }
  async function apply(signal){
    if(!candidate)throw Error('请先获得对侧复制预览');
    const answer=await commit(candidate,signal);
    root.hidden=true;
    return answer;
  }
  refresh();
  return {root,start,busy(value){locked=value;refresh();state();},close(){candidate=null;root.hidden=true;}};
}
