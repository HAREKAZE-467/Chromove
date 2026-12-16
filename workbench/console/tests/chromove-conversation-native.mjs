// SPDX-License-Identifier: GPL-3.0-only
// Linux smoke: actual server, JS renderer, isolated project, Rust toolchain,
// and a deterministic local stdio responder in place of a paid model account.
// CHROMOVE_BROWSER=... ARACHNE_PAINT_KERNEL=... node tests/chromove-conversation-native.mjs
import assert from 'node:assert/strict';
import {writeFile,readFile} from 'node:fs/promises';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
import {createTestRun} from './test-run-directory.mjs';
import {panels} from './chromove-panel-fixture.mjs';
if(process.platform!=='linux')throw Error('The stub CLI requires a Linux shebang');
await using fixture=await createTestRun('chromove-conversation-');
const data=fixture.path,cli=data+'/codex-fixture.cjs';
const red='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVR4nO3OMQ0AIBAEsFeCKQwxnQjMQnDAQMLSoXsryXqpzX5rHCUgICAgICAgICAgICAgIPA7sAHTJVpIv2mwBwAAAABJRU5ErkJggg==';
const green='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKklEQVR4nO3NsQ0AAAjDsP5/Gz/BE3SzlDnOTqp17wAAAAAAAAAAAOCxA1SvLGow048dAAAAAElFTkSuQmCC';
await writeFile(cli,`#!/usr/bin/env node
const trace=x=>require('node:fs').appendFileSync(process.env.ARACHNE_DATA_DIR+'/rpc.log',JSON.stringify(x).slice(0,330)+'\\n');
const send=q=>{trace(['out',q]);console.log(JSON.stringify(q));};
const threadId='isolated';
let studio=false,n=0;
const completed=()=>send({method:'turn/completed',params:{threadId,turn:{id:'t'+n,status:'completed'}}});
const item=value=>send({method:'item/completed',params:{threadId,turnId:'t'+n,item:value}});
require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
  trace(['in',JSON.parse(line)]);
  const {id,method,params,result}=JSON.parse(line),answer=result=>send({id,result});
  if(method==='initialize')answer({userAgent:'codex-fixture/0.172.0'});
  if(method==='account/read')answer({account:{type:'chatgpt'}});
  if(method==='thread/start'){
    studio=params.dynamicTools?.some(t=>t.name==='chromove_build');
    answer({thread:{id:threadId,ephemeral:true},model:'test-model',modelProvider:'openai',approvalPolicy:'never',sandbox:{type:'readOnly'}});
  }
  if(method==='mcpServerStatus/list')answer({data:[],nextCursor:null});
  if(method==='model/list')answer({data:[{model:'test-model',displayName:'Mock Codex',supportedReasoningEfforts:[],inputModalities:['text','image']}]});
  if(method==='modelProvider/capabilities/read')answer({imageGeneration:true});
  if(method==='turn/start'){
    const turnId='t'+(++n);
    if(!studio){
      answer({turn:{id:turnId}});item({type:'imageGeneration',id:'i',status:'completed',result:'${green}'});completed();return;
    }
    // Force a single coalesced stdio chunk. The tool RPC must wait for
    // turn/start to bind its ID without relying on process timing.
    const call={id:'ctx',method:'item/tool/call',params:{threadId,turnId,callId:'context',tool:'chromove_context',arguments:{}}};
    console.log(JSON.stringify({id,result:{turn:{id:turnId}}})+'\\n'+JSON.stringify(call));
  }
  if(id==='ctx'&&result?.success){
    const target=JSON.parse(result.contentItems[0].text).target;
    if(target!=='decal')throw Error('No selected decal');
    send({id:'draw',method:'item/tool/call',params:{threadId,turnId:'t'+n,callId:'art',tool:n===1?'chromove_pattern':'chromove_image',
      arguments:n===1?{style:'checker',count:8,angle:0,background:'#ffffff',foreground:'#275add',quietRight:.1}:
        {operation:'edit',prompt:'改成绿色'}}});
  }
  if(id==='draw'&&result?.success){
    item({type:'agentMessage',id:'a',text:'已准备贴图候选，原图层未修改。'});completed();
  }
});
`,{mode:0o700});
const socket=net.createServer().listen(0,'127.0.0.1');
await once(socket,'listening');
const port=socket.address().port,base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
const server=spawn(process.execPath,['server.mjs','--port',String(port)],{cwd:new URL('..',import.meta.url),stdio:'inherit',
  env:{...process.env,CHROMOVE_CODEX_BIN:cli,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',PYTHONDONTWRITEBYTECODE:'1'}});
let browser,page;
async function until(read,label){
  for(let i=0;i<250;i++){
    if(server.exitCode!==null)throw Error('Server exited: '+server.exitCode);
    const result=await read();if(result)return result;await delay(120);
  }
  throw Error('等待超时：'+label);
}
async function api(route,body,status=200){
  const response=await fetch(base+route,body===undefined?{}:{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const result=await response.json();assert.equal(response.status,status,JSON.stringify(result).slice(0,300));return result;
}
const shots=process.env.CHROMOVE_SHOTS;
const shot=async name=>{if(shots)await page.screenshot({path:shots+'/native-'+name+'.png'});};
try{
  await until(()=>fetch(base+'/api/health').then(r=>r.ok,()=>false),'服务启动');
  const imported=await fetch(base+'/api/projects/gltf-import?name=Conversation',{method:'POST',headers:{Origin:base},body:panels()});
  let doc=await imported.json();assert.equal(imported.status,201,JSON.stringify(doc).slice(0,300));
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  const asset=await api(paint+'/assets',{revision:doc.revision,name:'Original.png',data:red},201);
  doc=await api(paint+'/commands',{revision:asset.document.revision,operations:[
    {op:'add',kind:'decal',patch:{name:'Original',image:asset.asset.id,space:'uv',x:.5,y:.5,scale:.42}}
  ]});
  const initial=structuredClone(doc.paint.layers);
  browser=await chromium.launch({executablePath:process.env.CHROMOVE_BROWSER,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
  page=await browser.newPage({viewport:{width:1440,height:912}});
  page.setDefaultTimeout(35000);
  const errors=[];
  page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
  page.on('response',r=>{if(r.status()>=400)console.log(r.status(),r.url().split('?')[0]);});
  await page.goto(base+'/paint.html?project='+doc.id);
  if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
  const layer=page.locator('#layers .layer-row').filter({hasText:'Original'}).locator('.layer-select').first();
  await layer.waitFor({timeout:40000});await layer.click();
  console.log('PASS loaded native project & selected UV decal');
  const root=page.locator('#chromove-assistant'),ui=s=>root.locator(s),btn=name=>root.getByRole('button',{name,exact:true});
  await page.locator('#assistant-open').click();await ui('#connection').click();
  await btn('连接 Codex').click();await btn('断开 Codex').waitFor();await ui('#home').click();
  await ui('#preview-text[data-ready=true]').waitFor();
  const ask=async text=>{
    await ui('#question').fill(text);await ui('#question').press('Enter');
    await ui('#accept-usage').check();await ui('#submit-text').click();
  };
  await ask('帮我制作一个蓝白贴图');
  await ui('.agent-result img').waitFor();await shot('pattern');
  assert.equal((await api(route)).revision,doc.revision);
  console.log('PASS actual launcher & stdio tools, no mutation before approval');
  await btn('应用为新图层').click();
  doc=await until(async()=>{const d=await api(route);return d.revision===doc.revision+1&&d;},'独立图层');
  assert.equal(doc.paint.layers.length,initial.length+1);
  const copy=doc.paint.layers.find(l=>l.image!==asset.asset.id&&l.kind==='decal');
  assert.ok(copy&&copy.id!==initial.at(-1).id);
  assert.deepEqual(doc.paint.layers.filter(l=>l.id!==copy.id),initial);
  assert.equal(copy.scale,.42);
  await ui('.agent-result').filter({hasText:'已新增独立图层'}).waitFor();
  await shot('copy');console.log('PASS original preserved, new editable native layer');
  await ask('改成绿色');
  await ui('#image-accept').check();await ui('#image-send').click();
  await ui('.agent-result img').nth(1).waitFor();
  assert.equal((await api(route)).revision,doc.revision);
  console.log('PASS actual HTTP image review → isolated CLI → PNG candidate');
  await btn('关闭助手').click();
  await page.locator('.paint-menu > summary').filter({hasText:'编辑'}).first().click();
  await page.getByRole('button',{name:'撤销',exact:true}).click();
  doc=await until(async()=>{const d=await api(route);return d.revision!==doc.revision&&d;},'工作台撤销');
  assert.deepEqual(doc.paint.layers,initial);
  assert.deepEqual(errors,[]);
  console.log('PASS Edit → Undo restored initial layers exactly');
  const view=page.locator('.editor-viewport[data-state=ready] > canvas').first();
  await view.focus();await page.keyboard.press('Control+Shift+z');
  doc=await until(async()=>{const d=await api(route);return d.revision!==doc.revision&&d;},'重做');
  assert.deepEqual(doc.paint.layers.find(l=>l.id===copy.id),copy);
  await view.focus();await page.keyboard.press('Control+z');
  doc=await until(async()=>{const d=await api(route);return d.revision!==doc.revision&&d;},'撤销');
  assert.deepEqual(doc.paint.layers,initial);
  console.log('PASS viewport Ctrl+Shift+Z → Ctrl+Z');
}catch(e){
  console.error((await readFile(data+'/rpc.log','utf8').catch(()=>'')).split('\n').slice(-7));
  if(page){await shot('error');if(await page.locator('#chromove-assistant').isVisible())console.error(await page.locator('#chromove-assistant').evaluate(e=>e.shadowRoot.innerText||e.shadowRoot.querySelector('.column').innerText).catch(()=>''));}
  throw e;
}finally{
  if(browser)await browser.close();
  server.kill();
  if(server.exitCode===null)await Promise.race([once(server,'exit'),delay(3500)]);
}
