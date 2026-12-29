// SPDX-License-Identifier: GPL-3.0-only
import {assistantActions} from './chromove-assistant-registry.mjs';
export {assistantActions,extraTitles,readOnly,titles} from './chromove-assistant-registry.mjs';
import {validAction} from './chromove-workbench-tools.mjs';
import {actions,describeAction,relatedActions} from './cli-actions.mjs';

// Allowlisted project operations. Image delivery and library access retain
// their own approval flow. Never accept an arbitrary route, session or command.
const permitted=new Set([
 'design.targets','design.styles','design.tile','design.theme','design.repeat',
 'design.status','design.round','studio.select','studio.selection','studio.copy','studio.cut','studio.paste',
 'studio.transform','studio.mask','studio.uv','studio.asset','studio.sample','studio.crop','studio.resize','studio.clear',
 'uv.original','uv.second','surface.pick','surface.select','surface.list','surface.unwrap',
 'surface.draft','surface.project','surface.place','edit.batch','edit.sequence','layer.opacity','layer.list',
 'layer.get','layer.fill','layer.rect','layer.decal','layer.paint','layer.move','layer.arrange',
 'layer.group','layer.duplicate','text.add','text.set','material.set','mask.set','mask.save','brush.stroke',
 'asset.list','canvas.create','canvas.list','canvas.add','canvas.stroke','canvas.clip','canvas.mask'
]);
export const registeredAction=id=>permitted.has(id)?describeAction(id):undefined;
function checkInput(def,args){
 if(!args||typeof args!=='object'||Array.isArray(args))return 'Expected an object';
 const missing=def.required.filter(k=>args[k]==null);
 if(missing.length)return 'Missing: '+missing.join(', ');
 if(Object.keys(args).some(k=>!Object.hasOwn(def.params,k)))return 'Allowed fields: '+Object.keys(def.params).join(', ');
 if(Object.hasOwn(args,'id')&&(typeof args.id!=='string'||!args.id||args.id.startsWith('$')&&args.id.length<2))return 'Invalid target ID';
 if(def.id==='layer.opacity'&&!(Number.isFinite(args.opacity)&&args.opacity>=0&&args.opacity<=1))return 'Expected opacity 0..1';
 if(def.id==='design.round'){
   if(!['start','begin','apply','pause','resume','keep','undo'].includes(args.action)||Object.hasOwn(args,'evidence'))
     return 'Use the workbench for takeover or evidence.';
   const needed=['begin','start'].includes(args.action)?['goal']:['roundId'];
   if(['apply','begin'].includes(args.action))needed.push('edits');
   const absent=needed.filter(k=>args[k]==null);
   if(absent.length)return 'Missing: '+absent.join(', ');
 }
 if(def.id==='edit.batch'||def.id==='edit.sequence'){
   const separate=def.id==='edit.sequence';
   if(!Array.isArray(args.steps)||!args.steps.length||args.steps.length>128)return 'Expected 1 to 128 edits';
   for(const step of args.steps){
     const d=registeredAction(step?.action);
     if(!d||d.id.startsWith('studio.')||['design.round','design.styles'].includes(d.id)||d.mode!=='edit'&&!(separate&&d.mode==='write'&&d.id!=='edit.sequence')||
        Object.keys(step).some(k=>!['action','args',...(separate?[]:['as'])].includes(k)))return 'Use permitted edits only';
     const error=checkInput(d,step.args??{});if(error)return error;
   }
 }
}
const names=new Map(assistantActions.flatMap(a=>[[a.id,a],[a.tool,a]]));
const aliases=new Map([
  ['scene.list','assistant.scene'],
  ['layer.adjust','assistant.adjust'],['observe.composition','assistant.view']
]);
const lookup=id=>names.get(aliases.get(id)??id);
const composition={camera:'composition',yaw:0,pitch:0,distance:5,rig:'soft',intensity:1};
export const writesRequired=({action,input})=>action==='edit.sequence'?input.steps.length:1;
function denied(a,scope){
  if(!a)return;
  if(a.mode!=='read'&&scope?.maxWrites===0)return 'Read only. Ask the designer to allow writes in the workbench.';
  if(scope?.canvasOnly&&!a.id.startsWith('canvas.')&&(!a.id.startsWith('studio.')||['studio.asset','studio.uv'].includes(a.id))&&!a.tool?.startsWith('chromove_element')&&
    !['chromove_scene','chromove_index','chromove_canvas_view','chromove_canvas_create'].includes(a.tool))
    return 'Canvas only. Ask the designer to switch workspaces and open a new turn.';
}
export function assistantHelp(query,scope){
  const term=query.trim().toLowerCase(),item=lookup(term);
  const def=registeredAction(term);
  const error=denied(def??item,scope);
  if(error)return {error};
  if(def){
    const {id:action,title,description,mode,required,params,defaults}=def;
    if(action==='design.round'){
      const {evidence,...safe}=params;
      return {action,title,description,mode,required,params:{...safe,action:'start|begin|apply|pause|resume|keep|undo'},defaults};
    }
    return {action,title,description,mode,required,params,defaults};
  }
  if(!item&&describeAction(term))return {error:'Unavailable in this connection. Use '+describeAction(term).gui+'.'};
  if(item){
    const fixed=term==='observe.composition';
    return {action:term,title:item.title,description:item.description,mode:item.mode,
      required:fixed?[]:item.required,params:fixed?{}:Object.fromEntries(Object.entries(item.params).map(([k,v])=>[k,JSON.parse(v)]))};
  }
  const available=[...assistantActions,...actions.filter(a=>permitted.has(a.id))].filter(a=>!denied(a,scope));
  return (term==='*'?available:relatedActions(term,available)).map(a=>[a.id,a.title,a.mode]);
}
// No shell or generic CLI transport. Resolve to the existing reviewed bridge.
export function assistantRequest({action,input}={},scope){
  const def=registeredAction(action),entry=lookup(action);
  const blocked=denied(def??entry,scope);
  if(blocked)return {error:blocked};
  if(!entry&&!def){
    const gui=describeAction(action)?.gui;
    return {error:'Unavailable in this connection. Request the designer to use '+(gui??'the workbench control')+'.'};
  }
  if(typeof input!=='string'||input.length>1048576)return {error:'input must be JSON object text, at most 1 MiB of characters.'};
  let args;
  try{args=JSON.parse(input);}catch{return {error:'Invalid JSON in input.'};}
  if(!args||typeof args!=='object'||Array.isArray(args))return {error:'Expected an object in input.'};
  if(def){
    const error=checkInput(def,args);
    if(error)return {error};
    if(writesRequired({action,input:args})>scope?.maxWrites&&def.mode!=='read')return {error:'Insufficient write budget for this sequence.'};
    if(action==='layer.opacity'&&!Object.hasOwn(args,'id')&&!Object.hasOwn(args,'slot'))
      return {tool:'chromove_selected',arguments:args};
    return {tool:'chromove_registered',arguments:{action,input:args}};
  }
  if(action==='observe.composition'){
    if(Object.keys(args).length)return {error:'observe.composition takes {}.'};
    args={...composition};
  }
  const missing=entry.required.filter(k=>!Object.hasOwn(args,k));
  if(missing.length)return {error:'Missing: '+missing.join(', ')};
  if(!validAction(entry.tool,args))return {error:'Invalid arguments for '+entry.id+'. Allowed fields: '+entry.required.join(', ')+'. Use chromove_discover with that ID for ranges.'};
  return {tool:entry.tool,arguments:args};
}
