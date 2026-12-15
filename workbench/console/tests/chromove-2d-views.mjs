import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('chromove-views-');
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
  page.on('response',async r=>{if(r.status()>=400)console.error(r.status(),r.url().slice(-110),r.request().postData()?.slice(0,160),(await r.text().catch(()=>'')).slice(0,200));});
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
  const pixels=asset=>page.evaluate(async url=>{
    const bytes=await (await fetch(url)).blob(),img=await createImageBitmap(bytes);
    const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
    const g=canvas.getContext('2d');g.drawImage(img,0,0);img.close();
    const data=g.getImageData(0,0,canvas.width,canvas.height).data;
    let alpha=0,edges=0,orange=0;
    for(let i=0;i<data.length;i+=4){
      if(data[i+3]>0)alpha++;
      if(data[i+3]>0&&data[i+3]<255)edges++;
      if(data[i+3]>230&&data[i]>data[i+1]+20)orange++;
    }
    return {alpha,edges,orange,corner:data[3],size:canvas.width};
  },paint+'/assets/'+asset);
  const ink=await pixels(first.asset),shade=await pixels(first.shadowAsset);
  console.log('实模与投影',ink,shade);
  assert.equal(ink.corner,0);assert.ok(ink.orange>1000&&ink.edges>40&&ink.size===512);
  assert.ok(shade.alpha>500&&shade.corner===0);
  const subject=page.locator('.document-layer-select[title*="双击调整模型机位"]').filter({visible:true}).first();
  const cached=async()=>{
    const n=models;
    await subject.dblclick();await dialog.waitFor();
    await waitFor(/无需重绘/);
    assert.equal(models,n);
  };
  await cached();
  await click('侧视');await field('灯光').selectOption('daylight');
  await field('焦距').fill('45');await field('透明背景').uncheck();
  await waitFor(/已试拍/);
  const [,second]=await commit('另存机位');
  assert.notEqual(second.asset,first.asset);assert.notEqual(second.shadowId,first.shadowId);
  assert.equal(second.settings.lens,45);assert.equal(second.settings.yaw,90);
  assert.equal(second.settings.rig,'daylight');assert.equal((await pixels(second.backgroundAsset)).corner,255);
  assert.deepEqual(doc.paint.modelViews[0],first);
  console.log('PASS 真实模型、独立投影、透明边缘、两个机位与双击读缓存');
  const op={op:'image',documentId};
  await commands({...op,action:'updateLayer',layerId,patch:{x:.43,y:.51,scale:.19,rotation:12}});
  const title=await api(paint+'/text',{revision:doc.revision,documentId,patchStyle:true,
    text:{content:'STUDIO 01'},placement:{x:.5,y:.47}},201);
  doc=title.document;
  assert.equal(layer(title.layerId).text.content,'STUDIO 01');
  const probe=async v=>api(paint+'/model-view',{action:'check',revision:doc.revision,settings:v.settings});
  assert.equal((await probe(first)).key,first.key);
  const pose=layer(layerId);
  await commands({...op,action:'updateLayer',layerId:title.layerId,patch:{x:.53,y:.46}});
  assert.equal(layer(title.layerId).x,.53);
  assert.equal((await probe(first)).key,first.key);
  await commands({op:'update',id:doc.paint.layers[0].id,patch:{values:{color:'#096ec6',roughness:.6,metallic:.3}}});
  assert.notEqual((await probe(first)).key,first.key);
  const old=doc;
  await page.reload();await page.locator('#workspace:visible').waitFor();await open();
  await field('机位').selectOption(layerId);
  await waitFor(/已试拍/);
  let failed=false;
  const inject=async r=>{
    if(!failed&&r.request().postDataJSON().action==='save'){
      failed=true;return r.fulfill({status:400,json:{error:'模拟写入失败'}});
    }
    return r.continue();
  };
  await page.route('**/paint/model-view',inject);
  await click('更新原图层');
  await until(async()=>failed&&(await message()).includes('可重试'),'失败提示');
  assert.deepEqual((await read()).paint.modelViews,old.paint.modelViews);
  await page.unroute('**/paint/model-view',inject);
  const [updated]=await commit('更新原图层');
  assert.equal(updated.layerId,first.layerId);assert.notEqual(updated.asset,first.asset);
  assert.equal((await pixels(updated.asset)).orange,0);
  assert.equal(layer(title.layerId).text.content,'STUDIO 01');assert.equal(layer(title.layerId).x,.53);
  for(const k of ['id','x','y','scale','rotation','parentId'])assert.equal(layer(layerId)[k],pose[k]);
  assert.deepEqual(doc.paint.modelViews[1],second);
  const undo=await api(paint+'/undo',{revision:doc.revision});
  assert.deepEqual(undo.paint.modelViews,old.paint.modelViews);
  doc=await api(paint+'/redo',{revision:undo.revision});
  assert.deepEqual(doc.paint.modelViews[0],updated);
  console.log('PASS 标题不触发重绘，改涂装刷新主体，排版和第二机位保留，撤销重做');
  const job=await api(paint+'/backup',{revision:doc.revision,requestId:crypto.randomUUID()},202);
  const archive=await until(async()=>{
    const status=await api(route+'/jobs/'+job.id);
    if(status.status==='failed')throw Error(status.error);
    return status.status==='completed'&&status.archiveUrl;
  },'迁移');
  const copy=await fetch(base+'/api/projects/paint-import',{method:'POST',headers:{Origin:base,'Content-Type':'application/zip'},
    body:await (await fetch(base+archive)).arrayBuffer()});
  const restored=await copy.json();
  assert.equal(copy.status,201,JSON.stringify(restored).slice(0,360));
  assert.deepEqual(restored.paint.modelViews,doc.paint.modelViews);
  assert.deepEqual(restored.paint.imageDocuments[documentId].layers,drawing().layers);
  assert.deepEqual(errors,[]);
  console.log('PASS 工程迁移恢复机位与画布图层');
  if(process.argv.includes('--4k')){
    doc=await read();
    const view=await page.evaluate(async doc=>{
      const {createStudio}=await import('./chromove-studio-renderer.mjs');
      const {defaults}=await import('./chromove-model-layers.mjs');
      const settings={...defaults,size:4096};
      const studio=await createStudio(doc,settings,new AbortController().signal);
      async function post(body){
        const r=await fetch('/api/projects/'+doc.id+'/paint/model-view',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({revision:doc.revision,settings,...body})});
        const data=await r.json();if(!r.ok)throw Error(data.error);return data;
      }
      try{
        const {key}=await post({action:'check'});
        const result=await post({action:'save',key,...studio.freeze(settings)});
        return result.view;
      }finally{studio.dispose();}
    },doc);
    const body=await pixels(view.asset),shadow=await pixels(view.shadowAsset);
    assert.equal(body.size,4096);assert.equal(shadow.size,4096);
    assert.ok(body.corner===0&&body.edges>100&&shadow.alpha>500&&shadow.corner===0);
    console.log('PASS 4096 × 4096 工程回读，主体、独立投影、半透明边缘和透明角落');
  }

}finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}

