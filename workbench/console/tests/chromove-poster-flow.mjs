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
  let doc=await api('/api/projects',{workflowType:'pbr_paint',modelTemplate:'cube',name:'样品',workingColorSpace:'srgb'},201);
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
  try{
    await page.click('#poster-workspace');await page.getByText(/已试拍/).first().waitFor();
    await choose('渲染预设','冷光轮廓');await choose('出图边长','512 px');
    await save('冷光样品');await click('关闭');await page.click('#poster-workspace');
    await choose('渲染预设','我的 · 冷光样品');
    assert.equal(await page.getByLabel('灯光',{exact:true}).inputValue(),'edge');
    await page.getByText(/已试拍/).first().waitFor();await shot('poster-render');
    await click('置入并处理');await page.getByText(/输出 512/).waitFor({timeout:60000});
    await choose('处理预设','柔和低饱和');await save('柔和');await shot('poster-grade');
    fixture.png=await page.locator('.photo-studio canvas').evaluate(c=>c.toDataURL().split(',')[1]);
    await click('AI 优化图片');await review();await page.getByText(/AI 候选图/).first().waitFor();await click('另存画布并排版');
    await page.locator('.board-studio[open]').waitFor({timeout:45000});
    await choose('海报预设','暖白画册');await save('简洁版');
    await delay(650);await click('智能排版');
    fixture.text=JSON.stringify({title:'橙色',subtitle:'STUDIO',template:'poster',alignment:'center',background:'#223344',accent:'#eeaa22'});
    await click('AI 生成海报方案');await review();
    await page.getByText(/已生成候选方案/).waitFor();
    assert.equal(await page.getByLabel('标题',{exact:true}).inputValue(),'橙色');await shot('poster-board');
    await click('创建画板');await page.locator('.board-studio').waitFor({state:'hidden',timeout:60000});
    doc=await read();assert.equal(Object.keys(doc.paint.imageDocuments).length,5);
    await page.click('#poster-workspace');
    await page.locator('dialog[open] [data-poster=export]').click();
    await page.locator('#delivery-dialog[open][data-task=boards]').waitFor();
    await choose('导出预设','竖版发布');
    assert.equal(await page.locator('#purpose-options fieldset input:checked').count(),1);
    await save('单张竖版');
    await choose('导出预设','全部画板');
    assert.equal(await page.locator('#purpose-options fieldset input:checked').count(),3);
    await choose('导出预设','我的 · 单张竖版');
    assert.equal(await page.locator('#purpose-options fieldset input:checked').count(),1);
    await shot('poster-export');
    console.log('PASS custom export format preset');
    console.log('PASS poster workspace, persistent presets, model render, processing, approved fixture, editable boards');
    assert.deepEqual(errors,[]);
  }catch(e){await shot('poster-failure');console.log(await page.locator('dialog[open]').allInnerTexts());throw e;}
 }finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}
