// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {createAgentManager} from '../agent-connections.mjs';

// Both HTTP routes are intercepted. All workbench writes use the real task API.
export async function checkDialogUI({page,ui,button,click,until,api,route,data,uv,projected,shot,state,wait}){
  let emit;
  const sent=[],stopped=[];
  const simulate=(_,cwd,{onEvent,provider})=>{
    emit=onEvent;
    return {
      async initialize(){return {login:provider==='codex'?'chatgpt':'unknown'};},
      async start(){return {model:'模拟回复'};},
      async catalog(){return {models:[{model:'demo',name:'模拟回复',levels:['low','high'],effort:'low',vision:true},
        {model:'demo2',name:'备选模型',levels:['medium'],effort:'medium',vision:true}],imageGeneration:true};},
      async turn(text,selection){if(provider==='codex')assert.deepEqual(selection,{model:'demo2',effort:'medium'});sent.push(text);return 't'+sent.length;},
      async interrupt(id){stopped.push(id);emit('turn/completed',{turn:{id,status:'interrupted'}});},
      close(){}
    };
  };
  const manager=createAgentManager(data,{env:{CHROMOVE_CODEX_BIN:process.execPath,
    CHROMOVE_DSH_BIN:process.execPath,CHROMOVE_ANTIGRAVITY_BIN:process.execPath,PATH:''},connect:simulate,acp:simulate});
  const paths='**/api/automation/{agents,dialog}';
  await page.route(paths,async r=>{
    const q=r.request().postDataJSON();
    try{
      const json=r.request().url().endsWith('/agents')?{agents:await manager.handle(q)}:manager.dialog(q);
      await r.fulfill({json});
    }catch(e){await r.fulfill({status:422,json:{code:e.taskCode}});}
  });
  const tab=name=>click('[data-tab="'+name+'"]');
  const preview=async text=>{
    await ui('#question').fill(text);
    await click('#preview-text');
    await ui('#submit-text').waitFor();
    assert.equal(await ui('#outbound').textContent(),text);
    assert.ok(await ui('#submit-text').isDisabled());
  };
  const approve=async()=>{
    await ui('#accept-usage').check();
    await click('#submit-text');
    await ui('#interrupt-text').waitFor();
  };
  try{
    await tab('chat');
    await ui('#target').selectOption(uv);
    await tab('codex');
    await click('#dialog-connect');
    await button('连接 Codex').click();
    await button('断开 Codex').waitFor();
    await tab('codex');
    await click('#model-search');
    await ui('#model-query').fill('demo2');
    assert.equal(await ui('#model-query').inputValue(),'demo2');
    await ui('#model-query').press('Enter');
    assert.equal(await ui('#model-picker').inputValue(),'demo2');
    assert.equal(await ui('#effort-picker').inputValue(),'medium');
    await shot('connection-models');
    const generated=[];
    const service='**/api/automation/creative';
    await page.route(service,async r=>{
      const q=r.request().postDataJSON();
      if(q.action==='preview')generated.push(q);
      const json=q.action==='catalog'?{services:[]}:q.action==='preview'?{...q,reference:q.data?{bytes:Buffer.from(q.data,'base64').length}:null,base:'OpenAI · Codex',ticket:'test-only'}:
        q.action==='send'?{data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',width:1,height:1}:{};
      await r.fulfill({json});
    });
    try{
      await ui('#question').fill('生成一张图片');
      await ui('#question').press('Enter');
      await ui('#image-prepare').waitFor();
      assert.equal(await ui('#image-kind').inputValue(),'generate');
      await click('#image-prepare');
      await ui('#image-accept').waitFor();
      assert.equal(generated.length,1);assert.equal(generated[0].provider,'codex');
      assert.equal(generated[0].model,'demo2');assert.equal(generated[0].effort,'medium');
      await ui('#image-accept').check();await click('#image-send');
      await ui('#image-import').waitFor();
      await tab('codex');await ui('.visual-activity canvas').waitFor();
      await tab('images');await click('#image-reset');await tab('codex');
      const revision=(await api(route)).revision;
      await ui('#question').fill('修改这张图片');await ui('#question').press('Enter');
      await ui('#image-prepare').waitFor();
      assert.equal(await ui('#image-kind').inputValue(),'edit');
      await click('#image-prepare');
      await ui('#image-accept').waitFor().catch(async e=>{console.error(await ui('#image-status').textContent());throw e;});
      assert.ok((await ui('#image-manifest').textContent()).includes('预览到'));
      await ui('#image-accept').check();await click('#image-send');
      await page.locator('.decal-candidate.candidate-bar').waitFor({timeout:15000});
      await page.locator('.decal-candidate header button').click();
      assert.equal((await api(route)).revision,revision);
      await tab('codex');
      console.log('PASS assistant edit to selected decal preview, discard keeps revision');
      console.log('PASS unified question, model search, effort, image review and isolated visual reply');
    }finally{await page.unroute(service);}
    await preview('取消这次预览');
    await click('#reject-text');
    await ui('#question').waitFor();
    assert.equal(sent.length,0);
    for(const [target,message,cmd] of [[uv,'让二维贴花右移 12.5%，并缩小至 85%','右移 12.5% 缩放至 85%'],
      [projected,'再让投射贴花沿 X 轴左移 0.1','左移 0.1']]){
      const before=await api(route);
      await tab('chat');
      await ui('#target').selectOption(target);
      await ui('#mode').selectOption('autonomous');
      if(!await ui('#confirm').isVisible())await click('#options summary');
      await ui('#confirm').uncheck();
      await tab('codex');
      await preview(message);
      if(target===uv)await shot('consent');
      await approve();
      assert.equal(sent.at(-1),message);
      const turnId='t'+sent.length;
      emit('item/agentMessage/delta',{turnId,itemId:'a',delta:'请核对目标'});
      await until(async()=>(await ui('#answers .answer').last().innerText()).includes('请核对目标'),'流式文字');
      assert.equal(await ui('#answers button:visible').count(),0);
      emit('item/completed',{turnId,item:{type:'agentMessage',id:'a',text:'请核对目标。\n建议指令：'+cmd}});
      emit('thread/tokenUsage/updated',{turnId,tokenUsage:{last:{inputTokens:28,outputTokens:14}}});
      emit('turn/completed',{turn:{id:turnId,status:'completed'}});
      await button('转到本地指令').click();
      assert.equal(await ui('#prompt').inputValue(),cmd);
      assert.ok(await ui('#confirm').isChecked());
      assert.ok(await ui('#confirm').isDisabled());
      if(target===uv){
        await ui('#target').selectOption(projected);
        await click('#send');
        await until(async()=>(await ui('#notice').innerText()).includes('目标或工程已改变'),'禁止错层采用');
        await ui('#target').selectOption(uv);
      }
      assert.equal((await api(route)).revision,before.revision);
      await click('#send');
      await until(async()=>{
        const task=await state();
        if(task.revision>before.revision)throw Error('Unexpected write before approval');
        return task.state==='awaiting_approval';
      },'停下核对建议');
      assert.equal((await api(route)).revision,before.revision);
      await button('确认应用').click();
      await wait('done');
      const changed=await api(route);
      const layer=d=>d.paint.layers.find(l=>l.id===target);
      if(target===uv){
        assert.equal(layer(changed).x,layer(before).x+.125);
        assert.ok(Math.abs(layer(changed).scale-layer(before).scale*.85)<1e-6);
      }else assert.equal(layer(changed).projector.center[0],0);
      await button('撤回本次调整').click();
      await wait('paused');
      assert.deepEqual((await api(route)).paint.layers,before.paint.layers);
      await button('停止').click();await wait('stopped');
    }
    await tab('codex');
    assert.equal(await ui('#answers .answer').count(),2);
    await click('#brief-panel>summary');
    await ui('summary').filter({hasText:'接手工程与编辑图层'}).click();
    await click('#brief-ask');
    const ask=await ui('#question').inputValue(),token=/图层 ([a-f0-9]{8}) 材质/.exec(ask)?.[1];
    assert.ok(token);
    await preview(ask+'改成橙色');await approve();
    const revisionBefore=(await api(route)).revision;
    emit('item/completed',{turnId:'t3',item:{type:'agentMessage',id:'c',text:'建议指令：图层 '+token+' 材质 #884422 0.4 0.6'}});
    emit('turn/completed',{turn:{id:'t3',status:'completed'}});
    await button('转到本地指令').click();
    assert.equal(await ui('#brief-color').inputValue(),'#884422');
    assert.equal((await api(route)).revision,revisionBefore);
    await click('#brief-panel>summary');
    console.log('PASS AI material suggestion bound to selected layer without automatic writes');
    await preview('停止示例');await approve();
    await click('#interrupt-text');
    await until(async()=>(await ui('#answers').innerText()).includes('已停止'),'停止生成');
    assert.deepEqual(stopped,['t4']);
    assert.equal(sent.length,4);
    assert.equal((await state()).state,'stopped');
    await click('[data-action=prefs]');
    await button('断开 Codex').click();
    await button('连接 Codex').waitFor();
    assert.equal(await ui('#answers .answer').count(),0);
    for(const [id,name] of [['antigravity','Antigravity'],['dsh','DSH']]){
      await ui('#agent-picker').selectOption(id);
      await button('检查协议').click();
      await until(async()=>(await ui('#agent-list .current').innerText()).includes('握手成功'),'ACP 握手');
      await button('连接 '+name).click();
      await button('断开 '+name).waitFor();
      assert.ok(await ui('#agent-picker').isDisabled());
      await tab('codex');
      assert.equal(await ui('#question').inputValue(),'');
      await preview('仅用于 '+name+' 的离线测试');
      assert.match(await ui('#recipient').textContent(),new RegExp(name));
      assert.ok(!(await ui('#review-text').textContent()).includes('ChatGPT'));
      if(id==='dsh')await shot('acp');
      await approve();
      const turnId='t'+sent.length;
      emit('item/agentMessage/delta',{turnId,itemId:'a',delta:'模拟 '+name+' 回复'});
      emit('turn/completed',{turn:{id:turnId,status:'completed'}});
      await until(async()=>(await ui('#answers').innerText()).includes('已回复'),'ACP 回复');
      assert.equal(await ui('#answers .answer').count(),1);
      assert.equal(await ui('#answers .answer').textContent(),'模拟 '+name+' 回复');
      await preview('在断开时作废');
      await click('[data-action=prefs]');
      await button('断开 '+name).click();
      await button('连接 '+name).waitFor();
      assert.equal(await ui('#outbound').textContent(),'');
      assert.equal(await ui('#answers .answer').count(),0);
    }
    assert.equal(sent.length,6);
    console.log('PASS simulated ACP service selector, recipient display, per-session consent and disconnect');
    console.log('PASS simulated Codex preview, reject, streaming, two proposals, real approval and undo in both spaces, stop and clear');
  }finally{
    await page.unroute(paths);
    manager.dispose();
  }
}
