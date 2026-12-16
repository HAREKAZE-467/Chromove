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
  const png='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVR4nO3OMQ0AIBAEsFeCKQwxnQjMQnDAQMLSoXsryXqpzX5rHCUgICAgICAgICAgICAgIPA7sAHTJVpIv2mwBwAAAABJRU5ErkJggg==';
  const img=await api(paint+'/assets',{revision:doc.revision,name:'badge.png',data:png},201);doc=img.document;
  browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[];
  page.setDefaultTimeout(12000);page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});
  page.on('response',async r=>{
    if(r.status()===503)errors.push('503 '+r.url());
    if(r.status()>=400)console.error(r.status(),r.url().slice(-110),r.request().postData()?.slice(0,200),(await r.text().catch(()=>'')).slice(0,240));});
  await page.route('**/chromove-surface-workflow.mjs*',async r=>{
    const resp=await r.fetch();const body=(await resp.text()).replace('async function followPick(name){','if(!uv)window.currentDoc=()=>doc().source.material;async function followPick(name){window.picked=name;');
    await r.fulfill({response:resp,body});
  });
  await page.route('**/viewport3d.mjs*',async r=>{
    const resp=await r.fetch();const body=(await resp.text()).replace('function selectMaterialAt(event) {','window.pickProbe=(x,y)=>pickTargetUV(x,y,true);function selectMaterialAt(event) {');
    await r.fulfill({response:resp,body});
  });
  await page.goto(base+'/paint.html?project='+doc.id);
  await page.locator('[data-area-mode=material]').click();
  const view=page.locator('.editor-viewport[data-state=ready]').first();await view.waitFor({timeout:25000});
  await delay(1400);
  const pts=await view.evaluate((el,main)=>{
    const b=el.getBoundingClientRect(),p={};
    for(let x=b.x+10;x<b.right;x+=13)for(let y=b.y+10;y<b.bottom;y+=13){
      const h=window.pickProbe(x,y);if(h)(p[h.sourceMaterial||main]??=[]).push([x,y]);
    }
    return Object.fromEntries(Object.entries(p).map(([k,v])=>[k,v[Math.floor(v.length/2)]]))
  },doc.source.material);
  console.log(pts);assert.equal(Object.keys(pts).length,3);
  for(const k of ['Latch','Handle','Shell']){
    await page.mouse.click(...pts[k]);await delay(1100);
    console.log(k,await page.evaluate(()=>[window.picked,window.currentDoc?.()]));assert.equal(await page.evaluate(()=>window.currentDoc?.()),k);
    if(k==='Shell')continue;
    const pt=pts[k];
    await view.locator('canvas').first().evaluate((el,{id,projectId,revision,pt})=>{
      const transfer=new DataTransfer();
      transfer.setData('application/x-arachne-asset',id);
      transfer.setData('application/x-arachne-asset-origin',JSON.stringify({projectId,revision}));
      for(const type of ['dragover','drop'])el.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:transfer,clientX:pt[0],clientY:pt[1]}));
    },{id:img.asset.id,projectId:doc.id,revision:doc.revision,pt});
    const before=doc;
    const changed=async label=>until(async()=>{
      const next=await api(route);
      return next.revision>doc.revision?next:null;
    },label);
    doc=await changed('place '+k);
    const placed=doc.paint.textureSets[k].layers.at(-1);
    assert.equal(placed.image,img.asset.id);
    await delay(900);
    await page.mouse.move(...pt);await page.mouse.down();await page.mouse.move(pt[0]+15,pt[1]+5,{steps:6});await page.mouse.up();
    doc=await changed('move '+k);
    assert.notDeepEqual(doc.paint.textureSets[k].layers.at(-1).projector.center,placed.projector.center);
    assert.deepEqual(doc.paint.layers,before.paint.layers);
    if(k==='Handle')assert.deepEqual(doc.paint.textureSets.Latch,before.paint.textureSets.Latch);
    await delay(900);
  }
  await page.reload();
  if(!await view.isVisible())await page.locator('[data-area-mode=material]').click();
  await view.waitFor({timeout:30000});
  await delay(1700);
  const reopened=await api(route);
  assert.deepEqual(reopened.paint.textureSets,doc.paint.textureSets);
  for(const name of ['Latch','Handle']){
    console.log('reopened',name,await page.evaluate(pt=>[window.currentDoc?.(),window.pickProbe(...pt)?.sourceMaterial,document.elementFromPoint(...pt)?.tagName],pts[name]));
    await page.mouse.click(...pts[name]);await delay(900);
    console.log('after',await page.evaluate(()=>[window.currentDoc?.(),window.picked]));
    await until(()=>page.evaluate(k=>window.currentDoc?.()===k,name),'reopen '+name);
  }
  assert.deepEqual(errors,[]);console.log('PASS independent decal placement, movement and reopening');
}finally{await browser?.close();server.kill()}
