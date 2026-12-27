// SPDX-License-Identifier: GPL-3.0-only
// Auxiliary mask calculation only. Never replace any original owner, UV,
// selection coverage or registered protection plane in the final Rust bake.
import {guardedCanvas,partition} from './d3-guard.mjs';
import {registeredTargetCandidate,unsupportedRegisteredTile} from './surface-design-uv-target.mjs';
import {setImmediate as yieldLoop} from 'node:timers/promises';
import {mergeRiskMasks} from './d5-tile-mask.mjs';

function cut(poly,axis,value,sign){
  const out=[];
  let prev=poly.at(-1);
  for(const p of poly){
    const inside=(p[axis]-value)*sign>=0;
    if(inside!==((prev[axis]-value)*sign>=0)){
      const t=(value-prev[axis])/(p[axis]-prev[axis]);
      out.push(prev.map((v,k)=>k===axis?value:v+t*(p[k]-v)));
    }
    if(inside)out.push(p);
    prev=p;
  }
  return out;
}
const det=([a,b,c])=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
export function splitRepeat(face,uv,design){
  const [[x0,x1],[y0,y1]]=[0,1].map(k=>{
    const p=uv.map(v=>v[k]);
    return [Math.floor(Math.min(...p)),Math.ceil(Math.max(...p))];
  });
  if((x1-x0)*(y1-y0)>32||x1-x0>32||y1-y0>32)
    throw unsupportedRegisteredTile(face,face.material,'单面跨越瓦片过多，无法建立完整的共享 UV 遮罩。');
  const points=uv.map((p,i)=>[...p,...(design?.designUv[i]??[])]),pieces=[];
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
    const p=cut(cut(cut(cut(points,0,x,1),0,x+1,-1),1,y,1),1,y+1,-1);
    for(let i=1;i+1<p.length;i++){
      const corners=[p[0],p[i],p[i+1]];
      if(!det(corners))continue;
      const clamp=n=>Math.min(1,Math.max(0,n));
      pieces.push({gameUv:corners.map(([u,v])=>[clamp(u-x),clamp(v-y)]),
        designUv:design?corners.map(([,,s,t])=>[s,t]):undefined});
    }
  }
  if(!pieces.length&&design)throw unsupportedRegisteredTile(face,face.material,'选中的跨瓦片原面已退化。');
  return pieces;
}

async function one(doc,plan,binding,target,art,signal){
  const map=new Map(),faces=[],selected=new Map(),side=doc.paint.textureLayout?.[target]?.size??4096;
  const groupsOverride=new Map(),groups=partition(plan.selected.values());
  let periodicPieces=0,shiftedOwners=0,crossingOwners=0,seen=0,steps=0;
  for(const face of binding.faces){
    if(++steps%4096===0)await yieldLoop(undefined,{signal});
    if(face.material!==target||!face.gameUv)continue;
    const key=face.id.join(':'),design=plan.selected.get(key);
    const {gameUv,crosses}=registeredTargetCandidate(face,target);
    if(face.repeatUvTile.some(Boolean))shiftedOwners++;
    if(design)seen++;
    if(crosses)crossingOwners++;
    const pieces=crosses?splitRepeat(face,gameUv,design):[{gameUv}];
    if(crosses)periodicPieces+=pieces.length;
    for(const piece of pieces){
      
      const owner=faces.length,id=[owner];
      faces.push({material:target,owner,id,gameUv:piece.gameUv});
      if(!design)continue;
      map.set(owner,face.owner);
      // For cut faces the protection estimate may include unpainted portions.
      // The authoritative bake always clips to the exact original coverage.
      selected.set(String(owner),crosses?{id,designUv:piece.designUv}:{...design,id});
      groupsOverride.set(String(owner),groups.get(key));
    }
  }
  if(seen!==plan.selected.size)throw Error('未找到全部已登记的原 UV 面：'+target);
  // A fully shared fragment need not imply a fully shared source face.
  const proxy={...plan,groupsOverride,selected,targets:new Set([target]),omitFullyShared:!crossingOwners};
  const result=await guardedCanvas(doc,proxy,{...binding,faces},art,signal);
  const restore=ids=>new Set(ids.map(id=>{
    if(!map.has(id))throw Error('共享 UV 返回了未知的原面。');
    return map.get(id);
  }));
  const omit=restore(result.omittedOwners),risky=restore(result.riskyOwners);
  const localGroups=new Map([...proxy.groups].map(([id,g])=>[map.get(id),g]));
  return {omit,risky,groups:localGroups,inks:proxy.inks,maskPng:result.maskPng,
    summary:{target,side,levels:proxy.inks.length,omitted:omit.size,riskPixels:result.riskPixels,
      periodicPieces,shiftedOwners,crossingOwners}};
}

export async function guardedTargets(doc,plan,binding,art,signal,{trim=false}={}){
  const selectedByTarget=new Map(),materials=new Map();
  let steps=0;
  for(const f of binding.faces){
    if(++steps%4096===0)await yieldLoop(undefined,{signal});
    if(!f.selected)continue;
    const k=f.id.join(':'),mapped=plan.selected.get(k);
    if(!mapped)continue;
    if(!plan.targets.has(f.material)||!f.gameUv)throw Error('原始贴图组已变化');
    materials.set(k,f.material);
  }
  // partition() assigns overlap groups greedily. Preserve authored face order
  // within every target, irrespective of the model's registration order.
  for(const [k,mapped] of plan.selected){
    const target=materials.get(k);
    if(!target)throw Error('未能匹配全部登记面。');
    if(!selectedByTarget.has(target))selectedByTarget.set(target,new Map());
    selectedByTarget.get(target).set(k,mapped);
  }
  const rows=new Map(),targets=[],masks=[];
  let count=0,omitted=0,riskPixels=0,levels=0;
  for(const target of plan.targets){
    const selected=selectedByTarget.get(target);
    if(!selected?.size){if(trim)continue;throw Error('未找到选中面：'+target);}
    const row=await one(doc,{draft:plan.draft,selected},binding,target,art,signal);
    count+=selected.size;
    rows.set(target,row);targets.push(row.summary);
    omitted+=row.omit.size;riskPixels+=row.summary.riskPixels;levels+=row.inks.length;
    if(trim){
      // Uniform trim cells are disjoint, so accumulated masks can share one swatch.
      if(row.inks.length!==1)throw Error('小件避让层数量错误');
      art=row.inks[0];
    }else masks.push(row.maskPng);
  }
  if(count!==plan.selected.size)throw Error('未能匹配全部登记面。');
  return {rows,trimArt:trim?art:undefined,summary:{targets,levels,omitted,riskPixels,padding:4,
    maskPng:trim?undefined:mergeRiskMasks(masks,plan.draft.width,plan.draft.height)}};
}
