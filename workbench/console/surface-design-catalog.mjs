// SPDX-License-Identifier: GPL-3.0-only
// Read-only summaries of already saved, model-bound design records.
import {computeSurfaceDesign} from './native-compute.mjs';
import {surfaceDesignBinding} from './surface-design-service.mjs';
import {registeredViewportModel,viewportManifest} from './viewport.mjs';

import {surfaceCapacity} from './public/surface-design-capacity.mjs';
const WIDTH=128,HEIGHT=96;
const bad=(status,message)=>Object.assign(Error(message),{status});
const id=s=>typeof s==='string'&&/^[-a-zA-Z0-9_]{1,100}$/.test(s)&&!['__proto__','prototype','constructor'].includes(s);
const digest=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const faceKey=face=>face.id.join(':');
const uniq=rows=>[...new Set(rows.filter(value=>typeof value==='string'&&value.length))].sort();
const allDrafts=doc=>doc.paint?.surfaceDesigns??[];
const allSelections=doc=>doc.paint?.surfaceSelections??[];

export function surfaceCatalogQuery(params,{thumbnail=false}={}){
  const allowed=new Set(['revision','kind','recordId']);
  const keys=[...params.keys()],revision=params.get('revision'),kind=params.get('kind'),recordId=params.get('recordId');
  if(keys.some(key=>!allowed.has(key)||params.getAll(key).length!==1)||
     revision!==null&&(!/^\d{1,16}$/.test(revision)||!Number.isSafeInteger(Number(revision)))||
     kind!==null&&kind!=='draft'&&kind!=='selection'||recordId!==null&&!id(recordId)||
     (kind===null)!==(recordId===null)||thumbnail&&(revision===null||recordId===null))
    throw bad(400,'只能查询已保存的选区或设计稿；缩略图须指定工程修订和记录编号');
  return {revision:revision===null?null:Number(revision),kind,recordId};
}
async function registration(doc,signal){
  if(doc.source?.format!=='glb')return null;
  const manifest=await viewportManifest(doc);
  if(manifest.status!=='ready'||!digest(manifest.modelSha256))return null;
  const current=await registeredViewportModel(doc,{signal});
  if(!digest(current.uvSha256)||current.sha256!==manifest.modelSha256)return null;
  return current;
}
function bound(row,registered){
  return !!registered&&row.modelSha256===registered.sha256&&row.uvSha256===registered.uvSha256;
}
function canThumb(draft){
  if(!draft?.faces?.length||
    !Number.isInteger(draft.width)||!Number.isInteger(draft.height)||draft.width<1||draft.height<1)return false;
  let pieces=0;
  for(const face of draft.faces){
    pieces+=face.coverage.length;
    
  }
  return !!pieces;
}
function matchingDraft(row,drafts,registered){
  const source=new Map(row.faces.map(face=>[faceKey(face),JSON.stringify(face.coverage)]));
  return drafts.find(draft=>draft.selectionId===row.id&&bound(draft,registered)&&canThumb(draft)&&
    draft.faces.length===source.size&&draft.faces.every(face=>source.get(faceKey(face))===JSON.stringify(face.coverage)));
}
function chosenRow(doc,kind,recordId){
  return (kind==='draft'?allDrafts(doc):allSelections(doc)).find(row=>row.id===recordId);
}
function thumbDraft(doc,kind,row,registered){
  if(!bound(row,registered))return null;
  return kind==='draft'?(canThumb(row)?row:null):(matchingDraft(row,allDrafts(doc),registered)??null);
}
function thumbRef(doc,kind,row,draft){
  if(!draft)return null;
  const query=new URLSearchParams({revision:String(doc.revision),kind,recordId:row.id});
  return {href:'/api/projects/'+encodeURIComponent(doc.id)+'/surface-design/thumbnail?'+query,
    format:'image/png',width:WIDTH,height:HEIGHT,kind:'saved-coverage-outline',draftId:draft.id};
}
function check(doc,requested,checkRevision){
  if(!doc.paint)throw bad(404,'涂装工程不存在');
  if(requested!==null&&doc.revision!==requested)throw bad(409,'工程修订已变化');
  checkRevision();
}
function summary(doc,kind,row,registered,rows,lookupState){
  const available=bound(row,registered);
  const anomalies=[];
  if(!available)anomalies.push(registered?'stale-binding':'registration-unavailable');
  const seen=kind==='selection'&&rows?row.faces.map(face=>rows.get(faceKey(face))):[];
  const confirmed=seen.filter(owner=>owner?.selected&&owner?.gameUv&&typeof owner.material==='string');
  if(available&&kind==='selection'){
    if(!rows)anomalies.push(lookupState);
    else if(confirmed.length!==row.faces.length)anomalies.push('faces-without-confirmed-original-uv');
  }
  const keys=['id','name','version','width','height','mode','selectionId','imageDocumentId','outputs','modelSha256','uvSha256'];
  return {...Object.fromEntries(keys.filter(key=>Object.hasOwn(row,key)).map(key=>[key,row[key]])),
    faceCount:row.faces.length,
    patchCount:row.faces.reduce((sum,face)=>sum+face.coverage.length,0),
    targets:!available?[]:uniq(kind==='draft'?row.faces.map(face=>face.target):confirmed.map(face=>face.material)),
    targetsState:anomalies[0]??'verified',anomalies,anomalyCount:anomalies.length,
    thumbnail:thumbRef(doc,kind,row,thumbDraft(doc,kind,row,registered))};
}
export async function catalog(doc,query,{signal,checkRevision}){
  check(doc,query.revision,checkRevision);
  const row=query.kind?chosenRow(doc,query.kind,query.recordId):null;
  if(query.kind&&!row)throw bad(404,'未找到工程中保存的记录');
  const givenDrafts=query.kind?(query.kind==='draft'?[row]:[]):allDrafts(doc);
  const givenSelections=query.kind?(query.kind==='selection'?[row]:[]):allSelections(doc);
  const registered=givenDrafts.length||givenSelections.length?await registration(doc,signal):null;
  signal?.throwIfAborted();
  let lookupState='selection-targets-unavailable',owners=null;
  if(registered&&givenSelections.length){
    const ids=new Map();
    for(const selection of givenSelections){
      if(!bound(selection,registered))continue;
      for(const face of selection.faces){
        ids.set(faceKey(face),face.id);
        
      }
      
    }
    
    if(ids.size){
      owners=new Map();
      // Keep each reply bounded without truncating the requested selection.
      const all=[...ids.values()];
      for(let start=0;start<all.length;start+=65536){
        signal?.throwIfAborted();checkRevision();
        const mapping=await surfaceDesignBinding(doc,all.slice(start,start+65536),{signal});
        if(mapping.modelSha256!==registered.sha256||mapping.uvSha256!==registered.uvSha256)
          throw bad(409,'查询期间模型绑定已变化');
        for(const face of mapping.faces)owners.set(faceKey(face),face);
      }
    }
  }
  signal?.throwIfAborted();checkRevision();
  if(row)return {revision:doc.revision,capacity:surfaceCapacity,record:summary(doc,query.kind,row,registered,owners,lookupState)};
  return {revision:doc.revision,capacity:surfaceCapacity,
    selections:givenSelections.map(x=>summary(doc,'selection',x,registered,owners,lookupState)),
    drafts:givenDrafts.map(x=>summary(doc,'draft',x,registered,owners,lookupState))};
}
export async function thumbnailPng(doc,query,{signal,checkRevision}){
  check(doc,query.revision,checkRevision);
  const row=chosenRow(doc,query.kind,query.recordId);
  if(!row)throw bad(404,'未找到工程中保存的记录');
  const draft=thumbDraft(doc,query.kind,row,await registration(doc,signal));
  signal?.throwIfAborted();checkRevision();
  if(!draft)throw bad(404,'没有可核实的当前设计稿轮廓');
  const result=await computeSurfaceDesign({width:draft.width,height:draft.height,
    faces:draft.faces.map(({coverage,designUv})=>({coverage,designUv}))},'surface-design-thumbnail',{signal});
  signal?.throwIfAborted();checkRevision();
  if(typeof result?.png!=='string'||result.png.length>128*1024)throw bad(404,'没有可用的设计稿轮廓');
  const bytes=Buffer.from(result.png,'base64');
  if(bytes.length<32||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||
    bytes.readUInt32BE(16)!==WIDTH||bytes.readUInt32BE(20)!==HEIGHT)
    throw bad(502,'原生设计稿轮廓 PNG 无效');
  return bytes;
}
