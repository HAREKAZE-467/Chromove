import sharp from 'sharp';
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
  let doc=await api('/api/projects',{workflowType:'pbr_paint',modelTemplate:'cube',name:'样品',workingColorSpace:'srgb'},201);
  const route='/api/projects/'+doc.id,paint=route+'/paint',read=()=>api(route);
  const commands=async(...operations)=>doc=await api(paint+'/commands',{revision:doc.revision,operations});
  await commands({op:'add',kind:'fill',patch:{name:'橘色',values:{color:'#ef6528',metallic:.1,roughness:.5}}});
  const patches={};
  for(let i=0;i<17;i++){
    const data=(await sharp({create:{width:40,height:36,channels:3,background:{r:i*14,g:135,b:12}}}).png().toBuffer()).toString('base64');
    const result=await api(paint+'/assets',{name:'demo-'+i+'.png',revision:doc.revision,data},201);
    doc=result.document;patches[result.asset.id]={tags:i===0?['分类：字标','保留']:['保留'],favorite:i===0};
  }
  const library=()=>api('/api/personal-library');
  await api('/api/personal-library/saveImages',{projectId:doc.id,projectRevision:doc.revision,revision:(await library()).revision,patches});
  browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1410,height:910}});
  page.setDefaultTimeout(22000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});
  page.on('console',m=>{if(m.type()==='error'||m.type()==='log')console.log(m.text().slice(0,230));});
  await page.goto(base+'/paint.html?project='+doc.id);
  await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:36000});
  try{
    const press=name=>page.getByRole('button',{name,exact:true}).filter({visible:true}).last().click();
    const open=async()=>{
      await page.locator('.library-ai-sort:visible').first().click();
      await press('分析整个库');await page.locator('.review-form').waitFor();
      assert.equal(await page.locator('.review-form select[aria-label="查看本次组图"] option').count(),2);
    };
    await page.keyboard.press('F6');await page.locator('[data-library=images]:visible').first().click();
    await page.locator('#asset-search').fill('demo-16');
    await open();await press('核对发送内容');
    const agree=page.getByText('同意发送以上 2 组及对应用量',{exact:true});
    await agree.waitFor();await press('关闭');await page.locator('.review-form').waitFor({state:'detached'});
    assert.equal(fixture.requests.length,0);await press('关闭');
    console.log('PASS full-library preview includes filtered-out items, cancellation sends nothing');
    Object.defineProperty(fixture,'text',{get(){return JSON.stringify(Array.from({length:fixture.requests.length%2?16:1},(_,i)=>({id:i+1,category:'徽章'})));}});
    for(const personal of [false,true]){
      if(personal){
        await page.locator('[data-shelf=personal]:visible').first().click();
        await page.locator('.personal-shelf:visible').first().waitFor();
      }
      await open();await press('核对发送内容');await agree.waitFor();
      assert.equal(fixture.requests.length,personal?2:0);
      await page.screenshot({path:'test-data/review-1215/whole-library.png'});
      await agree.locator('input').check();await press('确认发送');
      await page.locator('.review-form').waitFor({state:'detached'});
      assert.equal(fixture.requests.length,personal?4:2);
      assert.equal(await page.locator('.classify-list select').count(),17);
      assert.equal(await page.locator('.classify-list input:checked').count(),personal?16:17);
      await press('应用分类');await page.locator('.organize-ai').waitFor({state:'detached'});
      if(!personal){
        await page.locator('#asset-search').fill('');
        await until(async()=>await page.locator('#assets .shelf-category').count()===17,'项目分类');
      }
    }
    const entries=Object.values((await library()).items);
    assert.equal(entries.filter(e=>e.tags.includes('分类：徽章')).length,16);
    assert.ok(entries.every(e=>e.tags.includes('保留')));
    assert.ok(entries.some(e=>e.favorite&&e.tags.includes('分类：字标')));
    assert.equal((await read()).revision,doc.revision);
    assert.deepEqual(errors,[]);
    console.log('PASS 17 project images + 17 personal images, 2 batches per library, filtered search bypassed, existing category, favorites and tags preserved');
  }catch(e){
    await page.screenshot({path:'test-data/review-1215/whole-failure.png'});
    console.log((await page.locator('body').innerText()).slice(-650));throw e;
  }
 }finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}
