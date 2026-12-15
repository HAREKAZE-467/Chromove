// SPDX-License-Identifier: GPL-3.0-only
import {configureAPI} from '../creative-service.mjs';
import {createTestRun} from './test-run-directory.mjs';
import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
await using run=await createTestRun('chromove-model-shell-');
const env={...process.env,ARACHNE_USER_DATA_DIR:run.path,CHROMOVE_NODE:process.execPath};
delete env.ELECTRON_RUN_AS_NODE;
await configureAPI(run.path,{base:'https://example.invalid/v1',llm:'synthetic-text',image:'synthetic-image',
  secret:'testonly-'+crypto.randomUUID()},async()=>true);
const desktop=await _electron.launch({executablePath:env.CHROMOVE_ELECTRON,env,timeout:60000,
  args:[path.resolve('release-support/windows/main.mjs'),'--user-data-dir='+path.join(run.path,'web-profile'),
    '--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  const page=await desktop.firstWindow({timeout:60000});
  page.setDefaultTimeout(30000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.locator('#welcome-model').waitFor();
  const catalog=await page.evaluate(async()=>(await fetch('/api/automation/creative',{method:'POST',
    headers:{'Content-Type':'application/json','X-Chromove-Workspace':'images'},
    body:JSON.stringify({action:'catalog',owner:crypto.randomUUID()})})).json());
  assert.equal(catalog.services[0]?.models.generate,'synthetic-image');
  assert.equal(catalog.services[0]?.models.chat,'synthetic-text');
  console.log('PASS source desktop loads confirmed profile with no model request');
  const source=path.join(run.path,'sample');
  await fs.mkdir(path.join(source,'sub','maps'),{recursive:true});
  await fs.writeFile(path.join(source,'model.obj'),'mtllib model.mtl\nv 0 0 0\nv 1 0 0\nv 1 1 0\nvt 0 0\nvt 1 0\nvt 1 1\nusemtl paint\nf 1/1 2/2 3/3\n');
  await fs.writeFile(path.join(source,'sub','model.mtl'),'newmtl paint\nmap_Kd surface.png\n');
  const pixels=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=c.height=64;
    const g=c.getContext('2d');g.fillStyle='#107aba';g.fillRect(0,0,64,64);
    return c.toDataURL().split(',')[1];
  });
  await fs.writeFile(path.join(source,'sub','maps','surface.png'),Buffer.from(pixels,'base64'));
  await desktop.evaluate(({dialog},file)=>{
    const original=dialog.showOpenDialog;
    dialog.showOpenDialog=async()=>{dialog.showOpenDialog=original;return {canceled:false,filePaths:[file]};};
  },path.join(source,'model.obj'));
  await page.bringToFront();await page.click('#welcome-model');
  await page.locator('#new-paint-model-size').filter({hasText:'2 个配套文件'}).waitFor();
  await page.click('#clear-new-paint-model');
  await page.evaluate(()=>{
    const input=document.createElement('input');input.type='file';input.id='test-drop';input.hidden=true;
    input.onchange=()=>{
      const dataTransfer=new DataTransfer();dataTransfer.items.add(input.files[0]);
      document.querySelector('#new-paint-model-drop').dispatchEvent(new DragEvent('drop',{dataTransfer,bubbles:true,cancelable:true}));
      input.remove();
    };
    document.body.append(input);
  });
  await page.locator('#test-drop').setInputFiles(path.join(source,'model.obj'));
  await page.locator('#new-paint-model-size').filter({hasText:'2 个配套文件'}).waitFor();
  console.log('PASS desktop drop automatic lookup');
  await page.screenshot({path:'test-data/review-1215/desktop-obj.png'});
  await page.click('#new-paint-submit');
  await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:65000});
  await page.locator('[data-texture-proxy="4096"]').first().waitFor({timeout:90000});
  await page.screenshot({path:'test-data/review-1215/desktop.png'});
  await page.keyboard.press('F1');await page.locator('#settings-shortcuts').waitFor();
  await page.click('#settings-tab-storage');
  await page.locator('#storage-fields').waitFor();
  await page.locator('#storage-limit').selectOption('2');
  await page.locator('#storage-reserve').fill('3');
  await page.click('#cancel-settings');
  await page.keyboard.press('Control+,');
  await page.locator('#storage-fields').waitFor();
  assert.equal(await page.locator('#storage-limit').inputValue(),'1');
  await page.locator('#storage-limit').selectOption('2');
  await page.locator('#storage-reserve').fill('3');
  const dir=path.join(run.path,'scratch');
  await fs.mkdir(dir);
  await desktop.evaluate(({dialog},file)=>{
    const original=dialog.showOpenDialog;
    dialog.showOpenDialog=async()=>{dialog.showOpenDialog=original;return {canceled:false,filePaths:[file]};};
  },dir);
  await page.click('#storage-add');
  await page.locator('#storage-list button').waitFor();
  await page.click('#save-settings');
  await page.locator('#settings-dialog').waitFor({state:'hidden'});
  await page.keyboard.press('Control+,');
  await page.locator('#storage-list button').waitFor();
  assert.equal(await page.locator('#storage-limit').inputValue(),'2');
  console.log('PASS cancelled edits, native directory picker, single save and restored cache preferences');
  assert.doesNotMatch(await page.locator('#settings-save-state').innerText(),/未保存/);
  const prefs=JSON.parse(await fs.readFile(path.join(run.path,'storage-settings.json'),'utf8'));
  assert.deepEqual(prefs.drives,[await fs.realpath(dir)]);assert.equal(prefs.limit,2);assert.equal(prefs.reserve,3);
  await page.screenshot({path:'test-data/review-1215/storage.png'});
  await page.click('#close-settings');
  assert.deepEqual(errors,[]);
  console.log('PASS Electron source, OBJ automatic MTL + nested image, full texture and settings');
}finally{
  await desktop.evaluate(({app})=>app.exit(0)).catch(()=>{});
  await desktop.close().catch(()=>{});
}
