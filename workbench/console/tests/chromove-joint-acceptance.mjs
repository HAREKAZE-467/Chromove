// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {exportGame} from './chromove-acceptance-export.mjs';
import {setTimeout as delay} from 'node:timers/promises';

export async function checkJoint({base,data,api,route,doc,cli,page,until,uv,projected,original,preview}){
  const assistant=page.locator('#chromove-assistant'),studio=page.locator('#chromove-design');
  const button=name=>assistant.getByRole('button',{name,exact:true});
  const ui=id=>studio.locator('#'+id);
  const shot=name=>page.screenshot({path:'test-data/acceptance-'+name+'.png'});
  const endpoint=route+'/tasks';
  const status=async()=>(await api(endpoint,{action:'status'})).task;
  const wait=state=>until(async()=>{
    const t=await status();return t?.state===state&&t;
  },state);
  const request=async(action,args={})=>{
    const t=await status();
    return {task:t?.id,version:t?.version,revision:(await api(route)).revision,action,requestId:crypto.randomUUID(),...args};
  };
  const call=async(action,args)=> (await api(endpoint,await request(action,args))).task;
  const row=id=>page.locator('#layers [data-layer-id="'+id+'"] .layer-select').first();
  async function open(id,label){
    await row(id).click({button:'right'});
    await page.getByText(label,{exact:true}).filter({visible:true}).first().click();
  }
  const proposals=async(auto)=>{
    await open(projected,'设计与拆层…');await ui('strip button').first().waitFor();
    await ui('ref').selectOption(original.at(-1).image);
    if(!await ui('arrange').evaluate(e=>e.open))await ui('arrange>summary').click();
    assert.equal(await ui('auto-row').isVisible(),auto);
    if(auto){
      await ui('theme').selectOption('2');
      const box=await ui('art').boundingBox();
      await page.mouse.move(box.x+.1*box.width,box.y+.1*box.height);
      await page.mouse.down();
      await page.mouse.move(box.x+.9*box.width,box.y+.9*box.height,{steps:4});
      await page.mouse.up();
      assert.ok(await ui('undo').isEnabled());
      await ui('auto-pick').check();
    }
    await ui('propose').click();await ui('scores').waitFor();
    assert.equal(await ui('strip button').count(),4);
    if(auto){
      assert.match(await ui('status').textContent(),/已选 B/);
      assert.equal(await ui('strip button').nth(2).getAttribute('aria-pressed'),'true');
    }else{
      await ui('layout-pick').selectOption('1');await ui('tone-pick').selectOption('0');
      await ui('compose').click();assert.equal(await ui('strip button').count(),5);
      assert.match(await ui('info').textContent(),/B 构图 · A 配色/);
    }
    await shot(auto?'autonomous':'collaborative');
  };
  page.setDefaultTimeout(10000);
  let downloads=0;const calls=[];
  page.on('download',()=>downloads++);
  page.on('request',r=>{if(/\/automation\/(dialog|images|agents)$/.test(r.url()))calls.push(r.url());});
  try{
    const wrong=await fetch(base+'/api/cli/decal',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({data,project:doc.id,version:'0.0.0-test-mismatch',request:{action:'list'}})});
    assert.equal(wrong.status,409);
    await page.locator('[data-canvas=both]').click();
    const move=['decal','transform','--layer-id',uv,'--space','uv','--if-revision',String(doc.revision),'--request-id','joint-1','--dx','.125','--scale-by','.85'];
    const receipt=await cli(...move);
    const expected=await api(route);
    assert.ok(Object.values(receipt.verification).every(Boolean));
    assert.equal((await cli(...move)).replayed,true);
    await cli('decal','undo','--request-id','joint-1','--if-revision',String(receipt.revision));
    await page.reload();await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:35000});
    await page.locator('#assistant-mode').selectOption('collaborative');
    await open(uv,'交给创作助手…');
    await assistant.locator('#prompt').fill('右移 12.5% 缩放至 85%');
    await assistant.locator('#send').click();await wait('awaiting_approval');
    await button('确认应用').click();const local=await wait('done');
    const committed=local.nodes.find(n=>n.receipt);
    assert.deepEqual(committed.receipt.changes,receipt.changes);
    assert.deepEqual((await api(route)).paint.layers,expected.paint.layers);
    await button('撤回本次调整').click();await wait('paused');
    await button('停止').click();await wait('stopped');
    await assistant.locator('[data-action=close]').click();
    assert.deepEqual((await api(route)).paint.layers,original);
    console.log('PASS same project, external CLI and floating controls produce equal receipts, replay and undo');
    const context={view:'both',layers:[uv,projected],references:[original.at(-1).image]};
    const inspect={id:'review',type:'inspect'};
    const subject={id:'subject',type:'transform',moves:[{id:uv,space:'uv',scaleBy:.9}]};
    const back={id:'back',type:'transform',moves:[{id:projected,space:'projector',delta:[.1,0,0]}]};
    await call('create',{mode:'manual',context,steps:[inspect,subject,back],policy:{pace:200,maxWrites:1}});
    await call('once');const single=await wait('paused');
    assert.deepEqual(single.nodes.map(n=>n.state),['done','pending','pending']);
    await call('mode',{mode:'collaborative'});await call('resume');await wait('awaiting_approval');
    const stale=await request('approve',{step:'subject'});
    await call('note',{text:'保留前景，仅更改背景'});
    await call('takeover');
    await until(async()=>(await page.locator('#assistant-mode').inputValue())==='manual','takeover');
    await proposals(false);
    assert.equal((await api(route)).revision,stale.revision);
    await ui('apply').click();await studio.waitFor({state:'hidden'});
    doc=await api(route);
    assert.notEqual(doc.paint.layers.find(l=>l.id===projected).image,original.find(l=>l.id===projected).image);
    const changed=await api(route+'/paint/commands',{revision:doc.revision,operations:[
      {op:'update',id:uv,patch:{x:.31}},{op:'update',id:uv,patch:{locked:true}}]});
    const kept=changed.paint.layers.find(l=>l.id===uv);
    assert.equal((await api(endpoint,stale,409)).code,'stale_task');
    await call('mode',{mode:'autonomous'});
    assert.equal((await api(endpoint,await request('resume'),409)).code,'review_revision');
    await call('resume',{rebase:true});
    assert.equal((await wait('failed')).error,'locked');
    await call('skip',{step:'subject'});
    await call('resume');const complete=await wait('done');
    assert.equal(complete.nodes[0].attempts,1);
    assert.equal(complete.writes,1);
    const after=await api(route);
    assert.equal(after.paint.layers.find(l=>l.id===projected).projector.center[0],.1);
    assert.deepEqual(after.paint.layers.find(l=>l.id===uv),kept);
    console.log('PASS one step, note, takeover, B layout plus A palette, locked subject, reject stale approval, background only');
    await page.reload();await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:35000});
    await page.locator('#assistant-mode').selectOption('autonomous');
    await proposals(true);
    assert.equal((await api(route)).revision,after.revision);
    assert.equal(downloads,0);assert.deepEqual(calls,[]);
    await ui('apply').click();await studio.waitFor({state:'hidden'});
    const chosen=await until(async()=>{const d=await api(route);return d.revision>after.revision&&d;},'apply');
    assert.notEqual(chosen.paint.layers.find(l=>l.id===projected).image,after.paint.layers.find(l=>l.id===projected).image);
    assert.deepEqual(chosen.paint.layers.find(l=>l.id===uv),kept);
    assert.equal(downloads,0);
    await exportGame(page);assert.equal(downloads,1);
    assert.equal((await api(route)).revision,chosen.revision);
    console.log('PASS constrained auto preview followed by authorized apply, DDS preview and explicit export');
    const later={...back,stop:true};
    await call('create',{mode:'autonomous',context,steps:[inspect,later,{id:'verify',type:'inspect'}],policy:{pace:200,maxWrites:1}});
    await call('resume');await wait('awaiting_approval');
    const first=await request('approve',{step:'back'}),second={...first,requestId:crypto.randomUUID()};
    const submit=q=>fetch(base+endpoint,{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify(q)});
    const responses=await Promise.all([submit(first),submit(second)]);
    assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
    const finished=await wait('done');
    assert.equal(finished.writes,1);assert.equal(finished.nodes[2].state,'done');
    assert.equal((await api(route)).revision,chosen.revision+1);
    const before=await preview('joint-done');
    await call('create',{mode:'autonomous',context,steps:[back],policy:{pace:650,maxWrites:1}});
    await call('resume');await call('stop');await delay(900);
    assert.deepEqual(await preview('joint-stopped'),before);
    assert.deepEqual((await api(route)).paint.layers.find(l=>l.id===uv),kept);
    assert.equal(downloads,1);assert.deepEqual(calls,[]);
    console.log('PASS no model calls or further export, duplicate approval races, hidden task completes and stop holds');
  }catch(e){
    console.error('joint',await ui('status').textContent(),await assistant.locator('#notice').textContent(),(await status())?.state);
    await shot('error-joint');throw e;
  }
}
