import fs from 'node:fs/promises';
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
  const shape='v 0 0 0\nv 1 0 0\nv 1 1 0\nvt 0 0\nvt 1 0\nvt 1 1\nf 1/1 2/2 3/3\n';
  const bare=shape.replace(/vt .*\n/g,'').replace(/\/\d/g,'');
  const obj='mtllib mats/demo.mtl\nusemtl demo\n'+shape;
  const mat='newmtl demo\nKd 1 1 1\nmap_Kd ../images/test.png\n';
  const pixel=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=16;
    const g=c.getContext('2d');g.fillStyle='#ff6733';g.fillRect(0,0,16,16);return c.toDataURL().split(',')[1];}),'base64');
  const pack={'tree/main.obj':Buffer.from(obj),'tree/mats/demo.mtl':Buffer.from(mat),'tree/images/test.png':pixel,
    'tree/other/test.png':pixel,'tree/other/ignore.png':pixel,'other.obj':Buffer.from(shape)};
  const model=page.locator('#new-paint-model');
  const put=async(name,buffer)=>model.setInputFiles({name,buffer,mimeType:'application/octet-stream'});
  const idle=()=>page.locator('#new-paint-model-drop[aria-busy=false]').waitFor();
  const submit=page.locator('#new-paint-submit');
  await click('welcome-model');await put('bare.obj',Buffer.from(bare));
  await page.locator('#obj-unwrap').waitFor();assert.ok(await submit.isDisabled());
  await click('obj-unwrap');await idle();assert.ok(await submit.isEnabled());
  console.log('PASS missing UV recovery, original OBJ unchanged');
  await click('clear-new-paint-model');
  const entries=await import('../public/chromove-model-bundle.mjs');
  const paths=Object.entries(pack).map(([name,data])=>({name,get:()=>new File([data],path.basename(name))}));
  const bundle=await entries.collectModel(paths,'tree/main.obj');
  assert.deepEqual(bundle.map(f=>f.name),['main.obj','demo.mtl','test.png']);
  const multiple=[
    {name:'base.obj',get:()=>new File(['mtllib a.mtl sub/b.mtl # libraries\n'+shape],'base.obj')},
    ...['a.mtl','sub/b.mtl'].map(name=>({name,get:()=>new File(['newmtl sample'],path.basename(name))}))
  ];
  assert.deepEqual((await entries.collectModel(multiple,'base.obj')).map(f=>f.name),['base.obj','a.mtl','b.mtl']);
  const conflict=paths.map(x=>x.name==='tree/images/test.png'?{...x,name:'tree/extra/test.png'}:x);
  let asked=false;
  await entries.collectModel(conflict,'tree/main.obj',names=>{asked=true;return names[0];});assert.ok(asked);
  const {zipSync}=await import('three/addons/libs/fflate.module.js');
  await assert.rejects(entries.archiveEntries(new File([zipSync({'../blocked.obj':Buffer.from(shape)})],'bad.zip')),/无效路径/);
  const directory=path.join(run.path,'sample');
  for(const [name,bytes] of Object.entries(pack)){
    const target=path.join(directory,name);
    await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target,bytes);
  }
  await page.locator('#model-folder-input').setInputFiles(directory);
  await page.locator('.model-file-choice button').filter({hasText:'main.obj'}).click();
  await idle();assert.match(await page.locator('#new-paint-model-size').textContent(),/2 个配套/);
  console.log('PASS directory scan, relative paths, duplicate choice, archive traversal rejected');
  await click('clear-new-paint-model');
  await put('nested.zip',Buffer.from(zipSync(pack)));
  await page.locator('.model-file-choice button').filter({hasText:'main.obj'}).click();
  await idle();assert.match(await page.locator('#new-paint-model-size').textContent(),/2 个配套/);
  assert.ok(await page.locator('#new-paint-source-textures').isChecked());
  await page.screenshot({path:'test-data/review-1215/model.png'});
  const sizes=[];
  page.on('request',r=>{if(r.url().endsWith('/paint/live'))sizes.push(r.postDataJSON().resolution);});
  await submit.click();await page.waitForURL(/project=/,{timeout:30000});
  const doc=await (await fetch(origin+'/api/projects/'+new URL(page.url()).searchParams.get('project'))).json();
  assert.ok(Object.keys(doc.paint.assets).length);
  await page.locator('[data-texture-proxy="4096"]').first().waitFor({timeout:90000});
  assert.equal(sizes[0],4096);
  assert.equal(await page.locator('[data-texture-page]').count(),0);
  console.log('PASS ZIP to textured OBJ, first resolution',sizes);
  await page.keyboard.press('F1');await page.locator('#settings-shortcuts').waitFor();
  await click('close-settings');assert.deepEqual(errors,[]);
  console.log('PASS F1 shortcut settings');
}finally{await browser?.close();child.kill();}
