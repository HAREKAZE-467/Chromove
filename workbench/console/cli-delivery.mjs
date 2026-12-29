// SPDX-License-Identifier: GPL-3.0-only
import {randomUUID} from 'node:crypto';
import {requireAction as check} from './cli-edits.mjs';

// The request conveys intent only. No paths, bytes or privileges cross this boundary.
const pending=new Map();
function current(project,revision){
  const r=pending.get(project);
  if(r?.revision===revision&&r.expires>Date.now())return r;
  pending.delete(project);
}
export function delivery(name,a,{project,revision}){
  const r=current(project,revision);
  const kind=name==='export.game'?a.kind??'game':name==='export.request'?a.kind:r?.kind;
  if(name==='export.status'){
    check(r&&a.ticket===r.ticket,'delivery_expired',409);
    return {...r};
  }
  if(name==='export.withdraw'){
    check(r&&a.ticket===r.ticket&&r.state==='requested','delivery_not_pending',409);
    r.state='withdrawn';delete r.next;
    return {...r};
  }
  if(name.endsWith('.retry'))check(r?.ticket===a.ticket&&r.state==='failed','delivery_not_retryable',409);
  else{
    check((name==='export.game'?['game','template','inspect']:['image','boards','maps','pbr','package']).includes(kind),'delivery_kind');
    if(r&&['requested','working'].includes(r.state)){
      check(r.kind===kind,'delivery_pending',409,{kind:r.kind,ticket:r.ticket});
      return {...r};
    }
  }
  if(!r&&pending.size>=128){
    for(const [key,v] of pending)if(v.expires<=Date.now())pending.delete(key);
    check(pending.size<128,'delivery_busy',429);
  }
  const row={kind,ticket:randomUUID(),revision,state:'requested',expires:Date.now()+1800000,
    next:'Open or reopen Export, choose '+kind+' and confirm the visible settings'};
  pending.set(project,row);
  return {...row};
}
export function deliveryEvent(project,revision,q){
  const r=current(project,revision);
  if(q.action==='peek')return {ticket:r?.state==='requested'?r.ticket:null,kind:r?.kind,revision};
  check(r&&r.ticket===q.ticket&&q.revision===revision,'delivery_expired',409);
  if(q.action==='start'){
    check(r.state==='requested','delivery_already_claimed',409);
    r.state='working';delete r.next;
  }else{
    check(r.state==='working'&&['download_requested','failed','inspected','submitted'].includes(q.action),'invalid_delivery_state');
    if(q.action==='download_requested'){
      check(Number.isSafeInteger(q.bytes)&&q.bytes>0,'invalid_archive');
      r.bytes=q.bytes;
      r.slots=Array.isArray(q.slots)?q.slots.slice(0,128).map(v=>String(v).slice(0,128)):[];
    }else if(q.action==='submitted'){
      check(r.kind==='package'&&/^[a-f0-9-]{36}$/.test(q.jobId),'invalid_delivery_job');
      r.jobId=q.jobId;r.next='job.status';
    }else if(q.action==='inspected')check(r.kind==='inspect','delivery_kind');
    else r.next='export.retry';
    r.state=q.action;
  }
  return {state:r.state};
}
