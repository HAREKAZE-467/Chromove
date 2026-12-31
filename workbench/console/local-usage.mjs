// SPDX-License-Identifier: GPL-3.0-only
// One process owns the data root. No event log, payloads, IDs or wall-clock traces.
import fs from 'node:fs/promises';
import {actions} from './public/cli-actions.mjs';
const names=new Set(actions.map(a=>a.id));
const fields=new Set(('processes pipes requests batches submittedSteps committedSteps sequenceSteps actions replays receipts failures hits misses observations requestBytes responseBytes serverMs busyMs queueMs executeMs readMs visualQueueMs sceneMs renderMs encodeMs observationMs writeMs exportMs clientSamples clientMs sampledRSS cacheHits').split(' '));
const errors=new Set(['read_only','revision_conflict','invalid_session','session_project_mismatch','unknown_action','action_parameters','visual_texture_budget','visual_texture_unsupported','visual_render_failed','locked_material','other']);
const max=64*1024,week=7*86400000;
const valid=k=>fields.has(k)||k.startsWith('action:')&&names.has(k.slice(7))||
  k.startsWith('error:')&&errors.has(k.slice(6))||/^(size|sampling):(512|1024|2048|4096|8192)$/.test(k);
export function usage(file){
 let started=Date.now(),enabled=true,available=true,counts={},writes=0,bytesWritten=0;
 let timer,pending=Promise.resolve(),dirty=false,epoch=0,active=0,since=0,init;
 function reset(){
   epoch++;active=0;started=Date.now();counts={};dirty=true;
 }
 function expire(){if(Date.now()-started>=week||Date.now()<started)reset()}
 async function load(){
   try{
     if((await fs.stat(file)).size>max)throw Error();
     const data=JSON.parse(await fs.readFile(file,'utf8'));
     if(typeof data.enabled!=='boolean'||!Number.isSafeInteger(data.started)||!data.counts)throw Error();
     for(const [key,value] of Object.entries(data.counts)){
       if(!valid(key)||!Number.isFinite(value)||value<0)throw Error();
     }
     ({started,enabled,counts}=data);expire();
   }catch(e){if(e.code!=='ENOENT'){available=false;enabled=false}}
 }
 function flush(){
   clearTimeout(timer);timer=undefined;
   if(!dirty)return pending;
   dirty=false;
   // At most one queued snapshot writer. Coalesce mutations while disk is busy.
   if(writing){dirty=true;return pending.then(flush)}
   writing=true;
   pending=(async()=>{
     try{
       const raw=JSON.stringify({started,enabled,counts});
       const bytes=Buffer.byteLength(raw);if(bytes>max)throw Error();
       await fs.writeFile(file+'.tmp',raw,{mode:0o600});
       await fs.rename(file+'.tmp',file);writes++;bytesWritten+=bytes;available=true;
     }catch{available=false}
     finally{writing=false}
   })();
   return pending;
 }
 let writing=false;
 function schedule(){
   dirty=true;
   timer??=setTimeout(flush,5000).unref();
 }
 function inc(k,n=1){if(Number.isFinite(n)&&n>=0)counts[k]=(counts[k]??0)+n}
 function action(k){if(names.has(k))inc('action:'+k)}
 function begin(q,headers){
   if(!enabled||!q||q.op==='stats'||headers['x-chromove-mode']==='stats')return;
   expire();
   const generation=epoch,start=performance.now();
   if(active++===0)since=start;
   let dequeued=start;
   return {
     ready(){dequeued=performance.now()},
     phase(k,v){if(generation===epoch&&fields.has(k))inc(k,v)},
     visual(t,ms){
       if(generation!==epoch)return;
       inc('observationMs',ms);inc(t.hit?'hits':'misses');
       if(t.sceneHit)inc('cacheHits');
       for(const [k,key] of [['read','readMs'],['queue','visualQueueMs'],['scene','sceneMs'],['render','renderMs'],['encode','encodeMs']])
         inc(key,t[k]??0);
     },
     finish(result,err,bytes){
       if(generation!==epoch)return;
       const end=performance.now(),dt=end-start;
       if(!--active)inc('busyMs',end-since);
       schedule();inc('serverMs',dt);inc('queueMs',dequeued-start);inc('executeMs',end-dequeued);
       inc('requests');inc('requestBytes',Number(headers['content-length']));inc('responseBytes',bytes);
       const prev=Number(headers['x-chromove-previous-ms']);
       if(prev>=0&&prev<=600000){inc('clientMs',prev);inc('clientSamples')}
       if(q.op==='hello'){inc('processes');if(headers['x-chromove-mode']==='pipe')inc('pipes')}
       const name=q.op==='connect'||q.op==='hello'&&q.connect?'session.open':q.name;
       const replay=result?.replayed||result?.write==='replayed';
       if(replay)inc('replays');
       if(name==='project.receipt'&&result?.state==='recorded')inc('receipts');
       const steps=q.input?.steps;
       if(name==='edit.batch'||name==='edit.sequence'){
         inc('batches');if(Array.isArray(steps))inc('submittedSteps',steps.length);
         if(!replay&&Array.isArray(steps)&&steps.length<=128){
           const count=name==='edit.sequence'?result?.completed??0:result?.write==='committed'?steps.length:0;
           inc(name==='edit.sequence'?'sequenceSteps':'committedSteps',count);
           for(let i=0;i<count;i++)action(steps[i]?.action);
         }
       }
       if(counts.requests%16===1||result?.observation)counts.sampledRSS=Math.max(counts.sampledRSS??0,process.memoryUsage.rss());
       // Replayed receipts describe earlier work. Only the request and submission are new.
       if(replay)return;
       const failed=result?.results?.find(x=>x?.error||x?.observation?.error);
       const bad=err||result?.error||result?.observation?.error||failed?.error||failed?.observation?.error||
         (result?.write==='stopped'?'other':null);
       if(bad){inc('failures');inc('error:'+(errors.has(bad)?bad:'other'))}
       if(!err&&names.has(name)){inc('actions');action(name)}
       if(names.has(name)&&name.startsWith('export.'))inc('exportMs',end-dequeued);
       for(const x of [result,...(Array.isArray(result?.results)?result.results:[])]){
         const obs=x?.observation;if(!obs||obs.error)continue;
         inc('observations');
         for(const [k,v] of [['size',obs.width],['sampling',obs.textureSize]])if(Number.isInteger(v)&&valid(k+':'+v))inc(k+':'+v);
       }
     }
   };
 }
 async function command(op){
   await (init??=load());expire();
   if(['on','off','clear'].includes(op)){
     if(op==='clear')reset();
     else if(enabled!==(op==='on')){enabled=op==='on';epoch++;active=0}
     dirty=true;await flush();
   }
   const full=op==='show';
   return {enabled,available,started,retentionDays:7,maxBytes:max,
     counts:full?{...counts}:Object.fromEntries(['processes','pipes','requests','batches','committedSteps','failures','hits','replays','serverMs','busyMs'].map(k=>[k,Math.round(counts[k]??0)])),
     ...(full?{writes,bytesWritten,externalUnobservedMs:null,unconfirmedRetries:null,clientScope:'previous completed RTT on same CLI process',rss:'sampled server bytes'}:{})};
 }
 return {command,flush,async open(q,h){await (init??=load());return begin(q,h)}};
}