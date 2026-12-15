// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import {createTestRun} from './test-run-directory.mjs';
import {createRegistry,routeSkill} from '../skill-registry.mjs';
import {createTaskCenter} from '../task-center.mjs';

const base={schema:1,id:'sample',version:'1.0.0',stages:['preview'],inputs:['image'],outputs:['image'],
  requires:['decal.inspect'],permissions:['project.read']};
const capabilities=['decal.inspect'];
function register(reg,folder,index,change={}){
  const root=path.join(folder,'neutral-'+index);
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root,'skill.json'),JSON.stringify({...base,...change}));
  return reg.add({root,source:'test',license:'fixture'});
}
test('opt in, switch versions, refuse changed manifests, diagnose missing tools and remove without deleting',async()=>{
  await using dir=await createTestRun('registry-');
  const reg=createRegistry(dir.path);
  const one=register(reg,dir.path,1);
  const two=register(reg,dir.path,2,{version:'2.0.0'});
  const other=register(reg,dir.path,3,{id:'other',requires:['absent'],permissions:['script.run']});
  const three=register(reg,dir.path,4,{id:'third'});
  const query=()=>reg.catalog({capabilities});
  assert.equal(query().available.length,0);
  for(const k of [one,three,other])reg.change(k,'enable');
  assert.equal(query().registrations[0].duplicate,true);
  assert.deepEqual(query().issues[0],{key:other,code:'missing_capability',missing:['absent'],denied:['script.run']});
  const pick=extra=>routeSkill(query(),{stage:'preview',inputs:['image'],outputs:['image'],...extra}).selected;
  assert.equal(pick().key,one);
  assert.equal(pick({pin:{id:'sample',version:'2.0.0'}}),null);
  assert.equal(pick({exclude:['sample']}).key,three);
  assert.equal(pick({inputs:[]}),null);
  reg.change(two,'enable');
  assert.equal(pick().key,two);
  assert.equal(pick({pin:{id:'sample',version:'1.0.0'}}),null);
  assert.ok(!JSON.stringify(query()).includes('neutral-'));
  const file=path.join(dir.path,'neutral-2','skill.json');
  fs.writeFileSync(file,JSON.stringify({...base,version:'2.0.0',inputs:[]}));
  assert.equal(query().issues[0].code,'descriptor_changed');
  reg.change(two,'remove');
  assert.ok(fs.existsSync(file));
  reg.change(three,'disable');
  assert.equal(pick(),null);
});

const context={layers:['uv','surface'],view:'both',asset:'A',references:['A','B'],approved:'B'};
const move={id:'apply',type:'transform',moves:[{id:'uv',space:'uv',scaleBy:.85}]};
function harness(folder){
  const doc={id:'one',revision:5,source:{material:'main'},paint:{assets:{A:{},B:{}},layers:[{id:'uv'},{id:'surface'}]}};
  const reg=createRegistry(folder);
  const queue=[],events=[],writes=[];
  const deps={folder,read:()=>doc,notify:e=>events.push(e),schedule:f=>queue.push(f),catalog:()=>reg.catalog({capabilities}),
    decal(project,r){
      if(r.action==='list')return {layers:doc.paint.layers};
      assert.equal(r.revision,doc.revision);
      if(r.dryRun)return {};
      writes.push(r);
      return {revision:++doc.revision,requestId:r.requestId,layerIds:['uv'],changes:[]};
    }};
  let center=createTaskCenter(deps);
  const status=()=>center.command('one',{action:'status'});
  const request=(action,args={})=>{
    const t=status();
    return {action,requestId:crypto.randomUUID(),revision:doc.revision,task:t?.id,version:t?.version,...args};
  };
  const send=q=>center.command('one',q);
  const call=(action,args)=>send(request(action,args));
  const create=(steps,options={})=>call('create',{steps,context,mode:'collaborative',...options});
  const flush=()=>{while(queue.length)queue.shift()();return status();};
  const run=(action='resume',args)=>{call(action,args);return flush();};
  return {doc,reg,events,queue,writes,send,request,call,create,flush,status,run,
    other:()=>center.command('two',{action:'status'}),reopen(){center=createTaskCenter(deps);return status();}};
}
test('combine two branches, replace one input, skip an optional handoff and keep other results',async()=>{
  await using box=await createTestRun('branch-');
  const h=harness(box.path);
  const source={type:'source',id:'layout',role:'layout',asset:'A'};
  const paint={...source,id:'colors',role:'palette'};
  const mix={type:'combine',id:'mix',needs:['layout','colors']};
  h.create([source,paint,mix]);
  assert.equal(h.run().state,'done');
  h.call('extend',{steps:[{id:'split',type:'handoff',stage:'split',needs:['mix']}]});
  assert.equal(h.run().error,'capability_unavailable');
  h.call('replace',{step:'layout',spec:{...source,asset:'B'}});
  h.call('skip',{step:'split'});
  const t=h.run();
  assert.equal(t.state,'done');
  assert.deepEqual(t.nodes.map(n=>n.attempts),[2,1,2,1]);
  assert.deepEqual(t.nodes[2].output.sources.map(v=>v.asset),['B','A']);
  assert.equal(h.other(),null);
  assert.throws(()=>h.call('retry',{step:'unknown'}),/missing_step/);
  assert.throws(()=>h.create([{...mix,needs:['mix']}]),/missing_dependency/);
});
test('explicit adoption, version pin and stale reply after takeover',async()=>{
  await using dir=await createTestRun('handoff-');
  const h=harness(dir.path);
  const key=register(h.reg,dir.path,1);
  h.reg.change(key,'enable');
  h.create([{type:'handoff',id:'edit',stage:'preview',inputs:['image'],outputs:['image']},
    {...move,useAsset:'edit',needs:['edit']}],{mode:'autonomous'});
  const ready=h.run();
  assert.equal(ready.state,'awaiting_asset');
  assert.equal(ready.nodes[0].route.selected.key,key);
  const late=h.request('adopt',{step:'edit',asset:'B'});
  h.call('takeover');
  assert.throws(()=>h.send(late),/stale_task/);
  h.call('mode',{mode:'autonomous'});
  h.reg.change(register(h.reg,dir.path,2,{version:'2.0.0'}),'enable');
  assert.equal(h.run().error,'capability_unavailable');
  h.reg.change(key,'enable');
  assert.equal(h.run().state,'awaiting_asset');
  assert.equal(h.run('adopt',{step:'edit',asset:'B'}).state,'awaiting_approval');
  assert.equal(h.writes.length,0);
  assert.equal(h.run('approve',{step:'apply'}).state,'done');
  assert.equal(h.writes[0].moves[0].image,'B');
  assert.throws(()=>h.call('retry',{step:'edit'}),/committed_step/);
});
test('manual one step, pause, fresh revision, repeat request and limit',async()=>{
  await using dir=await createTestRun('manual-');
  const h=harness(dir.path);
  h.create([move,{...move,id:'next'}],{mode:'manual',policy:{maxWrites:1}});
  assert.throws(()=>h.call('resume'),/manual_mode/);
  assert.equal(h.run('once').state,'awaiting_approval');
  const approve=h.request('approve',{step:'apply'});
  assert.throws(()=>h.send({...approve,revision:approve.revision-1}),/review_revision/);
  assert.throws(()=>h.call('note',{text:'api_key=fixture_private_placeholder'}),/sensitive_text/);
  assert.equal(h.status().notes.length,0);
  h.send(approve);h.send(approve);
  assert.equal(h.flush().state,'paused');
  h.send(approve);
  assert.equal(h.writes.length,1);
  h.doc.revision++;
  assert.throws(()=>h.call('once'),/review_revision/);
  assert.equal(h.run('once',{rebase:true}).error,'write_limit');
  assert.throws(()=>h.call('undo',{step:'apply'}),/unsafe_undo/);
});
test('pause, note, switch to manual and stop invalidate scheduled work, reboot never runs queued writes',async()=>{
  await using dir=await createTestRun('control-');
  const h=harness(dir.path);
  h.create([move],{mode:'autonomous'});
  for(const [action,args] of [['pause'],['note',{text:'hold'}],['mode',{mode:'manual'}]]){
    h.call('resume');
    h.call(action,args);
    assert.equal(h.flush().state,'paused');
  }
  h.call('mode',{mode:'autonomous'});
  h.call('resume');
  assert.equal(h.reopen().state,'paused');
  h.flush();
  h.call('resume');
  h.doc.revision++;
  assert.equal(h.flush().error,'conflict');
  h.call('resume',{rebase:true});
  h.call('stop');
  assert.equal(h.flush().nodes[0].state,'cancelled');
  assert.throws(()=>h.call('resume'),/stopped/);
  assert.equal(h.writes.length,0);
});
test('scope and context validation happens before execution, local tasks cannot authorize outbound calls',async()=>{
  await using box=await createTestRun('scope-');
  const h=harness(box.path);
  for(const override of [{layers:[]},{protectedLayers:['uv']},{protectedAreas:[[0,0,1,1]]},
    {approved:'missing'},{slot:'other'},{selection:[1,0,0,1]},{selection:[0,0,.8,.9]}]){
    assert.throws(()=>h.create([move],{context:{...context,...override}}));
  }
  for(const policy of [{budget:1},{send:['image']},{maxWrites:-1}]){
    assert.throws(()=>h.create([move],{policy}));
  }
  assert.equal(h.status(),null);
});

test('a process interrupted during a write leaves a reviewable intent and cannot replay automatically',async()=>{
  await using dir=await createTestRun('interrupted-');
  const child=spawnSync(process.execPath,['--input-type=module','-e',`
    import {createTaskCenter} from './task-center.mjs';
    const doc={id:'one',revision:5,source:{material:'main'},paint:{assets:{},layers:[{id:'uv'}]}};
    const c=createTaskCenter({folder:process.argv[1],read:()=>doc,decal:(_,r)=>{
      if(!r.dryRun)process.exit(72);
    }});
    const t=c.command('one',{action:'create',revision:5,requestId:'new',mode:'autonomous',
      context:{layers:['uv']},steps:[${JSON.stringify(move)}]});
    c.command('one',{action:'resume',task:t.id,version:t.version,requestId:'run',revision:5});
  `,dir.path],{windowsHide:true,cwd:new URL('..',import.meta.url),timeout:10000});
  assert.equal(child.status,72,child.stderr?.toString());
  const h=harness(dir.path);
  h.doc.revision=6;
  assert.equal(h.status().state,'uncertain');
  assert.throws(()=>h.call('resume',{rebase:true}),/review_required/);
  assert.throws(()=>h.call('resolve',{reviewed:false}),/review_required/);
  assert.equal(h.call('resolve',{reviewed:true}).nodes[0].state,'skipped');
  assert.equal(h.flush().state,'done');
  assert.equal(h.writes.length,0);
});

test('an older stop button still halts the correct task between local steps',async()=>{
  await using box=await createTestRun('halt-');
  const h=harness(box.path);
  h.create([{id:'check',type:'inspect'},move],{mode:'autonomous'});
  const halt=h.request('takeover');
  h.call('resume');
  h.queue.shift()();
  assert.equal(h.status().nodes[0].state,'done');
  h.send(halt);
  assert.equal(h.flush().mode,'manual');
  assert.equal(h.writes.length,0);
  h.call('stop');
  h.create([move]);
  assert.throws(()=>h.send(halt),/stale_task/);
});

