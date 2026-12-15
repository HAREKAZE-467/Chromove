// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {readManifest} from './skill-catalog.mjs';
import {check,loadLocal,saveLocal} from './task-record.mjs';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const label=s=>typeof s==='string'&&s.trim().length>0&&s.length<=100&&!/[\x00-\x1f]/.test(s);
function describe(reg){
  try{
    const skill=readManifest(reg.root);
    if(reg.version&&reg.version!==skill.version)return {available:[],issues:[{code:'version_mismatch'}]};
    return {available:[skill],issues:[]};
  }catch(e){
    return {available:[],issues:[{code:e.skillError??(e.code==='ENOENT'?'missing_manifest':'invalid_manifest')}]};
  }
}

// Only local configuration code receives a filesystem path. The task API gets
// the sanitized catalog and opaque registration IDs, never root paths.
export function createRegistry(folder){
  const file=path.join(folder,'registry.json');
  const load=()=>loadLocal(file)??[];
  function add({root,source,license}){
    check(label(source)&&label(license),'provenance_required');
    check(typeof root==='string'&&path.isAbsolute(root),'invalid_root');
    const {available:[skill],issues}=describe({root});
    check(skill,issues[0]?.code);
    const regs=load();
    check(regs.length<128,'registry_full');
    const reg={key:randomUUID(),root:fs.realpathSync(root),source,license,
      id:skill.id,version:skill.version,hash:digest(skill),metadata:skill,enabled:false};
    regs.push(reg);
    saveLocal(file,regs);
    return reg.key;
  }
  function change(key,action){
    const regs=load();
    const reg=regs.find(r=>r.key===key);
    check(reg,'registration_missing',404);
    if(action==='remove')regs.splice(regs.indexOf(reg),1);
    else if(action==='disable')reg.enabled=false;
    else{
      check(action==='enable','invalid_action');
      const {available:[skill],issues}=describe(reg);
      check(skill,issues[0]?.code);
      check(reg.hash===digest(skill),'descriptor_changed');
      for(const r of regs)if(r.id===reg.id)r.enabled=r===reg;
    }
    saveLocal(file,regs);
  }
  function catalog({details=false,grants=['project.read'],capabilities=[]}={}){
    const available=[],issues=[],registrations=[];
    const regs=load();
    for(const reg of regs){
      const {id,key,version,enabled}=reg;
      const duplicate=regs.some(r=>r.id===id&&r.key!==key);
      const item={id,key,version,enabled,duplicate};
      registrations.push(item);
      if(details){
        item.source='本机登记'; // Free-form provenance remains private, including apparently harmless labels.
        if(reg.metadata&&digest(reg.metadata)===reg.hash)item.metadata=reg.metadata;
      }
      if(!enabled)continue;
      const {available:[skill],issues:errors}=describe(reg);
      if(!skill){issues.push({key,code:errors[0].code});continue;}
      if(digest(skill)!==reg.hash){issues.push({key,code:'descriptor_changed'});continue;}
      if(details)item.metadata=skill;
      const missing=skill.requires.filter(k=>!capabilities.includes(k));
      const denied=skill.permissions.filter(k=>!grants.includes(k));
      if(missing.length||denied.length){
        issues.push({key,code:missing.length?'missing_capability':'permission_required',missing,denied});
      }else available.push({...skill,key});
    }
    return {available,issues,registrations};
  }
  return {add,change,catalog};
}

export function routeSkill(catalog,{stage,inputs=[],outputs=[],pin,exclude=[]}){
  const skipped=[];
  const choices=catalog.available.filter(s=>{
    const reason=exclude.includes(s.id)?'excluded':
      pin&&(pin.id!==s.id||pin.version!==s.version||pin.key&&pin.key!==s.key)?'not_pinned':
      !s.stages.includes(stage)?'different_stage':
      s.inputs.some(i=>!inputs.includes(i))?'missing_input':
      outputs.some(o=>!s.outputs.includes(o))?'missing_output':null;
    if(reason)skipped.push({key:s.key,reason});
    return !reason;
  });
  choices.sort((a,b)=>a.permissions.length-b.permissions.length||a.inputs.length-b.inputs.length||a.id.localeCompare(b.id));
  const selected=choices.shift();
  for(const other of choices)skipped.push({key:other.key,reason:'alternative'});
  return {selected:selected?{id:selected.id,version:selected.version,key:selected.key}:null,skipped,issues:catalog.issues};
}
