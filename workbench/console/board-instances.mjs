// SPDX-License-Identifier: GPL-3.0-only
import {randomUUID} from 'node:crypto';
import {crc32,deflate} from 'node:zlib';
import {promisify} from 'node:util';
import {documentFrame} from './public/image-document-size.mjs';
import {imageDocumentOperation} from './public/image-documents.mjs';
import {layerLockOwner} from './public/paint-layer-tree.mjs';
import {digest,requireRange as check} from './surface-range.mjs';

function chunk(kind,data){
  const bytes=Buffer.alloc(data.length+12);
  bytes.writeUInt32BE(data.length);bytes.write(kind,4);data.copy(bytes,8);
  bytes.writeUInt32BE(crc32(bytes.subarray(4,-4)),bytes.length-4);
  return bytes;
}
const compress=promisify(deflate);
export async function png(width,height,rgba){
  const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);
  header[8]=8;header[9]=6;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',await compress(rgba,{level:2})),chunk('IEND',Buffer.alloc(0))]);
}
const rect=r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)&&r[2]>0&&r[3]>0;
const validId=id=>typeof id==='string'&&/^[\w.:-]{1,80}$/.test(id);
const validList=rows=>Array.isArray(rows)&&rows.length<=64&&rows.every(i=>validId(i.id))&&new Set(rows.map(i=>i.id)).size===rows.length;
export function resolveItem(item,masters){
  if(!item.masterId)return item;
  const master=masters.find(m=>m.id===item.masterId);
  check(master,'missing_master',409);
  return {...item,text:master.text,color:master.color};
}
export function textSample({box,scope,crop=[0,0,1,1],rotation=0},data,w,h){
  check(rect(box)&&rect(crop)&&(!scope||rect(scope))&&Number.isFinite(rotation),'invalid_placement');
  const [l,t,a,b]=box,[u,v,r,s]=crop,c=Math.cos(rotation*Math.PI/180),d=Math.sin(rotation*Math.PI/180);
  check(u>=0&&v>=0&&u+r<=1&&v+s<=1,'invalid_crop');
  return (x,y)=>{
    if(scope&&(x<scope[0]||x>=scope[0]+scope[2]||y<scope[1]||y>=scope[1]+scope[3]))return 0;
    const dx=x-l-a/2,dy=y-t-b/2,px=(dx*c+dy*d)/a+.5,py=(dy*c-dx*d)/b+.5;
    if(px<0||py<0||px>=1||py>=1)return 0;
    return data[Math.floor((v+s*py)*h)*(4*w+1)+Math.floor((u+r*px)*w)*4+4];
  };
}
export function sources(doc,old,q){
  const masters=structuredClone(q.masters??old?.masters??[]),items=structuredClone(q.items??old?.items??[]);
  const prints=structuredClone(q.prints??old?.prints??[]);
  check(validList(masters)&&validList(items)&&validList(prints)&&prints.length<=12,'invalid_instances');
  check(masters.every(m=>typeof m.text==='string'&&m.text.trim()&&m.text.length<=64&&/^#[a-f0-9]{6}$/i.test(m.color)),'invalid_master');
  if(q.restore){
    const {snapshotId,masterIds=[],itemIds=[],materialIds=[]}=q.restore;
    const saved=doc.paint.designSystem?.versions?.items.find(i=>i.id===snapshotId)?.state?.boards?.find(b=>b.id===old?.id);
    check(saved&&saved.coverage===old.coverage&&digest(saved.binding)===digest(old.binding),'missing_snapshot',409);
    for(const id of materialIds){
      const source=saved.items.find(i=>i.id===id),item=items.find(i=>i.id===id);
      check(source&&item,'missing_instance',409);
      item.material=structuredClone(source.material??null);
      item.relief=structuredClone(source.relief??null);
    }
    for(const [keys,rows,original] of [[masterIds,masters,saved.masters],[itemIds,items,saved.items]]){
      for(const id of keys){
        const source=original?.find(i=>i.id===id),index=rows.findIndex(i=>i.id===id);
        check(source&&index>=0,'missing_instance',409);
        const {material,relief}=rows[index];
        rows[index]=structuredClone(source);
        if(rows===items)Object.assign(rows[index],{material:material??null,relief:relief??null});
      }
    }
  }
  for(const id of q.detach??[]){
    const index=items.findIndex(i=>i.id===id);
    if(index>=0){
      const {masterId,...staticItem}=resolveItem(items[index],masters);
      items[index]=staticItem;
    }else{
      const print=prints.find(p=>p.id===id);
      check(print&&old?.prints?.some(i=>i.id===id),'missing_instance',409);
      delete print.masterId;
    }
  }
  check(!prints.some(p=>items.some(i=>i.id===p.id)),'duplicate_instance');
  return {masters,items,prints};
}
const stamp=({locked,...l})=>digest(l);
export async function planPrints(doc,old,state,ink,prepare){
  const prints=[],changes=[];
  for(const raw of state.prints){
    const {id,role,masterId,box,rotation=0,crop,scope}=raw;
    const prior=old?.prints?.find(p=>p.id===id);
    check(['flat','poster'].includes(role)&&(!prior||prior.role===role),'invalid_print');
    const instance={id,role,masterId,box,rotation,crop,scope};
    const documentId=prior?.documentId??randomUUID(),layerId=prior?.layerId??randomUUID();
    if(!masterId){
      check(prior,'missing_instance');
      const copy={...prior};delete copy.masterId;prints.push(copy);continue;
    }
    const resolved=resolveItem(instance,state.masters),source=digest(resolved);
    if(prior){
      const canvas=doc.paint.imageDocuments?.[documentId],layer=canvas?.layers.find(l=>l.id===layerId);
      check(layer&&stamp(layer)===prior.stamp&&canvas.width===1024&&canvas.height===512,'instance_changed',409);
      if(source===prior.source){prints.push(prior);continue}
      check(!layerLockOwner(canvas.layers,layer),'layer_locked',423);
    }
    const print={...instance,documentId,layerId,source};
    prints.push(print);changes.push(id);
    const sample=await ink(resolved);
    if(!prepare)continue;
    const data=Buffer.alloc(4097*512),color=parseInt(resolved.color.slice(1),16);
    for(let y=0;y<512;y++)for(let x=0;x<1024;x++){
      const alpha=sample(x+.5,y+.5);
      if(alpha)data.writeUInt32BE(color*256+alpha,y*4097+x*4+1);
    }
    print.asset=await prepare(await png(1024,512,data),id);
  }
  check(!old?.prints?.some(o=>!prints.some(p=>p.id===o.id)),'detach_first');
  state.prints=prints;
  return {changes,install(paint){
    for(const print of prints){
      const {id,role,documentId,layerId,asset}=print;
      if(!asset)continue;
      const op={op:'image',documentId};
      if(!paint.imageDocuments?.[documentId]){
        imageDocumentOperation(paint,{...op,action:'create',patch:{name:role+' · '+id,colorSpace:'srgb',width:1024,height:512}});
        const [x,y,w,h]=documentFrame(paint.imageDocuments[documentId]);
        imageDocumentOperation(paint,{...op,action:'addLayer',layerId,kind:'image',
          patch:{name:id,asset,x:(x+w/2)/4096,y:(y+h/2)/4096,scale:w/4096}});
      }else imageDocumentOperation(paint,{...op,action:'updateLayer',layerId,patch:{asset}});
      print.stamp=stamp(paint.imageDocuments[documentId].layers.find(l=>l.id===layerId));
      delete print.asset;
    }
  }};
}
