// SPDX-License-Identifier: GPL-3.0-only
import {createHash} from 'node:crypto';
import {actions,describeAction,intents,relatedActions} from './public/cli-actions.mjs';

// Immutable for the lifetime of this server. The client additionally binds
// this fingerprint to the running protocol, build and instance.
export const catalogDigest=createHash('sha256').update(JSON.stringify([
  actions.map(a=>describeAction(a.id)),intents
])).digest('hex');

export function requiredFields(name,input){
  return (describeAction(name)?.required??[]).filter(k=>input?.[k]==null);
}

// Examples contain action input only. Project, revision/session and explicit
// file permissions belong to the connection, never to the search index.
const examples={
  'layer.opacity':{opacity:.6},
  'layer.fill':{name:'Band',color:'#336699'},
  'layer.update':{patch:{opacity:.6}},
  'material.set':{roughness:.5},
  'text.add':{text:'36',x:.4,y:.5,scale:.2},
  'text.set':{text:{content:'36'}},
  'uv.second':{node:0},
  'uv.original':{node:0},
  'surface.select':{view:{direction:'front',aspect:1},polygon:[[.2,.35],[.42,.35],[.42,.64],[.2,.64]]},
  'surface.project':{image:'<image>',projector:{center:[0,0,0],normal:[0,-1,0],up:[0,0,1],size:1,depth:1,rotation:0}},
  'edit.batch':{steps:[{action:'layer.fill',as:'band',args:{name:'Band'}},{action:'layer.opacity',args:{id:'$band',opacity:.6}}]},
  'edit.sequence':{steps:[{action:'layer.list',args:{}},{action:'material.list',args:{}}]},
  'studio.select':{rect:[.1,.1,.5,.5]},
  'studio.transform':{scale:[-1,1]},
  'studio.viewport':{operation:'state'},
  'observe.model':{views:['front-left']},
  'asset.import':{name:'label.png',data:'<PNG base64>'}
};
examples['surface.pick']=examples['surface.select'];
const names=new Map(actions.map(a=>[a.id.toLowerCase(),a]));
function title(a,language){
  const words=intents[a.id]??[];
  if(language?.startsWith('ja'))return words.find(t=>/[\u3040-\u30ff]/u.test(t))??a.title;
  if(language?.startsWith('en'))return words.find(t=>/^[a-z ]+$/i.test(t))??a.id.replace(/[._]|(?=[A-Z])/g,' ');
  return a.title;
}
export function lookup({op,query,readOnly=false,allowed,language}={}){
  if(typeof query!=='string'||!query.trim())return {error:'missing_query'};
  if(query.length>160)return {error:'query_too_long',max:160};
  const text=query.trim(),exact=names.get(text.toLowerCase());
  if(typeof language!=='string')language=/[\u3040-\u30ff]/u.test(text)?'ja':/^[\x20-\x7e]+$/.test(text)?'en':'zh';
  const eligible=a=>a.mode!=='handoff'&&(!readOnly||a.mode==='read')&&(!allowed||allowed(a));
  if(exact&&!eligible(exact)){
    if(exact.mode==='handoff')return {error:'human_required',id:exact.id,gui:exact.gui};
    return {error:readOnly&&exact.mode!=='read'?'read_only':'permission_denied',id:exact.id};
  }
  if(op==='find'){
    const related=exact?[exact]:relatedActions(text,actions.filter(eligible));
    return {matches:related.map(a=>({id:a.id,title:title(a,language),mode:a.mode,permission:a.permission}))};
  }
  if(op!=='describe')return {error:'unknown_operation'};
  if(!exact)return {error:'unknown_action',help:'ai find KEYWORD'};
  const def=describeAction(exact.id);
  const {id,mode,required,params,defaults,batch,permission,requiresRevision,undo,gui}=def;
  const example=examples[id]??Object.fromEntries(required.map(k=>[k,'<'+k+'>']));
  return {id,title:title(def,language),mode,required,params,defaults,batch,permission,gui,
    requiresRevision,undo,example};
}
