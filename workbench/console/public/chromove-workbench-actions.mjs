// SPDX-License-Identifier: GPL-3.0-only
import {pattern} from './chromove-agent-candidates.mjs';
import {viewSettings} from './chromove-model-layers.mjs';

import {catalog,plan} from './element-catalog.mjs';
import {findElements,resolveHandle,gallery,feedback,batch,featureCode} from './element-assistant.mjs';
export {extraTitles,readOnly} from './cli-assistant.mjs';
const labels={extrude:'挤出',bevel:'倒角',inset:'内插面',loop:'环切',weld:'焊接',pack:'打包',unwrap:'展开',
  paint:'绘画',erase:'擦除',hide:'蒙版隐藏',reveal:'蒙版显示',rename:'重命名',group:'新建组',inside:'加入组',
  above:'上移至',below:'下移至',remove:'删除',duplicate:'复制',copy:'另存副本',backup:'工程归档',undo:'撤销',redo:'重做',
  glb:'导出 GLB',textures:'导出贴图',render:'渲染',canvases:'画布',assets:'素材',layers:'图层',objects:'物体'};
const ids=d=>Object.keys(d.paint.imageDocuments??{});
const assets=d=>Object.keys(d.paint.assets).filter(k=>d.paint.assets[k].purpose!=='selection');
function indexPage(d,scene,a){
  const {names,objects}=scene,slot=names[a.slot];
  if(a.kind==='plans'||a.kind==='components'){
    const system=d.paint.designSystem,book=system?.versions;
    const ix=id=>d.paint.layers.findIndex(l=>l.id===id);
    const rows=a.kind==='plans'?(book?.items??[]).map((item,i)=>[i,+(book.active===item.id),+(item.kind==='snapshot'),
      (item.state??d.paint).layers.length]):(system?.groups??[]).flatMap(g=>[
        [ix(g.id),ix(g.id),-1],...g.instances.map(links=>[ix(links.find(l=>l.source===g.id).target),ix(g.id),
          links.reduce((n,l)=>n+l.overrides.length,0)])]);
    return [rows.length,...rows.slice(a.offset,a.offset+24)];
  }
  const items=({objects,layers:(slot===d.source.material?d.paint:d.paint.textureSets?.[slot])?.layers??[],
    canvases:ids(d).map(id=>d.paint.imageDocuments[id]),assets:assets(d).map(id=>d.paint.assets[id])})[a.kind];
  if(a.kind==='layers'&&!slot)throw Error('贴图不存在');
  return [items.length,...items.slice(a.offset,a.offset+24).map((item,i)=>{
    const n=i+a.offset;
    if(a.kind==='objects')return [item.nodeIndex,...item.slots.slice(0,32).map(s=>names.indexOf(s))];
    if(a.kind==='layers')return [n,['paint','fill','decal','group'].indexOf(item.kind),+!!item.locked,+!!item.visible,
      item.opacity??1,+!!item.maskEnabled,items.findIndex(l=>l.id===item.parentId)];
    return [n,item.width??0,item.height??0];
  })];
}
export function summary(scene,{args:a,name}){
  const slot=a.slot!=null?'贴图 '+(a.slot+1)+' '+(scene.names[a.slot]??'')+' · ':'';
  const op=a.operation??a.mode??a.kind??a.method;
  let s=slot+(labels[op]??'');
  if(name==='chromove_component')s=({create:'创建组件',copy:'关联复制',reset:'重置覆盖',detach:'解除关联'})[op];
  if(name==='chromove_save_plan')s=(op==='branch'?'新建方案':'保存快照')+' · '+a.label;
  if(name==='chromove_plan'||name==='chromove_copy_layer')s=(op==='delete'?'删除':op==='open'?'打开':'复制图层')+' · 方案序号 '+a.plan;
  if(name==='chromove_index'&&['plans','components'].includes(a.kind))s=a.kind==='plans'?'方案和快照编号':'母版与实例编号';
  if(name==='chromove_brush')s+=' · '+a.points.length+' 个点 · 半径 '+a.radius+' · '+a.color;
  if(name==='chromove_uv')s+=' · 可能改变现有图案的位置';
  if(name==='chromove_photo'||name==='chromove_view')s='镜头 '+a.yaw+'° / '+a.pitch+'° · '+(a.size??512)+' px';
  if(name==='chromove_gap')s='只读测量 · '+a.pairs.length+' 对部件';
  if(a.camera==='composition')s='涂装三视图 / Livery views / 3 方向 · +Z';
  if(a.camera==='turnaround')s='正交三视图 · 正面、右侧、背面 · 含当前贴图';
  if(name==='chromove_element_place'||name==='chromove_element_preview')s=(catalog[a.element]?.name['zh-CN']??('个人元素 #'+a.element))+' · 画布 '+(a.canvas+1);
  if(name==='chromove_element_batch'||name==='chromove_element_revise')s='画布 '+(a.canvas+1)+' · '+a.items.length+' 个元素 · 一次撤销';
  if(name==='chromove_element_sheet')s=(a.source==='personal'?'个人元素':'内置元素')+' · '+a.query;
  if(name==='chromove_canvas_view')s='画布 '+(a.canvas+1)+' · '+a.zoom+'×';
  if(name==='chromove_poster')s=a.title+' · '+a.formats.join(' / ');
  if(name==='chromove_project'&&op==='copy'||name==='chromove_asset')s+=' '+a.label;
  if(a.node!=null)s+=' · 节点 '+a.node+' / 图元 '+a.primitive;
  if(a.layer!=null&&!['group','paint'].includes(a.operation))s+=' · 第 '+(a.layer+1)+' 层';
  return s+'\n'+JSON.stringify(a,null,2);
}
async function request(path,body,timeout=120000){
  const r=await fetch(path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},cache:'no-store',
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(timeout)});
  const v=await r.json();
  if(!r.ok)throw Object.assign(Error(v.error||'操作未完成'),{code:r.status===409?'stale':'invalid'});
  return v;
}
async function photo(d,a,review,paint,turnaround=false){
  const {createStudio}=await import('./chromove-studio-renderer.mjs');
  const settings=viewSettings(review?{...a,size:512,shadow:false,transparent:false}:a);
  const base={settings,revision:d.revision};
  const cached=review?null:await request(paint+'model-view',{...base,action:'check'});
  if(cached?.cached)return {route:'model-view',body:{settings,key:cached.key,action:'reuse'}};
  const engine=await createStudio(d,{...settings,size:review?512:settings.size>512?4096:512},AbortSignal.timeout(120000));
  try{
    if(review&&turnaround)return {image:engine.turnaround(settings)};
    if(review)return {image:engine.draw(settings,512).toDataURL('image/jpeg',.86)};
    return {route:'model-view',body:{settings,key:cached.key,action:'save',...engine.freeze(settings)}};
  }finally{engine.dispose();}
}
export async function prepare(d,scene,{name,args},h){
  const root='/api/projects/'+d.id,paint=root+'/paint/';
  if(name==='chromove_element_sheet')return gallery(args);
  if(name==='chromove_canvas_view')return feedback(d,args);
  if(name==='chromove_canvas_create')return {route:'commands',body:{operations:[{op:'image',action:'create',documentId:crypto.randomUUID(),patch:{name:'Canvas '+(ids(d).length+1),width:args.width,height:args.height,colorSpace:'srgb'}}]}};
  if(name==='chromove_element_batch'||name==='chromove_element_revise')return batch(d,args);
  if(name==='chromove_elements'){
    const q=args.query.replace(/#([0-9]+)$/,'').trim(),offset=Number(args.query.match(/#([0-9]+)$/)?.[1]||0);
    const mine=q.startsWith('personal:');
    const matches=(await findElements(mine?'personal':'builtin',mine?q.slice(9).trim():q)).slice(offset,offset+24);
    return {data:matches.map(d=>mine?[d.handle,1]:[catalog.indexOf(d),d.version])};
  }
  if(name==='chromove_element_info'){
    const d=await resolveHandle(args.element),keys=['serial','base','accent','ink','font','gap','slant','text','tracking','opacity','count','rows','size','motif','bend','seed','subtitle'];
    return {data:[[args.element,d.category==='personal'?1:d.version,...d.viewBox,featureCode(d)],...Object.entries(d.params).slice(0,24).map(([k,v])=>[
      k.startsWith('color')?1000+Number(k.slice(5)):k.startsWith('label')?2000+Number(k.slice(5)):keys.indexOf(k),['text','color','choice','integer'].indexOf(v.type),v.min??(v.type==='text'?1:0),v.max??v.maxLength??0])]};
  }
  if(name==='chromove_element_place'||name==='chromove_element_preview'){
    const documentId=ids(d)[args.canvas],target=d.paint.imageDocuments?.[documentId];
    if(!target)throw Error('画布不存在');
    const def=await resolveHandle(args.element),{id,version}=def;
    const body={element:{id,version},values:JSON.parse(args.values),documentId,
      widthPx:target.width*args.width,centerPx:[target.width*args.x,target.height*args.y],rotationDeg:args.rotation};
    const p=plan(target,body,def);
    if(name==='chromove_element_preview')return {data:[p.nodes.length+Number(p.nodes.length>1),Number(!!p.warnings.length),...p.outline]};
    return {route:'elements',body:{...body,op:'place',requestId:crypto.randomUUID()}};
  }
  if(name==='chromove_index'){
    const data=indexPage(d,scene,args);
    if(args.kind==='canvases'){
     const current=h?.drawing?.(),keys=ids(d);
     for(const row of data.slice(1))row.push(Number(keys[row[0]]===current));
    }
    return {data};
  }
  if(name==='chromove_asset'){
    const data=pattern({...args,quietRight:0},1).toDataURL('image/png').split(',')[1];
    return {route:'assets',body:{name:args.label+'.png',data}};
  }
  if(name==='chromove_view'||name==='chromove_photo'){
    if(name==='chromove_view'&&args.camera==='composition'){
      const r=await fetch(root+'/visual/observe',{method:'POST',headers:{'X-Chromove-Workspace':'visual','Content-Type':'application/json'},
        body:JSON.stringify({revision:d.revision,views:['front','front-left','front-right'],forward:'+z',size:1024,textureSize:1024,compact:true})});
      if(!r.ok)throw Error('visual_failed');
      const {contact,frames,warnings,revision}=await r.json();
      if(!contact||revision!==d.revision||frames.length!==3||warnings?.length)throw Error('visual_incomplete');
      const data=await fetch(root+'/visual/'+contact.id+'?png',{cache:'no-store'});
      if(!data.ok)throw Error('visual_expired');
      const blob=await data.blob();
      return {image:await new Promise((resolve,reject)=>{
        const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);
      })};
    }
    if(name==='chromove_view'&&args.camera==='viewport')return {image:await h.capture()};
    const {camera,...settings}=args;
    return photo(d,settings,name==='chromove_view',paint,camera==='turnaround');
  }
  const result=await request(paint+'agent-plan',{revision:d.revision,name,args});
  if(name==='chromove_gap')return {data:result.gaps};
  if(name==='chromove_geometry')return {data:[result.total,result.primitives,...result.triangles]};
  if(result.revision!==d.revision)throw Error('操作修订号已变化');
  return result;
}

export const needsReview=({name,args})=>['chromove_element_sheet','chromove_canvas_view','chromove_gap','chromove_geometry','chromove_view','chromove_project','chromove_deliver','chromove_uv'].includes(name)||
  ['remove','detach','reset','open','delete'].includes(args.operation);
export const separate=p=>['save-copy','backup','export-glb','export-textures','render'].includes(p.route);
export async function deliver(d,p,h,valid,show){
  const root='/api/projects/'+d.id,rev=d.revision;
  async function job(route,extra={}){
    await valid();
    const submitted=await request(root+'/paint/'+route,{revision:rev,...extra,requestId:crypto.randomUUID()});
    let state=submitted;
    while(['queued','running'].includes(state.status)){
      show((route==='preview'?'生成当前修订的 4K 预览':'任务已提交')+' · '+(state.status==='queued'?'排队中':'处理中'));
      await new Promise(resolve=>setTimeout(resolve,750));
      await valid(false);
      state=await request(root+'/jobs/'+submitted.id);
    }
    if(state.status!=='completed'||state.revision!==rev)throw Error('后台任务未完成，请核对任务记录');
    return state;
  }
  if(p.route==='save-copy'){
    await valid();
    const copy=await request(root+'/paint/save-copy',{revision:rev,...p.body});
    if(!copy.id||copy.id===d.id)throw Error('未确认工程副本');
    return {link:'/paint.html?project='+encodeURIComponent(copy.id),caption:'打开副本'};
  }
  let extra={};
  if(p.route.startsWith('export-')){
    const previewId=h.preview()??(await job('preview')).id;
    extra={confirmed:true,previewId,...p.route==='export-textures'&&{texturePreset:h.preset()}};
  }
  const state=await job(p.route,{...p.body,...extra});
  return {link:state.archiveUrl||state.renderUrl||state.glbUrl||state.packageUrl||state.outputUrl,caption:'查看结果',job:state.id};
}
