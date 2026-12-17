// SPDX-License-Identifier: GPL-3.0-only
// Three disjoint panels share attributes. Each uses a different repeat tile.
import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('surface-paint-');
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

function panels(){
  const positions=[],uv=[],indices=[];
  for(let part=0;part<3;part++){
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      positions.push(part-1+(u-.5)*.95,v-.5,0);
      uv.push(.1+.8*u,part+.9-.8*v);
    }
    indices.push(new Uint16Array([0,1,2,0,2,3].map(i=>i+4*part)));
  }
  const arrays=[new Float32Array(positions),new Float32Array(uv),...indices];
  const bytes=Buffer.concat(arrays.map(a=>Buffer.from(a.buffer)));
  let offset=0;
  const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[0,1,2].map(material=>({attributes:{POSITION:0,TEXCOORD_0:1},indices:material+2,material}))}],
    materials:['Shell','Latch','Handle'].map(name=>({name,doubleSided:true})),
    buffers:[{uri:'panels.bin',byteLength:bytes.length}],
    bufferViews:arrays.map(a=>{const view={buffer:0,byteOffset:offset,byteLength:a.byteLength};offset+=a.byteLength;return view;}),
    accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:12,min:[-1.475,-.5,0],max:[1.475,.5,0]},
      {bufferView:1,componentType:5126,type:'VEC2',count:12},
      ...indices.map((_,i)=>({bufferView:i+2,componentType:5123,type:'SCALAR',count:6}))]};
  const form=new FormData();
  form.append('model',new Blob([JSON.stringify(gltf)]),'panels.gltf');
  form.append('attachment',new Blob([bytes]),'panels.bin');
  return form;
}
try{
  await until(()=>fetch(base+'/api/health').then(res=>res.ok,()=>false),'本地服务');
  const imported=await fetch(base+'/api/projects/gltf-import?name=Panels',{method:'POST',headers:{Origin:base},body:panels()});
  const doc=await imported.json();
  assert.equal(imported.status,201,doc.error);
  const route='/api/projects/'+doc.id;
  const badge=await api(route+'/paint/assets',{revision:doc.revision,name:'badge.png',data:'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVR4nO3OMQ0AIBAEsFeCKQwxnQjMQnDAQMLSoXsryXqpzX5rHCUgICAgICAgICAgICAgIPA7sAHTJVpIv2mwBwAAAABJRU5ErkJggg=='},201);
  browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[],draftSizes=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log('error',e.stack)});
  page.on('response',r=>{
    if(!r.url().endsWith('/paint/live'))return;
    const b=r.request().postDataJSON();
    if(b.operation?.op==='stroke')draftSizes.push(b.resolution);
    if(r.status()>=400)errors.push([r.status(),b.textureSet]);
  });
  await page.route('**/viewport3d.mjs*',async r=>{
    const response=await r.fetch();
    const body=(await response.text()).replace('function selectMaterialAt(event) {',
      "window.pickProbe=(x,y)=>pickTargetUV(x,y,'brush');function selectMaterialAt(event) {");
    await r.fulfill({response,body});
  });
  await page.goto(base+'/paint.html?project='+doc.id);
  await page.locator('[data-area-mode=material]').click();
  const view=page.locator('.editor-viewport[data-state=ready]').first();
  await view.waitFor({timeout:45000});
  const tool=page.locator('select[data-flow="viewport.mode"]').first();
  await tool.selectOption('paint',{force:true});
  await until(async()=>await tool.inputValue()==='paint','画笔');
  const pts=await view.evaluate(el=>{
    const b=el.getBoundingClientRect(),points={};
    for(let x=b.left+12;x<b.right;x+=12)for(let y=b.top+12;y<b.bottom;y+=12){
      const h=window.pickProbe(x,y);
      if(!h)continue;
      const dist=Math.hypot(h.u-.5,h.v-.5);
      if(dist<(points[h.slot]?.dist??Infinity))points[h.slot]={x,y,dist};
    }
    return points;
  });
  assert.deepEqual(Object.keys(pts).sort(),['Handle','Latch','Shell']);
  const counts={};
  let strokeRevision=(await api(route)).revision;
  for(const name of [doc.source.material,...Object.keys(pts).filter(n=>n!==doc.source.material),doc.source.material]){
    const {x,y,dist}=pts[name];
    assert.ok(dist<.2,name+' uses local UV');
    await page.mouse.move(x,y);await page.mouse.down();await delay(160);await page.mouse.up();
    counts[name]=(counts[name]??0)+1;
    await until(async()=>{
      const saved=await api(route);
      for(const key of Object.keys(pts)){
        const set=key===saved.source.material?saved.paint:saved.paint.textureSets?.[key];
        const count=set?.layers.flatMap(l=>l.strokes??[]).length??0;
        if(count!==(counts[key]??0))return false;
      }
      return await view.getAttribute('data-active-material')===name;
    },name+' 笔触与选中材质');
    assert.equal(await tool.inputValue(),'paint');
    assert.equal((await api(route)).revision,++strokeRevision,'one write per stroke, including new maps');
  }
  const saved=await api(route);
  await until(async()=>await view.getAttribute('data-rendered-paint-revision')===String(saved.revision),'实时预览');
  for(const textureSet of Object.keys(pts)){
    const response=await fetch(base+route+'/paint/live',{method:'POST',headers,
      body:JSON.stringify({textureSet,revision:saved.revision,resolution:512,format:'pbr8'})});
    assert.equal(response.status,200,textureSet);
    assert.ok((await response.arrayBuffer()).byteLength>0);
  }
  assert.ok(draftSizes.every(n=>n===512));
  await page.locator('[data-canvas=both]').first().click();
  const board=page.locator('button[data-texture-board]').first();
  await board.click({timeout:12000});
  const cards=page.locator('.texture-board-card');
  await page.waitForFunction(()=>[...document.querySelectorAll('.texture-board-card small')].filter(e=>/^\d+$/.test(e.textContent)).length===3,null,{timeout:45000});
  assert.equal(await cards.count(),3);
  for(const name of ['Handle','Shell','Latch']){
    const panel=page.locator('.texture-board-card[data-slot="'+name+'"] canvas').last();
    const b=await panel.boundingBox();assert.ok(b?.width>10);
    await panel.click();
    counts[name]++;
    await until(async()=>{
      const result=await api(route),stack=name===result.source.material?result.paint:result.paint.textureSets[name];
      return stack.layers.flatMap(l=>l.strokes??[]).length===counts[name]&&stack.layers.at(-1).strokes.at(-1).uv;
    },'并排落笔 '+name);
  }
  const stacks=d=>Object.keys(pts).map(n=>n===d.source.material?d.paint:d.paint.textureSets[n]);
  const latest=d=>stacks(d).map(s=>s.layers.at(-1));
  const boardTools=page.locator('.texture-board:visible');
  const button=label=>boardTools.getByRole('button',{name:label,exact:true});
  await button('联合绘画层').click();
  const linked=await until(async()=>{
    const d=await api(route);
    return latest(d).every(l=>l.id===latest(d)[0].id&&l.id.startsWith('surface-'))&&d;
  },'三组联合图层');
  const id=latest(linked)[0].id;
  await page.waitForFunction(()=>document.querySelector('.texture-board-info')?.textContent.includes('联合绘画层已选中'));
  assert.equal(await boardTools.locator('.texture-board-link:visible').count(),3);
  const target=Object.keys(pts).find(n=>n!==linked.source.material);
  const tile=page.locator('.texture-board-card[data-slot="'+target+'"] canvas').last();
  const b=await tile.boundingBox();
  const writes=[],frames=[];
  page.on('request',r=>{
    if(r.url().endsWith('/paint/commands'))writes.push(r.postDataJSON());
    if(r.url().endsWith('/paint/live')){
      const req=r.postDataJSON();
      if(req.uvGuide&&req.resolution===512)frames.push(req);
    }
  });
  await page.mouse.move(b.x+b.width*.2,b.y+b.height*.5);
  await page.mouse.down();await page.mouse.move(b.x+b.width*.8,b.y+b.height*.5,{steps:20});
  assert.equal(writes.length,0);
  await page.mouse.up();
  const inked=await until(async()=>{
    const d=await api(route);return d.revision>linked.revision&&d;
  },'指定子图的 UV 笔触');
  assert.equal(writes.length,1);
  assert.equal(inked.revision,linked.revision+1);
  assert.deepEqual(latest(inked).map(l=>l.strokes?.length??0),Object.keys(pts).map(n=>+(n===target)));
  await until(()=>frames.some(r=>r.revision===inked.revision&&r.textureSet===target),'增量刷新');
  assert.deepEqual([...new Set(frames.filter(r=>r.revision===inked.revision).map(r=>r.textureSet))],[target]);
  console.log('PASS linked UV isolated, 20 moves, one save and targeted refresh',target);
  await page.waitForFunction(()=>!document.querySelector('.texture-board-info').textContent.includes('正在保存'));
  await board.click();
  await tool.selectOption('paint',{force:true});
  await until(async()=>await tool.inputValue()==='paint','联合图层画笔');
  const edges=await view.evaluate(el=>{
    const b=el.getBoundingClientRect(),hits={};
    for(let x=b.left+8;x<b.right;x+=6)for(let y=b.top+8;y<b.bottom;y+=6){
      const h=window.pickProbe(x,y);if(!h)continue;
      const dist=Math.hypot(h.u-.5,h.v-.5);
      if(dist<(hits[h.slot]?.dist??Infinity))hits[h.slot]={x,y,dist};
    }
    return Object.values(hits).sort((a,b)=>a.x-b.x);
  });
  assert.equal(edges.length,3);
  const beforeDraft=draftSizes.length;
  await page.mouse.move(edges[0].x,edges[0].y);await page.mouse.down();
  for(const p of edges.slice(1))await page.mouse.move(p.x,p.y,{steps:10});
  await delay(120);assert.equal(draftSizes.length,beforeDraft);
  await page.mouse.up();
  const crossed=await until(async()=>{
    const d=await api(route);return d.revision>inked.revision&&d;
  },'连续跨图笔触');
  assert.equal(crossed.revision,inked.revision+1);
  for(const l of latest(crossed)){
    assert.equal(l.id,id);
    const stroke=l.strokes.at(-1);assert.ok(!stroke.uv);
    const xs=stroke.stamps.map(p=>p[0]);assert.ok(Math.max(...xs)-Math.min(...xs)>1.5);
  }
  console.log('PASS one 3D gesture across three panels, no live draft requests during drag');
  await until(async()=>await view.getAttribute('data-rendered-paint-revision')===String(crossed.revision),'跨图笔触合成');
  await board.click();
  await until(async()=>await cards.count()===3,'重新打开多图');
  await button('联动投射').click();
  await until(async()=>await button('联动投射').getAttribute('aria-pressed')==='true','开启联动投射');
  await view.locator('canvas').first().evaluate((el,{id,projectId,revision})=>{
    const transfer=new DataTransfer();
    transfer.setData('application/x-arachne-asset',id);
    transfer.setData('application/x-arachne-asset-origin',JSON.stringify({projectId,revision}));
    const b=el.getBoundingClientRect();
    for(const type of ['dragover','drop'])el.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,
      dataTransfer:transfer,clientX:b.x+b.width/2,clientY:b.y+b.height/2}));
  },{id:badge.asset.id,projectId:doc.id,revision:crossed.revision});
  const placed=await until(async()=>{
    const d=await api(route);return d.revision>crossed.revision&&d;
  },'联动放置素材');
  const decal=latest(placed)[0];
  assert.ok(decal.projector&&decal.id.startsWith('surface-'));
  for(const l of latest(placed)){
    assert.equal(l.id,decal.id);assert.equal(l.image,badge.asset.id);
    assert.deepEqual(l.projector,decal.projector);
  }
  await until(async()=>await boardTools.locator('.texture-board-link:visible').filter({hasText:'投射'}).count()===3,'三组投射标记');
  await button('联动投射').click();
  await until(async()=>await button('联动投射').getAttribute('aria-pressed')==='false','恢复跟随落点');
  console.log('PASS one asset, one projector across three maps');
  const layerList=page.locator('#layers');
  assert.equal(await layerList.locator('[data-layer-id="'+decal.id+'"]').count(),1);
  assert.equal(await layerList.locator('.layer-map-name').filter({hasText:'3 图'}).count(),2);
  const transform=boardTools.locator('.board-transform');
  await button('自由变换').click();
  await transform.waitFor({timeout:4000});
  const center=async n=>{
    const b=await page.locator('.texture-board-card[data-slot="'+n+'"] canvas').last().boundingBox();
    return [b.x+b.width*.45,b.y+b.height*.42];
  };
  const a=await center('Shell'),z=await center('Handle');
  async function drag(start,end){
    await page.mouse.move(...start);await page.mouse.down();
    await page.mouse.move(...end,{steps:6});await page.mouse.up();
  }
  await drag(a,z);
  console.log('move',await boardTools.locator('output').innerText());
  await button('缩放').click();await drag(a,[a[0]+48,a[1]]);
  await button('旋转').click();await drag(z,[z[0]+35,z[1]]);
  await page.waitForFunction(()=>[...document.querySelectorAll('.texture-board-sheet canvas:first-child')].filter(c=>c.width===256).length===3,null,{timeout:10000});
  assert.equal((await api(route)).revision,placed.revision);
  await button('确认').click();
  const moved=await until(async()=>{const d=await api(route);return d.revision>placed.revision&&d;},'提交联合变换');
  assert.equal(moved.revision,placed.revision+1);
  const projector=latest(moved)[0].projector;
  assert.notDeepEqual(projector.center,decal.projector.center);
  assert.ok(projector.size>decal.projector.size);
  assert.ok(Math.abs(projector.depth-Math.max(.005,Math.min(15,decal.projector.depth*projector.size/decal.projector.size)))<1e-8);
  assert.ok(Math.abs(projector.rotation-decal.projector.rotation)>30);
  latest(moved).forEach(l=>assert.deepEqual(l.projector,projector));
  await button('自由变换').click();await button('旋转').click();await drag(a,z);
  await page.keyboard.press('Escape');await transform.waitFor({state:'hidden',timeout:3000});
  assert.equal((await api(route)).revision,moved.revision);
  console.log('PASS linked board translation, scale, rotation, preview, atomic commit, Escape');
  const other=layerList.locator('.foreign-map-row').first();
  const slot=await other.getAttribute('data-slot'),otherId=await other.getAttribute('data-foreign-id');
  await other.locator('.layer-select').click({timeout:5000});
  await until(async()=>await view.getAttribute('data-active-material')===slot,'直接选择其他图层');
  assert.equal(await layerList.locator('[data-active-layer]').getAttribute('data-layer-id'),otherId);
  await page.locator('.layer-map-switch').first().click();
  assert.equal(await layerList.locator('.foreign-map-row').count(),0);
  await page.locator('.layer-map-switch').first().click();
  assert.ok(await layerList.locator('.foreign-map-row').count()>=2);
  assert.equal((await api(route)).revision,moved.revision);
  console.log('PASS unified layer rows, owner selection and filter');
  // Compare independent cold and warm passes using identical saved revisions.
  await page.close();
  const apiFrame=async d=>{
    const response=await fetch(base+route+'/paint/live',{method:'POST',headers,body:JSON.stringify({
      textureSet:target,revision:d.revision,resolution:512,uvGuide:true,format:'pbr8'})});
    if(!response.ok)throw Error(await response.text());
    return Buffer.from(await response.arrayBuffer());
  };
  const op=latest(inked).find(l=>l.strokes?.length).strokes[0];
  const initial=await apiFrame(moved);
  let revision=moved.revision;
  for(const erase of [false,true]){
    const stroke={...op,erase,values:{...op.values,color:'#52bf86'},stamps:[[.39,.71],[.4,.71]]};
    await api(route+'/paint/commands',{revision,operations:[{op:'textureSet',name:target,edit:{op:'stroke',id,target:'material',stroke}}]});
    const d=await api(route);revision=d.revision;
    const frame=await apiFrame(d);
    assert.equal(frame.equals(initial),erase);
  }
  console.log('PASS incremental draw and erase with exact background restoration');
  assert.deepEqual(errors,[]);
  console.log('PASS independent painting on shared indexed UVs',counts);
}finally{await browser?.close();server.kill();}
