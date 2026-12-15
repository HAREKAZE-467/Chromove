// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';

export async function checkLocalTasks({api,base,data,route,doc,uv,projected,preview,original,fails,until}){
  const endpoint=route+'/tasks';
  const status=async()=>(await api(endpoint,{action:'status'})).task;
  const noOrigin=await fetch(base+endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:'{"action":"status"}'});
  assert.equal(noOrigin.status,403);
  assert.equal(await status(),null);
  const request=async(action,args={})=>{
    const t=await status();
    return {action,task:t?.id,version:t?.version,revision:(await api(route)).revision,requestId:crypto.randomUUID(),...args};
  };
  const call=async(action,args)=> (await api(endpoint,await request(action,args))).task;
  const settled=async()=>until(async()=>{
    const t=await status();
    return t.state!=='running'&&t;
  },'任务停点');
  const run=async(action,args)=>{await call(action,args);return settled();};
  const context={view:'both',layers:[uv,projected],references:[original.at(-1).image]};
  const adjust={id:'adjust',type:'transform',moves:[{id:uv,space:'uv',delta:[.125,0,0],scaleBy:.85}]};
  const other={id:'surface',type:'transform',moves:[{id:projected,space:'projector',delta:[.1,0,0]}]};
  const before=await preview('task-start');
  const t=await call('create',{mode:'collaborative',context,steps:[{id:'check',type:'inspect'},adjust]});
  assert.equal(t.state,'paused');
  assert.equal((await run('resume')).state,'awaiting_approval');
  assert.equal((await api(route)).revision,doc.revision);
  await fails('conflict','decal','transform','--layer-id',uv,'--space','uv','--dx','.1',
    '--scale-by','0.85','--if-revision',String(doc.revision),'--request-id','other');
  const health=await api('/api/health');
  for(const byName of [false,true]){
    const response=await fetch(base+'/api/cli/material',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({data,version:health.version,buildId:process.env.ARACHNE_BUILD_ID??null,project:byName?'':doc.id,
        request:{action:'set',...(byName?{name:doc.name}:{}),slot:'Paper',roughness:.2,ifRevision:doc.revision}})});
    const err=await response.json();
    assert.equal(response.status,409,JSON.stringify(err));
    assert.equal(err.code,'conflict');
    assert.ok(err.message.includes('活动任务'),err.message);
  }
  const approve=await request('approve',{step:'adjust'});
  await api(endpoint,approve);
  assert.equal((await settled()).state,'done');
  await api(endpoint,approve);
  const updated=await api(route);
  assert.equal(updated.revision,doc.revision+1);
  assert.equal(updated.paint.layers.at(-1).x,.625);
  assert.notDeepEqual(await preview('task-after'),before);
  await call('undo',{step:'adjust'});
  assert.deepEqual(await preview('task-undo'),before);
  assert.deepEqual((await api(route)).paint.layers,original);
  await call('stop');
  await call('create',{mode:'autonomous',context,steps:[{...adjust,stop:true},other]});
  assert.equal((await run('resume')).state,'awaiting_approval');
  const late=await request('approve',{step:'adjust'});
  await call('takeover');
  const edited=await api(route+'/paint/commands',{revision:(await api(route)).revision,
    operations:[{op:'update',id:uv,patch:{x:.33}},{op:'update',id:uv,patch:{locked:true}}]});
  assert.equal((await api(endpoint,late,409)).code,'stale_task');
  await call('mode',{mode:'autonomous'});
  assert.equal((await api(endpoint,await request('resume'),409)).code,'review_revision');
  assert.equal((await run('resume',{rebase:true})).error,'locked');
  await call('skip',{step:'adjust'});
  const after=await run('resume');
  assert.equal(after.state,'done');
  const live=await api(route);
  assert.deepEqual(live.paint.layers.at(-1),edited.paint.layers.at(-1));
  assert.equal(live.paint.layers.find(l=>l.id===projected).projector.center[0],.1);
  await call('create',{mode:'collaborative',context,steps:[
    {id:'source',type:'source',asset:original.at(-1).image,role:'reference'},
    {id:'split',type:'handoff',stage:'split',needs:['source']},
    {id:'library',type:'capture',useAsset:'source',needs:['source','split']}
  ]});
  await call('skip',{step:'split'});
  assert.equal((await run('resume')).state,'awaiting_approval');
  const saved=await run('approve',{step:'library'});
  assert.equal(saved.state,'done',JSON.stringify(saved.events.slice(-3)));
  assert.equal(saved.nodes.at(-1).receipt.added,1);
  const lib=await api('/api/personal-library');
  assert.ok(lib.items[saved.nodes.at(-1).receipt.ids[0]]);
  assert.deepEqual((await api(route)).paint.layers,live.paint.layers);
  console.log('PASS live workbench tasks: approvals, PNG undo, manual lock, 3D continuation, skipped handoff and library capture');
}
