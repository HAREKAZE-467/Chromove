// SPDX-License-Identifier: GPL-3.0-only
// Project-level links only coordinate harmless virtual guides. Every concrete
// line is also saved in the individual native-validated draft for undo/portability.
import {createHash} from 'node:crypto';
import {surfaceDesignBinding,surfaceApplyId} from './surface-design-service.mjs';
import {computeSurfaceDesign} from './native-compute.mjs';

const MAX_GROUPS=128;
const nameOk=s=>typeof s==='string'&&!!s.trim()&&[...s].length<=80&&!/[\p{Cc}\p{Cs}]/u.test(s);
const id=s=>typeof s==='string'&&/^[-a-zA-Z0-9_]{1,100}$/.test(s)&&!['__proto__','constructor','prototype'].includes(s);
const ver=n=>Number.isInteger(n)&&n>=1&&n<0xffffffff;
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const point=p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1);
const nonzero=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])>=1e-6;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const near=(p,q)=>Math.max(...p.map((v,i)=>Math.abs(v-q[i])))<=1e-8;
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fail=(s,status=400)=>Object.assign(Error(s),{status});
const key='surfaceGuideLinks';
const admissible=['revision','designId','baseVersion'];
const operands={
  link:['targetDesignId','targetVersion','name','points','sourceEdge'],
  move:['linkId','points'],unlink:['linkId']
};
const isLine=p=>Array.isArray(p)&&p.length===2&&p.every(point)&&nonzero(...p);
const lineFor=([from,to])=>({kind:'virtual',from,to});
const locates=(edges,p)=>{
  const hits=[];
  for(let i=0;i<edges.length;i++){
    const e=edges[i];
    if(e.kind==='virtual'&&(near(e.from,p[0])&&near(e.to,p[1])||near(e.from,p[1])&&near(e.to,p[0])))hits.push(i);
  }
  return hits;
};
export function sharedGuideRequest(input,mode){
  if(!obj(input)||!Number.isSafeInteger(input.revision)||input.revision<0||
    !id(input.designId)||!ver(input.baseVersion))throw fail('须明确工程修订与已保存设计稿版本');
  if(mode==='inspect'){
    if(Object.keys(input).some(k=>!admissible.includes(k)))throw fail('无效的对位查询参数');
    return Object.fromEntries(admissible.map(k=>[k,input[k]]));
  }
  if(!Object.hasOwn(operands,input.operation))throw fail('仅支持关联、同步移动或解除关联');
  const allowed=[...admissible,'operation',...operands[input.operation],...(mode==='commit'?['fingerprint','requestId']:[])];
  if(Object.keys(input).some(k=>!allowed.includes(k)))throw fail('无效的对位编辑参数');
  const output={revision:input.revision,designId:input.designId,baseVersion:input.baseVersion,operation:input.operation};
  if(input.operation==='link'){
    const {targetDesignId,targetVersion,name,points,sourceEdge}=input;
    if(!id(targetDesignId)||targetDesignId===input.designId||!ver(targetVersion)||!nameOk(name)||
      (sourceEdge===undefined?!isLine(points):!Number.isInteger(sourceEdge)||sourceEdge<0||sourceEdge>500000||points!==undefined))
      throw fail('选择另一稿、名称和一条虚拟线，或输入两个不同的 0–1 归一化坐标');
    Object.assign(output,{targetDesignId,targetVersion,name:name.trim(),...(sourceEdge===undefined?{points}:{sourceEdge})});
  }else{
    if(!id(input.linkId)||input.operation==='move'&&!isLine(input.points))throw fail('缺少关联编号或有效的新对位坐标');
    Object.assign(output,{linkId:input.linkId,...(input.operation==='move'?{points:input.points}:{})});
  }
  if(mode==='commit'){
    if(!surfaceApplyId(input.requestId)||typeof input.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(input.fingerprint))
      throw fail('须确认已核对的对位候选');
    Object.assign(output,{requestId:input.requestId,fingerprint:input.fingerprint});
  }
  return output;
}
function groupsFor(doc){
  const groups=doc.paint.designSystem?.[key]??[];
  if(!Array.isArray(groups)||groups.length>MAX_GROUPS||groups.some(g=>!obj(g)||!id(g.id)||!nameOk(g.name)||!isLine(g.points)||
    !Array.isArray(g.members)||g.members.length!==2||g.members.some(v=>!id(v))||g.members[0]===g.members[1])||
    new Set(groups.map(g=>g.id)).size!==groups.length)
    throw fail('工程里的共享对位数据无效，未覆盖旧记录',409);
  return groups;
}
function presentLink(link,drafts){
  return {...link,members:link.members.map(id=>{
    const d=drafts.find(x=>x.id===id);
    return {id,name:d?.name??null,version:d?.version??null,
      current:!!d&&locates(d.edges??[],link.points).length===1};
  })};
}
function coordinateMatch(source,target){
  // Not a vehicle-axis or real-world distance claim. The aspect must agree
  // for common normalized drawing positions to represent the same proportions.
  return source.width*target.height===target.width*source.height;
}
export function planSharedGuides(doc,input,{inspect=false}={}){
  if(doc.revision!==input.revision||!doc.paint)throw fail('工程已变化，请重开对位工具',409);
  const drafts=doc.paint.surfaceDesigns??[],source=drafts.find(d=>d.id===input.designId&&d.version===input.baseVersion);
  if(!source)throw fail('设计稿版本已变化',409);
  const groups=groupsFor(doc);
  const own=groups.filter(g=>g.members.includes(source.id));
  if(inspect)return {saved:false,revision:doc.revision,groups:own.map(g=>presentLink(g,drafts)),
    virtual:(source.edges??[]).flatMap((e,index)=>e.kind==='virtual'&&isLine([e.from,e.to])
      ?[{index,points:[e.from,e.to],linked:own.some(g=>locates([e],g.points).length===1)}]:[]),
    compatible:drafts.filter(d=>d.id!==source.id&&d.modelSha256===source.modelSha256&&d.uvSha256===source.uvSha256&&coordinateMatch(source,d))
      .map(d=>({id:d.id,name:d.name,version:d.version,width:d.width,height:d.height}))};
  let next=groups.slice(),update=[],record;
  if(input.operation==='link'){
    const target=drafts.find(d=>d.id===input.targetDesignId&&d.version===input.targetVersion);
    if(!target||target.modelSha256!==source.modelSha256||target.uvSha256!==source.uvSha256||!coordinateMatch(source,target))
      throw fail('关联须使用同一登记模型和相同画幅比例的两份当前设计稿',409);
    if(groups.length>=MAX_GROUPS)throw fail('共享对位数量已达上限',413);
    const e=input.sourceEdge===undefined?null:source.edges?.[input.sourceEdge];
    if(input.sourceEdge!==undefined&&(!e||e.kind!=='virtual'||!isLine([e.from,e.to])))
      throw fail('只有明确选择的虚拟对位线可关联，真实折边／切口不能关联',409);
    const points=e?[e.from,e.to]:input.points;
    const members=[source.id,target.id].sort();
    if(groups.some(g=>g.members.some(id=>members.includes(id))&&locates([lineFor(g.points)],points).length))
      throw fail('其中一稿已关联这条对位线，先解除原有关联',409);
    record={id:'guide-'+hash(['guides-v1',doc.id,members,points]),name:input.name,points,members};
    update=[source,target].flatMap(d=>{
      const edges=d.edges??[],count=locates(edges,points).length;
      if(count>1)throw fail('同位置有多条对位线，删除重复线后再关联',409);
      return count?[]:[{...d,version:d.version+1,edges:[...edges,lineFor(points)]}];
    });
    next.push(record);
  }else{
    record=own.find(g=>g.id===input.linkId);
    if(!record)throw fail('共享对位已解除或不属于当前稿件',409);
    if(input.operation==='unlink'){
      next=next.filter(g=>g.id!==record.id);
    }else{
      const peers=record.members.map(id=>drafts.find(d=>d.id===id));
      if(peers.some(d=>!d||d.modelSha256!==source.modelSha256||d.uvSha256!==source.uvSha256||!coordinateMatch(source,d)))
        throw fail('共享对位的旧画幅或登记已变化，请解除关联后重建',409);
      if(groups.some(g=>g.id!==record.id&&g.members.some(id=>record.members.includes(id))&&
        locates([lineFor(g.points)],input.points).length))throw fail('新的对位点与另一已链接线重叠',409);
      update=peers.map(d=>{
        const edges=d.edges??[],matched=locates(edges,record.points);
        if(matched.length!==1||locates(edges,input.points).some(i=>i!==matched[0]))
          throw fail('已有对位线失配或新线会重叠，未修改任一稿。可解除关联以保留各自的线。',409);
        const nextEdges=edges.map((edge,i)=>i===matched[0]?lineFor(input.points):edge);
        return {...d,version:d.version+1,edges:nextEdges};
      });
      record={...record,points:input.points};
      next=next.map(g=>g.id===record.id?record:g);
    }
  }
  return {next,update,record};
}
export async function stageSharedGuides(doc,input,{inspect,checkRevision,signal}){
  const planned=planSharedGuides(doc,input,{inspect});
  if(inspect){checkRevision();signal?.throwIfAborted();return planned;}
  const {next,update,record}=planned;
  if(input.operation!=='unlink'){
    const drafts=doc.paint.surfaceDesigns;
    // At least one original receiver of each registered draft must still be
    // verifiable in the active GLB. The guide never grants a new paint face.
    const peers=record.members.map(id=>drafts.find(d=>d.id===id));
    if(peers.some(d=>!d?.faces?.length))throw fail('共享对位所用的登记面缺失',409);
    const seen=new Map(peers.map(d=>[d.faces[0].id.join(':'),d.faces[0].id]));
    const bind=await surfaceDesignBinding(doc,[...seen.values()],{signal});
    if(peers.some(d=>d.modelSha256!==bind.modelSha256||d.uvSha256!==bind.uvSha256)||
      bind.faces.filter(f=>f.selected).length!==seen.size)
      throw fail('原模型／游戏 UV 已变化，未改共享线',409);
    let current=drafts;
    for(const draft of update){
      const checked=await computeSurfaceDesign({modelSha256:draft.modelSha256,uvSha256:draft.uvSha256,
        surfaceSelections:doc.paint.surfaceSelections??[],surfaceDesigns:current,
        command:{op:'rebindSurfaceDesign',baseVersion:draft.version-1,draft}},'surface-design-project',{signal});
      if(!checked.surfaceDesigns?.some(d=>d.id===draft.id&&d.version===draft.version))
        throw fail('原生校验未确认共享对位线',502);
      current=checked.surfaceDesigns;
    }
  }
  checkRevision();signal?.throwIfAborted();
  const {requestId,fingerprint,...identity}=input;
  const candidate=hash(['shared-surface-guide-v1',doc.id,identity,next,update.map(d=>[d.id,d.version,d.edges])]);
  if(fingerprint&&fingerprint!==candidate)throw fail('对位候选已变化，请重新核对',409);
  return {...planned,summary:{saved:false,revision:doc.revision,fingerprint:candidate,
    linkId:record.id,name:record.name,affected:record.members,points:record.points,operation:input.operation,outputsChanged:false}};
}
