import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import net from 'node:net';
import {createTestRun} from './test-run-directory.mjs';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';

import {mappedLibraryMaterial} from '../public/paint-library-maps.mjs';
import {newMaskEffect} from '../public/paint-mask-effects.mjs';

import {pythonExecutable} from './python-runtime.mjs';

const root=path.resolve(import.meta.dirname,'..');
await using runDirectory=await createTestRun('arachne-mesh-panel-');
const folder=runDirectory.path;
const fixture=path.join(folder,'panel.glb'),python=pythonExecutable();
const panel=path.join(import.meta.dirname,'mesh-map-panel.py');
execFileSync(python,[panel,'create-seam',fixture]);
const socket=net.createServer().listen(0,'127.0.0.1');
await once(socket,'listening');
const {port}=socket.address();
await new Promise(resolve=>socket.close(resolve));
const origin='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['server.mjs','--port',String(port)],{cwd:root,
  env:{...process.env,ARACHNE_ALLOW_EXTERNAL_DATA:'1',ARACHNE_DATA_DIR:path.join(folder,'store')},stdio:['ignore','pipe','pipe']});
let logs='',browser;
for(const stream of [server.stdout,server.stderr])stream.on('data',bytes=>{logs+=bytes;});
async function api(url,body){
  const response=await fetch(origin+url,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const json=await response.json();assert.ok(response.ok,JSON.stringify(json));return json;
}
try{
  for(let i=0;i<200;i++){if(await fetch(origin+'/api/health').then(r=>r.ok,()=>false))break;await delay(100);}

for(const gpu of [false,true]){
browser=await chromium.launch({args:gpu?['--enable-gpu']:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
for(const height of [900,768]){
const page=await browser.newPage({viewport:{width:1400,height}});

  const projectionImport=await fetch(origin+'/api/projects/model-import?material=0&textures=blank',{method:'POST',
    headers:{'Content-Type':'model/gltf-binary'},body:await fs.readFile(fixture)});
  const projectionProject=await projectionImport.json();assert.ok(projectionImport.ok,JSON.stringify(projectionProject));
  const projectionUrl='/api/projects/'+projectionProject.id;
 const url=projectionUrl, paint=url+'/paint';  const pixels=path.join(import.meta.dirname,'panel-projection-pixels.py');
  execFileSync(python,[pixels,'pattern',folder]);
  let doc=await api(url);
  const maps={};
  for(const channel of ['color','normal']){
    const data=(await fs.readFile(path.join(folder,channel+'.png'))).toString('base64');
    const uploaded=await api(paint+'/assets',{revision:doc.revision,name:channel+'.png',data});
    maps[channel]=uploaded.asset.id;doc=uploaded.document;
  }
  const graph=mappedLibraryMaterial(maps,doc.paint.assets);
  doc=await api(paint+'/commands',{revision:doc.revision,operations:[
    {op:'library',library:'materials',id:'arrows',action:'create',patch:{name:'箭头条纹',graph}},
    {op:'add',kind:'fill',patch:{name:'方向标记',materialId:'arrows',channels:{color:true,normal:true,metallic:false,roughness:false}}}
  ]});
  const id=doc.paint.layers.at(-1).id;
  await page.goto(origin+'/paint.html?project='+doc.id);
  await page.locator('[data-area-mode=material]').click();
  await page.getByRole('button',{name:'选择图层内容 · 方向标记',exact:true}).click();
  const panel=page.locator('details[data-property-section=uv]:visible').first();
  if(await panel.getAttribute('open')===null)await panel.locator('summary').click();
  const view=page.locator('.editor-viewport[data-state=ready]').first();
  async function sample(current,file,inspectMask){
    const response=await fetch(origin+paint+'/live',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({revision:current.revision,resolution:256,format:'pbr8',inspectMask})});
    assert.equal(response.status,200);
    const bytes=Buffer.from(await response.arrayBuffer());assert.equal(bytes.length,256*256*15);
    if(file)await fs.writeFile(path.join(folder,file+'.raw'),bytes);
    return bytes;
  }
  async function edit(action){
    await panel.locator('xpath=ancestor::form[@aria-busy="false"]').waitFor();
    const saving=page.waitForResponse(r=>r.url().endsWith('/paint/commands'));
    await action();const response=await saving;assert.ok(response.ok(),await response.text());return response.json();
  }
  async function mode(name){
    return edit(async()=>{await panel.getByRole('button',{name:'投影方式',exact:true}).click();
      await page.getByRole('option',{name,exact:true}).click();});
  }
  async function number(label,value){
    return edit(async()=>{const input=panel.getByRole('spinbutton',{name:label,exact:true});await input.fill(String(value));await input.press('Tab');});
  }
  async function shown(current,name){
    await page.waitForFunction(rev=>document.querySelector('.editor-viewport[data-rendered-paint-revision="'+rev+'"][data-rendered-paint-draft=false]'),String(current.revision));
    await view.screenshot({path:path.join(folder,name+'.png')});
  }
  // Grid and axis pixels do not belong to either material being compared.
  const overlays=page.getByRole('button',{name:'显示叠加层',exact:true}).first();
  if(await overlays.getAttribute('aria-pressed')==='true')await overlays.click();
  const uv=await sample(doc,'uv');await shown(doc,'uv-view');
  const tri=await mode('三平面');const defaultTri=await sample(tri,'tri');await shown(tri,'tri-view');
  assert.ok(!uv.equals(defaultTri));
const renderer=await page.evaluate(()=>{const gl=document.createElement('canvas').getContext('webgl2');return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)});
if(gpu)assert.doesNotMatch(renderer,/swiftshader|llvmpipe|basic render/i);
const evidence=path.join(root,'test-data','surface-2a',(gpu?'gpu-':'software-')+height);
await fs.mkdir(evidence,{recursive:true});
for(const name of ['uv-view.png','tri-view.png'])await fs.copyFile(path.join(folder,name),path.join(evidence,name));
console.log(renderer,height,execFileSync(python,['-c',"import sys,numpy as np\nfrom pathlib import Path\nfrom PIL import Image\nif True:\n    folder=Path(sys.argv[1])\n    uv_view=np.asarray(Image.open(folder/'uv-view.png').convert('RGB')).astype(int)\n    tri_view=np.asarray(Image.open(folder/'tri-view.png').convert('RGB')).astype(int)\n    assert uv_view.shape == tri_view.shape\n    h,w=uv_view.shape[:2]\n    # The editor layout changes the viewport size. Locate the predicted\n    # diagonal relative to the optical center, then check the same four rows.\n    for dx,dy in [(57,82),(49,87),(40,92),(32,97)]:\n        x,y=round(w/2+dx*h/606),round(h/2+dy*h/606)\n        assert np.abs(uv_view[y,x-7]-uv_view[y,x+7]).max()>80\n        assert np.abs(tri_view[y,x-3:x+4]-tri_view[y,x-7]).max()<=2\n        print(np.abs(uv_view[y,x-7]-uv_view[y,x+7]).max(),np.abs(tri_view[y,x-3:x+4]-tri_view[y,x-7]).max())",folder]).toString())
await page.close()
}
await browser.close()
}
}finally{await browser?.close();server.kill()}
