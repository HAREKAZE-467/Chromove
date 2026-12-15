import fs from 'node:fs/promises';
import sharp from 'sharp';
import {unzipSync} from 'three/addons/libs/fflate.module.js';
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
  env:{...process.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',PYTHONDONTWRITEBYTECODE:'1'}});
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
  page.setDefaultTimeout(18000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});
  page.on('console',m=>{if(m.type()==='error'||m.type()==='log')console.log(m.text().slice(0,230));});
  await page.goto(base+'/paint.html?project='+doc.id);
  await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:36000});
  const dialog=page.locator('.photo-studio[open]');
  const click=name=>dialog.getByRole('button',{name,exact:true}).click();
  const field=name=>dialog.getByLabel(name,{exact:true});
  const message=async()=>dialog.locator('output').innerText({timeout:1300}).catch(()=>'');
  const waitFor=regex=>until(async()=>{
    const note=await message();if(note.includes('可重试'))throw Error(note);
    return regex.test(note);
  },'摄影棚 '+regex);
  const open=async()=>{
    await page.locator('.paint-menu summary').getByText('渲染',{exact:true}).click();
    await page.locator('#open-photo-studio').click();
    await dialog.waitFor();
  };
  let models=0;
  page.on('request',req=>{if(req.url().endsWith('/paint/model-glb'))models++;});
  async function commit(title){
    await click(title);
    await until(async()=>{
      if(!await dialog.count())return true;
      const text=await message();if(text.includes('可重试'))throw Error(text);
    },'摄影棚保存');
    doc=await read();return doc.paint.modelViews;
  }
  await open();
  await waitFor(/已试拍/);
  for(const [width,height] of [[1280,720],[960,630],[1410,910]]){
    await page.setViewportSize({width,height});
    assert.ok(await dialog.evaluate(d=>{
      const footer=d.querySelector('footer');
      return d.scrollHeight<=d.clientHeight+1&&footer.scrollHeight<=footer.clientHeight+1;
    }),'摄影棚操作区必须完整可见 '+width+' × '+height);
  }
  const before=doc.revision;
  await click('关闭');
  assert.equal((await read()).revision,before);
  await open();await waitFor(/已试拍/);
  await field('出图边长').selectOption('512');
  const [first]=await commit('置入画布');
  const {documentId,layerId}=first;
  const drawing=()=>doc.paint.imageDocuments[documentId];
  const layer=id=>drawing().layers.find(l=>l.id===id);
  assert.equal(drawing().layers.length,3);
  assert.ok(first.shadowAsset&&first.asset!==first.shadowAsset);
  const selectTask=task=>page.locator('[data-export="'+task+'"]').click();
  const panel=page.locator('#purpose-options');
  const pick=label=>panel.getByLabel(label,{exact:true});
  async function download(){
    const link=page.waitForEvent('download',{timeout:90000});
    link.catch(()=>{});
    await page.locator('#purpose-save').click();
    await until(async()=>{
      // Read both in one browser turn. The save button resets as verification finishes.
      const [text,button]=await panel.evaluate(p=>[p.querySelector('output').innerText,document.querySelector('#purpose-save').innerText]);
      if(text.includes('回读通过'))return true;
      if(button.includes('导出所选内容'))throw Error(text);
    },'导出');
    return fs.readFile(await (await link).path());
  }
  await page.locator('#open-artboards').evaluate(b=>b.click());
  const editor=page.locator('.board-studio');
  await editor.getByLabel('标题',{exact:true}).fill('橙色样品');
  await editor.getByLabel('透明底',{exact:true}).check();
  await editor.getByRole('button',{name:/竖版/}).click();
  assert.equal(await editor.locator('canvas').getAttribute('height'),'1350');
  assert.equal(await editor.locator('.board-tabs input:checked').count(),3);
  await editor.getByRole('button',{name:/横版/}).click();
  await delay(1200);await editor.screenshot({path:'test-data/board-studio.png'});
  const result=page.waitForResponse(r=>r.url().endsWith('/paint/artboards'));
  await editor.getByText('创建画板',{exact:true}).click();
  const response=await result,created=await response.json();
  assert.equal(response.status(),200,created.error);
  await editor.waitFor({state:'hidden'});
  doc=await read();
  const boards=created.ids;
  assert.equal(boards.length,3);
  const docs=()=>doc.paint.imageDocuments;
  for(const id of boards){
    const layers=docs()[id].layers;
    assert.equal(layers.find(l=>l.embedded).embedded.documentId,documentId);
    assert.equal(layers.find(l=>l.text).text.content,'橙色样品');
  }
  const openOutput=async task=>{
    await page.locator('#open-delivery').evaluate(b=>b.click());
    if(await page.locator('#export-more[aria-expanded=false]').isVisible())await page.locator('#export-more').click();
    await selectTask(task);
  };
  await openOutput('boards');
  await page.locator('#delivery-dialog').screenshot({path:'test-data/boards-output.png'});
  const zip=unzipSync(await download());
  const files=JSON.parse(Buffer.from(zip['manifest.json'])).files;
  assert.equal(files.length,3);
  const outputs=async id=>{
    const r=await fetch(base+paint+'/image-export',{method:'POST',headers,body:JSON.stringify({revision:doc.revision,documentId:id,outputSpace:'srgb'})});
    assert.equal(r.status,200);return Buffer.from(await r.arrayBuffer());
  };
  const beforePixels=[];
  for(const [i,id] of boards.entries()){
    const f=files[i],b=Buffer.from(zip[f.file]),image=sharp(b),meta=await image.metadata();
    assert.deepEqual([meta.width,meta.height],[[1920,1080],[1080,1350],[1080,1080]][i]);
    assert.deepEqual(f.fonts,['sourceHan']);
    const raw=await image.ensureAlpha().raw().toBuffer();
    assert.equal(raw[3],0);
    let orange=0,title=0;
    for(let p=0;p<raw.length;p+=4)if(raw[p+3]>230){
      if(raw[p]>180&&raw[p+2]<140)orange++;
      if(raw[p]>210&&raw[p+2]>200&&p<raw.length*.45)title++;
    }
    assert.ok(orange>10000&&title>500,'构图与标题 '+orange+' / '+title);
    await image.resize(600).png().toFile('test-data/w18-'+i+'.png');
    beforePixels.push(b);
  }
  await selectTask('image');
  assert.equal((await sharp(await download()).metadata()).width,1920);
  await page.locator('#close-delivery').click();
  console.log('PASS 工作台三画板、单图、批量 PNG 回读尺寸、标题、字体与透明像素');
  const request={source:documentId,second:documentId,formats:['wide'],template:'poster',alignment:'left',fit:'contain',
    title:'橙色样品',subtitle:'CHROMOVE   /   01',independent:true,transparent:true,background:'#202226',accent:'#df925c'};
  const copy=await api(paint+'/artboards',{...request,revision:doc.revision});
  doc=copy.document;const independent=copy.ids[0];
  const frozen=await outputs(independent);
  assert.notEqual(docs()[independent].layers.find(l=>l.embedded).embedded.documentId,documentId);
  const old=boards.map(id=>docs()[id]);
  await commands({op:'image',documentId,action:'updateLayer',layerId,patch:{rotation:46,x:.508}});
  for(const [i,id] of boards.entries()){
    assert.deepEqual(docs()[id],old[i]);
    assert.ok(!(await outputs(id)).equals(beforePixels[i]),'源稿改动必须刷新 '+id);
  }
  assert.deepEqual(doc.paint.modelViews,[first]);assert.ok((await outputs(independent)).equals(frozen));
  console.log('PASS 一次改稿刷新三画板，标题与机位保持，独立副本不跟随');
  for(const template of ['compare','product','card']){
    const result=await api(paint+'/artboards',{...request,revision:doc.revision,template,formats:['wide','tall','square'],independent:false,
      alignment:'center',transparent:false,fit:'cover'});
    doc=result.document;
    for(const id of result.ids){
      const b=await outputs(id);assert.ok(b.length>2000);
      assert.ok(docs()[id].layers.some(l=>l.clipped));
    }
  }
  await api(paint+'/artboards',{...request,source:'missing',revision:doc.revision},400);
  assert.equal((await read()).revision,doc.revision);
  console.log('PASS 四类样板 × 三种尺寸、细节、剪贴、对齐、缺失源稿拦截');
  const job=await api(paint+'/backup',{revision:doc.revision,requestId:crypto.randomUUID()},202);
  const archive=await until(async()=>{
    const status=await api(route+'/jobs/'+job.id);
    if(status.status==='failed')throw Error(status.error);
    return status.status==='completed'&&status.archiveUrl;
  },'分享');
  const migration=await api(route+'/jobs/'+job.id+'/migration',{revision:doc.revision});
  for(const path of [archive,migration.url]){
    const r=await fetch(base+'/api/projects/paint-import',{method:'POST',headers:{Origin:base,'Content-Type':'application/zip'},
      body:await (await fetch(base+path)).arrayBuffer()});
    const restored=await r.json();assert.equal(r.status,201,restored.error);
    assert.deepEqual(restored.paint.modelViews,doc.paint.modelViews);
    assert.deepEqual(restored.paint.imageDocuments,doc.paint.imageDocuments);
    const r2=await fetch(base+'/api/projects/'+restored.id+'/paint/image-export',{method:'POST',headers,
      body:JSON.stringify({revision:restored.revision,documentId:boards[0],outputSpace:'srgb'})});
    assert.ok(Buffer.from(await r2.arrayBuffer()).equals(await outputs(boards[0])));
  }
  assert.deepEqual(errors,[]);
  console.log('PASS ARCD 和个人 ZIP 重开核对源稿关联、模型视图、图层与导出像素');
}finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}


