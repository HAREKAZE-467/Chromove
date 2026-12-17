// SPDX-License-Identifier: GPL-3.0-only
import {decalFrame,groupCommand,groupUpdates} from '../public/chromove-decal-group.mjs';
import {chromium} from 'playwright-core';
let browser;
import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
await using runDirectory=await createTestRun('chromove-4d-');
const data=runDirectory.path;
const socket=net.createServer().listen(0,'127.0.0.1');
await once(socket,'listening');
const port=socket.address().port,base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
const server=spawn(process.execPath,['server.mjs','--port',String(port)],{cwd:new URL('..',import.meta.url),stdio:'inherit',
  env:{...process.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',PYTHONDONTWRITEBYTECODE:'1'}});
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
  const {default:sharp}=await import('sharp');
  const png=async(width,background)=>(await sharp({create:{width,height:width,channels:4,background}}).png().toBuffer()).toString('base64');
  const master=await png(256,'#ff0088');
  const upload=(data,decalTarget)=>api(paint+'/assets',{revision:doc.revision,name:'source.png',data,decalTarget},201);
  const unchanged=async(path,payload,status,pattern)=>{
    const history=await api(paint+'/history');
    const rejected=await api(paint+path,payload,status);
    if(pattern)assert.match(rejected.error,pattern);
    const current=await api(route);
    assert.equal(current.revision,doc.revision);
    assert.deepEqual(current.paint,doc.paint);
    assert.deepEqual(await api(paint+'/history'),history);
  };
  const src=await upload(master);doc=src.document;
  const image=src.asset.id;
  const projector={center:[-.12,0,0],normal:[0,-1,0],up:[0,0,1],size:.6,depth:.45,rotation:12,
    crop:[.1,.05,.8,.95],bend:[3,5],stretch:[1,1.1]};
  const linked=(name,p)=>({op:'surface',names:slots,edit:{op:'add',kind:'decal',patch:{name,image,projector:p}}});
  await edit(linked('left',projector),linked('right',{...projector,center:[.12,0,.03],rotation:-20}));
  const group=decalFrame(doc.paint.layers,doc.paint.assets),start=group.projector;
  const end={...start,center:[.04,.02,.08],size:start.size*1.3,rotation:-17,normal:[.6,-.8,0]};
  const expected=groupUpdates(group,end),cmd=groupCommand(group,end),before=doc;
  const reject=(...operations)=>unchanged('/commands',{revision:doc.revision,operations},400);
  await reject({...cmd,ids:[cmd.ids[0],cmd.ids[0]]});
  await reject({...cmd,end:{...cmd.end,up:end.normal}});
  await reject({...cmd,ids:[...cmd.ids,'missing']});
  for(const bad of [{center:[2,3,4]},{size:start.size*.75},{rotation:45},{up:[1,0,0]}])
    await reject({...cmd,start:{...cmd.start,...bad}});
  await reject({...cmd,end:cmd.start});
  const contacts=group.members.map(l=>({id:l.id,point:l.projector.center,normal:l.projector.normal}));
  await reject({...cmd,end:cmd.start,contacts:contacts.slice(1)});
  await reject({...cmd,end:cmd.start,contacts:[...contacts].reverse()});
  await reject({...cmd,end:cmd.start,contacts:[contacts[0],{...contacts[1],point:[10,10,10]}]});
  await reject(cmd,cmd);
  await unchanged('/commands',{revision:doc.revision-1,operations:[cmd]},409);
  await edit({op:'textureSet',name:'Latch',edit:cmd});
  assert.equal(doc.revision,before.revision+1);
  for(const slot of slots)for(const {id,patch:{projector:q}} of expected){
    const actual=layers(slot).find(l=>l.id===id).projector;
    for(const k of ['center','normal','up','size','depth']){
      const values=[q[k]].flat();[actual[k]].flat().forEach((v,i)=>assert.ok(Math.abs(v-values[i])<1e-8,k));
    }
    for(const k of ['rotation','bend','stretch','crop'])assert.deepEqual(actual[k],q[k]);
  }
  const after=doc;
  await travel('undo');assert.deepEqual(doc.paint,before.paint);
  await travel('redo');assert.deepEqual(doc.paint,after.paint);
  await travel('undo');assert.deepEqual(doc.paint,before.paint);
  console.log('PASS 4D secondary receiver, tilted group, native/preview parity, transaction rollback, undo and redo');
  browser=await chromium.launch({executablePath:process.env.ARACHNE_BROWSER,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  await overlapCheck();
  async function overlapCheck(){
    // Two separate receiver panels use the same UV square. A third, raised
    // material crosses the first one, like a barrel suspended above a hull.
    const model=panels(),gltf=JSON.parse(await model.get('model').text());
    gltf.meshes[0].primitives[1].material=0;
    const binary=await model.get('attachment').arrayBuffer();
    const top=new Float32Array(binary,gltf.bufferViews[5].byteOffset,12);
    for(let i=0;i<12;i+=3){top[i]=top[i]*.4-1;top[i+2]=.1;}
    gltf.accessors[5].min=[top[0],-.5,.1];gltf.accessors[5].max=[top[3],.5,.1];
    model.set('model',new Blob([JSON.stringify(gltf)]),'panels.gltf');
    model.set('attachment',new Blob([binary]),'panels.bin');
    const imported=await fetch(base+'/api/projects/gltf-import?name=Overlap',{method:'POST',headers:{Origin:base},body:model});
    let doc=await imported.json();assert.equal(imported.status,201);
    const route='/api/projects/'+doc.id+'/paint';
    const sample=async expected=>{
      const r=await fetch(base+route+'/live',{method:'POST',headers,body:JSON.stringify({revision:doc.revision,resolution:256,format:'pbr8'})});
      assert.equal(r.status,200);
      const data=new Uint8Array(await r.arrayBuffer());
      for(const x of [120,128,136]){
        const offset=15*(128*256+x);
        assert.deepEqual([...data.slice(offset,offset+3)],expected);
      }
    };
    async function draw(x,color){
      const added=await api(route+'/assets',{revision:doc.revision,name:'badge.png',data:await png(32,color)},201);
      const projector={center:[x,0,0],normal:[0,-1,0],up:[0,0,1],size:.55,depth:.3,rotation:0};
      doc=await api(route+'/commands',{revision:added.document.revision,operations:[
        {op:'add',kind:'decal',patch:{image:added.asset.id,projector}}]});
    }
    await draw(-1,'#ff0088');await sample([255,0,136]);
    await draw(1,'#00ffff');await sample([0,255,255]);
    doc=await api(route+'/undo',{revision:doc.revision});await sample([255,0,136]);
    console.log('PASS raised material casts no cutout, shared UV takes latest decal, undo restores previous pixels');
    const layer=doc.paint.layers.find(l=>l.projector),saved=layer.projector;
    const setMode=mapping=>api(route+'/commands',{revision:doc.revision,operations:[
      {op:'update',id:layer.id,patch:{projector:{...saved,mapping}}}
    ]});
    await assert.rejects(()=>setMode('invalid'),/贴花铺贴方式无效/);
    for(const mode of ['view','surface']){
      doc=await setMode(mode);
      assert.deepEqual(doc.paint.layers.find(l=>l.id===layer.id).projector,{...saved,mapping:mode});
      await sample([255,0,136]);
    }
    doc=await api(route+'/undo',{revision:doc.revision});
    assert.equal(doc.paint.layers.find(l=>l.id===layer.id).projector.mapping,'view');
    await sample([255,0,136]);
    console.log('PASS mapping round trip, invalid mode rejection, raised material and undo');
  }
  await seamCheck();
  async function seamCheck(){
    const {encodeDDS,checkDDS,referenceDDS}=await import('../public/chromove-dds.mjs');
    const response=await fetch(base+'/api/projects/gltf-import?name=Seam',{method:'POST',headers:{Origin:base},body:panels(false,true)});
    const model=await response.json();assert.equal(response.status,201);
    const basePath='/api/projects/'+model.id+'/paint',names=['Shell','Latch'];
    const asset=await api(basePath+'/assets',{revision:model.revision,name:'band.png',data:master},201);
    const p={center:[0,0,0],normal:[0,-1,0],up:[0,0,1],size:.75,depth:.5,rotation:0,stretch:[1,.25]};
    const first=await api(basePath+'/commands',{revision:asset.document.revision,operations:[
      {op:'surface',names,edit:{op:'add',kind:'decal',patch:{image:asset.asset.id,projector:p}}}
    ]});
    const id=first.paint.layers.at(-1).id;
    assert.equal(first.paint.textureSets.Latch.layers.at(-1).id,id);
    const n=256;
    async function sample(d){
      const images=[];
      for(const textureSet of names){
        const r=await fetch(base+basePath+'/live',{method:'POST',headers,body:JSON.stringify({revision:d.revision,textureSet,resolution:n,format:'pbr8'})});
        assert.ok(r.ok);
        const frame=new Uint8Array(await r.arrayBuffer()),rgba=new Uint8Array(n*n*4);
        assert.equal(frame.length,n*n*15);
        for(let i=0;i<n*n;i++){
          rgba.set(frame.subarray(i*15,i*15+3),i*4);rgba[i*4+3]=frame[i*15+13];
        }
        const file=encodeDDS(rgba,n,n);
        checkDDS(file,rgba,n,n);
        const readback=referenceDDS(file,n,n);assert.deepEqual(readback,rgba);
        images.push(readback);
      }
      const columns=images.map((im,i)=>Array.from({length:n},(_,y)=>{
        const pos=(y*n+(i?0:n-1))*4;return im.slice(pos,pos+4);
      }));
      const bands=columns.map(c=>c.flatMap(([r,g],y)=>r>220&&g<35?[y]:[]));
      console.log('seam',bands.map(rows=>[rows[0],rows.at(-1),rows.length]),columns.map(c=>[...c[128]]));
      assert.ok(bands[0].length>=46&&bands[0].length<=50);
      assert.deepEqual(columns[0],columns[1]);
      return {images,top:bands[0][0]};
    }
    const a=await sample(first);
    const move={op:'update',id,patch:{projector:{...p,center:[0,0,.0625]}}};
    const second=await api(basePath+'/commands',{revision:first.revision,operations:[{op:'textureSet',name:'Latch',edit:move}]});
    const b=await sample(second);assert.equal(Math.abs(b.top-a.top),16);
    const undone=await api(basePath+'/undo',{revision:second.revision});
    assert.deepEqual(await sample(undone),a);
    const page=await browser.newPage({viewport:{width:1400,height:900}});
    await page.route('**/viewport3d.mjs*',async route=>{
      const response=await route.fetch();
      const body=(await response.text()).replace('function selectMaterialAt(event) {',
        "window.probe=(x,y)=>pickTargetUV(x,y,'brush');function selectMaterialAt(event) {");
      await route.fulfill({response,body});
    });
    await page.goto(base+'/paint.html?project='+model.id);
    page.setDefaultTimeout(9000);
    if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
    await page.locator('[data-area-mode=material]').first().click();
    const canvas=page.locator('.editor-viewport[data-state=ready] > canvas').first();
    await canvas.waitFor({timeout:35000});
    const points=await canvas.evaluate(el=>{
      const b=el.getBoundingClientRect(),results={};
      for(let x=b.left+8;x<b.right;x+=6)for(let y=b.top+8;y<b.bottom;y+=6){
        const h=window.probe(x,y);
        if(!h||!['Shell','Latch'].includes(h.slot))continue;
        const delta=Math.hypot(h.point[0]-(h.slot==='Shell'?-.17:.17),h.point[2]);
        if(delta<(results[h.slot]?.delta??Infinity))results[h.slot]={x,y,delta};
      }
      return results;
    });
    for(const slot of ['Latch','Shell']){
      await canvas.focus();
      assert.ok(points[slot]?.delta<.06,JSON.stringify(points));
      const {x,y}=points[slot];
      await page.mouse.click(x,y);
      const frame=page.locator('.editor-viewport .decal-transform-frame:visible').first();
      await frame.waitFor();
      assert.equal(await page.locator('#layers [data-active-layer]').first().getAttribute('data-layer-id'),id);
      await canvas.focus();await page.keyboard.press('Escape');await frame.waitFor({state:'hidden'});
    }
    const beforeDrag=await api('/api/projects/'+model.id);
    await canvas.focus();await page.keyboard.press('Control+t');
    await page.locator('[data-decal-option=follow]:visible').first().click();
    const handle=page.locator('.editor-viewport .decal-transform-frame:visible [data-decal-handle=move]').first();
    const bounds=await handle.boundingBox();
    const x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2;
    await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(points.Latch.x,points.Latch.y,{steps:8});await page.mouse.up();
    await canvas.focus();await page.keyboard.press('Enter');
    const changed=await until(async()=>{
      const current=await api('/api/projects/'+model.id);
      return current.revision>beforeDrag.revision&&current;
    },'跨缝拖动');
    assert.equal(changed.revision,beforeDrag.revision+1);
    const q=changed.paint.layers.find(l=>l.id===id).projector;
    assert.ok(q.center[0]>.07&&q.center[0]<.28,JSON.stringify(q.center));
    assert.deepEqual(q,changed.paint.textureSets.Latch.layers.find(l=>l.id===id).projector);
    const moved=await sample(changed);assert.notDeepEqual(moved.images[0],a.images[0]);
    await canvas.focus();await page.keyboard.press('Control+z');
    const restored=await until(async()=>{
      const current=await api('/api/projects/'+model.id);
      return current.revision>changed.revision&&current;
    },'撤销跨缝拖动');
    assert.deepEqual(restored.paint,beforeDrag.paint);
    assert.deepEqual(await sample(restored),a);
    console.log('PASS T02 pointer follow into secondary slot, undo, full DDS readback');
    await page.close();
    console.log('PASS T02 same surface id selected from both sides of seam');
    console.log('PASS 4D/4H T02 two DDS seam columns identical, 16px translation, undo exact');
  }
  await checkSurface();
  async function checkSurface(){
    const {panels:curved}=await import('./chromove-panel-fixture.mjs');
    const response=await fetch(base+'/api/projects/gltf-import?name=Curve',{method:'POST',headers:{Origin:base},body:curved()});
    assert.equal(response.status,201);
    const modelDoc=await response.json(),route='/api/projects/'+modelDoc.id;
    const asset=await api(route+'/paint/assets',{revision:modelDoc.revision,name:'curve.png',data:master},201);
    const operations=[-.13,.13].map(x=>({op:'add',kind:'decal',patch:{image:asset.asset.id,projector:{
      center:[x,0,-.01],up:[0,1,0],normal:[0,0,1],rotation:0,size:.36,depth:.42
    }}}));
    let doc=await api(route+'/paint/commands',{revision:asset.document.revision,operations});
    const cmd={ids:doc.paint.layers.map(l=>l.id)};
    const page=await browser.newPage({viewport:{width:1480,height:920}}),errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e);});
    page.on('response',async r=>{
      if(!r.ok()&&r.url().endsWith('/paint/commands'))console.error('commit',r.status(),await r.text());
    });
    await page.goto(base+'/paint.html?project='+doc.id);
    page.setDefaultTimeout(9000);
    if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
    const model=page.locator('.editor-viewport[data-state=ready] > canvas').first();
    await model.waitFor({timeout:35000});
    await page.locator('[data-canvas=both]').first().click();
    const row=id=>page.locator('#layers [data-layer-id="'+id+'"] .layer-select').first();
    const frame=page.locator('.decal-transform-frame:not(.uv-decal-frame):visible [data-decal-handle=move]').first();
    const option=name=>page.locator('[data-decal-option="'+name+'"]:visible').first();
    const field=name=>page.locator('[data-decal-field="'+name+'"]:visible').first();
    const key=async k=>{await model.focus();await page.keyboard.press(k);await delay(200);};
    async function startEdit(){
      await row(cmd.ids[0]).click();await row(cmd.ids[1]).click({modifiers:['Control']});
      await key('Control+t');await frame.waitFor();
      await page.locator('.uv-decal-frame:visible').first().waitFor();
      console.log('dual frames',await frame.boundingBox(),await field('x').inputValue());
    }
    async function drag(){
      const b=await frame.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
      await page.mouse.move(x,y);await page.mouse.down();
      await page.mouse.move(x+16,y+5,{steps:6});await page.mouse.up();await delay(250);
    }
    await startEdit();
    doc=await api(route);
    const originalHistory=await api(route+'/paint/history');
    const uvFrame=page.locator('.uv-decal-frame:visible [data-decal-handle=move]').first();
    const uvBefore=await uvFrame.boundingBox();
    await option('viewPlane').click();
    const initial=await field('x').inputValue();
    await drag();
    assert.notEqual(await field('x').inputValue(),initial);
    assert.notDeepEqual(await uvFrame.boundingBox(),uvBefore);
    await field('z').fill('0.0625');await field('z').press('Enter');
    assert.ok(Math.abs(Number(await field('z').inputValue())-.0625)<.001);
    await key('Escape');
    const cancelled=await api(route);assert.deepEqual(cancelled.paint,doc.paint);
    assert.equal(cancelled.revision,doc.revision);
    assert.deepEqual(await api(route+'/paint/history'),originalHistory);
    await row(cmd.ids[0]).click();
    const rect=await model.boundingBox();
    await key('Shift+b');
    await page.locator('[data-model-marquee]').first().waitFor();
    await page.mouse.move(rect.x+rect.width*.12,rect.y+rect.height*.28);
    await page.mouse.down();
    await page.mouse.move(rect.x+rect.width*.88,rect.y+rect.height*.7,{steps:4});
    await page.mouse.up();
    await page.locator('.batch-layer-fields:visible').first().waitFor();
    assert.equal((await api(route)).revision,doc.revision);
    console.log('PASS model box selection without write');
    await key('Control+t');await frame.waitFor();
    await option('follow').click();
    assert.equal(await option('viewPlane').getAttribute('aria-pressed'),'false');
    await drag();assert.notEqual(await field('x').inputValue(),initial);
    const fit=page.locator('[data-decal-fit=members]:visible').first();
    await fit.click();assert.equal(await fit.getAttribute('aria-pressed'),'true');
    await fit.click();assert.equal(await fit.getAttribute('aria-pressed'),'false');
    await fit.click();assert.equal(await fit.getAttribute('aria-pressed'),'true');
    assert.equal((await api(route)).revision,doc.revision);
    await key('Enter');
    const moved=await until(async()=>{const d=await api(route);return d.revision>doc.revision&&d;},'沿面提交');
    assert.equal(moved.revision,doc.revision+1);
    for(const [i,l] of moved.paint.layers.entries()){
      const prev=doc.paint.layers[i].projector;
      assert.notDeepEqual(l.projector.center,prev.center);
      assert.notDeepEqual(l.projector.normal,prev.normal);
      assert.equal(l.projector.size,prev.size);
    }
    const [left,right]=moved.paint.layers.map(l=>l.projector);
    assert.ok(Math.abs(left.normal[0]-right.normal[0])>.1,'each member must use its own surface normal');
    for(const {center:[x,,z]} of [left,right])assert.ok(Math.abs(Math.hypot(x,z+1)-1)<.002);
    console.log('PASS independent group contacts on cylinder, toggle preview, single commit');
    await key('Control+z');
    const restored=await until(async()=>{const d=await api(route);return d.revision>moved.revision&&d;},'撤销');
    assert.deepEqual(restored.paint,doc.paint);
    assert.deepEqual(errors,[]);
    console.log('PASS dual frames, group view-plane drag, cancel, follow and single undo');
  }
}finally{
  await browser?.close();
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
