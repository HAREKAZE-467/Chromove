// SPDX-License-Identifier: GPL-3.0-only
// Real assistant UI and Node agent manager, deterministic model and write ports.
// CHROMOVE_BROWSER=/path/to/chromium node tests/chromove-conversation-browser.mjs
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {createAgentManager} from '../agent-connections.mjs';
import {creativeService} from '../creative-service.mjs';
import {readFile} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
const asset='a'.repeat(64);
const sample={id:'demo',revision:1,source:{format:'glb',material:'body'},paint:{layers:[{id:'d1',kind:'decal',space:'uv',image:asset,name:'人像'}],assets:{[asset]:{width:128,height:128,name:'示例'}}}};
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
let turn=0,visuals=0;
const fixture=(_file,_cwd,{onEvent,onTool,visual})=>({
  async initialize(){return {login:'chatgpt',version:'1.2.3'};},
  async catalog(){return {models:[{model:'alt',name:'Second model',levels:['medium'],effort:'medium',vision:true},{model:'demo',name:'Codex fixture',levels:['high'],effort:'high',vision:true}],imageGeneration:true};},
  async start(){return {model:'demo',toolsReady:true};},
  async turn(text,selection){
    if(!visual)assert.equal(selection.model,'alt');
    const id='t'+(++turn);
    setTimeout(()=>{
      const fire=item=>onEvent('item/completed',{turnId:id,item});
      if(visual){
        visuals++;
        fire({type:'imageGeneration',status:'completed',...(visuals===2?{fileId:'opaque'}:{result:png})});
      }else{
        const ask=(tool,args)=>onTool({turnId:id,tool,callId:tool+id,arguments:args});
        assert.equal(ask('chromove_context',{}).success,true);
        const result=turn<=2?ask('chromove_pattern',{style:'checker',background:'#ffffff',foreground:'#1010dd',count:8,angle:0,quietRight:turn===2?.3:0}):
          ask('chromove_image',{operation:'generate',prompt:'蓝白流体'});
        assert.equal(result.success,true);
        fire({type:'agentMessage',id:'a',text:'候选已准备，原图层未修改。'});
      }
      onEvent('turn/completed',{turn:{id,status:'completed'}});
    },120);
    return id;
  },close(){}
});
const manager=createAgentManager('.',{env:{CHROMOVE_CODEX_BIN:process.execPath,PATH:''},connect:fixture});
const service=creativeService({agents:manager,read:()=>sample});
const browser=await chromium.launch({executablePath:process.env.CHROMOVE_BROWSER,headless:true,args:['--disable-dev-shm-usage','--no-sandbox']});
const page=await browser.newPage({viewport:{width:1210,height:804}});
const errors=[];
page.on('pageerror',e=>{errors.push(e.message);console.error(e);});
page.setDefaultTimeout(5500);
const html=`<!doctype html><html lang="zh"><meta charset="utf-8"><style>body{background:#222;font:14px sans-serif}</style><div id="assistant-tools"><button id="assistant-open">AI 助手</button><button id="assistant-pause"></button><select id="assistant-mode"><option value="manual">手动</option></select></div><button id="assistant-menu"></button><details id="window-menu"></details>
<script type="module">
import {installAssistant} from '/chromove-assistant.mjs';
const doc=window.doc=${JSON.stringify(sample)};
window.bounds=[.1,.1,.5,.3];window.writes=[];
const a=installAssistant({read:()=>doc,original:()=>doc,selection:()=>window.bounds,view:()=>'uv',asset:()=>null,layer:()=>'d1',
  url:()=>'data:image/png;base64,${png}',editing:()=>false,drawing:()=>null,
  candidate:fn=>{window.preview=!!fn;return true;},
  async write(id,body){window.writes.push(body);return {asset:{id:'1234567889'},document:doc};}
});
a.connect('demo');
</script></html>`;
await page.route('**/*',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/')return route.fulfill({contentType:'text/html;charset=utf-8',body:html});
  if(/^\/[\w.-]+\.(mjs|css)$/.test(path))return route.fulfill({contentType:path.endsWith('.mjs')?'text/javascript;charset=utf-8':'text/css',body:await readFile(new URL('../public'+path,import.meta.url))});
  const q=route.request().postDataJSON();
  try{
    const json=path.endsWith('/agents')?{agents:await manager.handle(q)}:path.endsWith('/dialog')?manager.dialog(q):
      path.endsWith('/creative')?await service.handle(q):path.endsWith('/tasks')?{task:null}:path.endsWith('/brief')?{attach:false}:
      path.endsWith('/usage')?{policy:{rates:{}},total:{},holds:{},rows:[]}:path.endsWith('/credentials')?{services:[]}:{};
    return route.fulfill({json});
  }catch(e){if(e.taskCode!=='image_reference_only')console.error(path,e.message);return route.fulfill({status:422,json:{code:e.taskCode}});}
});
const root=page.locator('#chromove-assistant'),ui=s=>root.locator(s),btn=n=>root.getByRole('button',{name:n,exact:true});
const shot=async name=>{if(process.env.CHROMOVE_SHOTS)await root.screenshot({path:process.env.CHROMOVE_SHOTS+'/'+name+'.png'});};
const ask=async text=>{
  await ui('#question').fill(text);await ui('#question').press('Enter');
  await ui('#accept-usage').check();await ui('#submit-text').click();
};
try{
  await page.goto('http://localhost:38779/');await page.locator('#assistant-open').click();await ui('#question').waitFor();
  await shot('start');await ui('#connection').click();await btn('连接 Codex').click();await btn('断开 Codex').waitFor();
  await ui('#home').click();await ui('#preview-text[data-ready=true]').waitFor();
  await ui('#model-picker').selectOption('alt');
  assert.equal(await ui('#effort-picker').inputValue(),'medium');
  await ask('帮我制作一个贴图，蓝白棋盘格');
  await ui('.agent-result img').waitFor();await shot('pattern');
  await btn('对照预览').click();assert.equal(await page.evaluate(()=>window.preview),true);
  await btn('对照预览').click();assert.equal(await page.evaluate(()=>window.preview),false);
  assert.equal(await page.evaluate(()=>window.writes.length),0);
  await ask('右边再多留一点白');await ui('.agent-result img').nth(1).waitFor();
  assert.notEqual(await ui('.agent-result img').first().getAttribute('src'),await ui('.agent-result img').last().getAttribute('src'));
  await btn('应用为新图层').last().click();
  assert.equal(await page.evaluate(()=>window.writes[0].placement.scale),.4);
  await page.evaluate(()=>{window.bounds=null;});
  await btn('应用为新图层').first().click();
  assert.equal(await page.evaluate(()=>window.writes.length),1);
  await ask('画一张流体底纹');await ui('#image-accept').waitFor();
  assert.equal(visuals,0);await shot('review');
  await ui('#image-reset').click();await btn('核对图像请求').click();await ui('#image-accept').waitFor();
  assert.equal(visuals,0);
  await ui('#image-accept').check();await ui('#image-send').click();
  await ui('.agent-result img').nth(2).waitFor();await shot('artwork');
  await btn('应用为新图层').last().click();
  assert.deepEqual(await page.evaluate(()=>window.writes[1].decalTarget),{id:'d1',image:asset,copy:true});
  assert.equal(visuals,1);
  await ask('再做一版');await ui('#image-accept').check();await ui('#image-send').click();
  const local=btn('选择本机 PNG 作为候选');
  await local.waitFor();
  const [picker]=await Promise.all([page.waitForEvent('filechooser'),local.click()]);
  await picker.setFiles({name:'manual.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await ui('.agent-result img').nth(3).waitFor();
  assert.equal(visuals,2);
  assert.equal(await page.evaluate(()=>window.writes.length),2);
  assert.deepEqual(errors,[]);
  console.log('PASS assistant launcher → connection → reviewed conversational tool → editable candidate → follow-up → guarded UV placement → stale rejection → reviewed image → decal copy payload → opaque fileId/manual PNG recovery');
} catch(e){
  console.error(await root.evaluate(e=>e.shadowRoot.querySelector('section').innerText).catch(()=>''));await shot('error');throw e;
} finally{manager.dispose();service.dispose();await browser.close();}
