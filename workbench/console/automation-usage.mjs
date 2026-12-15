// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {check,loadLocal,saveLocal} from './task-record.mjs';

const providers=['openai','compat','local','codex','antigravity','dsh'];
const kinds=['chat','vision','generate','edit'];
const reasons=['timeout','rate_limit','cancelled','unknown','auth_failed','service_rejected','service_unavailable','interrupted','failed','restarted'];
const statuses=['pending','completed',...reasons];
const empty=()=>({calls:0,reserved:0,unpriced:0,input:0,output:0,reported:0});
const defaults=()=>({calls:null,limit:null,stopUnpriced:false,rates:{chat:null,vision:null,generate:null,edit:null}});
const plain=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const amount=(v,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const optional=(v,max)=>v===null||amount(v,max);
function policy(p){
  check(plain(p,['calls','limit','rates','stopUnpriced'])&&optional(p.calls,100000)&&optional(p.limit,100000000)&&
    typeof p.stopUnpriced==='boolean'&&plain(p.rates,kinds)&&kinds.every(k=>optional(p.rates[k],10000000)&&p.rates[k]!==0),'invalid_limits');
  return structuredClone(p);
}
function dayOf(ms){
  const date=new Date(ms);
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
const validRow=r=>plain(r,['id','time','provider','kind','chars','bytes','width','height','reserved','status','input','output'])&&
  typeof r.id==='string'&&/^[0-9a-f-]{36}$/.test(r.id)&&providers.includes(r.provider)&&kinds.includes(r.kind)&&statuses.includes(r.status)&&
  [r.time,r.chars,r.bytes,r.width,r.height].every(n=>amount(n))&&[r.reserved,r.input,r.output].every(n=>optional(n,Number.MAX_SAFE_INTEGER));
function validate(x){
  check(plain(x,['version','day','policy','total','rows','holds'])&&amount(x.version)&&typeof x.day==='string'&&/^\d{4}-\d\d-\d\d$/.test(x.day)&&
    plain(x.total,Object.keys(empty()))&&Object.values(x.total).every(n=>amount(n))&&
    Array.isArray(x.rows)&&x.rows.length<=128&&x.rows.every(validRow)&&x.holds&&typeof x.holds==='object'&&
    Object.entries(x.holds).every(([p,s])=>providers.includes(p)&&reasons.includes(s)),'invalid_usage');
  policy(x.policy);
}

// A single workbench service owns the user profile. Write the reservation
// synchronously before dispatch, including on concurrent requests from tabs.
export function createUsage(folder,{now=Date.now}={}){
  const file=path.join(folder,'usage.json');
  let data,fault=false;
  function commit(next){
    try{validate(next);saveLocal(file,next);data=next;}
    catch{fault=true;check(false,'usage_storage',503);}
  }
  function current(){
    check(!fault,'usage_storage',503);
    const day=dayOf(now());
    if(!data){
      let x;
      try{
        x=loadLocal(file,{version:0,day,policy:defaults(),total:empty(),holds:{},rows:[]});
        validate(x);
      }catch{fault=true;check(false,'usage_storage',503);}
      let recovered=false;
      for(const row of x.rows)if(row.status==='pending'){
        row.status='restarted';x.holds[row.provider]='restarted';recovered=true;
      }
      if(recovered){x.version++;commit(x);}else data=x;
    }
    if(data.day!==day)commit({...data,day,total:empty(),version:data.version+1});
    return data;
  }
  function handle(q){
    const x=current();
    if(q?.action==='status')return structuredClone(x);
    check(q?.version===x.version,'usage_changed',409);
    const next=structuredClone(x);
    if(q.action==='settings')next.policy=policy(q.policy);
    else if(q.action==='resume'){
      check(providers.includes(q.provider)&&next.holds[q.provider]&&q.reviewed===true,'review_required');
      check(!next.rows.some(r=>r.provider===q.provider&&r.status==='pending'),'request_busy',409);
      delete next.holds[q.provider];
    }else if(q.action==='clear'){
      check(q.confirm===true,'review_required');
      next.rows=next.rows.filter(r=>r.status==='pending');
    }else check(false,'invalid_request');
    next.version++;
    commit(next);
    return structuredClone(next);
  }
  function quote(provider,kind){
    const x=current(),p=x.policy,t=x.total;
    check(providers.includes(provider)&&kinds.includes(kind),'invalid_request');
    check(!x.holds[provider],'usage_paused',409);
    check(p.calls===null||t.calls<p.calls,'usage_limit',409);
    const reserve=p.rates[kind];
    check(p.limit!==0,'budget_limit',409);
    check(reserve!==null||(!p.stopUnpriced&&p.limit===null),'usage_unpriced',409);
    check(p.limit===null||t.reserved+reserve<=p.limit,'budget_limit',409);
    return {version:x.version,reserve,calls:t.calls,callLimit:p.calls,used:t.reserved,limit:p.limit};
  }
  function start({provider,kind,chars,image,budget}){
    const estimate=quote(provider,kind);
    check(budget?.version===estimate.version,'usage_changed',409);
    const next=structuredClone(data);
    const row={id:randomUUID(),time:now(),provider,kind,chars,width:image?.width??0,height:image?.height??0,
      bytes:image?.b.length??0,reserved:estimate.reserve,status:'pending',input:null,output:null};
    const total=next.total;
    total.calls++;
    if(row.reserved===null)total.unpriced++;else total.reserved+=row.reserved;
    next.rows.unshift(row);
    if(next.rows.length>128){
      const i=next.rows.findLastIndex(r=>r.status!=='pending');
      check(i>=0,'request_busy',409);next.rows.splice(i,1);
    }
    commit(next);
    return row.id;
  }
  function finish(id,status,tokens){
    // A storage failure must block subsequent sends, not crash a stream callback.
    try{
      const next=structuredClone(current());
      const row=next.rows.find(r=>r.id===id);
      if(!row||row.status!=='pending')return;
      row.status=status==='completed'||reasons.includes(status)?status:'unknown';
      if(tokens&&amount(tokens.input,1e12)&&amount(tokens.output,1e12)){
        row.input=tokens.input;row.output=tokens.output;
        if(dayOf(row.time)===next.day){
          next.total.input+=row.input;next.total.output+=row.output;next.total.reported++;
        }
      }
      if(!['completed','interrupted'].includes(row.status)){
        next.holds[row.provider]=row.status;next.version++;
      }
      commit(next);
    }catch{fault=true;}
  }
  return {handle,quote,start,finish};
}
