// SPDX-License-Identifier: GPL-3.0-only
// A caller supplies a registry of individual, trusted roots. No discovery and
// no code execution. Contents of a package are never included in the descriptor.
import fs from 'node:fs';
import path from 'node:path';
import {TextDecoder} from 'node:util';

const key=/^[a-z][a-z0-9._-]{0,63}$/;
const fields=['schema','id','version','stages','inputs','outputs','requires','permissions'];
const permissions=new Set(['project.read','project.write','files.read','script.run','model.send']);
const valid=x=>typeof x==='string'&&key.test(x);
const fail=code=>{throw Object.assign(new Error(code),{skillError:code});};

export function describeSkill(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==fields.length||
     !fields.every(k=>Object.hasOwn(value,k)))fail('invalid_descriptor');
  if(value.schema!==1)fail('unsupported_schema');
  if(!valid(value.id)||typeof value.version!=='string'||!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(value.version))fail('invalid_identity');
  for(const k of fields.slice(3)){
    const list=value[k];
    if(!Array.isArray(list)||list.length>64||!list.every(valid)||new Set(list).size!==list.length)fail('invalid_'+k);
  }
  if(!value.stages.length||!value.outputs.length)fail('missing_capability');
  if(value.permissions.some(p=>!permissions.has(p)))fail('unknown_permission');
  return structuredClone(value);
}

export function readManifest(root){
  if(typeof root!=='string'||!path.isAbsolute(root))fail('invalid_root');
  const dir=fs.realpathSync(root);
  const file=path.join(dir,'skill.json');
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size>16384||stat.nlink!==1||fs.realpathSync(file)!==file)fail('invalid_manifest');
  const bytes=fs.readFileSync(file);
  if(bytes.length>16384)fail('invalid_manifest');
  return describeSkill(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
}

export function skillCatalog(registrations=[],{grants=[],capabilities=[]}={}){
  const available=[],issues=[],seen=new Set();
  for(const [index,reg] of registrations.entries()){
    if(reg?.enabled!==true)continue;
    try{
      const skill=readManifest(reg.root);
      if(seen.has(skill.id))fail('duplicate_id');
      seen.add(skill.id);
      if(reg.version!==undefined&&reg.version!==skill.version)fail('version_mismatch');
      if(skill.permissions.some(p=>!grants.includes(p)))fail('permission_required');
      if(skill.requires.some(k=>!capabilities.includes(k)))fail('missing_capability');
      available.push(skill);
    }catch(error){
      issues.push({index,code:error.skillError??(error.code==='ENOENT'?'missing_manifest':'invalid_manifest')});
    }
  }
  return {available,issues};
}
