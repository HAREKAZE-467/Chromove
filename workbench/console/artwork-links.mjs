// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs';
import path from 'node:path';
import {replaceJsonFile} from './project-transaction.mjs';

const key=v=>typeof v==='string'&&/^[\w-]{1,100}$/.test(v);
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const file=folder=>path.join(folder,'artwork-links.json');
const limit=1024*1024;

// Persist IDs only. Never import labels, paths, project identity or UI state.
export function compactLink(doc,link){
  const paint=doc.paint;
  const image=id=>digest(id)&&Object.hasOwn(paint.assets,id);
  if(!key(link?.documentId)||!Object.hasOwn(paint.imageDocuments??{},link.documentId))return null;
  const row={documentId:link.documentId};
  if(image(link.source))row.source=link.source;
  if(image(link.output)){
    row.output=link.output;
    if(digest(link.signature))row.signature=link.signature;
  }
  if(link.target){
    const {id,image:asset}=link.target;
    const layer=[paint,...Object.values(paint.textureSets??{})].flatMap(s=>s.layers??[]).find(l=>l.id===id);
    if(!key(id)||!image(asset)||layer?.kind!=='decal'||layer.text||layer.image!==asset)return null;
    row.target={id,image:asset};
    if(link.independent===true)row.independent=true;
    if(!row.independent&&Array.isArray(link.members)){
      const members=new Set(link.members.slice(0,128).filter(key));
      const valid=new Set([paint,...Object.values(paint.textureSets??{})].flatMap(s=>s.layers??[])
        .filter(l=>members.has(l.id)&&l.image===asset&&l.kind==='decal'&&!l.text).map(l=>l.id));
      if(valid.has(id)&&valid.size>1)row.members=[...valid];
    }
  }
  return row.target||row.output||row.source?row:null;
}
function saved(folder){
  let data;
  try{data=fs.readFileSync(file(folder));}catch(e){if(e.code==='ENOENT')return null;throw e;}
  if(data.length>limit)fail('回贴记录过大');
  const record=JSON.parse(data);
  if(record?.schema!==1||!Array.isArray(record.links))fail('无法识别回贴记录');
  return record.links;
}
function write(folder,links){
  const record={schema:1,links};
  if(Buffer.byteLength(JSON.stringify(record,null,2)+'\n')>limit)fail('回贴记录过大');
  replaceJsonFile(file(folder),record);
}
export function currentLinks(folder,doc){
  const links=saved(folder);
  const active=(links??[]).map(row=>compactLink(doc,row)).filter(Boolean);
  const detached=new Set(active.filter(row=>row.independent).map(row=>row.target.id));
  for(const row of active){
    if(!row.members)continue;
    const members=row.members.filter(id=>!detached.has(id));
    if(members.length>1&&members.includes(row.target.id))row.members=members;
    else delete row.members;
  }
  return {exists:links!==null,links:active};
}
export function attachLinks(folder,doc,links){
  if(!Array.isArray(links))fail('回贴清单无效');
  if(links.length>2048)fail('回贴记录过多');
  const seen=new Set();
  const valid=links.map(row=>compactLink(doc,row)).filter(row=>{
    if(!row||seen.has(row.documentId))return false;
    seen.add(row.documentId);return true;
  });
  if(valid.length)write(folder,valid);
  return {restored:valid.length,skipped:links.length-valid.length};
}
export function updateLinks(folder,doc,request){
  if(request?.revision!==doc.revision)fail('工程已变化，请重新打开素材文档',409);
  const existing=saved(folder);
  if(request.legacy){
    if(!existing)attachLinks(folder,doc,request.legacy);
  }else{
    const row=compactLink(doc,request.link);
    if(!row)fail('原贴花或素材已变化，已停止关联',409);
    const rows=(existing??[]).filter(x=>x.documentId!==row.documentId);
    // Retain dormant records for undo, but never send stale targets to a new project.
    if(rows.length>=2048)fail('回贴记录过多，已有记录保持不变');
    write(folder,[...rows,row]);
  }
  return currentLinks(folder,doc);
}
