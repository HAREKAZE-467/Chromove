// SPDX-License-Identifier: GPL-3.0-only
const node=(tag,label='')=>Object.assign(document.createElement(tag),{textContent:label});
const button=(label,onclick)=>Object.assign(node('button',label),{type:'button',onclick});
const option=(label,value)=>Object.assign(node('option',label),{value});
const select=label=>{const e=node('select');e.dataset.noCustomSelect='';e.setAttribute('aria-label',label);return e;};
const format=pts=>pts.map(p=>p.map(n=>n.toFixed(3)).join(', ')).join(' → ');
async function query(origin,action,input,signal){
  const r=await fetch('/api/projects/'+encodeURIComponent(origin.id)+'/surface-design/guide-link-'+action,
    {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),signal});
  const result=await r.json();if(!r.ok)throw Error(result.error||'跨稿对位操作未完成');return result;
}
export function mountSurfaceGuideLinksPanel({callOrigin,readDraft,run,commit}){
  const root=node('section');root.className='surface-design-guide-links-panel';root.hidden=true;
  root.setAttribute('role','region');root.setAttribute('aria-label','跨稿共享虚拟对位');
  const hint=node('p','关联两份同一模型、同画幅比例的设计稿。以左上角为 0,0、右下角为 1,1；这是二维对位参考，不是车辆的真实几何连边，不会写入贴图。');
  const action=select('共享对位操作');
  action.append(option('关联对位线','link'),option('同步移动关联线','move'),option('解除关联，保留两稿线条','unlink'));
  const target=select('对位目标稿件'),virtual=select('现有虚拟对位线'),group=select('共享对位组');
  const label=Object.assign(node('input'),{placeholder:'共享对位名称',maxLength:80,value:'共享对位基准'});
  label.setAttribute('aria-label','共享对位名称');
  const points=[.2,.5,.8,.5].map((v,i)=>{
    const name=['起点 X','起点 Y','终点 X','终点 Y'][i], home=node('label',name+' ');
    const field=Object.assign(node('input'),{type:'number',min:'0',max:'1',step:'any',value:String(v)});
    field.setAttribute('aria-label',name);field.style.width='5em';home.append(field);return {home,field};
  });
  const preview=button('校验跨稿对位',()=>void run(check));
  const save=button('确认跨稿对位',()=>void run(apply));
  const notices=node('p'),status=node('output');status.setAttribute('role','status');
  const controls=node('div');Object.assign(controls.style,{display:'flex',gap:'7px',flexWrap:'wrap'});
  controls.append(action,target,virtual,group,label,...points.map(p=>p.home),preview,save);
  root.append(hint,controls,notices,status);
  let at=null,draft=null,data=null,locked=false,candidate=null;
  const currentGroup=()=>data?.groups.find(g=>g.id===group.value);
  const currentTarget=()=>data?.compatible.find(d=>d.id===target.value);
  function sync(){
    const op=action.value,isLink=op==='link',record=currentGroup(),manual=isLink?virtual.value==='':op==='move';
    target.hidden=virtual.hidden=label.hidden=!isLink;group.hidden=isLink;
    target.disabled=virtual.disabled=label.disabled=group.disabled=action.disabled=locked||!data;
    for(const {home,field} of points){home.hidden=!manual;field.disabled=locked||!data;}
    preview.disabled=locked||!data||(isLink?!currentTarget()||!label.value.trim():!record||op==='move'&&record.members.some(m=>!m.current));
    save.disabled=locked||!candidate;
    notices.textContent=record&&op!=='link'?
      record.members.map(m=>(m.name??'稿件已删除')+(m.current?'':'（线条失配）')).join(' / ')+' · '+format(record.points):
      data&&!data.compatible.length?'没有同模型、同画幅比例的另一份稿件。':'';
  }
  function change(){candidate=null;status.value='预览之前无项目写入。';sync();}
  for(const {field} of points)field.oninput=change;
  target.onchange=virtual.onchange=label.oninput=change;
  group.onchange=()=>{
    const value=currentGroup();if(value)value.points.flat().forEach((v,i)=>points[i].field.value=String(v));
    change();
  };
  action.onchange=group.onchange;
  const base=()=>{
    const now=callOrigin(),active=readDraft();
    if(!at||now.id!==at.id||now.revision!==at.revision||active?.id!==draft?.id||active?.version!==draft?.version)
      throw Error('工程修订已变化，请重新读取对位');
    return {revision:at.revision,designId:draft.id,baseVersion:draft.version};
  };
  async function load(signal){
    at=callOrigin();draft=readDraft();data=null;candidate=null;
    if(!draft)throw Error('请先保存设计稿');
    const output=await query(at,'inspect',base(),signal);
    if(output.revision!==at.revision||output.saved!==false)throw Error('读取对位已过期');
    data=output;root.hidden=false;
    target.replaceChildren(option('选择对位目标稿…',''),...data.compatible.map(d=>option(d.name+' · '+d.width+' × '+d.height,d.id)));
    virtual.replaceChildren(option('手动创建新线',''),
      ...data.virtual.filter(e=>!e.linked).map(e=>option(format(e.points),String(e.index))));
    group.replaceChildren(option('选择共享对位组…',''),...data.groups.map(g=>option(g.name,g.id)));
    action.value='link';change();
    return '请选择要关联的虚拟线，或输入两点。';
  }
  function inputPoints(){
    if(points.some(({field})=>!field.value||!field.checkValidity()))throw Error('对位坐标须在 0 到 1 之间');
    const [x,y,u,v]=points.map(({field})=>field.valueAsNumber);return [[x,y],[u,v]];
  }
  async function check(signal){
    const request={...base(),operation:action.value};
    if(action.value==='link'){
      const d=currentTarget();if(!d)throw Error('请选择明确的目标稿');
      Object.assign(request,{targetDesignId:d.id,targetVersion:d.version,name:label.value.trim(),
        ...(virtual.value===''?{points:inputPoints()}:{sourceEdge:Number(virtual.value)})});
    }else{
      const d=currentGroup();if(!d)throw Error('请选择明确的共享对位组');
      Object.assign(request,{linkId:d.id,...(action.value==='move'?{points:inputPoints()}:{})});
    }
    const result=await query(at,'preview',request,signal);
    if(result.saved!==false||!result.fingerprint||result.outputsChanged!==false)throw Error('没有可核验的共享对位预览');
    candidate={...request,fingerprint:result.fingerprint};
    status.value='已核对「'+result.name+'」：'+format(result.points)+'。不会修改原贴图。';
    sync();return status.value;
  }
  async function apply(signal){
    if(!candidate)throw Error('请先校验跨稿对位');
    const result=await commit(candidate,signal);
    root.hidden=true;return result;
  }
  sync();
  return {root,load,show(){root.hidden=false;},busy(v){locked=v;sync();},close(){candidate=null;root.hidden=true;}};
}
