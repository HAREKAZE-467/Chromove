import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
import {createTestRun} from './test-run-directory.mjs';

await using run=await createTestRun('chromove-feedback-');
const socket=net.createServer().listen(0,'127.0.0.1');await once(socket,'listening');
const {port}=socket.address();await new Promise(done=>socket.close(done));
const origin='http://127.0.0.1:'+port;
const child=spawn(process.execPath,['server.mjs','--port',String(port)],{
  cwd:path.resolve(import.meta.dirname,'..'),windowsHide:true,stdio:'inherit',
  env:{...process.env,ARACHNE_DATA_DIR:run.path,ARACHNE_ALLOW_EXTERNAL_DATA:'1'}
});
let browser;
try{
  const deadline=Date.now()+30000;
  while(!await fetch(origin+'/api/health').then(r=>r.ok,()=>false)){
    if(child.exitCode!==null||Date.now()>deadline)throw Error('工作台启动失败');
    await delay(100);
  }
  browser=await chromium.launch({executablePath:process.env.ARACHNE_BROWSER,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1320,height:850}}),errors=[];
  page.setDefaultTimeout(45000);
  page.on('pageerror',e=>{console.error(e.message);errors.push(e.message);});
  const click=id=>page.locator('#'+id).click();
  await page.goto(origin);await page.locator('#welcome-none').waitFor();
  await page.locator('[data-template=drawing]').click();
  await page.waitForURL(/project=/);
  const editor=page.locator('.editor-area[data-editor=image]').first();
  const canvas=editor.getByLabel('图像文档画布'),front=editor.getByLabel('图像前景色',{exact:true});
  await canvas.waitFor();const b=await canvas.boundingBox();
  const point=(x,y)=>[b.x+b.width*x,b.y+b.height*y];
  await front.click();const picker=page.locator('.paint-color-picker:visible');
  await picker.locator('.paint-color-sv').click({position:{x:83,y:55}});
  await picker.waitFor({state:'hidden'});const color=await front.inputValue();
  assert.notEqual(color,'#000000');
  console.log('PASS color applied on release',color);
  await canvas.focus();await page.keyboard.press('m');
  const drag=async()=>{await page.mouse.move(...point(.23,.25));await page.mouse.down();
    await page.mouse.move(...point(.71,.68),{steps:14});await page.mouse.up();};
  await drag();const deselect=editor.locator('.selection-dismiss');
  await deselect.waitFor();await deselect.click();await deselect.waitFor({state:'hidden'});
  await page.keyboard.press('Control+Shift+d');await deselect.waitFor();
  await page.keyboard.press('Control+d');await deselect.waitFor({state:'hidden'});
  console.log('PASS marquee, clear, reselect and clear via keyboard');
  const route=origin+'/api/projects/'+new URL(page.url()).searchParams.get('project');
  const read=()=>fetch(route).then(r=>r.json());
  const changed=async revision=>{
    for(let i=0;i<250;i++){const doc=await read();if(doc.revision>revision)return doc;await delay(100);}
    throw Error('edit did not commit');
  };
  const rev=(await read()).revision;
  await editor.getByRole('button',{name:'渐变工具',exact:true}).click();
  await page.keyboard.press('Shift+g');
  await page.mouse.click(...point(.4,.45));
  const filled=await changed(rev);
  assert.ok(Object.values(filled.paint.imageDocuments)[0].layers.some(l=>l.strokes?.some(s=>s.flood)));
  console.log('PASS flood fill');
  await editor.getByRole('button',{name:'渐变工具',exact:true}).click();
  await drag();const gradient=await changed(filled.revision);
  assert.ok(Object.values(gradient.paint.imageDocuments)[0].layers.some(l=>l.kind==='gradient'));
  console.log('PASS gradient');
  await page.waitForFunction(c=>c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[3]>0,await canvas.elementHandle());
  await click('assistant-open');
  const assistant=page.locator('#chromove-assistant');
  await assistant.locator('[data-action=prefs]').click();
  await assistant.locator('#agents[open] #agent-list .current').waitFor();
  assert.equal(await assistant.locator('#agent-list .item').count(),1);
  await page.screenshot({path:'test-data/review-1215/settings.png'});
  await assistant.locator('#interaction>summary').click();await assistant.locator('#pace').waitFor();
  assert.deepEqual(errors,[]);console.log('PASS local assistant settings');
}finally{await browser?.close();child.kill();}
