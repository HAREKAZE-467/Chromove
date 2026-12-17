import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('chromove-2a-');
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
import {panels} from './chromove-slot-fixture.mjs';
try{
  await until(()=>fetch(base+'/api/health').then(res=>res.ok,()=>false),'本地服务');
  const imported=await fetch(base+'/api/projects/gltf-import?name=Panels',{method:'POST',headers:{Origin:base},body:panels()});
  let doc=await imported.json();assert.equal(imported.status,201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';

  const slots=['Shell','Latch','Handle'], layers=(name,d=doc)=>name===d.source.material?d.paint.layers:d.paint.textureSets[name].layers;
  const edit=async(...operations)=>doc=await api(paint+'/commands',{revision:doc.revision,operations});
  const travel=async kind=>doc=await api(paint+'/'+kind,{revision:doc.revision});
  const shot=async(name)=>{
    const r=await fetch(base+paint+'/live',{method:'POST',headers,body:JSON.stringify({revision:doc.revision,textureSet:name,resolution:256,format:'pbr8'})});
    if(!r.ok)throw Error(await r.text());return Buffer.from(await r.arrayBuffer());
  };
  await edit({op:'surface',names:slots,edit:{op:'add',kind:'paint',patch:{name:'连线'}}});
  const line=layers('Shell').at(-1);
  for(const name of slots)assert.equal(layers(name).at(-1).id,line.id);
  const before=await Promise.all(slots.map(shot));
  const stroke={erase:false,radius:.16,opacity:1,hardness:.9,values:{color:'#ff0033',metallic:0,roughness:.5},channels:{color:true,metallic:false,roughness:false},
    stamps:Array.from({length:41},(_,i)=>[(i-20)*.05,0,0,0,-1,0])};
  await edit({op:'stroke',target:'material',stroke,id:line.id});
  const after=await Promise.all(slots.map(shot));
  for(const [i,name] of slots.entries()){
    assert.equal(layers(name).at(-1).strokes.length,1);assert.notDeepEqual(after[i].equals(before[i]),true,name+' missing stroke');
  }
  await travel('undo');for(const [i,name] of slots.entries())assert.ok((await shot(name)).equals(before[i]));
  await travel('redo');for(const [i,name] of slots.entries())assert.ok((await shot(name)).equals(after[i]));
  console.log('PASS linked spatial brush and atomic undo/redo');
  const png='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVR4nO3OMQ0AIBAEsFeCKQwxnQjMQnDAQMLSoXsryXqpzX5rHCUgICAgICAgICAgICAgIPA7sAHTJVpIv2mwBwAAAABJRU5ErkJggg==';
  const img=await api(paint+'/assets',{revision:doc.revision,name:'badge.png',data:png},201);doc=img.document;
  const alt=await api(paint+'/assets',{revision:doc.revision,name:'replacement.png',data:'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKklEQVR4nO3NsQ0AAAjDsP5/Gz/BE3SzlDnOTqp17wAAAAAAAAAAAOCxA1SvLGow048dAAAAAElFTkSuQmCC'},201);
  doc=alt.document;
  assert.notEqual(alt.asset.id,img.asset.id);
  // Verify every individual stack via the same operations used by the UI.
  const original=await Promise.all(slots.map(shot));
  for(const name of slots){
    const inSlot=edit=>({op:'textureSet',name,edit});
    await edit(inSlot({op:'add',kind:'fill',patch:{values:{color:'#885500',metallic:.5,roughness:.35}}}));
    const fill=layers(name).at(-1);
    await edit(inSlot({op:'update',id:fill.id,patch:{maskEnabled:true,maskBase:1}}),
      inSlot({op:'stroke',id:fill.id,target:'mask',stroke:{uv:true,radius:.1,hardness:1,opacity:1,stamps:[[.25,.25]],value:0}}));
    await edit(inSlot({op:'add',kind:'decal',patch:{image:img.asset.id,space:'uv',x:.45,y:.5,scale:.25}}));
    const single=layers(name).at(-1);
    await edit(inSlot({op:'update',id:single.id,patch:{x:.6,rotation:45}}));
    const edited=await shot(name);
    await travel('undo');assert.equal(layers(name).at(-1).x,.45);
    await travel('redo');assert.ok((await shot(name)).equals(edited));
    await edit(inSlot({op:'update',id:single.id,patch:{image:alt.asset.id}}));
    const replaced=await shot(name);
    assert.ok(!edited.equals(replaced),name+' replacement unchanged');
    assert.equal(layers(name).at(-1).rotation,45);
    await travel('undo');assert.ok((await shot(name)).equals(edited));
    await travel('redo');assert.ok((await shot(name)).equals(replaced));
    for(const [i,key] of slots.entries())if(key!==name)assert.ok((await shot(key)).equals(original[i]));
    await edit(inSlot({op:'remove',id:single.id}),inSlot({op:'remove',id:fill.id}));
    assert.ok((await shot(name)).equals(original[slots.indexOf(name)]));
  }
  console.log('PASS three isolated slots, fill, mask, UV transform, replacement, readback, history');
  const projector={center:[0,0,0],normal:[0,-1,0],up:[0,0,1],size:3,depth:1,rotation:0};
  await edit({op:'surface',names:slots,edit:{op:'add',kind:'decal',patch:{name:'badge',image:img.asset.id,projector}}});
  const id=layers('Shell').at(-1).id;
  const change=patch=>({op:'textureSet',name:'Latch',edit:{op:'update',id,patch}});
  await edit(change({projector:{...projector,rotation:15}}));
  for(const name of slots)assert.equal(layers(name).at(-1).projector.rotation,15);
  const projected=await Promise.all(slots.map(shot));
  await edit(change({image:alt.asset.id}));
  for(const [i,name] of slots.entries()){
    assert.equal(layers(name).at(-1).image,alt.asset.id);
    assert.ok(!(await shot(name)).equals(projected[i]),name+' linked replacement unchanged');
  }
  await travel('undo');
  for(const [i,name] of slots.entries())assert.ok((await shot(name)).equals(projected[i]));
  console.log('PASS shared replacement, all three readbacks and single undo');
  await edit(change({reference:true}));assert.ok(layers('Shell').at(-1).reference);
  const {paintInput}=await import('../paint.mjs');
  assert.ok(!paintInput(doc).paint.layers.some(l=>l.id===id));
  await edit(change({visible:false}));
  assert.ok(!paintInput(doc).paint.layers.some(l=>l.id===id));
  const invalid=await fetch(base+paint+'/commands',{method:'POST',headers,body:JSON.stringify({revision:doc.revision,
    operations:[change({visible:true}),{op:'textureSet',name:'Handle',edit:{op:'update',id:'missing',patch:{opacity:.4}}}]})});
  assert.ok(!invalid.ok);assert.deepEqual((await api(route)).paint,doc.paint);
  console.log('PASS projection, reference exclusion and rollback');
  const rejected=async operations=>{
    const r=await fetch(base+paint+'/commands',{method:'POST',headers,body:JSON.stringify({revision:doc.revision,operations})});
    assert.ok(!r.ok);const current=await api(route);
    assert.equal(current.revision,doc.revision);assert.deepEqual(current.paint,doc.paint);
  };
  await edit(change({locked:true}));
  await rejected([change({projector:{...projector,size:1.5}})]);
  await edit(change({locked:false}));
  await rejected([{op:'surface',names:['Shell','missing'],edit:{op:'add',kind:'paint'}}]);
  await edit({op:'surface',names:['Shell','Latch'],edit:{op:'add',kind:'paint'}});
  const subId=layers('Shell').at(-1).id;
  assert.equal(layers('Latch').at(-1).id,subId);
  assert.ok(!layers('Handle').some(l=>l.id===subId));
  await edit({op:'remove',id:subId});assert.ok(!layers('Latch').some(l=>l.id===subId));
  console.log('PASS locked update, invalid recipient, excluded third slot and linked removal');
  if(process.argv.includes('--bake')){
    const bake=async()=>{
      const start=performance.now();
      const response=await fetch(base+paint+'/preview',{method:'POST',headers,body:JSON.stringify({revision:doc.revision})});
      const submitted=await response.json();assert.ok(response.ok,JSON.stringify(submitted));
      for(let k=0;k<1200;k++){
        const job=await api(route+'/jobs/'+submitted.id);
        if(job.status==='failed')throw Error(job.error);
        if(job.status==='completed'){
          console.log('4K bake ms',Math.round(performance.now()-start));
          return slots.map(n=>(n===doc.source.material?job.paintReport:job.textureSetBakes[n].report).files);
        }
        await delay(200);
      }
      throw Error('Bake timeout');
    };
    const a=await bake();
    if(process.argv.includes('--benchmark')){
      const times=[];
      console.log('baseline',new Date().toISOString());
      await delay(5000);
      for(let i=0;i<10;i++){
        // Vary actual pixels in all three sets. Reference visibility alone can hit the disk cache.
        const values={color:'#'+(0x145087+i*0x0d0803).toString(16),roughness:.1+.05*i,metallic:.4};
        await edit(...slots.map(name=>({op:'textureSet',name,edit:{op:'add',kind:'fill',patch:{values}}})));
        const start=performance.now();
        const files=await bake();times.push(Math.round(performance.now()-start));
        assert.deepEqual(files.map(f=>Object.keys(f)),a.map(f=>Object.keys(f)));
        await travel('undo');
        for(const name of slots)assert.equal(layers(name).at(-1).id,id);
      }
      console.log('Measured bake ms',JSON.stringify(times),'files',a.reduce((sum,f)=>sum+Object.keys(f).length,0));
      console.log('idle start',new Date().toISOString());
      await delay(60000);
      console.log('idle end',new Date().toISOString());
    }
    await edit(change({visible:true}));const b=await bake();assert.deepEqual(a,b);
    console.log('PASS independent 4K files unchanged with visible reference',Object.keys(a[0]));
  }
  browser=await chromium.launch({executablePath:process.env.ARACHNE_BROWSER,args:['--enable-gpu','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[];
  page.setDefaultTimeout(12000);page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});
  page.on('response',async r=>{
    if(r.status()===503)errors.push('503 '+r.url());
    if(r.status()>=400)console.error(r.status(),r.url().slice(-110),r.request().postData()?.slice(0,200),(await r.text().catch(()=>'')).slice(0,240));});
  await page.goto(base+'/paint.html?project='+doc.id);
  await page.locator('[data-area-mode=material]').click();
  const view=page.locator('.editor-viewport[data-state=ready]').first();
  await view.waitFor({timeout:25000});
  const open=()=>page.locator('[data-surface-options]:visible').first().click();
  const box=page.locator('dialog.surface-options[open]');
  const act=label=>box.getByRole('button',{name:label,exact:true}).click();
  await open();
  for(const key of slots)await box.locator('input[value="'+key+'"]').check();
  await act('曲面铺贴');
  await open();assert.equal(await box.locator('input:checked').count(),3);
  const revision=doc.revision;
  await act('新建绘画层');
  await until(async()=>{doc=await api(route);return doc.revision>revision;},'界面新建跨组图层');
  const brush=layers('Shell').at(-1).id;
  assert.ok(brush.startsWith('surface-'));await box.waitFor({state:'hidden'});
  await page.waitForTimeout(800);
  const r=await view.boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2;
  const frames=await page.evaluate(async()=>{const a=[];for(let i=0;i<31;i++)a.push(await new Promise(requestAnimationFrame));return a.slice(1).map((v,i)=>v-a[i]).sort((a,b)=>a-b);});
  console.log('rAF ms p50/p95',frames[14],frames[28]);
  await page.mouse.move(x-20,y);await page.mouse.down();await page.mouse.move(x+20,y,{steps:5});
  await page.keyboard.press('Escape');await page.mouse.up();
  await delay(250);assert.equal((await api(route)).revision,doc.revision);
  await open();await act('画笔');await box.waitFor({state:'hidden'});
  console.log('PASS cancelled linked stroke left the revision unchanged');
  const start=performance.now();
  await page.mouse.move(x-30,y);await page.mouse.down();await page.mouse.move(x+30,y,{steps:8});await page.mouse.up();
  await until(async()=>{doc=await api(route);return doc.revision>revision+1;},'实机笔触');
  for(const name of slots)assert.ok(layers(name).find(l=>l.id===brush).strokes.length);
  console.log('PASS interactive 3-group stroke, drag through readback ms',Math.round(performance.now()-start));
  if(process.argv.includes('--benchmark')){
    const times=[];
    for(let i=0;i<20;i++){
      const before=doc.revision,offset=i-10,t=performance.now();
      await page.mouse.move(x-30,y+offset);await page.mouse.down();await page.mouse.move(x+30,y+offset,{steps:8});await page.mouse.up();
      await until(async()=>{doc=await api(route);return doc.revision>before;},'笔触回读');
      times.push(Math.round(performance.now()-t));await delay(280);
    }
    console.log('Measured stroke ms',JSON.stringify(times));
  }
  await page.keyboard.press('Escape');await open();await act('检查当前组');
  await page.waitForFunction(()=>{let p=document.querySelector('.surface-options section');return p?.textContent&&!p.textContent.includes('检查 256');});
  await act('关闭');assert.deepEqual(errors,[]);
  async function updated(label,action){
    const prev=doc.revision;
    await action();
    await until(async()=>{doc=await api(route);return doc.revision>prev;},label);
    await delay(300);
  }
  const drop=async(target)=>target.evaluate((el,{id,projectId,revision})=>{
    const transfer=new DataTransfer();
    transfer.setData('application/x-arachne-asset',id);
    transfer.setData('application/x-arachne-asset-origin',JSON.stringify({projectId,revision}));
    const b=el.getBoundingClientRect();
    for(const type of ['dragover','drop'])el.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,
      dataTransfer:transfer,clientX:b.x+b.width/2,clientY:b.y+b.height/2}));
  },{id:img.asset.id,projectId:doc.id,revision:doc.revision});
  await updated('三组放置',()=>drop(view.locator('canvas').first()));
  const badge=layers('Shell').at(-1);
  assert.ok(badge.projector);
  for(const key of slots)assert.equal(layers(key).at(-1).id,badge.id);
  await open();for(const key of slots)await box.locator('input[value="'+key+'"]').uncheck();
  await act('UV 排版');
  await page.locator('[data-canvas=both]').click();
  const uv=page.getByLabel('UV 画布',{exact:true});
  await uv.waitFor();
  if(!await page.locator('.texture-set-editor').first().isVisible())await page.locator('#open-texture-sets').evaluate(b=>b.click());
  const group=name=>page.locator('.texture-set-row[aria-label="'+name+'"]').first().click();
  await group('Latch');await delay(500);
  const untouched=structuredClone(layers('Shell'));
  await updated('附加组 UV 放置',()=>drop(uv));
  const decal=layers('Latch').at(-1);assert.equal(decal.space,'uv');
  assert.deepEqual(layers('Shell'),untouched);
  const frame=page.locator('.editor-image-stage .surface-direct');
  async function startTransform(){
    await uv.focus();await page.keyboard.press('Control+t');await frame.waitFor();
    assert.equal(await box.isVisible(),false);
  }
  async function dragHandle(el,dx,dy){
    const b=await el.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
    await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(x+dx,y+dy,{steps:5});await page.mouse.up();
  }
  const outside=async()=>{
    const b=await frame.boundingBox();await page.mouse.click(b.x+b.width-16,b.y+24);
  };
  const adjust=async()=>{
    await startTransform();
    const before=await frame.locator('polygon').getAttribute('points');
    await dragHandle(frame.getByLabel('右下缩放手柄'),16,16);
    const scaled=await frame.locator('polygon').getAttribute('points');assert.notEqual(scaled,before);
    await dragHandle(frame.getByLabel('旋转手柄'),20,0);
    assert.notEqual(await frame.locator('polygon').getAttribute('points'),scaled);
  };
  await adjust();
  await page.keyboard.press('Escape');await frame.waitFor({state:'hidden'});
  assert.equal((await api(route)).revision,doc.revision);
  await adjust();await updated('变换',outside);
  const saved=layers('Latch').at(-1);
  assert.ok(saved.scale>.25&&Math.abs(saved.rotation)>1);
  const setU=async value=>{
    await startTransform();
    const bounds=await uv.boundingBox();
    await dragHandle(frame.locator('polygon'),(Number(value)-layers('Latch').at(-1).x)*bounds.width,0);
    await updated('定位测试',outside);
    assert.ok(Math.abs(layers('Latch').at(-1).x-Number(value))<.01);
  };
  await setU('0.08');
  await open();await act('检查当前组');
  await box.getByRole('button',{name:/贴花越界风险/}).first().click();
  // The feedback container is a zero-sized anchor. Its label is positioned absolutely.
  const labels=page.locator('.surface-feedback span:visible');
  await page.waitForFunction(()=>[...document.querySelectorAll('.surface-feedback span')].filter(e=>e.getClientRects().length).length===2);
  assert.match(await page.locator('.editor-image-stage .surface-feedback span:visible').first().innerText(),/贴花越界风险/);
  assert.match(await view.locator('.surface-feedback span:visible').first().innerText(),/贴花越界风险|当前视角无可见落点/);
  await open();await act('清除定位');assert.equal(await labels.count(),0);
  await setU('0.5');
  console.log('PASS out-of-bounds decal linked markers and clear');
  await open();await act('编辑内容');await page.getByRole('button',{name:'原位回贴',exact:true}).first().waitFor();
  await page.getByRole('button',{name:'原位回贴',exact:true}).first().click();
  await view.waitFor();await delay(1000);doc=await api(route);
  assert.equal(layers('Latch').at(-1).id,decal.id);assert.equal(layers('Latch').at(-1).rotation,saved.rotation);
  await page.reload();await view.waitFor();doc=await api(route);assert.deepEqual(layers('Shell'),untouched);
  assert.deepEqual(errors,[]);
  console.log('PASS 3D linked placement, secondary UV drop, Ctrl+T, cancel, rotation, artwork return and reload');
}finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}




