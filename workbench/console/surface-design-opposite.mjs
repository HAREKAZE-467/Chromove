// SPDX-License-Identifier: GPL-3.0-only
// Explicit two-draft pairing and editable transfer. No inferred vehicle axis,
// source artwork rasterization, user-supplied mesh, or automatic publication.
import {createHash} from 'node:crypto';
import {surfaceDesignBinding,surfaceApplyId} from './surface-design-service.mjs';
import {collectLayoutPanels} from './surface-design-layout.mjs';
import {layoutKey,patchPoints} from './public/surface-design-layout-math.mjs';
import {documentFrame,editingSide} from './public/image-document-size.mjs';
import {computeSurfaceDesign} from './native-compute.mjs';

const MAX_LAYOUT_LAYERS=128;
const shapeTolerance=.008;
const bad=(message,status=400,details)=>Object.assign(Error(message),{status,...(details?{surfaceOpposite:details}:{})});
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const id=x=>typeof x==='string'&&/^[-a-zA-Z0-9_]{1,100}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const anchor=x=>Array.isArray(x)&&x.length===3&&x.every(n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff);
const version=x=>Number.isInteger(x)&&x>=1&&x<0xffffffff;
const escName=name=>typeof name==='string'?name.trim():'';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const selectors=['revision','designId','baseVersion','targetDesignId','targetVersion'];
const planKeys=['name','sourcePanel','targetPanel','relation','layers'];
export function oppositeRequest(input,mode){
  const allowed=[...selectors,...(mode==='inspect'?[]:planKeys),...(mode==='commit'?['requestId','fingerprint']:[])];
  if(!object(input)||Object.keys(input).some(key=>!allowed.includes(key))||!Number.isSafeInteger(input.revision)||input.revision<0||
     !id(input.designId)||!id(input.targetDesignId)||input.designId===input.targetDesignId||
     !version(input.baseVersion)||!version(input.targetVersion))
    throw bad('须明确选择两份不同版本的已保存设计稿');
  const root=Object.fromEntries(selectors.map(key=>[key,input[key]]));
  if(mode==='inspect')return root;
  const panel=p=>object(p)&&Object.keys(p).length===2&&anchor(p.anchor)&&digest(p.membership)&&
    {anchor:p.anchor,membership:p.membership};
  const sourcePanel=panel(input.sourcePanel),targetPanel=panel(input.targetPanel),name=escName(input.name);
  const roles=['background','portrait','text'];
  if(!sourcePanel||!targetPanel||!['same','switch-sides'].includes(input.relation)||
    !name||[...name].length>80||/[\p{Cc}\p{Cs}]/u.test(name)||
    !Array.isArray(input.layers)||!input.layers.length||input.layers.length>MAX_LAYOUT_LAYERS||
    input.layers.some(l=>!object(l)||Object.keys(l).length!==3||!id(l.id)||!roles.includes(l.role)||
      typeof l.mirror!=='boolean'||l.role==='text'&&l.mirror)||
    new Set(input.layers.map(l=>l.id)).size!==input.layers.length)
    throw bad('请指定已核对的一对板块、排版关系、备选名与独立的素材方向。文字必须正读。');
  const result={...root,name,sourcePanel,targetPanel,relation:input.relation,
    layers:input.layers.map(({id,role,mirror})=>({id,role,mirror})).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)};
  if(mode==='commit'){
    if(!surfaceApplyId(input.requestId)||!digest(input.fingerprint))throw bad('须使用最新复核的复制候选');
    Object.assign(result,{requestId:input.requestId,fingerprint:input.fingerprint});
  }
  return result;
}
export function oppositeIdentity(project,requestId){
  const hash=sha(['opposite-surface-v1',project,requestId]);
  return {id:'opposite-'+hash,imageDocumentId:'opposite-image-'+hash};
}

function profile(panel,draft,reflection=false){
  const [l,t,r,b]=panel.bounds,w=r-l,h=b-t,edges=new Map();
  if(![w,h].every(n=>Number.isFinite(n)&&n>1e-6))return null;
  const int=u=>Math.round(u*1e6);
  const point=([x,y])=>[int(reflection?1-(x-l)/w:(x-l)/w),int((y-t)/h)];
  const key=p=>p.join(':');
  let twiceArea=0,pieces=0;
  for(const face of panel.rows)for(const tri of face.coverage){
    if(++pieces>250000)return null;
    const [a,b,c]=patchPoints(face,tri,draft.width,draft.height).map(point);
    const area=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]));
    if(area<=0)continue;
    twiceArea+=area;
    for(const [p,q] of [[a,b],[b,c],[c,a]]){
      const x=key(p),y=key(q);if(x===y)continue;
      const edge=x<y?x+'/'+y:y+'/'+x;
      const count=(edges.get(edge)??0)+1;
      if(count>2)return null;
      edges.set(edge,count);
    }
  }
  const boundary=[...edges].filter(([,n])=>n===1).map(([s])=>s).sort();
  // Require a resolved visible boundary and non-aliased covered area. An
  // unresolved T-junction or mismatched topology never becomes guessed match.
  return boundary.length&&twiceArea>0&&twiceArea<=2e12+1e7?{w,h,boundary,twiceArea}:null;
}
function relation(a,b){
  if(!a||!b||a.boundary.length!==b.boundary.length||
    a.boundary.some((s,i)=>s!==b.boundary[i])||Math.abs(a.twiceArea-b.twiceArea)>2e7)return null;
  const sx=b.w/a.w,sy=b.h/a.h;
  return Number.isFinite(sx)&&Math.abs(sx-sy)<=shapeTolerance*Math.max(sx,sy)?[sx,sy]:null;
}
const state=(panel,match=[])=>({anchor:panel.anchor,membership:panel.membership,bounds:panel.bounds,
  targets:panel.targets,count:panel.rows.length,match});
function layerEligibility(layer){
  if(!['image','shape'].includes(layer.kind))return '仅支持可独立编辑的图形、图像或文字';
  if(layer.parentId||layer.embedded||layer.warp||layer.maskEnabled||layer.maskStrokes?.length||
     layer.maskWarpSteps?.length||layer.maskGradient||layer.clipToBelow||layer.clipping||layer.adjustment)
    return '包含组、链接素材、蒙版、剪贴或变形，请保留原稿或先选独立图层';
  if(![layer.x,layer.y,layer.scale,layer.rotation].every(Number.isFinite)||
     !Array.isArray(layer.stretch)||layer.stretch.length!==2||!layer.stretch.every(Number.isFinite))
    return '缺少可核实的可编辑放置参数';
  if(layer.text&&layer.stretch.some(n=>n<=0))return '此文字已镜像，须先在源图改成正读';
  return null;
}
const cleanAngle=a=>((a+180)%360+360)%360-180;
export function transferOppositeLayers(sourceDoc,targetDoc,sourceDraft,targetDraft,sourcePanel,targetPanel,request,factors){
  if((sourceDoc.colorSpace??'srgb')!==(targetDoc.colorSpace??'srgb'))throw bad('画布工作色域不同，未复制。请先准备匹配的画布。',409);
  const src=documentFrame(sourceDoc),dst=documentFrame(targetDoc);
  const resolution1=[sourceDraft.width,sourceDraft.height],resolution2=[targetDraft.width,targetDraft.height];
  const stretch=factors.map((q,i)=>q*dst[i+2]/resolution2[i]/(src[i+2]/resolution1[i]));
  if(stretch.some(v=>!Number.isFinite(v)||v<.125||v>8)||Math.abs(stretch[0]-stretch[1])>shapeTolerance*Math.max(...stretch))
    throw bad('配对稿在素材画布上的物理比例不一致，未复制。',409);
  const s=stretch[0], rules=new Map(request.layers.map(layer=>[layer.id,layer]));
  const found=[];
  for(const layer of sourceDoc.layers){
    const rule=rules.get(layer.id);if(!rule)continue;
    const reason=layerEligibility(layer);
    if(reason||Boolean(layer.text)!==(rule.role==='text'))throw bad('图层「'+layer.name+'」不能按所选角色转移：'+(reason??'文字必须选择文字角色'),409,
      {layerId:layer.id,reason:reason??'text-role'});
    const canvas=[layer.x,layer.y].map((a,i)=>(a*editingSide-src[i])*resolution1[i]/src[i+2]);
    const point=canvas.map((v,i)=>targetPanel.center[i]+(v-sourcePanel.center[i])*factors[i]*
      (i===0&&request.relation==='switch-sides'?-1:1));
    const [x,y]=point.map((v,i)=>(dst[i]+v*dst[i+2]/resolution2[i])/editingSide);
    if([x,y].some(v=>!Number.isFinite(v)||v< -1||v>2)||!Number.isFinite(layer.scale*s)||layer.scale*s<=0)
      throw bad('图层「'+layer.name+'」无法在目标画布定位，未复制。',409);
    const flip=rule.role!=='text'&&rule.mirror;
    const copy={...structuredClone(layer),x,y,scale:layer.scale*s,
      rotation:flip?cleanAngle(-layer.rotation):layer.rotation,
      stretch:[flip?-layer.stretch[0]:layer.stretch[0],layer.stretch[1]]};
    found.push(copy);rules.delete(layer.id);
  }
  if(rules.size)throw bad('若干选择的源图层已变化，未复制',409,{layerIds:[...rules.keys()]});
  return found;
}
function checkDoc(doc,request){
  if(doc.revision!==request.revision)throw bad('工程修订已变化',409);
  const drafts=doc.paint?.surfaceDesigns??[];
  const from=drafts.find(d=>d.id===request.designId&&d.version===request.baseVersion);
  const to=drafts.find(d=>d.id===request.targetDesignId&&d.version===request.targetVersion);
  const images=doc.paint?.imageDocuments??{};
  if(!from||!to||from.modelSha256!==to.modelSha256||from.uvSha256!==to.uvSha256||
     !images[from.imageDocumentId]||!images[to.imageDocumentId])
    throw bad('源稿与目标稿须属于同一原模型／游戏 UV，并各有可编辑画布',409);
  if(from.width!==images[from.imageDocumentId].width||from.height!==images[from.imageDocumentId].height||
    to.width!==images[to.imageDocumentId].width||to.height!==images[to.imageDocumentId].height)
    throw bad('画布尺寸与稿件指纹不相符，未复制',409);
  return [from,to,images[from.imageDocumentId],images[to.imageDocumentId]];
}
async function registered(doc,drafts,signal){
  const ids=new Map();
  for(const draft of drafts){
    
    for(const face of draft.faces)ids.set(layoutKey(face.id),face.id);
  }
  
  const bind=await surfaceDesignBinding(doc,[...ids.values()],{includeTopology:true,signal});
  if(drafts.some(d=>d.modelSha256!==bind.modelSha256||d.uvSha256!==bind.uvSha256))
    throw bad('原模型或游戏 UV 已变化，未复制',409);
  const actual=new Map(bind.faces.map(row=>[layoutKey(row.id),row]));
  for(const draft of drafts)for(const face of draft.faces){
    const row=actual.get(layoutKey(face.id));
    if(!row?.selected||row.material!==face.target||!row.gameUv||
      row.gameUv.some((uv,i)=>uv.some((v,k)=>Math.abs(v-face.gameUv[i][k])>1e-6)))
      throw bad('真实接收面或原游戏 UV 已变化，未复制',409,{face:face.id});
  }
  return drafts.map(d=>collectLayoutPanels(d,bind));
}
function sameReceivers(a,b){
  const ids=new Set(a.rows.map(r=>layoutKey(r.id)));
  return b.rows.some(r=>ids.has(layoutKey(r.id)));
}
export function possibleOpposites(from,to,sourcePanels,targetPanels){
  const targets=targetPanels.map(panel=>({panel,profile:profile(panel,to)}));
  const index=new Map();
  for(const {panel,profile:p} of targets){
    if(!p)continue;
    const sig=sha(p.boundary),bucket=index.get(sig)??[];
    bucket.push({panel,p});index.set(sig,bucket);
  }
  return sourcePanels.map(panel=>{
    const matches=[];
    for(const [mode,flip] of [['same',false],['switch-sides',true]]){
      const p=profile(panel,from,flip);if(!p)continue;
      for(const {panel:peer,p:pp} of index.get(sha(p.boundary))??[]){
        if(!sameReceivers(panel,peer)&&relation(p,pp))
          matches.push({target:peer.anchor,relation:mode});
      }
    }
    return state(panel,matches);
  });
}
export async function stageOpposite(doc,request,{signal,checkRevision,inspect}){
  const [from,to,sourceDoc,targetDoc]=checkDoc(doc,request);
  const [sourcePanels,targetPanels]=await registered(doc,[from,to],signal);
  checkRevision();signal?.throwIfAborted();
  if(inspect){
    const source=possibleOpposites(from,to,sourcePanels,targetPanels);
    const target=targetPanels.map(p=>state(p));
    return {revision:doc.revision,saved:false,source,target,
      unmatchedSource:source.filter(p=>!p.match.length).map(p=>p.anchor),
      unmatchedTarget:target.filter(p=>!source.some(s=>s.match.some(m=>same(m.target,p.anchor)))).map(p=>p.anchor),
      ambiguousSource:source.filter(p=>new Set(p.match.map(m=>layoutKey(m.target))).size>1).map(p=>p.anchor),
      layers:sourceDoc.layers.map(l=>({id:l.id,name:l.name,kind:l.text?'text':l.kind,unavailable:layerEligibility(l)}))};
  }
  const pick=(set,selected)=>set.find(p=>same(p.anchor,selected.anchor)&&p.membership===selected.membership);
  const a=pick(sourcePanels,request.sourcePanel),b=pick(targetPanels,request.targetPanel);
  if(!a||!b||sameReceivers(a,b))throw bad('请选择一对互不重合、指纹仍然有效的真实接收板块',409);
  const ratio=relation(profile(a,from,request.relation==='switch-sides'),profile(b,to));
  if(!ratio)throw bad('两块板的边界或比例不匹配；保留两份原稿。请选择对应板块。',409,
    {unmatched:[{source:a.anchor,target:b.anchor,reason:'shape-or-orientation'}]});
  const layers=transferOppositeLayers(sourceDoc,targetDoc,from,to,a,b,request,ratio);
  const otherAssets=layers.flatMap(l=>l.asset&&!doc.paint.assets?.[l.asset]?[l.id]:[]);
  if(otherAssets.length)throw bad('有素材缺失，未复制',409,{layerIds:otherAssets});
  const {requestId,fingerprint,...inputs}=request;
  const identity=oppositeIdentity(doc.id,requestId??'uncommitted');
  const {outputs,selectionId,layoutPanels,edges,...target}=to;
  const {layers:oldLayers,paths,selections,...targetCanvas}=targetDoc;
  const draft={...target,...identity,name:request.name,version:1,faces:b.rows};
  const image={...targetCanvas,name:request.name,layers};
  const fresh=sha(['surface-opposite-v1',doc.id,inputs,b.rows,image]);
  if(fingerprint&&fingerprint!==fresh)throw bad('复制候选已变化，请重新预览',409);
  checkRevision();signal?.throwIfAborted();
  if(fingerprint){
    const checked=await computeSurfaceDesign({modelSha256:draft.modelSha256,uvSha256:draft.uvSha256,
      surfaceSelections:doc.paint.surfaceSelections??[],surfaceDesigns:doc.paint.surfaceDesigns??[],
      command:{op:'saveSurfaceDesign',baseVersion:0,draft}},'surface-design-project',{signal});
    if(!checked.surfaceDesigns?.some(d=>d.id===draft.id&&d.faces.length===draft.faces.length&&!d.outputs?.length))
      throw bad('原生校验无法登记独立对侧稿，未复制',502);
    checkRevision();signal?.throwIfAborted();
  }
  return {draft,image,summary:{saved:false,revision:doc.revision,fingerprint:fresh,sourceId:from.id,targetId:to.id,
    affectedTargets:b.targets,faces:b.rows.length,pairedFaceIds:b.rows.slice(0,20).map(f=>f.id),
    sharedMaterialWarning:b.targets.some(v=>a.targets.includes(v)),
    discardedGuidesCount:edges?.length??0,
    unchangedTargetPanels:targetPanels.filter(p=>p!==b).map(p=>p.anchor),
    copied:layers.map(l=>({id:l.id,name:l.name,kind:l.text?'text':l.kind,stretch:l.stretch,rotation:l.rotation}))}};
}
