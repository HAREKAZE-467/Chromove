// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('large-import-');
const data=runDirectory.path;
const socket=net.createServer().listen(0,'127.0.0.1');
await once(socket,'listening');
const port=socket.address().port,base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
const server=spawn(process.execPath,['server.mjs','--port',String(port)],{cwd:new URL('..',import.meta.url),stdio:'inherit',
  env:{...process.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',PYTHONDONTWRITEBYTECODE:'1'}});
let browser;
async function until(read,label){
  for(let i=0;i<300;i++){const result=await read();if(result)return result;await delay(100);}
  throw Error('等待超时：'+label);
}
import {panels} from './chromove-slot-fixture.mjs';
async function grid(n){
 const form=panels(),g=JSON.parse(await form.get('model').text()),original=Buffer.from(await form.get('attachment').arrayBuffer());
 const width=1000,height=Math.ceil(n/2000),num=(width+1)*(height+1);
 const xyz=new Float32Array(num*3),uv=new Float32Array(num*2),idx=new Uint32Array(n*3);
 for(let i=0;i<num;i++){
   const x=(i%(width+1))/width,y=Math.floor(i/(width+1))/height;
   xyz[i*3]=x-1.5;xyz[i*3+1]=y-.5;uv[2*i]=x;uv[2*i+1]=y;
 }
 for(let t=0;t<n;t++){
   const cell=t>>1,i=cell+Math.floor(cell/width);
   idx.set(t%2?[i+1,i+width+2,i+width+1]:[i,i+1,i+width+1],3*t);
 }
 const buffers=[original];let offset=original.length;
 for(const [a,type] of [[xyz,'VEC3'],[uv,'VEC2'],[idx,'SCALAR']]){
   const bufferView=g.bufferViews.length;
   g.bufferViews.push({buffer:0,byteOffset:offset,byteLength:a.byteLength});offset+=a.byteLength;
   g.accessors.push({bufferView,componentType:a===idx?5125:5126,count:a===idx?a.length:num,type,...(a===xyz?{min:[-1.5,-.5,0],max:[-.5,.5,0]}:{})});
   buffers.push(Buffer.from(a.buffer));
 }
 g.meshes[0].primitives[0]={attributes:{POSITION:6,TEXCOORD_0:7},indices:8,material:0};
 g.buffers[0].byteLength=offset;
 form.set('model',new Blob([JSON.stringify(g)]),'panels.gltf');
 form.set('attachment',new Blob(buffers),'panels.bin');
 return form;
}
try{
 await until(()=>fetch(base+'/api/health').then(r=>r.ok,()=>false),'server');
 const small=panels(),g=JSON.parse(await small.get('model').text());
 g.buffers[0].byteLength=134217732;
 small.set('model',new Blob([JSON.stringify(g)]),'panels.gltf');
 small.set('attachment',new Blob([await small.get('attachment').arrayBuffer(),new Uint8Array(134217732-small.get('attachment').size)]),'panels.bin');
 for(const body of [await grid(1000001),small]){
   const begin=performance.now();
   const r=await fetch(base+'/api/projects/gltf-import?name=Grid',{method:'POST',headers:{Origin:base},body});
   const doc=await r.json();
   console.log('import',r.status,body.get('attachment').size,Math.round(performance.now()-begin),doc.error||doc.source?.material);
   assert.equal(r.status,201);
   browser??=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
   const page=await browser.newPage();
   page.setDefaultTimeout(35000);
   page.on('response',r=>{if(r.status()>=400||r.url().includes('surface-worker'))console.log('response',r.status(),r.url().slice(-110))});
   page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,220))});
   page.on('worker',w=>console.log('worker',w.url().slice(-80)));
   page.on('pageerror',e=>console.error(e.message));
   await page.route('**/viewport3d.mjs*',async route=>{
     const resp=await route.fetch();
     await route.fulfill({response:resp,body:(await resp.text()).replace('function selectMaterialAt(event) {','window.readMesh=()=>model;function selectMaterialAt(event) {')});
   });
   await page.goto(base+'/paint.html?project='+doc.id);
   await page.locator('[data-area-mode=material]').click();
   await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:120000});
   console.log('viewport',performance.now()-begin);
   const result=await page.evaluate(async()=>{
     const scene=window.readMesh(),parts=[];
     scene.traverse(m=>{if(m.isMesh)parts.push([m.material.userData.sourceMaterial||m.material.name,m.geometry.index.count/3,m.geometry.attributes.uv.count]);});
     const {surfaceIssues}=await import('/chromove-surface-checks.mjs');
     const start=performance.now();let last=start,ticks=0,maxGap=0;
     const timer=setInterval(()=>{ticks++;const now=performance.now();maxGap=Math.max(maxGap,now-last);last=now},16);
     const scan=await Promise.race([surfaceIssues(scene,'Shell',()=>true,[],new Uint8Array(256*256*15),()=>{}),new Promise((_,reject)=>setTimeout(()=>reject(Error('worker timeout')),45000))]);
     clearInterval(timer);return {parts,scan,ticks,maxGap,ms:Math.round(performance.now()-start)};
   });
   console.log(JSON.stringify(result));
   assert.equal(result.scan.count,body===small?2:1000001);
   assert.equal(result.parts.length,3);assert.ok(result.parts.every(v=>v[2]>0));
   await page.close();
 }
}finally{await browser?.close();server.kill()}
