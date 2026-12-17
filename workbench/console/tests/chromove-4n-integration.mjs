// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import {createTestRun} from './test-run-directory.mjs';
import {setTimeout as delay} from 'node:timers/promises';

await using runDirectory=await createTestRun('chromove-4n-');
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
  let doc=await api('/api/projects',{workflowType:'pbr_paint',name:'主题复用',modelTemplate:'plane'},201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  const commands=async(...operations)=>{doc=await api(paint+'/commands',{revision:doc.revision,operations});};
  const png='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVR4nO3OMQ0AIBAEsFeCKQwxnQjMQnDAQMLSoXsryXqpzX5rHCUgICAgICAgICAgICAgIPA7sAHTJVpIv2mwBwAAAABJRU5ErkJggg==';
  const asset=await api(paint+'/assets',{revision:doc.revision,name:'图标.png',data:png},201);doc=asset.document;
  const image=asset.asset.id;
  await commands(...Array.from({length:5},(_,i)=>({op:'add',kind:'decal',patch:{
    name:'标识 '+(i+1),space:'uv',image,x:.1+.2*i,y:.5,scale:.11+i*.006,rotation:10*i,
    maskEnabled:true,maskBase:.55+i*.1,opacity:1-i*.05,values:{color:'#efb643',roughness:.15*i,metallic:.9}}})));
  const {paletteDefaults}=await import('../public/chromove-global-styles.mjs');
  const {layoutItems}=await import('../public/chromove-theme-layout.mjs');
  const input={content:'UNIT 40',font:'sourceHan',fontSize:120,weight:500,tracking:2,align:'left',color:'#445533'};
  const label=await api(paint+'/text',{revision:doc.revision,text:input,placement:{x:.6,y:.5}},201);
  doc=label.document;
  const ids=[...doc.paint.layers.slice(0,2).map(l=>l.id),label.layerId];
  await commands({op:'group',ids,patch:{name:'便携标识'}});
  const id=doc.paint.layers.find(l=>l.kind==='group').id;
  await commands({op:'component',action:'create',id});
  await commands({op:'globalStyle',palette:paletteDefaults,bindings:[]});
  const newPng='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKklEQVR4nO3NsQ0AAAjDsP5/Gz/BE3SzlDnOTqp17wAAAAAAAAAAAOCxA1SvLGow048dAAAAAElFTkSuQmCC';
  const unrelated=await api(paint+'/assets',{revision:doc.revision,name:'not-in-theme.png',data:newPng},201);
  doc=unrelated.document;
  const theme=await api(paint+'/theme',{revision:doc.revision,action:'export',ids:[id],layout:true,fonts:true,palette:true});
  assert.equal(theme.components.length,1);
  assert.equal(theme.dependencies.images.length,2);
  assert.ok(!JSON.stringify(theme).includes(unrelated.asset.id));
  assert.equal(theme.dependencies.fonts[0].id,'sourceHan');
  assert.ok(!JSON.stringify(theme).includes('ttf'));
  const target=await api('/api/projects',{workflowType:'pbr_paint',name:'复用方块',modelTemplate:'cube'},201);
  const url='/api/projects/'+target.id,layout={anchor:[.55,.52],scale:.7,rotation:0,shifts:[[.03,0]]};
  const preview=layoutItems(theme,layout);
  assert.equal(preview.length,3);
  const covered=new Uint8Array(256*256*15);
  covered.fill(2);assert.deepEqual(layoutItems(theme,layout,covered)[0].box.coverage,[0,1024,0]);
  covered.fill(4);assert.deepEqual(layoutItems(theme,layout,covered)[0].box.coverage,[1024,0,0]);
  assert.ok(layoutItems(theme,{anchor:[0,0]})[0].box.invalid);
  const req={revision:target.revision,action:'apply',theme,layout,font:'sourceHan'};
  const wrong=structuredClone(req);wrong.theme.assets[image].data=newPng;
  assert.ok(!(await request(url+'/paint/theme',wrong)).ok);
  assert.equal((await api(url)).revision,target.revision);
  theme.components[0].preset.layers.find(l=>l.text).text.font='absent';
  const browser=await chromium.launch({executablePath:process.env.ARACHNE_BROWSER,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1480,height:960}});
    page.setDefaultTimeout(18000);
    await page.goto(base+'/paint.html?project='+target.id);
    if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
    await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:45000});
    const open=async()=>{
      await page.locator('#design-theme').evaluate(el=>el.click());
      const modal=page.getByRole('dialog',{name:'主题与跨模型布局'});
      await modal.getByLabel('选择主题').setInputFiles({name:'logo.theme.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(theme))});
      await modal.locator('canvas').waitFor({state:'visible'});
      await modal.getByText(/按贴花方框采样/).waitFor();
      return modal;
    };
    const first=await open();
    await first.getByLabel('锚点 X').fill('0');
    assert.ok(await first.getByRole('button',{name:'应用主题'}).isDisabled());
    await first.getByRole('button',{name:'关闭'}).click();
    assert.equal((await api(url)).revision,target.revision);
    const second=await open();
    await second.getByLabel('锚点 X').fill('.55');
    await second.getByLabel('锚点 Y').fill('.52');
    await second.getByLabel('整体比例').fill('.7');
    await second.locator('summary').filter({hasText:'单独微调'}).click();
    await second.locator('details input[type=number]').first().fill('.03');
    await second.getByRole('button',{name:'应用主题'}).click();
    await second.waitFor({state:'hidden'});
  }finally{await browser.close();}
  const placed=await api(url);
  const group=placed.paint.designSystem.groups[0];
  assert.notEqual(group.id,id);
  assert.equal(placed.paint.designSystem.styles.palette.primary,paletteDefaults.primary);
  const logo=placed.paint.layers.find(l=>l.image===image);
  assert.equal(logo.x,preview[0].box.x);
  assert.equal(placed.paint.layers.find(l=>l.text).text.font,'sourceHan');
  const changed=await api(url+'/paint/commands',{revision:placed.revision,operations:[{op:'update',id:logo.id,patch:{opacity:.15}}]});
  assert.equal(changed.paint.layers.find(l=>l.id===logo.id).opacity,.15);
  const undone=await api(url+'/paint/undo',{revision:changed.revision});
  const blank=await api(url+'/paint/undo',{revision:undone.revision});
  assert.equal(blank.paint.layers.length,0);
  console.log('PASS 4N/O selective theme export, missing font fallback, tamper rejection, cube UV relayout, manual offset and undo');
}finally{
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
