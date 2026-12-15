import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('chromove-studio-');
const data=runDirectory.path;
const socket=net.createServer().listen(0,'127.0.0.1');
await once(socket,'listening');
const port=socket.address().port,base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
const server=spawn(process.execPath,['server.mjs','--port',String(port)],{cwd:new URL('..',import.meta.url),stdio:'inherit',
  env:{...process.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',PYTHONDONTWRITEBYTECODE:'1'}});
let browser;
const headers={Origin:base,'Content-Type':'application/json'};
async function until(read,label){
  for(let i=0;i<300;i++){const result=await read();if(result)return result;await delay(100);}
  throw Error('等待超时：'+label);
}
async function api(route,body,status=200){
  const response=await fetch(base+route,body===undefined?{}:{method:'POST',headers,body:JSON.stringify(body)});
  const result=await response.json();
  assert.equal(response.status,status,JSON.stringify(result).slice(0,500));
  return result;
}
import {panels} from './chromove-panel-fixture.mjs';
try{
  await until(()=>fetch(base+'/api/health').then(res=>res.ok,()=>false),'本地服务');
  const imported=await fetch(base+'/api/projects/gltf-import?name=seams',{method:'POST',headers:{Origin:base},body:panels()});
  let doc=await imported.json();assert.equal(imported.status,201,JSON.stringify(doc).slice(0,500));
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  doc=await api(paint+'/commands',{revision:doc.revision,operations:[
    {op:'add',kind:'fill',patch:{name:'测试底色',values:{color:'#386d87',metallic:.2,roughness:.6}}}
  ]});
  async function saved(label){
    const before=doc.revision;
    doc=await until(async()=>{const next=await api(route);return next.revision===before+1&&next;},label);
  }
  browser=await chromium.launch({executablePath:process.env.ARACHNE_BROWSER,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1366,height:768}}),errors=[];
  page.on('pageerror',error=>{errors.push(error.message);console.error(error);});
  const png=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
    const g=canvas.getContext('2d');g.fillStyle='#ff163a';g.fillRect(0,0,256,256);
    g.fillStyle='#21ff55';g.fillRect(64,0,128,256);
    return canvas.toDataURL().split(',')[1];
  });
  const importedImage=await api(paint+'/assets',{revision:doc.revision,name:'弧面样板.png',data:png},201);
  const projector={center:[0,0,0],up:[0,1,0],normal:[0,0,1],rotation:0,size:Math.sqrt(3),depth:1.2};
  doc=await api(paint+'/commands',{revision:importedImage.document.revision,operations:[
    {op:'add',kind:'decal',patch:{name:'弧面校正',image:importedImage.asset.id,projector}}
  ]});
  const layer=()=>doc.paint.layers.at(-1);
  const original=layer();
  const second=await api(paint+'/assets',{revision:doc.revision,name:'新素材.png',data:await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=c.height=128;
    const g=c.getContext('2d');g.fillStyle='#ffaa33';g.fillRect(0,0,128,128);return c.toDataURL().split(',')[1];
  })},201);
  doc=second.document;
  await page.goto(base+'/paint.html?project='+doc.id);
  page.setDefaultTimeout(11000);
  if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
  const btn=text=>page.getByRole('button',{name:text,exact:true}).first();
  const model=page.locator('.editor-viewport[data-state=ready] > canvas').first(),uv=page.getByLabel('UV 画布',{exact:true});
  const loc=s=>page.locator(s);
  const click=s=>loc(s).click();
  const shot=async name=>{await delay(450);await page.screenshot({path:'test-data/ux-'+name+'.png'});};
  const layerRow=loc('#layers .layer-row').filter({hasText:'弧面校正'});
  const canvas=view=>click('[data-canvas='+view+']');
  const wait=async key=>{await page.keyboard.press(key);await delay(200);};
  try{
    await model.waitFor({timeout:35000});await layerRow.locator('.layer-select').click();
    assert.equal(await loc('.editor-area[data-editor=library]').isVisible(),false);
    const moreChannels=loc('[data-editor=properties] .channel-more').first();
    const channelCount=()=>loc('[data-editor=properties] [data-channel-key]:visible').count();
    assert.equal(await channelCount(),1);
    await moreChannels.click();assert.equal(await channelCount(),8);
    await moreChannels.click();
    await page.mouse.move(1,1);
    await page.waitForFunction(()=>document.querySelector('.editor-area[data-editor=viewport]')?.innerText.includes('综合预览'),null,{timeout:40000});
    await shot('create');
    const toggle=()=>click('#interface-mode');
    const shown=selector=>loc(selector).isVisible();
    assert.equal(await shown('[data-area-mode=modeling]'),false);
    assert.equal(await loc('#studio-tools button:visible').count(),5);
    await toggle();
    assert.equal(await shown('[data-area-mode=modeling]'),true);
    assert.equal(await loc('#studio-tools button:visible').count(),9);
    await wait('F7');assert.equal(await layerRow.isVisible(),false);
    await toggle();await layerRow.waitFor();
    await toggle();assert.equal(await layerRow.isVisible(),false);
    await wait('F7');await shot('professional');
    await toggle();await layerRow.waitFor();
    await click('#window-menu>summary');await click('#open-studio-terms');
    await loc('#studio-terms input').fill('通道');
    assert.ok((await loc('#studio-terms dl').innerText()).includes('显示贴图'));
    await click('#studio-terms button');
    await wait('F3');await loc('#command-search').fill('纹理集');
    assert.ok((await loc('#command-results').innerText()).includes('贴图组'));
    await wait('Escape');
    const width=(await model.boundingBox()).width;
    await wait('F7');assert.equal(await layerRow.isVisible(),false);
    await wait('F8');await until(async()=>(await model.boundingBox()).width>width,'收起侧栏');
    await wait('F7');await wait('F8');
    await canvas('uv');await uv.waitFor();assert.equal(await model.isVisible(),false);
    await toggle();await uv.waitFor();assert.equal(await model.isVisible(),false);
    await toggle();await uv.waitFor();assert.equal(await model.isVisible(),false);
    await canvas('both');await model.waitFor();await uv.waitFor();
    await uv.focus();await wait('Tab');assert.equal(await layerRow.isVisible(),false);
    await wait('Tab');await layerRow.waitFor();
    await wait('F9');await loc('.editor-area[data-editor=scene]').waitFor();await wait('F9');
    await wait('F6');
    const tile=loc('#assets [data-asset-id="'+second.asset.id+'"]');await tile.waitFor();
    await tile.click();await shot('library');
    assert.equal(await shown('#apply-asset'),false);
    await click('#shelf-more');assert.ok(await shown('#apply-asset'));
    await click('#shelf-more');
    await tile.dragTo(layerRow);await saved('拖动素材替换贴花');
    assert.deepEqual(layer().projector,original.projector);assert.equal(layer().image,second.asset.id);
    await layerRow.locator('.layer-select').click();await click('#studio-lock');await saved('图层锁定');
    assert.ok(layer().locked);assert.equal(await loc('#drawing-layer-opacity').isDisabled(),true);
    await click('#studio-lock');await saved('图层解锁');
    const opacity=loc('#drawing-layer-opacity'),originalOpacity=await opacity.inputValue();
    await opacity.fill('37');await opacity.press('Escape');
    assert.equal(await opacity.inputValue(),originalOpacity);
    await opacity.fill('74');await opacity.press('Enter');await opacity.blur();
    await saved('图层透明度');assert.equal(layer().opacity,.74);
    await wait('F6');await model.dblclick();
    await btn('原位回贴').waitFor();await saved('打开素材画布');await shot('art');
    const position=async editor=>(await loc('.editor-area[data-editor='+editor+']').first().boundingBox()).y;
    assert.ok(await position('imageProperties')<await position('imageLayers'));
    await click('#studio-export');
    assert.equal(await loc('#delivery-dialog').getAttribute('data-task'),'image');
    await shot('art-export');
    await click('#close-delivery');
    await btn('原位回贴').click();await saved('原位回贴');await model.waitFor();
    assert.deepEqual(layer().projector,original.projector);assert.equal(layer().opacity,.74);
    await canvas('uv');await uv.waitFor();await wait('F6');await tile.waitFor();
    await tile.dragTo(uv);await saved('独立 UV 置入');
    assert.equal(layer().space,'uv');assert.equal(layer().image,second.asset.id);
    assert.ok(Math.abs(layer().x-.5)<.01&&Math.abs(layer().y-.5)<.01);
    const uvId=layer().id,dropX=layer().x;
    await uv.focus();await wait('Control+t');await wait('ArrowRight');await wait('Enter');
    await saved('自由变换 UV 图片');assert.ok(layer().x>dropX);
    const movedX=layer().x;
    await wait('F6');
    await loc('#layers [data-layer-id="'+uvId+'"] .layer-thumb-btn').dblclick();
    await btn('原位回贴').waitFor();await saved('打开 UV 图片内容');
    await btn('原位回贴').click();await saved('回贴 UV 图片');
    assert.equal(layer().id,uvId);assert.equal(layer().x,movedX);
    await canvas('viewport');await wait('F8');await delay(500);
    await page.reload();await model.waitFor({timeout:35000});
    assert.equal(await uv.isVisible(),false);
    assert.equal(await loc('.editor-area[data-editor=properties]').isVisible(),false);
    await wait('F8');
    await click('#studio-export');
    assert.equal(await loc('#delivery-dialog').getAttribute('data-task'),'maps');
    assert.equal(await loc('#export-types [data-export]:visible').count(),5);
    await shot('maps');
    const files=page.waitForEvent('download',{timeout:120000});
    await click('#purpose-save');
    const result=await files;
    assert.equal(await result.failure(),null);
    await click('#export-more');
    for(const [tab,button] of [['project','export-project'],['model','export-glb'],['render','export-render'],['package','delivery'],['texture','export-textures'],['game','wt-actions']]){
      await click('[data-export='+tab+']');assert.ok(await loc('#'+button).isVisible(),tab);
      assert.equal(await loc('.delivery-footer button.primary:visible').count(),1);
    }
    const name=loc('[data-wt=name]');await name.fill('studio_ux');
    await click('#export-more');await shot('export');
    const download=async action=>{
      const done=page.waitForEvent('download',{timeout:120000});await action();
      const item=await done;assert.equal(item.suggestedFilename(),'studio_ux.zip');assert.equal(await item.failure(),null);
    };
    await download(()=>click('[data-wt=save]'));
    await click('#close-delivery');await page.reload();await model.waitFor({timeout:35000});
    await download(()=>wait('Control+e'));
    assert.equal(await name.inputValue(),'studio_ux');await click('#close-delivery');
    await wait('Control+Shift+e');await name.waitFor();await click('#close-delivery');
    assert.deepEqual(errors,[]);
    console.log('PASS studio views, terms, panel memory, replacement, layer controls, model double click, solo UV drop/transform, artwork round trips, 4K auto preview and DDS shortcut');
  }catch(error){
    console.log(await page.evaluate(()=>document.body.innerText.slice(-750)));
    await shot('failure');throw error;
  }
}finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}
