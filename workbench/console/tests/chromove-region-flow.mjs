import fs from 'node:fs/promises';
import {imageFixture} from './chromove-images-workbench.mjs';
await using fixture=await imageFixture();
import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('chromove-boards-');
const data=runDirectory.path;
const socket=net.createServer().listen(0,'127.0.0.1');
await once(socket,'listening');
const port=socket.address().port,base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
const server=spawn(process.execPath,['server.mjs','--port',String(port)],{cwd:new URL('..',import.meta.url),stdio:'inherit',
  env:{...process.env,...fixture.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',PYTHONDONTWRITEBYTECODE:'1'}});
let browser;
const headers={Origin:base,'Content-Type':'application/json'};
async function until(read,label){
  for(let i=0;i<600;i++){const result=await read();if(result)return result;await delay(100);}
  throw Error('等待超时：'+label);
}
async function api(route,body,status=200){
  const response=await fetch(base+route,body===undefined?{}:{method:'POST',headers,body:JSON.stringify(body)});
  const result=await response.json();
  assert.equal(response.status,status,JSON.stringify(result).slice(0,500));
  return result;
}
try{
  await until(()=>fetch(base+'/api/health').then(r=>r.ok,()=>false),'服务');
  let doc=await api('/api/projects',{workflowType:'pbr_paint',modelTemplate:'plane',name:'样品',workingColorSpace:'srgb'},201);
  const route='/api/projects/'+doc.id,paint=route+'/paint',read=()=>api(route);
  const commands=async(...operations)=>doc=await api(paint+'/commands',{revision:doc.revision,operations});
  await commands({op:'add',kind:'fill',patch:{name:'橘色',values:{color:'#ef6528',metallic:.1,roughness:.5}}});
  browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1410,height:910}});
  page.setDefaultTimeout(22000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});
  page.on('console',m=>{if(m.type()==='error'||m.type()==='log')console.log(m.text().slice(0,230));});
  await page.goto(base+'/paint.html?project='+doc.id);
  await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:36000});
  const click=name=>page.getByRole('button',{name,exact:true}).filter({visible:true}).last().click();
  const shot=async n=>page.screenshot({path:'test-data/review-1215/'+n+'.png'});
  const choose=(name,value)=>page.getByLabel(name,{exact:true}).selectOption({label:value});
  const save=async n=>{
    await click('保存预设');await page.getByLabel('预设名称').fill(n);
    await page.locator('dialog[open]').last().getByText('保存',{exact:true}).click();
  };
  const review=async()=>{
    const n=fixture.requests.length;
    await click('核对发送内容');
    const ok=page.getByRole('checkbox',{name:'同意本次发送和用量'});
    await ok.waitFor();assert.equal(fixture.requests.length,n);
    await ok.check();await click('确认发送');await page.locator('.review-form').waitFor({state:'detached'});
    assert.equal(fixture.requests.length,n+1);
  };
  const model=page.locator('.editor-viewport[data-state=ready] > canvas').first();
  try{
    await page.locator('[data-texture-proxy="4096"]').first().waitFor({timeout:90000});
    fixture.png=await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=c.height=128;
      const g=c.getContext('2d');g.fillStyle='#3366cc';g.fillRect(0,0,128,128);return c.toDataURL().split(',')[1];
    });
    await model.click({button:'right'});
    const menu=t=>page.getByText(t,{exact:true}).filter({visible:true}).first().click();
    await menu('在模型上圈选…');
    await page.locator('.surface-pen-tools:visible').waitFor();
    await delay(700);
    const b=await model.boundingBox();
    for(const [x,y] of [[.42,.5],[.54,.49],[.50,.57]]){
      await page.mouse.click(b.x+x*b.width,b.y+y*b.height);await delay(170);
    }
    await model.click({button:'right'});await shot('region-menu');
    await menu('AI 优化主体');
    await page.getByText(/仅发送选区像素/).waitFor({timeout:60000});
    const alpha=await page.locator('.region-images canvas').first().evaluate(c=>{
      const p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let count=0;for(let i=3;i<p.length;i+=4)if(p[i])count++;
      return count/(c.width*c.height);
    });
    assert.ok(alpha>.25&&alpha<.75,'triangle crop ratio '+alpha);
    await click('预览发送内容');await review();await page.getByText(/已裁回选区/).waitFor();
    const sameMask=await page.locator('.region-images canvas').evaluateAll(list=>{
      const [a,b]=list.map(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data);
      return a.length===b.length&&a.every((v,i)=>i%4!==3||v===b[i]);
    });
    assert.equal(sameMask,true);
    await click('查看原图');await click('查看候选');
    await page.keyboard.press('Control+s');await click('继续预览');
    await page.locator('#studio-views [data-canvas=viewport]').click();
    await page.locator('#studio-views [data-canvas=both]').click();
    await page.getByLabel('UV 画布',{exact:true}).waitFor();
    await shot('region-mask');await page.locator('.region-studio header button').click();
    assert.equal((await read()).revision,doc.revision);
    const uv=page.getByLabel('UV 画布',{exact:true});
    await uv.click({button:'right'});await menu('AI 分析选区');
    await page.locator('.region-studio header button').click();
    await page.locator('.editor-image-stage .selection-dismiss:visible').first().click();
    await page.locator('#studio-views [data-canvas=viewport]').click();await delay(400);
    console.log('PASS model path to clipped AI selection, cancelled candidate and UV context menu');
    await model.click({button:'right'});await menu('AI 分析选区');await page.getByText(/仅发送选区像素/).waitFor({timeout:60000});
    await click('预览发送内容');await review();
    await page.getByText('合成色块分析',{exact:true}).waitFor();assert.equal((await read()).revision,doc.revision);
    await choose('选区 AI 命令','AI 补全设计');
    await page.getByText('参考旧作与继续修改',{exact:true}).click();
    await page.getByLabel('可选参考图').setInputFiles({name:'reference.png',mimeType:'image/png',buffer:Buffer.from(fixture.png,'base64')});
    await page.getByText(/核对后将与选区一起发送/).waitFor();
    await click('预览发送内容');
    assert.match(await page.getByLabel('发送指令').inputValue(),/右半幅仅供风格参考/);
    await review();
    await page.getByText(/已裁回选区/).waitFor();await shot('ai-region');
    assert.equal((await read()).revision,doc.revision);
    await click('原位新增图层');await page.locator('.region-studio').waitFor({state:'hidden'});
    const before=doc;doc=await read();const decal=doc.paint.layers.at(-1);
    assert.equal(doc.revision,before.revision+1);assert.equal(decal.kind,'decal');
    assert.equal(decal.space,'uv');assert.ok(Math.abs(decal.scale-.15)<.001);
    assert.deepEqual(doc.paint.layers.slice(0,-1),before.paint.layers);
    console.log('PASS model region, approved analysis and edit, original layers, aligned new layer');
    await page.keyboard.press('F6');await page.locator('[data-library=images]:visible').first().click();
    const sort=page.locator('.library-ai-sort:visible').first();
    await sort.click();await page.locator('.classify-list select').first().waitFor();
    fixture.text='[{"id":1,"category":"徽章"}]';await click('AI 识别分类');await review();
    await page.getByText(/AI 已识别/).waitFor();await shot('ai-classify');await click('应用分类');
    await page.locator('#assets .shelf-category').filter({hasText:'徽章'}).waitFor();
    assert.equal((await read()).revision,doc.revision);console.log('PASS project shelf classification');
    await page.locator('#assets [data-asset-id]').first().click();
    await page.getByText('保存到个人库',{exact:true}).filter({visible:true}).first().click();
    await until(async()=>Object.keys((await api('/api/personal-library')).items).length,'个人库保存');
    await page.locator('[data-shelf=personal]:visible').first().click();
    await page.locator('.personal-image-category:visible').first().waitFor();
    await sort.click();await page.locator('.classify-list select').first().waitFor();
    fixture.text='[{"id":1,"category":"人物"}]';await click('AI 识别分类');await review();
    await page.getByText(/AI 已识别/).waitFor();await page.locator('.classify-list input').first().check();
    await click('应用分类');await page.locator('.personal-image-category').filter({hasText:'人物'}).waitFor();
    assert.ok(Object.values((await api('/api/personal-library')).items)[0].tags.includes('分类：人物'));
    assert.deepEqual(errors,[]);console.log('PASS personal image metadata and isolated category');
  }catch(e){await shot('region-failure');console.log((await page.locator('body').innerText()).slice(-650));throw e;}
 }finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}
