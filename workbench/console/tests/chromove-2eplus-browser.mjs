import assert from 'node:assert/strict';
import {primitiveGlb} from '../primitive-model.mjs';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('chromove-panel-');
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
  await until(()=>fetch(base+'/api/health').then(res=>res.ok,()=>false),'服务');
  const initial=await api('/api/projects',{workflowType:'pbr_paint',modelTemplate:'plane',name:'通道检查',workingColorSpace:'srgb'},201);
  const root='/api/projects/'+initial.id;
  const source=await api(root+'/paint/commands',{revision:initial.revision,operations:[
    {op:'add',kind:'fill',patch:{name:'颜色对照',values:{color:'#ff1400',metallic:0,roughness:.4},maskEnabled:true,maskBase:0}},
    {op:'image',action:'create',documentId:'sample',patch:{width:256,height:256,name:'通道测试'}},
    {op:'image',action:'addLayer',documentId:'sample',layerId:'base',kind:'pixel',patch:{name:'原图'}}
  ]});
  browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1366,height:820}}),errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});
  page.on('response',async r=>{if(r.status()>=400)console.error(r.status(),r.url().split('?')[0],(await r.text().catch(()=>'')).slice(0,120));});
  page.setDefaultTimeout(30000);
  try{
    await page.goto(base+'/paint.html?project='+initial.id);
    const layer=page.locator('#layers .layer-row').first();
    await layer.locator('.layer-mask').click();
    for(const width of [1366,980]){
      await page.setViewportSize({width,height:800});
      const [a,b,c]=await layer.evaluate(el=>['.layer-visibility','.layer-thumbs','.layer-select'].map(sel=>{
        const {x,right,width}=el.querySelector(sel).getBoundingClientRect();return {x,right,width};
      }));
      assert.ok(a.right<=b.x+1&&b.right<=c.x+1&&c.width>32,JSON.stringify({a,b,c}));
    }
    await page.setViewportSize({width:1366,height:820});
    await page.mouse.move(20,20);
    const compare=page.getByRole('button',{name:'蒙版对比',exact:true});
    await compare.click();
    const dialog=page.locator('.mask-comparison');
    await dialog.waitFor();
    await page.waitForFunction(()=>{
      const pixels=[...document.querySelectorAll('.mask-comparison canvas')].map(c=>c.getContext('2d').getImageData(256,256,1,1).data[0]);
      return pixels.length===2&&pixels[0]!==pixels[1];
    });
    await dialog.locator('input[type=range]').press('ArrowRight');
    await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
    assert.equal((await api(root)).revision,source.revision);
    console.log('PASS layers fit 1366/980, mask compare distinct pixels, zero writes');
    await page.locator('[data-area-mode=drawing]').click();
    await page.locator('.document-channels-toggle:visible').click();
    const panel=page.locator('.document-channels:visible');
    await panel.locator('[data-plane=r]').click();
    await panel.getByText('复制',{exact:true}).click();
    await panel.locator('output').filter({hasText:'已复制'}).waitFor();
    await panel.locator('[data-plane=g]').click();
    await panel.getByText('粘贴替换',{exact:true}).click();
    await panel.locator('output').filter({hasText:'已替换'}).waitFor();
    const saved=await api(root);
    assert.equal(saved.paint.imageDocuments.sample.layers.at(-1).writeChannel,'g');
    await panel.locator('[data-plane=a]').click();
    await panel.getByText('绘制 A 通道',{exact:true}).click();
    const updated=await until(async()=>{const d=await api(root);return d.revision>saved.revision&&d;},'Alpha');
    assert.equal(updated.paint.imageDocuments.sample.layers.at(-1).writeChannel,'a');
    assert.deepEqual(updated.paint.imageDocuments.sample.layers[0],source.paint.imageDocuments.sample.layers[0]);
    assert.deepEqual(errors,[]);
    console.log('PASS R to G clipboard, independent alpha paint layer, base intact');
  }catch(e){
    console.error((await page.locator('body').innerText()).slice(-550));
    await page.screenshot({path:'test-data/2eplus-panel.png'}).catch(()=>{});throw e;
  }
}finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}
