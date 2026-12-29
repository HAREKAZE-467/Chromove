// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {loadLocal,saveLocal,check} from './task-record.mjs';

// A bounded local receipt list. Never serialize request bodies, notes or images.
export function activityJournal(root,broadcast){
  function file(project){
    check(typeof project==='string'&&/^[\w-]{1,100}$/.test(project),'invalid_project');
    return path.join(root,'activity',createHash('sha256').update(project).digest('hex')+'.json');
  }
  const get=project=>loadLocal(file(project),{hold:false,rows:[]});
  function append(project,entry,hold){
    const data=get(project);
    const {revision,source,label,slot,layerId,task,step,phase}=entry;
    if(hold!==undefined)data.hold=hold;
    const row={id:randomUUID(),at:Date.now(),revision,source,label,slot,layerId,task,step,phase};
    if(hold!==undefined)data.controlId=row.id;
    data.rows=[...data.rows.slice(-63),row];
    saveLocal(file(project),data);
    broadcast(project,{hold:data.hold,rows:[row]});
    return data;
  }
  return {get,held:project=>get(project).hold,
    control(project,revision,hold){
      check(typeof hold==='boolean','invalid_mode');
      return append(project,{source:'人工',revision,label:hold?'暂停外部写入':'恢复外部写入'},hold);
    },
    record(project,event){
      // A receipt failure must never make the caller repeat a committed write.
      try{append(project,event);}
      catch{broadcast(project,{warning:'记录未保存，请核对工程修订，勿重复提交'});}
    }};
}
