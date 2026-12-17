import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('chromove-uv-eraser-');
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
  page.on('response',async r=>{
    if(r.url().endsWith('/paint/commands')&&!r.ok())console.error('command rejected',r.status(),await r.text());
  });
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
  await page.goto(base+'/paint.html?project='+doc.id);
  page.setDefaultTimeout(18000);
  if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
  const uv=page.getByLabel('UV 画布',{exact:true}),eraser=page.locator('#studio-tools [data-tool=eraser]');
  const row=page.locator('#layers .layer-row').filter({hasText:'弧面校正'}).locator('.layer-select');
  await row.click();await page.locator('[data-canvas=uv]').first().click();await uv.waitFor();
  await page.waitForFunction(()=>document.querySelector('canvas[aria-label="UV 画布"]')?.width>=256);
  const pixel=()=>uv.evaluate(c=>Array.from(c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data));
  const press=async key=>{await page.keyboard.press(key);await delay(300);};
  const shot=async name=>{if(process.env.CHROMOVE_ART_PROOFS)await page.screenshot({path:process.env.CHROMOVE_ART_PROOFS+'/eraser-'+name+'.png'});};
  const clickAt=async(x=.5,y=.5)=>{
    const b=await uv.boundingBox();await page.mouse.click(b.x+x*b.width,b.y+y*b.height);
  };
  const live=async()=>{
    const r=await fetch(base+paint+'/live',{method:'POST',headers,body:JSON.stringify({revision:doc.revision,resolution:256,format:'pbr8'})});
    assert.equal(r.status,200);
    const p=new Uint8Array(await r.arrayBuffer()),k=15*(128*256+128);
    return [...p.slice(k,k+3)];
  };
  try{
    await delay(1200);
    const top=await live();console.log('before',await pixel(),top,layer().maskEnabled);
    await eraser.click();await delay(600);await shot('active');
    console.log('active',await eraser.getAttribute('aria-pressed'),await page.locator('#status').first().textContent());
    assert.equal(await eraser.getAttribute('aria-pressed'),'true');
    assert.equal((await api(route)).revision,doc.revision);
    const lower=doc.paint.layers[0],count=doc.paint.layers.length;
    await clickAt();await saved('erase projected decal');await delay(1400);
    const erased=[56,109,135];
    assert.deepEqual(await live(),erased);
    await until(async()=>JSON.stringify((await pixel()).slice(0,3))===JSON.stringify(erased),'UV canvas erasure');
    await shot('after');
    assert.equal(doc.paint.layers.length,count);assert.deepEqual(doc.paint.layers[0],lower);
    assert.equal(layer().id,original.id);assert.equal(layer().image,original.image);
    assert.deepEqual(layer().projector,projector);
    const stroke=layer().maskStrokes.at(-1);assert.equal(stroke.value,0);assert.ok(stroke.uv);
    if(process.argv.includes('--bake')){
      const request=await fetch(base+paint+'/preview',{method:'POST',headers,body:JSON.stringify({revision:doc.revision})});
      const job=await request.json();assert.ok(request.ok,JSON.stringify(job));
      const result=await until(async()=>{
        const current=await api(route+'/jobs/'+job.id);
        if(current.status==='failed')throw Error(current.error);
        return current.status==='completed'&&current;
      },'4K bake');
      const {default:sharp}=await import('sharp');
      const response=await fetch(new URL(result.colorUrl,base));assert.equal(response.status,200);
      const png=sharp(Buffer.from(await response.arrayBuffer())),meta=await png.metadata();
      assert.deepEqual([meta.width,meta.height],[4096,4096]);
      const at=async left=>Array.from(await png.clone().extract({left,top:2048,width:1,height:1}).removeAlpha().raw().toBuffer());
      assert.deepEqual(await at(2048),erased);
      assert.deepEqual(await at(2210),top);
      console.log('PASS 4K eraser matches UV preview with surrounding pixels intact');
    }
    await press('Control+z');await saved('undo');assert.deepEqual(await live(),top);
    await press('Control+Shift+z');await saved('redo');assert.notDeepEqual(await live(),top);
    await press('h');await press('e');assert.equal(await eraser.getAttribute('aria-pressed'),'true');
    await page.locator('.linked-brush:visible').getByRole('button',{name:'恢复',exact:true}).click();
    await clickAt();await saved('restore');assert.deepEqual(await live(),top);
    console.log('PASS 2D eraser, undo/redo and restore');
    await press('h');
    await page.locator('[data-canvas=both]').first().click();
    await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:45000});
    await uv.waitFor();await delay(900);await eraser.click();await delay(700);
    assert.equal(await eraser.getAttribute('aria-pressed'),'true');
    const b=await uv.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
    await page.mouse.move(x-22,y);await page.mouse.down();
    await page.mouse.move(x+22,y,{steps:16});await page.mouse.up();await saved('dual drag');
    assert.ok(layer().maskStrokes.at(-1).stamps.length>2);
    assert.deepEqual(await live(),erased);
    await page.reload();await row.waitFor();assert.deepEqual(await live(),erased);
    console.log('PASS dual view UV eraser and reload');
    await page.goto('about:blank');
    doc=await api(paint+'/commands',{revision:doc.revision,operations:[
      {op:'add',kind:'decal',patch:{name:'UV 图像',space:'uv',image:original.image,x:.5,y:.5,scale:.7}},
      {op:'add',kind:'paint',patch:{name:'普通画笔'}}
    ]});
    await page.goto(base+'/paint.html?project='+doc.id);
    await page.locator('[data-canvas=uv]').first().click();await uv.waitFor();
    const select=async name=>{
      await page.locator('#layers .layer-row').filter({hasText:name}).locator('.layer-select').first().click();
      await delay(350);
    };
    await select('UV 图像');
    assert.deepEqual(await live(),top);
    await eraser.click();await delay(500);await clickAt();await saved('UV eraser');
    assert.equal(doc.paint.layers.find(l=>l.name==='UV 图像').maskStrokes.at(-1).value,0);
    assert.deepEqual(await live(),erased);
    await select('普通画笔');
    await eraser.click();await delay(500);await clickAt();await saved('paint eraser');
    const painted=()=>doc.paint.layers.find(l=>l.name==='普通画笔');
    assert.ok(painted().strokes.at(-1).erase);assert.ok(!painted().maskStrokes?.length);
    await press('b');await clickAt();await saved('regular brush');
    assert.equal(painted().strokes.at(-1).erase,false);
    assert.deepEqual(errors,[]);console.log('PASS UV decal and paint layer, B restores brush');
  }catch(err){await shot('error');console.error('status',await page.locator('#status').first().textContent());throw err;}
}finally{await browser?.close();server.kill();}
