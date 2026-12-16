// SPDX-License-Identifier: GPL-3.0-only
// Deterministic tool responses. Real model generator, project history and viewport.
import {writeFile} from 'node:fs/promises';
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
  let turnId='t1';
  const delivery=process.argv.includes('--assistant-delivery');
  const loft=process.argv.includes('--assistant-loft');
  const extended=loft||delivery||process.argv.includes('--assistant-extended');
  const host=page.locator('#chromove-assistant'),ui=s=>host.locator(s);
  let callbacks,visualCode;
  const manager=createAgentManager(data,{env:{CHROMOVE_CODEX_BIN:process.execPath,PATH:''},connect:(_,cwd,c)=>{
    callbacks=c;
    return {initialize:async()=>({login:'chatgpt'}),start:async()=>({model:'mock',toolsReady:true}),
      catalog:async()=>({models:[{model:'mock',name:'Mock',levels:[],vision:true}],imageGeneration:false}),
      turn:async()=>turnId,close(){}};
  }});
  const path='**/api/automation/{agents,dialog}';
  await page.route(path,async r=>{
    const q=r.request().postDataJSON();
    try{
      const json=r.request().url().endsWith('/agents')?{agents:await manager.handle(q)}:manager.dialog(q);
      if(json.work?.visualCode)visualCode=json.work.visualCode;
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
    await ui('#writes').fill(extended?'28':'4');await ui('#options summary').click();
    await ui('#question').fill(extended?'编辑网格和 UV，绘制笔触与蒙版，制作图案和海报并导出':'从头建模，做一个蓝发鲸鱼帽衫的Q版手办并上色');
    await ui('#question').press('Enter');await ui('#accept-usage').check();await ui('#submit-text').click();
    await ui('#interrupt-text').waitFor();
    const ask=async(tool,args={},callId=tool)=>{
      const result=await Promise.race([callbacks.onTool({turnId,callId,tool,arguments:args}),
        new Promise((_,reject)=>setTimeout(()=>reject(Error('timeout '+tool)),delivery?310000:extended?200000:30000).unref())]);
      console.log(tool,result.success,result.contentItems[0].text.slice(0,88));return result;
    };
    const ok=async(...a)=>{const result=await ask(...a);assert.ok(result.success);return JSON.parse(result.contentItems[0].text);};
    const scene=await ok('chromove_scene');
    assert.ok(scene.starter&&scene.editable);
    if(extended){
      let i=0;
      const step=async(name,args,review=false)=>{
        const p=ask('chromove_'+name,args,'e'+(++i));
        if(review)await Promise.race([p,host.getByText(review==='share'?'确认发送本次预览':'确认执行',{exact:true}).click({timeout:60000})]);
        const answer=await p;
        assert.ok(answer.success,name+' failed');
        if(name==='view'){
          const {type,imageUrl}=answer.contentItems[1];
          assert.equal(type,'inputImage');assert.ok(imageUrl.startsWith('data:image/jpeg;base64,'));
          await writeFile('test-data/assistant-'+args.camera+'.jpg',Buffer.from(imageUrl.split(',')[1],'base64'));
          assert.ok(Number.isInteger(visualCode));
          const ack=await ask('chromove_view_check',{code:visualCode},'check'+i);
          assert.ok(ack.success);
          return step('scene',{});
        }
        return JSON.parse(answer.contentItems[0].text);
      };
      if(loft){
        const frame={camera:'turnaround',yaw:0,pitch:0,distance:5,rig:'soft',intensity:2};
        const model=await step('build',figure());
        assert.equal(model.objectCount,24);
        const before=await step('view',frame,'share');
        assert.equal(before.revision,1);assert.equal(before.modelReview.currentSheet,true);
        const parts=[-1,1].map(s=>({name:s<0?'左侧发束':'右侧发束',color:'#375096',position:[s*.4,-.24,.7],twist:s*25,
          sections:[{center:[0,0,0],radii:[.145,.12]},{center:[s*.15,0,-.32],radii:[.11,.12]},
            {center:[s*.19,.06,-.63],radii:[.11,.09]},{center:[s*.32,.14,-.8],radii:[.007,.009]}]}));
        const built=await step('loft',{replaceStarter:false,parts});
        assert.equal(built.objectCount,26);
        const gap=await step('gap',{pairs:[[24,2],[25,2],[24,25]]},'share');
        assert.equal(gap.revision,2);assert.equal(gap.modelReview.currentSheet,false);assert.equal(gap.modelReview.gapRevision,2);
        assert.equal(gap.page[0][2],0);assert.ok(gap.page[2][2]>.4);
        const slot=built.objects.find(([id])=>id===24)[1][0];
        assert.ok(slot>0);
        await step('stack',{slot,operation:'paint',layer:0,anchor:0,label:'发丝高光'});
        const points=Array.from({length:169},(_,i)=>[.02+i*.96/168,.656+.025*Math.cos(i*Math.PI/3)]);
        await step('brush',{slot,layer:0,mode:'paint',points,radius:.002,opacity:1,hardness:.8,color:'#adcfff'});
        const painted=await step('view',frame,'share');
        assert.equal(painted.revision,4);assert.equal(painted.modelReview.currentSheet,true);assert.equal(painted.modelReview.lastPaintRevision,4);
        const result=await api(route);
        assert.ok(Object.values(result.paint.textureSets).some(s=>s.layers.some(l=>l.strokes?.length)));
        callbacks.onEvent('turn/completed',{turn:{id:turnId,status:'completed'}});
        await ui('#interrupt-text').waitFor({state:'hidden'});
        const restored=await api(route+'/paint/undo',{revision:4,steps:4});
        assert.deepEqual(restored.source,initial.source);assert.deepEqual(restored.paint,initial.paint);
        console.log('PASS painted turnaround + contacts + loft + secondary UV brush + undo');return;
      }
      const slot=0,layer=0,label='测试',anchor=0;
      const geom=await step('geometry',{node:0,primitive:0,offset:0},'share');
      assert.equal(geom.page[0],12);
      const live=await step('edit_mesh',{operation:'extrude',node:0,primitive:0,selection:[0],mm:35,segments:1,factor:.5});
      assert.equal(live.revision,1);
      await step('uv',{slot,method:'unwrap',angle:60,rotate:true,margin:8},true);
      await step('stack',{slot,operation:'paint',layer,anchor,label});
      const pen={slot,layer,points:[[.1,.1],[.9,.8]],radius:.03,opacity:1,hardness:.9,color:'#ff8822'};
      await step('brush',{...pen,mode:'paint'});
      await step('brush',{...pen,mode:'hide',points:[[.4,.4]]});
      const drawn=(await api(route)).paint.layers[0];
      assert.ok(drawn.strokes.length&&drawn.maskStrokes.length);
      const index=kind=>step('index',{kind,slot,offset:0});
      assert.equal((await index('layers')).page[0],1);
      const art=await step('asset',{label,style:'dots',count:6,angle:10,background:'#123456',foreground:'#ff9922'});
      assert.equal(art.assets,1);
      await step('decal',{asset:0,slots:[0],x:.5,y:.5,scale:.4});
      await step('stack',{slot,operation:'duplicate',layer:1,anchor,label});
      const project=operation=>step('project',{operation,label},true);
      await project('undo');await project('redo');
      await ready.waitFor();
      const frame={yaw:25,pitch:20,distance:5.5,rig:'soft',intensity:1.4};
      await step('view',{...frame,camera:'viewport'},'share');
      await step('view',{...frame,camera:'studio'},'share');
      await step('photo',{...frame,transparent:true,shadow:false,size:512});
      const source=(await index('canvases')).page[0]-1;
      assert.ok(source>=0);
      await step('poster',{source,second:source,template:'poster',formats:['square'],title:'Folio',subtitle:'01',background:'#112244',accent:'#ff9900'});
      assert.equal((await index('canvases')).page[0],source+2);
      await project('copy');await project('backup');
      if(delivery){
        const {checkResult}=await import('./chromove-assistant-delivery.mjs');
        const fail=[];
        const seen=new Map();
        page.on('response',async response=>{
          if(!response.url().startsWith(base+route+'/jobs/'))return;
          try{
            const j=await response.json();
            if(!j.id||seen.get(j.id)===j.status)return;
            seen.set(j.id,j.status);console.log(new Date().toISOString(),j.type,j.id,j.status,j.error??'');
          }catch{}
        });
        for(const kind of ['render','glb','textures']){
          callbacks.onEvent('turn/completed',{turn:{id:turnId,status:'completed'}});
          await ui('#interrupt-text').waitFor({state:'hidden'});
          turnId='test-'+kind;
          await ui('#question').fill('单独测试 '+kind);
          await ui('#question').press('Enter');await ui('#accept-usage').check();await ui('#submit-text').click();
          await ui('#interrupt-text').waitFor();
          const s=await ok('chromove_scene');
          const start=Date.now();
          console.log('BEGIN',kind,new Date().toISOString(),s.revision);
          try{
            const r=await step('deliver',{kind,width:256,height:256,samples:2},true);
            assert.equal(r.revision,s.revision);
            await checkResult(kind,page,route,base,api,s.revision);
            assert.equal((await api(route)).revision,s.revision);
            console.log('PASS',kind,Date.now()-start,'ms');
          }catch(e){
            console.log('FAIL',kind,e.message,(await ui('#answers').innerText()).slice(-180));
            fail.push(kind);
          }
        }
        assert.deepEqual(fail,[]);
      }else for(const kind of ['render','glb','textures'])await step('deliver',{kind,width:256,height:256,samples:2},true);
      callbacks.onEvent('turn/completed',{turn:{id:turnId,status:'completed'}});
      await ui('#interrupt-text').waitFor({state:'hidden'});
      await page.screenshot({path:'test-data/assistant-extended.png'});
      console.log('PASS assistant extended pipeline');return;
    }
    assert.equal(scene.writesLeft,4);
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
    callbacks.onEvent('turn/completed',{turn:{id:turnId,status:'completed'}});
    await ui('#interrupt-text').waitFor({state:'hidden'});await ready.waitFor();
    await page.waitForTimeout(1200);
    await page.screenshot({path:'test-data/assistant-scene.png'});
    const restored=await api(route+'/paint/undo',{revision:4,steps:4});
    assert.deepEqual(restored.source,initial.source);assert.deepEqual(restored.paint,initial.paint);
    console.log('PASS real multi-part assembly, no duplicate, transform, multi-slot paint, approval, limit and undo');
  }catch(e){
    console.log('UI',(await ui('#answers').innerText({timeout:1200}).catch(()=>'')).slice(-360),await ui('#dialog-status').textContent({timeout:1200}).catch(()=>''));
    await page.screenshot({path:'test-data/assistant-scene-error.png'});throw e;
  }finally{await page.unroute(path);manager.dispose();}
}
