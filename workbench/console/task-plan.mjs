// SPDX-License-Identifier: GPL-3.0-only
import {check} from './task-record.mjs';

export const validId=x=>typeof x==='string'&&/^[-\w.]{1,96}$/.test(x);
const record=x=>x&&typeof x==='object'&&!Array.isArray(x);
function fields(o,names){
  check(record(o)&&Object.keys(o).every(k=>names.includes(k)),'invalid_fields');
}
function ids(list){
  check(Array.isArray(list)&&list.length<=64&&list.every(validId)&&new Set(list).size===list.length,'invalid_ids');
  return list;
}
export function asset(doc,id){
  check(validId(id)&&Object.hasOwn(doc.paint.assets,id),'missing_asset');
  return id;
}
function rect(a){
  check(Array.isArray(a)&&a.length===4&&a.every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&a[0]<a[2]&&a[1]<a[3],'invalid_rect');
  return a;
}

export function snapshot(doc,ctx={}){
  fields(ctx,['slot','view','layers','protectedLayers','selection','protectedAreas','asset','references','approved','quality']);
  const {view='uv',slot=doc.source.material,layers=[],protectedLayers=[],protectedAreas=[],references=[],quality='balanced'}=ctx;
  const stack=slot===doc.source.material?doc.paint:
    typeof slot==='string'&&Object.hasOwn(doc.paint.textureSets??{},slot)?doc.paint.textureSets[slot]:null;
  check(Array.isArray(stack?.layers),'wrong_slot');
  check(['uv','model','both','asset'].includes(view)&&['quality','balanced','speed','cost'].includes(quality),'invalid_context');
  check(Array.isArray(protectedAreas)&&protectedAreas.length<=32,'invalid_protection');
  for(const id of [...ids(layers),...ids(protectedLayers)])check(stack.layers.some(l=>l.id===id),'missing_layer');
  const sources=ids(references).map(id=>asset(doc,id));
  if(ctx.asset!=null)asset(doc,ctx.asset);
  if(ctx.approved!=null)asset(doc,ctx.approved);
  return {slot,view,layers,protectedLayers,protectedAreas:protectedAreas.map(rect),references:sources,
    selection:ctx.selection==null?null:rect(ctx.selection),asset:ctx.asset??null,approved:ctx.approved??null,quality};
}

export function permissions(p={}){
  fields(p,['allowReplace','allowCapture','maxWrites','send','budget','pace']);
  const {allowReplace=false,allowCapture=false,maxWrites=16,send=[],budget=0}=p;
  check(typeof allowReplace==='boolean'&&typeof allowCapture==='boolean'&&
    Number.isSafeInteger(maxWrites)&&maxWrites>=0&&maxWrites<=64,'invalid_policy');
  check(Array.isArray(send)&&!send.length&&budget===0,'local_only',403);
  const pace=p.pace??0;
  check([0,200,650,1400].includes(pace),'invalid_pace');
  return {allowReplace,allowCapture,maxWrites,send,budget,pace};
}

const extra={
  source:['asset','role'],combine:[],inspect:[],handoff:['stage','inputs','outputs','pin','exclude'],
  transform:['moves','useAsset'],capture:['asset','useAsset']
};
// Earlier dependencies only. This makes a cycle impossible, including after replacement.
export function validatePlan(doc,context,steps){
  check(Array.isArray(steps)&&steps.length>0&&steps.length<=48,'invalid_plan');
  const seen=new Set();
  for(const step of steps){
    check(record(step)&&validId(step.id)&&!seen.has(step.id)&&typeof step.type==='string'&&Object.hasOwn(extra,step.type),'invalid_step');
    fields(step,['id','type','needs','stop',...extra[step.type]]);
    check(step.stop===undefined||typeof step.stop==='boolean','invalid_stop');
    const needs=ids(step.needs??[]);
    check(needs.every(n=>seen.has(n)),'missing_dependency');
    if(step.useAsset!=null)check(needs.includes(step.useAsset),'invalid_asset_link');
    if(step.type==='capture')check(!!step.asset!==!!step.useAsset,'invalid_capture');
    if(step.type==='source'||step.asset!=null)asset(doc,step.asset);
    if(step.type==='source')check(validId(step.role),'invalid_role');
    if(step.type==='combine')check(needs.length>0,'empty_combination');
    if(step.type==='handoff'){
      check(validId(step.stage),'invalid_stage');
      for(const k of ['inputs','outputs','exclude'])ids(step[k]??[]);
      if(step.pin!=null){
        fields(step.pin,['id','version','key']);
        check(validId(step.pin.id)&&validId(step.pin.version)&&(!step.pin.key||validId(step.pin.key)),'invalid_pin');
      }
    }
    if(step.type==='transform'){
      check(Array.isArray(step.moves)&&step.moves.length>0,'empty_transform');
      for(const move of step.moves){
        fields(move,['id','space','scaleBy','delta','image']);
        check(context.layers.includes(move.id)&&!context.protectedLayers.includes(move.id)&&
          !context.selection&&!context.protectedAreas.length,'protected_or_outside_scope',403);
        if(move.image!=null)asset(doc,move.image);
      }
      ids(step.moves.map(m=>m.id));
    }
    seen.add(step.id);
  }
  check(Buffer.byteLength(JSON.stringify(steps))<=65536,'plan_too_large');
}

export function node(spec){
  return {spec,state:'pending',attempts:0};
}
export const finished=n=>['done','skipped'].includes(n.state);
export function invalidate(nodes,id){
  const affected=new Set([id]);
  for(const n of nodes){
    if(n.spec.id!==id&&!n.spec.needs?.some(k=>affected.has(k)))continue;
    check(!n.receipt,'committed_step',409);
    affected.add(n.spec.id);
    delete n.output;
    delete n.route;
    n.state='pending';
  }
  return [...affected];
}
