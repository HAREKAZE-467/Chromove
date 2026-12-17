// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import {createTestRun} from './test-run-directory.mjs';
import {setTimeout as delay} from 'node:timers/promises';

await using runDirectory=await createTestRun('chromove-4q-');
const data=runDirectory.path;
const socket=net.createServer().listen(0,'127.0.0.1');await once(socket,'listening');
const port=socket.address().port,base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
const server=spawn(process.execPath,['server.mjs','--port',String(port)],{cwd:new URL('..',import.meta.url),stdio:'inherit',
  env:{...process.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',PYTHONDONTWRITEBYTECODE:'1'}});
const headers={Origin:base,'Content-Type':'application/json'};
const request=(route,body)=>fetch(base+route,body===undefined?{}:{method:'POST',headers,body:JSON.stringify(body)});
async function api(route,body,status=200){
  const response=await request(route,body),value=await response.json();
  assert.equal(response.status,status,JSON.stringify(value).slice(0,400));return value;
}
async function until(read,label){
  for(let i=0;i<500;i++){const result=await read();if(result)return result;await delay(100);}
  throw Error('等待超时 '+label);
}
import {chromium} from 'playwright-core';
try{
  await until(()=>fetch(base+'/api/health').then(r=>r.ok,()=>false),'临时服务');
  let doc=await api('/api/projects',{workflowType:'pbr_paint',name:'界面切换',modelTemplate:'plane'},201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  const commands=async(...operations)=>{doc=await api(paint+'/commands',{revision:doc.revision,operations});};
  const png='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVR4nO3OMQ0AIBAEsFeCKQwxnQjMQnDAQMLSoXsryXqpzX5rHCUgICAgICAgICAgICAgIPA7sAHTJVpIv2mwBwAAAABJRU5ErkJggg==';
  const asset=await api(paint+'/assets',{revision:doc.revision,name:'图标.png',data:png},201);doc=asset.document;
  const image=asset.asset.id;
  await commands(...Array.from({length:5},(_,i)=>({op:'add',kind:'decal',patch:{
    name:'标识 '+(i+1),space:'uv',image,x:.1+.2*i,y:.5,scale:.11+i*.006,rotation:10*i,
    maskEnabled:true,maskBase:.55+i*.1,opacity:1-i*.05,values:{color:'#efb643',roughness:.15*i,metallic:.9}}})));
  const browser=await chromium.launch({executablePath:process.env.ARACHNE_BROWSER,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1366,height:840}});
    page.setDefaultTimeout(16000);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    let unloaded=false;
    await page.addInitScript(()=>{window.arachneDesktop={wtLocal:async()=>null};});
    await page.route('**/chromove-wt-local.mjs',route=>{unloaded=true;return route.abort();});
    await page.goto(base+'/paint.html?project='+doc.id);
    if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
    const model=page.locator('.editor-viewport[data-state=ready] > canvas').first();
    await model.waitFor({timeout:45000});
    const row=id=>page.locator('#layers .layer-row[data-layer-id="'+id+'"] .layer-select');
    const ids=doc.paint.layers.slice(1,3).map(l=>l.id);
    await row(ids[0]).click();await row(ids[1]).click({modifiers:['Control']});
    const check=async()=>{
      for(const id of ids)assert.equal(await row(id).getAttribute('aria-pressed'),'true');
      const y=async id=>(await page.locator('.editor-area[data-editor='+id+']:visible').first().boundingBox()).y;
      assert.ok(await y('properties')<await y('layers'));
    };
    await check();
    const bounds=await model.boundingBox();
    await page.mouse.move(bounds.x+bounds.width*.5,bounds.y+bounds.height*.5);
    await page.mouse.down({button:'middle'});await page.mouse.move(bounds.x+bounds.width*.64,bounds.y+bounds.height*.56,{steps:8});
    await page.mouse.up({button:'middle'});await page.mouse.move(2,2);await delay(800);
    const axis=()=>page.locator('.editor-area[data-editor=viewport] .vp-axis:visible').first().innerHTML();
    const before=await axis();
    assert.ok(unloaded);
    assert.equal(await page.locator('#wt-local-source').isVisible(),false);
    assert.deepEqual(errors,[]);
    for(const mode of ['professional','simple']){
      await page.locator('#interface-mode').click();
      await page.locator('html[data-interface='+mode+']').waitFor({state:'attached'});
      await model.waitFor();await delay(400);await check();
      assert.equal((await api(route)).revision,doc.revision);
    }
    assert.equal(await axis(),before);
    await page.locator('#design-menu summary').click();
    await page.locator('#design-versions').click();
    const dialog=page.getByRole('dialog',{name:'方案与快照'});
    const saved=page.waitForResponse(r=>r.url().endsWith('/paint/commands'));
    await dialog.getByRole('button',{name:'保存快照'}).click();
    assert.ok((await saved).ok());await dialog.waitFor({state:'hidden'});
    for(let i=0;i<2;i++)await page.locator('#interface-mode').click();
    await page.locator('.paint-menu > summary').filter({hasText:'编辑'}).first().click();
    await page.locator('.paint-menu[open] #undo').click();
    await until(async()=>!(await api(route)).paint.designSystem?.versions,'菜单撤销');
    const restored=await api(route);
    assert.ok(!restored.paint.designSystem?.versions);
    assert.deepEqual(restored.paint.layers,doc.paint.layers);
    console.log('PASS 4Q selection, panel order, camera axis, snapshot in simple mode, undo after professional roundtrip');
  }finally{await browser.close();}
}finally{
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
