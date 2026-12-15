// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';
import {check,loadLocal,saveLocal} from './task-record.mjs';
import {createCredentials} from './automation-credentials.mjs';
import {createImageServices} from './model-services.mjs';

const file=root=>path.join(root,'creative-api.json');
const keys=root=>createCredentials(path.join(root,'creative-keys'));
function profile({base,llm,image}){
  check(typeof base==='string'&&base.length<400&&/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[a-zA-Z0-9._-]+)*\/?$/i.test(base),'invalid_address');
  const url=new URL(base);
  check(!/^(localhost$|[\d.]+$)/i.test(url.hostname)&&url.hostname.includes('.'),'invalid_address');
  check([llm,image].every(x=>typeof x==='string'&&/^[\w][\w.:/-]{0,127}$/.test(x)),'invalid_model');
  return {id:'compat',base:url.href.replace(/\/$/,''),llm,image};
}
export function desktopAPI(root){
  const config=loadLocal(file(root));
  if(!config)return null;
  const p=profile(config);
  return {...p,credential:keys(root).status(p)};
}
export async function configureAPI(root,q,confirm){
  const p=q.disable?null:profile(q);
  if(!await confirm(p))return false;
  const vault=keys(root);
  if(!p)await vault.update({id:'compat'},{action:'forget'});
  else if(q.secret)await vault.update(p,{action:'save',secret:q.secret,storage:'windows'});
  else check(vault.status(p)==='saved','key_required');
  saveLocal(file(root),p);
  return true;
}
export function creativeService({read,agents,usage,folder}){
  let api;
  try{if(folder)api=desktopAPI(folder);}catch{/* Invalid settings never enable an endpoint. */}
  const enabled=api?.credential==='saved';
  const env=enabled?{CHROMOVE_COMPAT_URL:api.base,CHROMOVE_COMPAT_CHAT:api.llm,
    CHROMOVE_COMPAT_VISION:api.llm,CHROMOVE_COMPAT_GENERATE:api.image,CHROMOVE_COMPAT_EDIT:api.image}:{};
  const service=createImageServices({read,usage,agents,env,approved:enabled?'compat':'none',vault:enabled?keys(folder):undefined});
  return {api:enabled,handle:service.handle,dispose:service.dispose};
}
