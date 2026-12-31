// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {usage} from '../local-usage.mjs';
import {textureSampling} from '../public/visual-sampling.mjs';
test('sampling is bounded and strict requests keep their meaning',()=>{
 for(const n of [512,1024,2048,4096])assert.equal(textureSampling(n,true,8).textureSize,n);
 assert.equal(textureSampling(8192,false,8).textureSize,4096);
 assert.equal(textureSampling(8192,false,9).textureSize,2048);
 assert.equal(textureSampling(4096,false,9).samplingReason,'budget');
 assert.throws(()=>textureSampling(8192,true,1),/unsupported/);
 assert.throws(()=>textureSampling(4096,true,9),/budget/);
 assert.throws(()=>textureSampling(512,false,513),/budget/);
 for(const bad of [0,-1,3000,NaN,null,'8192'])assert.throws(()=>textureSampling(bad),/invalid/);
});
test('usage aggregates concurrent requests, rejects content and survives corrupt storage',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'usage-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const file=path.join(dir,'counters'),u=usage(file);
 const m=await u.open({name:'edit.batch',input:{steps:[{action:'layer.fill'},{action:'layer.rect'}]}},{});
 const other=await u.open({name:'PRIVATE_PAYLOAD'},{});
 await new Promise(r=>setTimeout(r,10));m.finish({write:'committed'},null,42);other.finish(null,'PRIVATE_PAYLOAD',16);
 await u.flush();const counts=(await usage(file).command('show')).counts;
 assert.equal(counts.requests,2);assert.equal(counts.batches,1);assert.equal(counts.committedSteps,2);
 assert(counts.serverMs>counts.busyMs);assert.equal(counts.responseBytes,58);
 assert(!(await fs.readFile(file,'utf8')).includes('PRIVATE_PAYLOAD'));
 const late=await u.open({name:'layer.list'},{});await u.command('clear');late.finish({},null,2);
 assert.deepEqual((await u.command('show')).counts,{});
 await u.command('off');assert.equal(await usage(file).open({},{}),undefined);
 await fs.writeFile(file,'{');assert.equal((await usage(file).command('show')).available,false);
 const broken=usage(dir+'/missing/log');const job=await broken.open({},{});job.finish({},null,0);await broken.flush();
 assert.equal((await broken.command('show')).available,false);
});

async function sequenceMeter(t,actions){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'usage-sequence-'));
 const u=usage(path.join(dir,'counts'));
 t.after(async()=>{await u.flush();await fs.rm(dir,{recursive:true,force:true})});
 const q={name:'edit.sequence',input:{requestId:'same',steps:actions.map(action=>({action}))}};
 return async(result,rendered=false)=>{
   const meter=await u.open(q,{'content-length':'36'});
   if(rendered)meter.visual({hit:false},5);
   meter.finish(result,null,80);
   return (await u.command('show')).counts;
 };
}
test('sequence replay counts transport and submissions only, not old frames',async t=>{
 const send=await sequenceMeter(t,['layer.fill','observe.channel']);
 const result={write:'completed',completed:2,results:[{}, {observation:{width:512,textureSize:1024}}]};
 await send(result,true);
 const c=await send({...result,replayed:true});
 assert.deepEqual([c.requests,c.batches,c.submittedSteps,c.replays,c.requestBytes,c.responseBytes],[2,2,4,1,72,160]);
 assert.deepEqual([c.sequenceSteps,c['action:observe.channel'],c.misses],[2,1,1]);
 assert.deepEqual([c.observations,c['size:512'],c['sampling:1024']],[1,1,1]);
});
test('stopped sequence counts the first nested observation error once, even on replay',async t=>{
 const send=await sequenceMeter(t,['layer.fill','observe.model','layer.fill']);
 const stopped={write:'stopped',completed:1,skipped:1,results:[{},{observation:{error:'visual_texture_unsupported'}}]};
 const first=await send(stopped);
 assert.deepEqual([first.failures,first['error:visual_texture_unsupported'],first['error:other']],[1,1,undefined]);
 const c=await send({...stopped,write:'replayed',replayed:true});
 assert.deepEqual([c.requests,c.replays,c.submittedSteps,c.sequenceSteps,c['action:layer.fill']],[2,1,6,1,1]);
 assert.deepEqual([c.failures,c['error:visual_texture_unsupported'],c.observations,c['action:observe.model']],[1,1,undefined,undefined]);
});
test('sequence errors preserve direct errors and only expose approved categories',async t=>{
 const send=await sequenceMeter(t,['layer.fill']);
 const first=await send({write:'stopped',results:[{error:'locked_material',observation:{error:'visual_texture_budget'}}]});
 assert.deepEqual([first.failures,first['error:locked_material']],[1,1]);
 const c=await send({write:'stopped',results:[{observation:{error:'private cause'}}]});
 assert.equal(c['error:other'],1);assert.equal(c.failures,2);
 assert(!JSON.stringify(c).includes('private cause'));
});
