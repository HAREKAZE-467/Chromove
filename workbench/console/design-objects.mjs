// SPDX-License-Identifier: GPL-3.0-only
import {decalMembers,decalFrame,groupCommand} from './public/chromove-decal-group.mjs';
import {compute as native} from './native-compute.mjs';
import {isDeepStrictEqual} from 'node:util';
import path from 'node:path';
import {currentLinks} from './artwork-links.mjs';
import {verifyFileBatch} from './file-fingerprint.mjs';
import {projectDir} from './store.mjs';

export function planGroup(doc,cmd){
  const {ids,start,end,contacts}=cmd;
  if(!Array.isArray(ids)||!ids.length||ids.length>128||ids.some(id=>typeof id!=='string')||
     new Set(ids).size!==ids.length||Object.keys(cmd).some(k=>!['op','ids','start','end','contacts'].includes(k)))
    throw Error('无效的组合变换');
  const selection=decalMembers(doc,ids);
  const members=selection.map(({id,projector})=>({id,projector}));
  if(members.length!==ids.length||members.some(m=>!ids.includes(m.id)))throw Error('组合成员已变化，请重新选择');
  // Rebuild the virtual pivot from this revision and the original image aspects.
  const group=decalFrame(selection,doc.paint.assets);
  const actual=groupCommand(group,group.projector).start;
  const near=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(b));
  const matches=frame=>frame&&Object.keys(frame).length===5&&near(frame.size,actual.size)&&
    near(frame.rotation,actual.rotation)&&['center','normal','up'].every(k=>
      Array.isArray(frame[k])&&frame[k].length===3&&frame[k].every((v,i)=>near(v,actual[k][i])));
  if(!matches(start))throw Error('组合起点与当前图层不符，请重新选择');
  if(contacts!==undefined&&(!Array.isArray(contacts)||contacts.length!==members.length))
    throw Error('贴合位置不完整');
  if(matches(end)&&!contacts)throw Error('组合没有有效变换');
  const result=native('design-group',{start:actual,end,members,contacts});
  if(contacts&&result.every((op,i)=>isDeepStrictEqual(op.patch.projector,members[i].projector)))
    throw Error('组合已贴合');
  return result;
}

export function designIndex({id,revision,paint}){
  return native('design-index',{id,revision,paint});
}

export async function assetReferences(doc,assetId){
  const {id,revision,paint}=doc;
  const meta=Object.hasOwn(paint.assets,assetId)?paint.assets[assetId]:null;
  if(!/^[a-f0-9]{64}$/.test(assetId)||meta?.file!=='paint-'+assetId+'.png'||meta.sha256!==assetId)
    throw Object.assign(Error('工程素材未登记'),{status:404});
  const root=projectDir(id);
  const {links}=currentLinks(root,doc);
  const report=native('design-index',{id,revision,paint,assetId,links});
  if(report.asset!==assetId)throw Error('请更新本机原生工具后再核验素材');
  try{
    await verifyFileBatch([{file:path.join(root,'assets',meta.file),sha256:assetId,
      pngSize:[meta.width,meta.height],changed:'content-mismatch'}]);
    report.integrity='verified';
  }catch(error){
    if(error.code==='ENOENT')report.integrity='missing';
    else if(error.message==='content-mismatch')report.integrity='changed';
    else throw error;
  }
  return report;
}

function state({image,x,y,scale,projector,locked}){
  return {image,x,y,scale,projector,locked};
}

function delta(doc,slot,layer,next,staging){
  const before=state(layer),after=state(next);
  const change={slot,id:layer.id,before,after};
  if(before.image!==after.image){
    const root=projectDir(doc.id),folder=path.join(root,'assets');
    change.original={folder,meta:doc.paint.assets[before.image]};
    change.candidate={folder:staging?path.join(root,staging,'prepared'):folder,meta:next.assetMeta??doc.paint.assets[after.image]};
  }
  return change;
}

function check(doc,expected,changes,extra){
  return native('design-check',{project:doc.id,revision:doc.revision,expected,changes,...extra}).changes;
}

// Compare the result of the existing stack engine, including implicit replicas.
// Do not pass image pixels, history or unrelated layers into the native process.
export function admitEdits(doc,next,expected,{staging,confirmed,confirmedReplacements}={}){
  const changes=[];
  for(const [slot,stack] of [[doc.source.material,doc.paint],...Object.entries(doc.paint.textureSets??{})]){
    const target=stack===doc.paint?next.paint:next.paint.textureSets?.[slot];
    if(!target)continue;
    const byId=new Map(target.layers.map(l=>[l.id,l]));
    for(const old of stack.layers){
      if(old.kind!=='decal'||old.text)continue;
      const item=byId.get(old.id);
      if(!item||item.kind!=='decal'||isDeepStrictEqual(state(old),state(item)))continue;
      if(old.locked!==item.locked&&isDeepStrictEqual({...state(old),locked:item.locked},state(item)))continue;
      changes.push(delta(doc,slot,old,{...item,assetMeta:next.paint.assets[item.image]},staging));
    }
  }
  return changes.length?check(doc,expected,changes,{confirmed,confirmedReplacements}):[];
}

export function planTransforms(doc,expected,ops){
  const changes=ops.map(({id,patch,movement})=>{
    const layer=doc.paint.layers.find(l=>l.id===id);
    return {...delta(doc,doc.source.material,layer,{...layer,...patch}),movement};
  });
  const planned=check(doc,expected,changes,{transform:true});
  return planned.map(({id,after},i)=>{
    const {projector,x,y,scale}=after;
    return {op:'update',id,patch:{...ops[i].patch,...(projector?{projector}:{x,y,scale})}};
  });
}
