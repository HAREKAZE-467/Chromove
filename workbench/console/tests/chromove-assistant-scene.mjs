// SPDX-License-Identifier: GPL-3.0-only
// Deterministic tool responses. Real model generator, project history and viewport.
import assert from 'node:assert/strict';
import {createAgentManager} from '../agent-connections.mjs';

function figure(){
  const parts=[];
  function ball(name,position,size,color,angle=0,shape='sphere'){
    parts.push({name,position,size,color,shape,rotation:[0,angle,0]});
  }
  const blue='#275ce2',hair='#60adff',cream='#fff7e7',ink='#152251',skin='#ffe0cc';
  ball('帽衫',[0,0,-.34],[.89,.77,.83],blue);
  ball('鲸腹',[0,-.265,-.4],[.68,.32,.54],cream);
  ball('后发',[0,.02,.41],[1.27,.97,1.09],hair);
  ball('脸',[0,-.18,.33],[1.07,.8,.89],skin);
  for(const s of [-1,1]){
    ball('眼睛',[s*.207,-.545,.34],[.122,.095,.18],ink);
    ball('星光',[s*.207-.016,-.59,.37],[.044,.02,.044],cream);
    ball('腮红',[s*.31,-.49,.235],[.117,.04,.056],'#fe96a3');
    ball('鬓发',[s*.49,-.28,.44],[.24,.4,.63],hair,-s*12);
    ball('刘海',[s*.175,-.43,.7],[.48,.32,.34],hair,s*18);
    ball('袖子',[s*.45,0,-.21],[.23,.35,.5],blue,s*36);
    ball('靴子',[s*.19,-.033,-.82],[.25,.35,.31],ink);
    ball('尾鳍',[.78+s*.105,.2,.03],[.31,.13,.15],blue,-s*36);
  }
  ball('微笑',[0,-.568,.19],[.11,.06,.09],'#d34764');
  ball('呆毛',[.08,0,1.01],[.12,.12,.32],hair,42);
  ball('鲸尾',[.61,.18,-.235],[.21,.23,.6],blue,39);
  ball('底座',[0,0,-1],[1.35,1.35,.1],cream,0,'cylinder');
  return {replaceStarter:true,parts};
}
export async function checkScene({page,base,api,until,data}){
  const host=page.locator('#chromove-assistant'),ui=s=>host.locator(s);
  let callbacks;
  const manager=createAgentManager(data,{env:{CHROMOVE_CODEX_BIN:process.execPath,PATH:''},connect:(_,cwd,c)=>{
    callbacks=c;
    return {initialize:async()=>({login:'chatgpt'}),start:async()=>({model:'mock',toolsReady:true}),
      catalog:async()=>({models:[{model:'mock',name:'Mock',levels:[],vision:true}],imageGeneration:false}),
      turn:async()=> 't1',close(){}};
  }});
  const path='**/api/automation/{agents,dialog}';
  await page.route(path,async r=>{
    const q=r.request().postDataJSON();
    try{
      const json=r.request().url().endsWith('/agents')?{agents:await manager.handle(q)}:manager.dialog(q);
      await r.fulfill({json});
    }catch(e){console.log('control error',q.action,e.message);await r.fulfill({status:422,json:{code:e.taskCode}});}
  });
  try{
    const mode=page.locator('[data-interface-switch]:visible').first();
    if((await mode.innerText()).includes('简易'))await mode.click();
    await page.locator('[data-area-mode=modeling]:visible').first().waitFor();
    await page.locator('#open-welcome').click();
    await page.locator('#welcome-templates button:visible').first().waitFor();
    const template=page.locator('#welcome-templates button').filter({hasText:'常规'}).first();

    const prior=page.url();
    await template.click();await page.waitForURL(u=>u.href!==prior&&u.searchParams.has('project'));
    const route='/api/projects/'+new URL(page.url()).searchParams.get('project');
    const ready=page.locator('.editor-viewport[data-state=ready]').first();
    await ready.waitFor();const initial=await api(route);
    await page.locator('#assistant-open').click();await ui('#connection').click();
    await host.getByRole('button',{name:'连接 Codex',exact:true}).click();
    await host.getByRole('button',{name:'断开 Codex',exact:true}).waitFor();
    await ui('#home').click();await ui('#mode').selectOption('autonomous');
    await ui('#options summary').click();await ui('#confirm').uncheck();
    await ui('#writes').fill('4');await ui('#options summary').click();
    await ui('#question').fill('从头建模，做一个蓝发鲸鱼帽衫的Q版手办并上色');
    await ui('#question').press('Enter');await ui('#accept-usage').check();await ui('#submit-text').click();
    await ui('#interrupt-text').waitFor();
    const ask=async(tool,args={},callId=tool)=>{
      const result=await Promise.race([callbacks.onTool({turnId:'t1',callId,tool,arguments:args}),
        new Promise((_,reject)=>setTimeout(()=>reject(Error('timeout '+tool)),30000).unref())]);
      console.log(tool,result.success,result.contentItems[0].text.slice(0,250));return result;
    };
    const ok=async(...a)=>{const result=await ask(...a);assert.ok(result.success);return JSON.parse(result.contentItems[0].text);};
    const scene=await ok('chromove_scene');
    assert.ok(scene.starter&&scene.editable);assert.equal(scene.writesLeft,4);
    const spec=figure();
    const built=await ok('chromove_build',spec);
    assert.equal(built.objectCount,spec.parts.length);assert.equal(built.revision,1);assert.equal(built.writesLeft,3);
    assert.deepEqual(await ok('chromove_build',spec),built);
    const model=await api(route);assert.equal(model.paint.base.color,spec.parts[0].color);
    assert.notEqual(model.source.reviewSource,initial.source.reviewSource);
    await ready.waitFor();
    await ok('chromove_transform',{node:23,offset:[0,0,-.01],rotation:[0,0,5],pivot:[0,0,-1],scale:[1.03,1.03,1]});
    assert.equal((await api(route)).modeling.steps.at(-1).targets[0].id,23);
    const second=built.objects.find(([node])=>node===1)[1][0];
    assert.ok(second>0);
    await ok('chromove_paint',{fills:[{slot:0,color:'#3075f3',metallic:0,roughness:.35},
      {slot:second,color:'#fff7ef',metallic:0,roughness:.5}]});
    const painted=await api(route);assert.equal(painted.paint.layers.at(-1).values.color,'#3075f3');
    assert.ok(Object.values(painted.paint.textureSets).some(s=>s.layers.at(-1)?.values.color==='#fff7ef'));
    await ui('#options summary').click();await ui('#confirm').check();await ui('#options summary').click();
    const change=ok('chromove_layer',{slot:0,layer:0,visible:true,opacity:.6});
    await host.getByText('确认执行',{exact:true}).click();await change;
    assert.equal((await api(route)).paint.layers[0].opacity,.6);
    assert.equal((await ask('chromove_layer',{slot:0,layer:0,visible:false,opacity:.2},'blocked')).success,false);
    callbacks.onEvent('turn/completed',{turn:{id:'t1',status:'completed'}});
    await ui('#interrupt-text').waitFor({state:'hidden'});await ready.waitFor();
    await page.waitForTimeout(1200);
    await page.screenshot({path:'test-data/assistant-scene.png'});
    const restored=await api(route+'/paint/undo',{revision:4,steps:4});
    assert.deepEqual(restored.source,initial.source);assert.deepEqual(restored.paint,initial.paint);
    console.log('PASS real multi-part assembly, no duplicate, transform, multi-slot paint, approval, limit and undo');
  }catch(e){
    console.log('UI',await ui('#answers').innerText({timeout:1200}).catch(()=>''),await ui('#dialog-status').textContent({timeout:1200}).catch(()=>''));
    await page.screenshot({path:'test-data/assistant-scene-error.png'});throw e;
  }finally{await page.unroute(path);manager.dispose();}
}
