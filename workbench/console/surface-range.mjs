// SPDX-License-Identifier: GPL-3.0-only
import {cross,triangle} from './public/surface-texels.mjs';
import {createHash} from 'node:crypto';
import {registeredTargetUv} from './surface-design-uv-target.mjs';

export const key=id=>id.join(':');
export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function requireRange(condition,code='invalid_range',status=422){
  if(!condition)throw Object.assign(Error(code),{status,code});
}
export function validBox(box,side){
  if(!Array.isArray(box)||box.length!==4||!box.every(Number.isSafeInteger))return false;
  const [x,y,w,h]=box;
  return x>=0&&y>=0&&w>0&&h>0&&x+w<=side&&y+h<=side;
}
function clippedParts(uv,coverage){
  if(coverage===undefined)return [triangle(uv)];
  requireRange(Array.isArray(coverage)&&coverage.length,'invalid_selection');
  return coverage.map(tri=>{
    requireRange(Array.isArray(tri)&&tri.length===3,'invalid_selection');
    return triangle(tri.map(w=>{
      requireRange(Array.isArray(w)&&w.length===3&&w.every(n=>Number.isFinite(n)&&n>=-1e-6&&n<=1.000001)
        &&Math.abs(w[0]+w[1]+w[2]-1)<1e-5,'invalid_selection');
      return [0,1].map(k=>w.reduce((v,n,i)=>v+n*uv[i][k],0));
    }));
  }).filter(Boolean);
}
const counters=()=>({covered:0,writable:0,excluded:0,unknown:0,shared:0,reasons:{},masks:{writable:[],excluded:[],unknown:[],shared:[],selected:[]},samples:{}});
function addRect(rects,x,y,w){
  // Coalesce adjacent spans then equal runs across rows.
  const last=rects.at(-1);
  if(last&&last[0]+last[2]===x&&last[1]===y){last[2]+=w;return}
  rects.push([x,y,w,1]);
}
export function compact(rects){
  const result=[],ends=new Map();
  for(const box of rects){
    const [x,y,w,h]=box,k=x+':'+w,last=ends.get(k);
    if(last&&last[1]+last[3]===y)last[3]+=h;
    else{const copy=box.slice();result.push(copy);ends.set(k,copy)}
  }
  return result;
}
function record(dst,x,y,w,state,shared,selected,reasons,owners){
  dst.covered+=w;dst[state]+=w;
  addRect(dst.masks[state],x,y,w);
  if(shared){dst.shared+=w;addRect(dst.masks.shared,x,y,w)}
  if(selected)addRect(dst.masks.selected,x,y,w);
  for(const reason of reasons){
    dst.reasons[reason]=(dst.reasons[reason]??0)+w;
    dst.samples[reason]??={x,y,faces:owners.map(o=>o.id)};
  }
}
function finish(result){
  for(const [k,boxes] of Object.entries(result.masks))result.masks[k]=compact(boxes);
  return result;
}
export function inspectRange(input){
  const {side=4096,selection,protectedFaces=[],onlySelection=false,faces,items}=input;
  requireRange(Number.isInteger(side)&&side>0&&side<=4096&&items?.length&&items.length<=32);
  const picked=new Map(selection.map(f=>[key(f.id),f])),locks=new Set(protectedFaces.map(key));
  const bySlot=new Map(),groups=[],results=[];
  for(const [i,item] of items.entries()){
    const {slot,box,old=[],guards=[]}=item;
    requireRange(old.length<=4096&&guards.length<=256,'range_complexity');
    requireRange(typeof slot==='string'&&[box,...old,...guards].every(b=>validBox(b,side)));
    if(!bySlot.has(slot))bySlot.set(slot,[]);
    bySlot.get(slot).push(i);
    results.push({slot,box,old,...counters()});
  }
  let budget=4000000;
  for(const [slot,indices] of bySlot){
    const group={slot,side,channel:0,sampler:'registeredTargetUv',...counters()},seen=new Set(),rows=[],receivers=[];
    groups.push(group);
    let problem=input.problem??indices.map(i=>items[i].problem).find(Boolean);
    for(const f of faces){
      if(f.material!==slot)continue;
      const k=key(f.id),sel=picked.get(k);
      let uv;
      try{uv=registeredTargetUv(f,slot).map(row=>row.map(n=>n*side))}
      catch(e){problem=e.surfaceConflict?.code??'missing_sampler';continue}
      const shape=triangle(uv);
      if(!shape){problem='degenerate_uv';continue}
      const receiver={id:f.id,owner:f.owner,materialIndex:f.materialIndex,tile:f.repeatUvTile,uv,
        mirrored:cross(...uv)>0,selected:!!sel,protected:locks.has(k)};
      rows.push({shape,receiver,parts:sel?clippedParts(uv,sel.coverage):[]});
    }
    if(!rows.length&&!input.atlasOnly)problem??='missing_binding';
    const areas=indices.flatMap(i=>[items[i].box,...(items[i].old??[])].map(rect=>({i,rect})));
    const guards=indices.flatMap(i=>items[i].guards??[]);
    const start=Math.min(...areas.map(({rect})=>rect[1])),end=Math.max(...areas.map(({rect})=>rect[1]+rect[3]));
    const active=new Set();
    rows.sort((a,b)=>a.shape.top-b.shape.top);
    let cursor=0;
    for(let y=start;y<end;y++){
      const present=([,top,,h])=>y>=top&&y<top+h;
      const affected=areas.filter(a=>present(a.rect));
      if(!affected.length)continue;
      const left=Math.min(...affected.map(a=>a.rect[0])),right=Math.max(...affected.map(a=>a.rect[0]+a.rect[2]));
      const cuts=new Set(),spans=[];
      const cut=span=>{if(span){cuts.add(span[0]);cuts.add(span[1])}};
      for(const {rect:[x,,w]} of affected)cut([x,x+w]);
      const blocked=guards.filter(present);
      for(const [x,,w] of blocked)cut([x,x+w]);
      while(cursor<rows.length&&rows[cursor].shape.top<=y)active.add(rows[cursor++]);
      for(const row of active){
        if(row.shape.bottom<=y){active.delete(row);continue}
        const span=row.shape.span(y,left,right);
        if(!span)continue;
        cut(span);
        const parts=row.parts.map(s=>s.span(y,...span)).filter(Boolean);
        parts.forEach(cut);
        spans.push({span,parts,receiver:row.receiver});
      }
      const xs=[...cuts].sort((a,b)=>a-b);
      requireRange((budget-=xs.length*(1+spans.length))>=0,'range_complexity');
      for(let j=1;j<xs.length;j++){
        const x=xs[j-1],w=xs[j]-x;
        const inside=([l,,width])=>x>=l&&x<l+width;
        const hit=new Set(affected.filter(a=>inside(a.rect)).map(a=>a.i));
        if(!hit.size)continue;
        const contains=([l,r])=>l<=x&&x<r;
        const touching=spans.filter(o=>contains(o.span)),owners=touching.map(o=>o.receiver);
        const selected=touching.filter(o=>o.parts.some(contains)).length,shared=owners.length>1;
        for(const o of owners)if(!seen.has(o)){seen.add(o);receivers.push(o)}
        const reasons=[];
        if(problem)reasons.push(problem);
        else if(!owners.length&&!input.atlasOnly)reasons.push('no_receiver');
        if(blocked.some(inside))reasons.push('protected_rect');
        if(owners.some(o=>o.protected))reasons.push('protected_face');
        if(onlySelection&&selected<owners.length)reasons.push('outside_selection');
        const allLocked=[...hit].every(i=>items[i].locked);
        if(allLocked)reasons.push('layer_locked');
        const state=problem||!owners.length&&!input.atlasOnly?'unknown':reasons.length?'excluded':'writable';
        if(shared)reasons.push('shared');
        record(group,x,y,w,state,shared,selected,reasons,owners);
        for(const i of hit){
          const locked=!allLocked&&items[i].locked;
          record(results[i],x,y,w,locked&&state!=='unknown'?'excluded':state,shared,selected,
            locked?[...reasons,'layer_locked']:reasons,owners);
        }
      }
    }
    group.receivers=receivers;
    finish(group);
  }
  return {token:digest(input),groups,items:results.map(finish)};
}
