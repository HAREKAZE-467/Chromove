// SPDX-License-Identifier: GPL-3.0-only
// Run via chromove-decal-cli-integration.mjs --assistant-textures.
// Simulate only Codex transport. The project, slot seeding and undo are real.
import assert from 'node:assert/strict';
import {createAgentManager} from '../agent-connections.mjs';
import {panels} from './chromove-slot-fixture.mjs';

export async function checkAssistantTextures({page,base,api,until,data,png}){
  const imported=await fetch(base+'/api/projects/gltf-import?name=assistant-slots',{
    method:'POST',headers:{Origin:base},body:panels(true)});
  assert.equal(imported.status,201);
  const before=await imported.json(),route='/api/projects/'+before.id,paint=route+'/paint';
  const slots=Object.keys((await api(paint+'/render-objects')).textureSlots);
  assert.equal(slots.length,3);
  const panel=page.locator('#chromove-assistant');
  const ui=s=>panel.locator(s);
  let callbacks,turns=0,images=0;
  const manager=createAgentManager(data,{env:{CHROMOVE_CODEX_BIN:process.execPath,PATH:''},connect:(_,cwd,c)=>{
    callbacks=c;
    return {initialize:async()=>({login:'chatgpt'}),start:async()=>({model:'mock',toolsReady:true}),
      catalog:async()=>({models:[{model:'mock',name:'Mock',levels:[],vision:true}],imageGeneration:true}),
      turn:async()=> 't'+(++turns),close(){}};
  }});
  const path='**/api/automation/{agents,dialog,creative}';
  await page.route(path,async r=>{
    const q=r.request().postDataJSON(),service=r.request().url().split('/').at(-1);
    if(service==='agents')return r.fulfill({json:{agents:await manager.handle(q)}});
    if(service==='dialog')return r.fulfill({json:manager.dialog(q)});
    if(q.action==='send')images++;
    const json=q.action==='catalog'?{services:[]}:q.action==='preview'?{...q,base:'mock',ticket:'mock'}:
      q.action==='send'?{data:png,width:256,height:256}:{};
    await r.fulfill({json});
  });
  try{
    await page.goto(base+'/paint.html?project='+before.id);
    await page.locator('.editor-viewport[data-state=ready]').first().waitFor();
    await page.locator('#assistant-open').click();
    await ui('#connection').click();
    await panel.getByRole('button',{name:'连接 Codex',exact:true}).click();
    await panel.getByRole('button',{name:'断开 Codex',exact:true}).waitFor();
    await ui('#home').click();
    await ui('#mode').selectOption('autonomous');
    await ui('#options summary').click();
    await ui('#confirm').uncheck();
    await ui('#question').fill('给整个模型做一套复古星空包装设计');
    await ui('#preview-text').click();
    await ui('#accept-usage').check();
    await ui('#submit-text').click();
    await ui('#interrupt-text').waitFor();
    const tool=(tool,args)=>callbacks.onTool({turnId:'t1',callId:tool,tool,arguments:args});
    const context=await tool('chromove_context',{});
    assert.deepEqual(JSON.parse(context.contentItems[0].text),{target:'model',reference:false,workbench:true});
    assert.ok((await tool('chromove_image',{operation:'generate',prompt:'mock texture'})).success);
    callbacks.onEvent('turn/completed',{turn:{id:'t1',status:'completed'}});
    await ui('#image-accept').waitFor();
    assert.match(await ui('#image-manifest').innerText(),/自动新增图层到整个模型 · 3 张贴图/);
    assert.equal(images,0);
    await ui('#image-accept').check();await ui('#image-send').click();
    await until(async()=>(await ui('.agent-result').innerText()).includes('已应用到'),'apply texture');
    const after=await api(route);
    assert.equal(after.revision,before.revision+1);
    assert.equal(images,1);assert.equal(turns,1);
    const added=[after.paint,...Object.values(after.paint.textureSets)].map(s=>s.layers.at(-1));
    assert.equal(new Set(added.map(l=>l.id)).size,3);
    assert.equal(new Set(added.map(l=>l.image)).size,1);
    assert.ok(added.every(l=>l.space==='uv'&&l.scale===1&&l.image));
    const upload=(revision,scope,slots)=>fetch(base+paint+'/assets',{method:'POST',
      headers:{Origin:base,'Content-Type':'application/json'},
      body:JSON.stringify({revision,name:'slot.png',data:png,uvTarget:{scope,slots}})});
    for(const [scope,list] of [['model',slots.slice(1)],['uv',['unknown']],['model',[slots[0],slots[0]]]]){
      const response=await upload(after.revision,scope,list);
      assert.ok(!response.ok);
    }
    assert.equal((await api(route)).revision,after.revision);
    const undone=await api(paint+'/undo',{revision:after.revision});
    assert.deepEqual(undone.paint.layers,before.paint.layers);
    assert.deepEqual(undone.paint.textureSets,before.paint.textureSets);
    assert.equal((await upload(after.revision,'model',slots)).status,409);
    const other=slots.find(s=>s!==before.source.material);
    const one=await upload(undone.revision,'uv',[other]);
    assert.equal(one.status,201);
    const {document}=await one.json();
    assert.deepEqual(document.paint.layers,before.paint.layers);
    assert.equal(document.paint.textureSets[other].layers.at(-1).image,added[0].image);
    console.log('PASS reviewed agent texture, three slots, single undo, stale and invalid targets, secondary-only edit');
  }finally{
    await page.unroute(path);manager.dispose();
  }
}
