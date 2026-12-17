// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import {createTestRun} from './test-run-directory.mjs';
import {setTimeout as delay} from 'node:timers/promises';

await using runDirectory=await createTestRun('chromove-4i-');
const data=runDirectory.path;
const socket=net.createServer().listen(0,'127.0.0.1');await once(socket,'listening');
const port=socket.address().port,base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
const server=spawn(process.execPath,['server.mjs','--port',String(port)],{cwd:new URL('..',import.meta.url),stdio:'inherit',
  env:{...process.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',PYTHONDONTWRITEBYTECODE:'1'}});
const headers={Origin:base,'Content-Type':'application/json'};
const request=(route,body)=>fetch(base+route,body===undefined?{}:{method:'POST',headers,body:JSON.stringify(body)});
async function api(route,body,status=200){
  const response=await request(route,body),value=await response.json();
  assert.equal(response.status,status,JSON.stringify(value).slice(0,400));return value;
}
async function until(read,label){
  for(let i=0;i<500;i++){const result=await read();if(result)return result;await delay(100);}
  throw Error('等待超时 '+label);
}
import {chromium} from 'playwright-core';
try{
  await until(()=>fetch(base+'/api/health').then(r=>r.ok,()=>false),'临时服务');
  let doc=await api('/api/projects',{workflowType:'pbr_paint',name:'路径文字回归',modelTemplate:'plane'},201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  const commands=async(...operations)=>{doc=await api(paint+'/commands',{revision:doc.revision,operations});};
  const {surfacePathOps}=await import('../public/chromove-surface-pen.mjs');
  const {readPath}=await import('../public/chromove-vector.mjs');
  const {textPathOperation}=await import('../public/chromove-design-ops.mjs');
  const geometry={closed:false,anchors:[{point:[.18,.55],outgoing:[.16,-.1]},{point:[.8,.55],incoming:[-.16,-.1]}]};
  const ops=surfacePathOps(geometry,{stroke:'#7134b4',strokeWidth:8},'Guide');
  const {documentId,layerId}=ops[1];
  await commands(...ops);
  const input={content:'TYPE 072',font:'sourceHan',fontSize:132,weight:500,tracking:7,align:'left',color:'#c4197e'};
  const first=await api(paint+'/text',{revision:doc.revision,documentId,text:input,placement:{x:.5,y:.4}},201);
  doc=first.document;
  const layer=id=>doc.paint.imageDocuments[documentId].layers.find(l=>l.id===id);
  const label=()=>layer(first.layerId),guide=()=>layer(layerId);
  const browser=await chromium.launch({executablePath:process.env.ARACHNE_BROWSER,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1480,height:950}});
    page.setDefaultTimeout(20000);
    await page.goto(base+'/paint.html?project='+doc.id);
    if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
    await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:45000});
    await page.locator('#design-repeat').evaluate(el=>el.click());
    const modal=page.getByRole('dialog',{name:'沿路径排列'});
    await modal.locator('summary').filter({hasText:'路径文字'}).click();
    await modal.getByLabel('水平镜像路径并保持文字正读').check();
    const posted=page.waitForResponse(r=>r.url().endsWith('/paint/commands'));
    await modal.getByRole('button',{name:'排版文字'}).click();
    const response=await posted;
    const result=await response.json();
    assert.ok(response.ok(),result.error);
    await modal.waitFor({state:'hidden'});
  }finally{await browser.close();}
  doc=await api(route);
  const saved=structuredClone(label().warp);
  assert.equal(saved.points.length,39);assert.equal(label().text.tracking,7);
  const text=await api(paint+'/text',{documentId,revision:doc.revision,layerId:first.layerId,text:{...input,tracking:15,content:'TYPE 073'}},201);
  doc=text.document;assert.equal(label().text.content,'TYPE 073');
  assert.deepEqual(label().warp,saved);
  await commands({op:'image',action:'updateLayer',documentId,layerId,patch:{y:guide().y-.04}});
  const relayout=textPathOperation(documentId,label(),doc.paint.assets[label().asset],readPath(guide()),{mirror:true,start:5,end:95});
  await commands(relayout);doc=await api(route);
  assert.equal(label().text.tracking,15);
  assert.notDeepEqual(label().warp,saved);
  const frame=await request(paint+'/live',{revision:doc.revision,resolution:256,format:'pbr8'});
  if(!frame.ok)throw Error(await frame.text());
  const bytes=new Uint8Array(await frame.arrayBuffer());
  let colored=0;
  for(let i=0;i<bytes.length;i+=15)if(bytes[i]>150&&bytes[i+1]<80&&bytes[i+2]>75)colored++;
  assert.ok(colored>20);
  doc=await api(paint+'/undo',{revision:doc.revision});
  assert.deepEqual(label().warp,saved);
  console.log('PASS mirrored path text, typography edit, path reflow, native pixels, reopen and undo',colored);
}finally{
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
