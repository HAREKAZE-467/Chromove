// SPDX-License-Identifier: GPL-3.0-only
import {Euler,Matrix4,Vector3} from 'three';
import {objectEffectiveFlags} from './scene-collections.mjs';
import {validAction,isStarter,profiles} from './chromove-workbench-tools.mjs';
import {modelTemplates} from './model-templates.mjs';
import {registerTextureSlots} from './material-focus.mjs';

import {extraTitles,summary,readOnly,needsReview,prepare,separate,deliver} from './chromove-workbench-actions.mjs';
const titles={...extraTitles,chromove_scene:'读取场景',chromove_build:'组合建模',chromove_loft:'曲线放样',chromove_paint:'新增填充图层',
  chromove_layer:'调整图层',chromove_decal:'放置素材',chromove_mesh:'编辑网格',chromove_transform:'变换物体'};
const pictures=d=>Object.keys(d.paint.assets).filter(k=>d.paint.assets[k].purpose!=='selection');
const stack=(d,name)=>name===d.source.material?d.paint:d.paint.textureSets?.[name];
function stop(code,message){throw Object.assign(Error(message),{code});}
function slotAt(scene,index){
  const name=scene.names[index];
  if(!name||!Object.hasOwn(scene.slots,name))stop('invalid','目标贴图不可绘制');
  return name;
}
export function planWork(d,scene,{name,args:a}){
  if(!validAction(name,a))stop('invalid','参数无效');
  const mesh=operation=>({route:'mesh-edit',body:{operation}});
  if(name==='chromove_build'||name==='chromove_loft'){
    if(a.replaceStarter&&!isStarter(d))stop('stale','只能替换未编辑的初始立方体');
    return mesh({type:name==='chromove_loft'?'buildLofts':'buildParts',...a});
  }
  if(name==='chromove_mesh'||name==='chromove_transform'){
    const {operation:type,node,offset,axis,count,mm}=a;
    const item=scene.objects.find(o=>o.nodeIndex===node);
    const c=d.paint.sceneCollections;
    const flags=item&&objectEffectiveFlags(c,item.name);
    if(!flags?.selectable||flags.excluded||d.paint.renderVisibility?.[item.name]===false||
      c?.transformLocks?.[d.source.files[d.source.reviewSource]+':'+node])
      stop('invalid','目标物体不可编辑');
    if(name==='chromove_transform'){
      const {key:binding,modelSha256}=scene.binding;
      if(!binding||!modelSha256||modelSha256!==d.source.files[d.source.reviewSource]||
        d.modeling&&d.modeling.modelSha256!==modelSha256)stop('stale','模型绑定已变化');
      const matrix=new Matrix4().makeRotationFromEuler(new Euler(...a.rotation.map(v=>v*Math.PI/180),'XYZ'))
        .scale(new Vector3(...a.scale)).multiply(new Matrix4().makeTranslation(...a.pivot.map(x=>-x)))
        .premultiply(new Matrix4().makeTranslation(...a.pivot.map((x,i)=>x+offset[i]))).toArray();
      const steps=[...(d.modeling?.steps??[]),{matrix,targets:[{id:node}]}];
      return {route:'model',body:{modeling:{version:d.modeling?.version??1,binding,modelSha256,steps}}};
    }
    return mesh(type==='duplicateObjects'?{type,node,nodes:[node],offset}:{type,node,primitive:0,axis,count,mm});
  }
  const at=(slot,edit)=>({op:'textureSet',name:slotAt(scene,slot),edit});
  let operations;
  if(name==='chromove_paint')operations=a.fills.map(({slot,...values})=>
    at(slot,{op:'add',kind:'fill',patch:{name:'AI 填充',values}}));
  if(name==='chromove_layer'){
    const l=stack(d,slotAt(scene,a.slot))?.layers[a.layer];
    if(!l||l.locked)stop('invalid','图层不存在或已锁定');
    operations=[at(a.slot,{op:'update',id:l.id,patch:{opacity:a.opacity,visible:a.visible}})];
  }
  if(name==='chromove_decal'){
    const image=pictures(d)[a.asset];
    if(!image)stop('invalid','图像不存在');
    operations=a.slots.map(slot=>at(slot,{op:'add',kind:'decal',patch:{
      image,space:'uv',name:'AI 贴花',x:a.x,y:a.y,scale:a.scale}}));
  }
  if(!operations)stop('invalid','未支持的操作');
  return {route:'commands',body:{operations}};
}

function detail(scene,{args:a,name}){
  const slot=i=>'贴图 '+(i+1)+' · '+scene.names[i];
  if(name==='chromove_loft')return (a.replaceStarter?'替换初始立方体，':'')+'曲线放样 · '+a.parts.length+' 个部件\n'+JSON.stringify(a.parts,null,2);
  if(a.parts)return (a.replaceStarter?'替换初始立方体，':'')+'新增 '+a.parts.length+' 个部件\n'+
    a.parts.map(p=>p.name+' · '+(modelTemplates[p.shape]??profiles[p.shape])+' · '+p.color+' · 位置 '+p.position+' · 尺寸 '+p.size+' · 旋转 '+p.rotation).join('\n');
  if(a.fills)return a.fills.map(p=>slot(p.slot)+' · '+p.color+' · 金属度 '+p.metallic+' · 粗糙度 '+p.roughness).join('\n');
  if(a.slots)return '素材 '+(a.asset+1)+' → '+a.slots.map(slot).join('、')+' · 位置 '+a.x+','+a.y+' · 比例 '+a.scale;
  if(name==='chromove_layer')return slot(a.slot)+' · 从底部第 '+(a.layer+1)+' 层 · '+(a.visible?'显示':'隐藏')+' · 不透明度 '+Math.round(a.opacity*100)+'%';
  if(name==='chromove_transform')return '节点 '+a.node+' · 平移 '+a.offset+' · 缩放 '+a.scale+' · 旋转 '+a.rotation+' · 中心 '+a.pivot;
  return '节点 '+a.node+' · '+({array:'阵列',mirror:'镜像',duplicateObjects:'复制'})[a.operation]+
    (a.operation==='duplicateObjects'?' · 偏移 '+a.offset:' · '+a.axis+(a.operation==='array'?' × '+a.count+' · '+a.mm+' mm':''));
}
// The number is only on the approved preview. Never stamp project pixels.
async function numberedView(source,code){
  if(!Number.isInteger(code)||code<10000||code>99999)throw Error('视图校验码无效');
  const img=new Image();img.src=source;await img.decode();
  const c=document.createElement('canvas');
  c.width=Math.max(200,img.width);c.height=img.height+52;
  const ctx=c.getContext('2d');
  ctx.fillStyle='black';ctx.fillRect(0,0,c.width,c.height);
  ctx.fillStyle='white';ctx.font='bold 38px monospace';ctx.textAlign='center';
  ctx.fillText(String(code),c.width/2,39);
  ctx.drawImage(img,0,52);
  for(const q of [.94,.84,.7,.55]){
    const url=c.toDataURL('image/jpeg',q);
    if(url.length<600000&&url.startsWith('data:image/jpeg;base64,'))return url;
  }
  throw Error('视图过大，请选择摄影棚镜头');
}
// Only an isolated display-normal change can be adopted without another
// decision. Never infer this from a revision number or the action label.
export function shadingOnly(a,b){
  if(!a?.paint||!b?.paint||a.id!==b.id||b.revision!==a.revision+1)return false;
  const content=({revision,updated,paint:{objectShading,...paint},...doc})=>JSON.stringify({...doc,paint});
  return JSON.stringify(a.paint.objectShading)!==JSON.stringify(b.paint.objectShading)&&content(a)===content(b);
}
export function workbenchBridge(h){
  function sameTarget(g){
    const d=h.read();
    return d?.id===g.project&&d.textureSetName===g.textureSet&&h.area()===g.area&&
      h.layer()===g.selected&&!h.selection?.()&&h.mode()===g.mode;
  }
  function rebaseShading(g){
    if(!g||!sameTarget(g)||h.read().revision===g.revision)return false;
    const d=h.original();
    if(g.baseline?.revision!==g.revision||!shadingOnly(g.baseline,d))return false;
    g.revision=d.revision;g.baseline=d;g.scene=null;
    return true;
  }
  function guard(g,live){
    const d=h.read();
    if(!live()||!h.visible()||!g?.context.workbench||g.halted)stop('cancelled','工作台操作已停止');
    if(!d||d.id!==g.project||d.revision!==g.revision||d.textureSetName!==g.textureSet||h.area()!==g.area||
       h.layer()!==g.selected||h.selection?.())stop('stale','工程、工作区或选择已改变，请重新发令');
    if(h.blocked()||h.editing())stop('busy','请先结束正在进行的编辑');
    if(h.mode()!==g.mode)stop('cancelled','已切换操作模式');
  }
  async function inspect(g,live){
    guard(g,live);
    const r=await fetch('/api/projects/'+g.project+'/paint/render-objects',{cache:'no-store',signal:AbortSignal.timeout(20000)});
    if(!r.ok)stop('invalid','读取场景失败');
    const {objectSlots:objects,textureSlots:slots}=await r.json();
    guard(g,live);
    const d=h.original(),names=[...new Set([d.source.material,...Object.keys(slots)])];
    registerTextureSlots(d,slots);
    g.baseline=d;
    g.scene={names,objects,slots};
    const report={area:g.area,writesLeft:Math.max(0,Math.min(g.limit,h.limit())-g.writes),revision:d.revision,starter:isStarter(d),editable:d.source.format==='glb'&&!d.source.preservedSurface&&!d.paint.gameTemplate,
      objectCount:objects.length,objects:objects.slice(0,128).map(o=>[o.nodeIndex,o.slots.map(s=>names.indexOf(s)).filter(i=>i>=0).slice(0,32)]),
      slotCount:names.length,activeSlot:names.indexOf(h.read().source.material),assets:pictures(d).length,
      layers:names.slice(0,128).map(s=>stack(d,s)?.layers.length??0)};
    g.scene.editable=report.editable;
    if(report.activeSlot<0)stop('stale','当前贴图已不在场景中');
    while(report.objects.length&&JSON.stringify(report).length>11000)report.objects.pop();
    return report;
  }
  function bind(goal){
    if(!h.enabled()||h.selection?.()||h.area()==='drawing')return;
    goal.context.workbench=true;
    if(h.area()==='modeling'&&goal.context.target==='library')goal.context.target='scene';
    Object.assign(goal,{baseline:h.original(),area:h.area(),selected:h.layer(),mode:h.mode(),writes:0,limit:h.limit(),autoWork:h.autonomous()});
  }
  async function execute(g,work,entry,live,verify){
    const row=document.createElement('div'),label=document.createElement('p');
    row.className='work-step';entry.append(row);row.append(label);
    const title=titles[work.name],show=s=>{label.textContent=title+' · '+s;};
    show('核对工程');
    let committed=false,completed=false,attempted=false,evidence;
    const {name}=work;
    try{
      if(live()&&g&&!g.halted&&h.visible()&&rebaseShading(g)){
        show('已同步着色设置，重新核对目标');
        await inspect(g,live);
      }
      guard(g,live);
      if(!validAction(work.name,work.args))stop('invalid','指令参数错误');
      if(name!=='chromove_scene'){
        if(!g.scene)stop('invalid','请先读取场景');
        if(['chromove_loft','chromove_gap','chromove_build','chromove_mesh','chromove_transform','chromove_edit_mesh','chromove_uv','chromove_geometry'].includes(name)&&!g.scene.editable)
          stop('invalid','当前模型不支持编辑网格');
        const read=readOnly(name);
        const check=()=>{
          guard(g,live);
          if(!read&&g.writes>=Math.min(h.limit(),g.limit))stop('limit','已达本轮写入上限');
        };
        check();
        if(name==='chromove_transform'){
          const m=await fetch('/api/projects/'+g.project+'/viewport',{cache:'no-store',signal:AbortSignal.timeout(15000)});
          if(!m.ok)stop('invalid','无法核对模型绑定');
          g.scene.binding=await m.json();
          check();
        }
        const extended=Object.hasOwn(extraTitles,name);
        const description=extended?summary(g.scene,work):detail(g.scene,work);
        const info=document.createElement('details'),caption=document.createElement('summary'),body=document.createElement('p');
        caption.textContent=description.split('\n')[0];body.textContent=description;info.append(caption,body);row.append(info);
        show('准备操作');
        const plan=extended?await prepare(h.original(),g.scene,work,h):planWork(h.original(),g.scene,work);
        check();
        const share=['chromove_view','chromove_geometry','chromove_gap'].includes(name);
        if(plan.image){
          plan.image=await numberedView(plan.image,work.visualCode);
          check();
          const image=document.createElement('img');
          image.src=plan.image;image.alt='待发送给当前模型的单张预览';image.style.maxWidth='100%';row.append(image);
        }
        if(name==='chromove_gap')body.textContent+='\n节点 A、节点 B、表面间距、最近点向量 XYZ\n'+JSON.stringify(plan.data);
        if(name==='chromove_geometry')body.textContent+='\n三角面与局部坐标、UV\n'+JSON.stringify(plan.data);
        const automatic=!needsReview(work)&&(read||g.autoWork&&h.autonomous());
        if(!automatic){
          show(share?'仅本次发送给当前 Codex 会话，等待确认':'等待确认');
          const accept=await new Promise(resolve=>{
            const actions=document.createElement('div');actions.className='buttons';row.append(actions);
            const finish=v=>{clearInterval(timer);actions.remove();resolve(v);};
            const timer=setInterval(()=>{if(!live()||!h.visible()||g.mode!==h.mode())finish(false);},250);
            for(const [label,yes] of [[share?'确认发送本次预览':'确认执行',true],['拒绝并停止',false]]){
              const b=document.createElement('button');b.textContent=label;b.type='button';b.onclick=()=>finish(yes);actions.append(b);
            }
            actions.scrollIntoView({block:'nearest'});
          });
          if(!accept)stop('cancelled','已取消');
        }
        const valid=async(recheck=true)=>{
          guard(g,live);
          if(recheck&&!await verify()||automatic&&!read&&!h.autonomous())stop('cancelled','会话或授权已变化');
          guard(g,live);
        };
        if(read){
          if(share)await valid();
          evidence=plan.image??plan.data;
        }else{
          await valid();check();show('正在执行');g.writes++;
          if(g.writes>=Math.min(h.limit(),g.limit))g.auto=false;
          attempted=true;
          if(separate(plan)){
            const item=await deliver(h.original(),plan,h,valid,show);
            if(item.link&&/^\/(?:api\/projects\/|paint\.html\?project=)/.test(item.link)){
              const a=document.createElement('a');a.href=item.link;a.textContent=item.caption;a.target='_blank';a.rel='noopener';row.append(a);
            }
            completed=true;
          }else{
            const receipt=await h.execute(g.project,g.revision,plan);
            committed=true;
            if(receipt?.id!==g.project||receipt.revision!==g.revision+1||h.read()?.revision!==receipt.revision)
              stop('uncertain','请核对实际写入结果');
            g.revision=receipt.revision;g.textureSet=h.read().textureSetName;g.selected=h.layer();
            g.baseline=h.original();g.scene=null;
          }
        }
      }
      const result=await inspect(g,live);
      show('r'+result.revision+' · '+result.objectCount+' 个物体 · '+result.slotCount+' 张贴图'+(committed?' · 可撤销':completed?' · 已完成':''));
      return {result,evidence};
    }catch(e){
      // A confirmed write, unknown transport result, cancellation, or changed
      // target must never be replayed. Refresh only for proven non-writes.
      if(g&&!g.halted&&!committed&&!completed&&live()&&h.visible()&&sameTarget(g)&&
         !['cancelled','limit','uncertain'].includes(e.code)){
        const synced=(!attempted||e.code==='conflict')&&rebaseShading(g);
        const noWrite=!attempted||e.code==='rejected';
        if(synced||noWrite&&h.read().revision===g.revision&&e.code!=='stale'){
          if(attempted&&e.code==='rejected')g.writes--;
          g.scene=null;
          show(e.message+' · 未写入，重新读取场景后可继续');
          return {result:synced?'resync':e.code==='busy'?'wait':'revise'};
        }
      }
      if(g){g.halted=true;g.auto=false;}
      show((committed?'已写入，复查未完成。':'')+e.message);
      return {result:committed?'uncertain':['cancelled','stale','limit','busy','invalid'].includes(e.code)?e.code:'uncertain'};
    }
  }
  return {bind,execute};
}
