// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';
import {check,loadLocal,saveLocal} from './task-record.mjs';
import {checkOutboundText} from './agent-dialog.mjs';

const limits={goal:240,rules:420,progress:320,reference:200};
export function projectBrief(folder,doc,q){
  check(doc&&/^[a-z0-9_-]{1,100}$/i.test(doc.id),'missing_project',404);
  const file=path.join(folder,'briefs',doc.id+'.json');
  const old=loadLocal(file,{version:0,revision:null,goal:'',rules:'',progress:'',reference:'',attach:false,share:false});
  if(q.action==='read')return old;
  if(q.action==='external'){
    const {version,revision,goal,rules,progress,reference}=old;
    return {project:doc.id,revision:doc.revision,brief:old.share?{version,revision,goal,rules,progress,reference}:null};
  }
  check(q.action==='save'&&typeof q.attach==='boolean'&&typeof q.share==='boolean','invalid_request');
  check(q.version===old.version&&q.revision===doc.revision,'conflict',409);
  const next={version:old.version+1,revision:doc.revision,attach:q.attach,share:q.share};
  for(const [k,max] of Object.entries(limits)){
    check(typeof q[k]==='string'&&q[k].length<=max,'invalid_text');
    next[k]=q[k].trim();
    if(next[k])checkOutboundText(next[k]);
  }
  saveLocal(file,next);
  return next;
}
