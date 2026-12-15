// SPDX-License-Identifier: GPL-3.0-only
import {showProfessionalTools} from './chromove-interface-fixture.mjs';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import fs from 'node:fs/promises';
import path from 'node:path';

export async function checkAssistant({page,doc,route,api,until,uv,projected,data,original}){
  page.setDefaultTimeout(8000);
  const host='#chromove-assistant',root=page.locator(host);
  const ui=s=>root.locator(s);
  const click=s=>ui(s).click();
  const button=name=>root.getByRole('button',{name,exact:true});
  const state=async()=>(await api(route+'/tasks',{action:'status'})).task;
  const wait=async value=>until(async()=>(await state())?.state===value,value);
  const shot=async label=>{
    await delay(350);
    await page.screenshot({path:'test-data/assistant-'+label+'.png'});
    const box=await root.boundingBox();
    const {width,height}=page.viewportSize();
    assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=width&&box.y+box.height<=height,JSON.stringify(box));
    const overflow=await root.evaluate(node=>[...node.shadowRoot.querySelectorAll('nav,.head,.strip,.column,footer,form')]
      .filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+2).map(el=>el.className||el.tagName));
    assert.deepEqual(overflow,[]);
    if(process.env.CHROMOVE_STYLE_CHECK){
      await page.addScriptTag({path:process.env.CHROMOVE_STYLE_CHECK});
      const result=await page.evaluate(()=>window.inspectStyleRoles([{id:'open',selector:'#assistant-open',property:'color',expected:'rgb(232, 164, 119)',source:'studio'}]));
      console.log('toolbar style',JSON.stringify(result).slice(0,220));
    }
  };
  try{
    const model=page.locator('.editor-viewport[data-state=ready]').first();
    const size=await model.boundingBox();
    await page.locator('#assistant-mode').selectOption('collaborative');
    await page.locator('#layers [data-layer-id="'+uv+'"] .layer-select').click({button:'right'});
    await page.getByText('交给创作助手…',{exact:true}).last().click();
    await root.waitFor();
    assert.equal(await ui('#target').inputValue(),uv);
    assert.equal(await ui('#mode').inputValue(),'collaborative');
    assert.equal((await model.boundingBox()).width,size.width);
    await shot('chat');
    await ui('#watch').selectOption('follow');
    await page.locator('[data-canvas=both]').click();
    await page.getByLabel('UV 画布',{exact:true}).waitFor();
    await ui('#prompt').fill('右移 12.5% 缩放至 85%');
    await ui('#prompt').press('Enter');
    await wait('awaiting_approval');
    assert.equal((await api(route)).revision,doc.revision);
    await button('确认应用').waitFor();
    const uvBox=page.locator('.editor-area[data-editor=uv] .assistant-frame polygon');
    await uvBox.waitFor({timeout:3000});
    assert.match(await ui('#tasks').innerText(),/右移 12\.5% · 缩放至当前的 85%/);
    await shot('review');
    const awaiting=await state();
    for(const workspace of ['drawing','modeling','material']){
      if(workspace==='modeling')await showProfessionalTools(page);
      const switcher=page.locator('[data-area-mode="'+workspace+'"]');
      await switcher.click();
      await until(async()=>await switcher.getAttribute('aria-pressed')==='true','工作区 '+workspace);
      await button('确认应用').waitFor();
      const task=await state();
      assert.equal(task.id,awaiting.id);
      assert.equal(task.state,'awaiting_approval');
      assert.equal((await api(route)).revision,doc.revision);
    }
    console.log('PASS pending approval survives drawing, modeling and material workspaces');
    await click('[data-action=close]');
    await page.locator('#assistant-open').click();
    await button('确认应用').click();
    await wait('done');
    assert.equal((await api(route)).paint.layers.at(-1).x,.625);
    if(!await ui('[data-tab=history]').isVisible())await click('#tools');
    await click('[data-tab=history]');
    await until(async()=>(await ui('#history').innerText()).includes('0.625'),'实际变换参数');
    await button('撤回本次调整').click();
    await wait('paused');
    assert.deepEqual((await api(route)).paint.layers,original);
    await button('接管').click();
    await until(async()=>(await state()).mode==='manual','接管');
    await button('停止').click();await wait('stopped');
    await click('[data-tab=chat]');
    await ui('#target').selectOption(projected);
    await ui('#mode').selectOption('autonomous');
    await ui('#options summary').click();
    await ui('#confirm').uncheck();
    await ui('#prompt').fill('右移 0.1');
    await click('#send');
    await button('暂停').click();
    await wait('paused');
    await button('继续').click();
    await page.locator('.editor-viewport .assistant-frame polygon').first().waitFor({timeout:6500});
    await wait('done');
    const result=(await api(route)).paint.layers.find(l=>l.id===projected);
    assert.equal(result.projector.center[0],.1);
    await click('[data-action=expand]');
    await ui('#candidate').selectOption(original.at(-1).image);
    await until(()=>ui('#compare img').evaluateAll(nodes=>nodes.length===2&&nodes.every(n=>n.naturalWidth>0)),'图片对照');
    await shot('wide');
    await click('[data-action=expand]');
    await click('[data-action=prefs]');
    await ui('#watch').selectOption('off');
    if(!await ui('#agents').evaluate(el=>el.open))await click('#agents > summary');
    await ui('#agent-list .item').first().waitFor();
    assert.equal(await ui('#agent-list .item').count(),1);
    assert.equal(await ui('#agent-picker option').count(),3);
    for(const id of ['antigravity','dsh']){
      assert.equal(await ui('#agent-picker option[value="'+id+'"]').evaluate(el=>el.disabled),true,id+' should be unavailable');
    }
    const beforeAgent=await state();
    const address=new URL('/api/automation/agents',page.url());
    const origin=address.origin;
    for(const [status,headers,extra] of [[403,{},{}],[422,{'Origin':origin},{file:'bad.exe'}]]){
      const r=await fetch(address,{method:'POST',headers:{...headers,'Content-Type':'application/json','X-Chromove-Workspace':'agents'},
        body:JSON.stringify({owner:crypto.randomUUID(),action:'connect',...extra})});
      assert.equal(r.status,status);
    }
    const checkDenied=async(endpoint,workspace,q)=>{
      const r=await fetch(origin+'/api/automation/'+endpoint,{method:'POST',
        headers:{Origin:origin,'Content-Type':'application/json','X-Chromove-Workspace':workspace},
        body:JSON.stringify(q)});
      assert.equal(r.status,403);
      assert.equal((await r.json()).code,'capability_unavailable');
    };
    const owner=crypto.randomUUID();
    for(const provider of ['antigravity','dsh']){
      await checkDenied('agents','agents',{owner,provider,action:'connect'});
    }
    for(const provider of ['local','openai','compat']){
      await checkDenied('images','images',{owner,provider,action:'probe'});
    }
    await checkDenied('credentials','settings',{provider:'openai',action:'save'});
    assert.deepEqual(await state(),beforeAgent);
    console.log('PASS unverified connections unavailable in default profile, no external requests');
    if(process.env.CHROMOVE_TEST_CODEX==='1'){
      await button('检查登录').click();
      await until(async()=>(await ui('#agent-list').innerText()).includes('ChatGPT 已登录'),'Codex 账号类型');
      for(let index=0;index<2;index++){
        await button('连接 Codex').click();
        await button('断开 Codex').waitFor({timeout:32000});
        await ui('#agent-list').scrollIntoViewIfNeeded();
        assert.match(await ui('#agent-list').innerText(),/已连接/);
        if(!index){
          const poll=page.waitForResponse(r=>r.url()===address.href&&r.request().method()==='POST',{timeout:12000});
          await shot('agent');
          const response=await poll;
          assert.equal(response.request().postDataJSON().action,'status');
          assert.equal(response.status(),200);
          await button('断开 Codex').waitFor();
        }
        await button('断开 Codex').click();
        await button('连接 Codex').waitFor();
      }
      assert.deepEqual(await state(),beforeAgent);
      assert.equal((await api(route)).revision,beforeAgent.revision);
      console.log('PASS Codex login type, empty thread, disconnect and reconnect with unchanged project and task');
    }
    await click('#agents > summary');
    await click('#catalog > summary');
    const folder=path.join(data,'example');
    await fs.mkdir(folder);
    await fs.writeFile(path.join(folder,'skill.json'),JSON.stringify({schema:1,id:'sample',version:'1.0.0',
      stages:['preview'],inputs:['image'],outputs:['image'],permissions:['project.read'],requires:['mock.tool']}));
    await click('#catalog details summary');
    for(const [id,value] of Object.entries({root:folder,source:'demo',license:'fixture'}))await ui('#'+id).fill(value);
    await click('[data-action=register]');
    await button('启用').click();
    await until(async()=>(await ui('#skills').innerText()).includes('mock.tool'),'依赖');
    await ui('#filter').fill('other');
    assert.match(await ui('#skills').innerText(),/无匹配/);
    await ui('#filter').fill('');
    await button('移除登记').click();
    await until(async()=>(await ui('#skills').innerText()).includes('未登记'),'解除挂载');
    await fs.access(path.join(folder,'skill.json'));
    await click('[data-tab=chat]');
    await page.setViewportSize({width:1024,height:680});
    await shot('narrow');
    const handle=await ui('#resize-panel').boundingBox(),oldHeight=(await root.boundingBox()).height;
    await page.mouse.move(handle.x+10,handle.y+10);await page.mouse.down();
    await page.mouse.move(handle.x-20,handle.y-55,{steps:6});await page.mouse.up();
    assert.ok((await root.boundingBox()).height<oldHeight-20);
    const heading=ui('.head strong'),start=await heading.boundingBox();
    await page.mouse.move(start.x+3,start.y+5);await page.mouse.down();
    await page.mouse.move(6,650,{steps:4});await page.mouse.up();
    assert.ok((await root.boundingBox()).x<20);
    await click('[data-action=mini]');
    assert.ok((await root.boundingBox()).height<220);
    await shot('mini');
    await click('[data-action=mini]');
    const ready=page.waitForEvent('popup');
    await click('[data-action=detach]');
    const pop=await ready;
    await pop.locator(host).waitFor({timeout:8000});
    await pop.locator(host+' [data-tab=history]').click();
    assert.ok((await pop.locator(host+' #history').innerText()).includes('步骤完成'));
    await pop.locator(host+' [data-action=detach]').click();
    await root.waitFor();
    await click('[data-action=close]');
    await page.setViewportSize({width:1366,height:768});
    await page.locator('[data-canvas=uv]').click();
    await showProfessionalTools(page);
    await page.locator('#studio-tools [data-tool=select]').click();
    const map=await page.getByLabel('UV 画布',{exact:true}).boundingBox();
    const at=(x,y)=>page.mouse.move(map.x+map.width*x,map.y+map.height*y,{steps:5});
    await at(.25,.25);await page.mouse.down();await at(.55,.55);await page.mouse.up();
    await page.getByRole('button',{name:'选区指令',exact:true}).first().click();
    assert.equal(await ui('#prompt').inputValue(),'检查选区');
    await click('#send');
    await until(async()=>!!(await state()).nodes[0].output?.selection,'选区范围');
    const rect=(await state()).nodes[0].output.selection;
    assert.ok(Math.abs(rect[2]-rect[0]-.30)<.01);
    await until(async()=>(await ui('#tasks').innerText()).includes('检查选区'),'选区任务标题');
    await wait('done');
    await button('新指令').click();
    assert.ok(await ui('#prompt').evaluate(el=>el.getRootNode().activeElement===el));
    await click('[data-action=close]');
    await page.locator('[data-canvas=viewport]').click();
    await model.waitFor();
    await page.locator('body').click({position:{x:450,y:340}});
    await page.keyboard.press('Alt+Enter');
    await root.waitFor();
    assert.equal(await root.getAttribute('data-size'),'mini');
    await click('[data-action=close]');
    await page.locator('.editor-viewport[data-state=ready] canvas').first().focus();
    await page.keyboard.press('F6');
    const tile=page.locator('#assets [data-asset-id="'+original.at(-1).image+'"]');
    await tile.click({button:'right'});
    await page.getByText('交给创作助手…',{exact:true}).last().click();
    assert.equal(await ui('#asset').inputValue(),original.at(-1).image);
    await ui('#mode').selectOption('manual');
    await click('[data-action=prefs]');
    if(!await ui('#interaction').evaluate(n=>n.open))await click('#interaction > summary');
    await ui('#hide').check();
    await click('[data-action=close]');
    assert.ok(!await page.locator('#assistant-tools').isVisible());
    await page.locator('#window-menu>summary').click();await page.locator('#assistant-menu').click();
    assert.equal(await ui('#watch').inputValue(),'off');
    const {checkDialogUI}=await import('./chromove-dialog-workbench.mjs');
    await checkDialogUI({page,ui,button,click,until,api,route,data,uv,projected,shot,state,wait});
    console.log('PASS assistant command, pause, follow, approval, undo, takeover, menus, narrow, drag, popup, catalog and hide');
  }catch(e){
    await page.screenshot({path:'test-data/assistant-failure.png'});
    console.error(await root.innerText().catch(()=>''),await ui('#notice').textContent({timeout:800}).catch(()=>''),JSON.stringify((await state())?.events.slice(-4)));
    throw e;
  }
}
