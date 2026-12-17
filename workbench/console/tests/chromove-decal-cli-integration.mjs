// SPDX-License-Identifier: GPL-3.0-only
import {execFile} from 'node:child_process';
import {createInterface} from 'node:readline';
import {readFile,writeFile} from 'node:fs/promises';
import {promisify} from 'node:util';
import path from 'node:path';
import {panels} from './chromove-panel-fixture.mjs';
import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('chromove-cli-');
const data=runDirectory.path;
const socket=net.createServer().listen(0,'127.0.0.1');
await once(socket,'listening');
const port=socket.address().port,base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
await using imageServer=(process.argv.includes('--art-chain')||process.argv.includes('--art-replay')||process.argv.includes('--art-flow')||process.argv.includes('--phase3')||process.argv.includes('--images')||process.argv.includes('--design'))?await (await import('./chromove-images-workbench.mjs')).imageFixture():null;
const server=spawn(process.execPath,['server.mjs','--port',String(port)],{cwd:new URL('..',import.meta.url),stdio:'inherit',
  env:{...process.env,...imageServer?.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',PYTHONDONTWRITEBYTECODE:'1'}});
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
  await until(()=>fetch(base+'/api/health').then(res=>res.ok,()=>false),'本地服务');
  const imported=await fetch(base+'/api/projects/gltf-import?name=seams',{method:'POST',headers:{Origin:base},body:panels()});
  let doc=await imported.json();assert.equal(imported.status,201,JSON.stringify(doc).slice(0,500));
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  doc=await api(paint+'/commands',{revision:doc.revision,operations:[
    {op:'add',kind:'fill',patch:{name:'测试底色',values:{color:'#386d87',metallic:.2,roughness:.6}}}
  ]});
  browser=await chromium.launch({executablePath:process.env.ARACHNE_BROWSER,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1366,height:768}}),errors=[];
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
  const projected=layer().id;
  const second=await api(paint+'/assets',{revision:doc.revision,name:'新素材.png',data:await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=c.height=128;
    const g=c.getContext('2d');g.fillStyle='#ffaa33';g.fillRect(0,0,128,128);return c.toDataURL().split(',')[1];
  })},201);
  doc=second.document;
  doc=await api(paint+'/commands',{revision:doc.revision,operations:[
    {op:'add',kind:'decal',patch:{name:'UV 图案',image:second.asset.id,space:'uv',x:.5,y:.5,scale:.22,maskEnabled:true,maskBase:1}}
  ]});
  const uv=layer().id,original=structuredClone(doc.paint.layers);
  const bin=process.env.CHROMOVE_CLI||path.resolve('arachne.exe');
  const env={...process.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',CHROMOVE_DEV_WORKSPACE:path.resolve('../..')};
  const args=['--json','--project',doc.id];
  async function cli(...parts){
    const {stdout}=await promisify(execFile)(bin,[...args,...parts],{env,windowsHide:true,timeout:30000});
    return JSON.parse(stdout);
  }
  function fails(code,...parts){
    return assert.rejects(cli(...parts),e=>JSON.parse(e.stderr).code===code);
  }
  const list=()=>cli('decal','list');
  async function preview(label){
    const file=path.join(data,label+'.png');
    const result=await cli('material','preview','--slot','Paper','--size','256','--output',file);
    assert.equal(result.revision,(await list()).revision);
    const png=await readFile(file);
    assert.equal(png.readUInt32BE(16),256);
    return png;
  }
  await page.goto(base+'/paint.html?project='+doc.id);
  if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
  await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:35000});
  const state=await list();
  const denied=await fetch(base+'/api/cli/decal',{method:'POST',headers,body:JSON.stringify({
    project:doc.id,version:(await api('/api/health')).version,data,request:{action:'list'}
  })});
  assert.equal(denied.status,403);
  assert.equal(state.layers.length,2);
  const wrong=await fetch(base+'/api/cli/decal',{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({
      project:doc.id,version:(await api('/api/health')).version,data:path.join(data,'different'),
      request:{action:'list'}
    })});
  assert.equal(wrong.status,409);
  const before=await preview('before');
  if(process.argv.includes('--art-chain')||process.argv.includes('--art-replay')||process.argv.includes('--art-flow')||process.argv.includes('--ghi-design-once')||process.argv.includes('--ghi-poster-once')){
    const {checkArt}=await import('./chromove-art-flow.mjs');
    await checkArt({page,api,route,doc,fixture:imageServer,base,projected,until,
      mode:process.argv.includes('--art-chain')?'chain':process.argv.includes('--art-replay')?'replay':process.argv.includes('--art-flow')?'fixture':process.argv.includes('--ghi-design-once')?'design':'poster'});
    assert.deepEqual(errors,[]);
  }else if(process.argv.includes('--phase3')){
    const {check}=await import('./chromove-phase3.mjs');
    await check({page,api,route,doc,fixture:imageServer,base,uv,projected,cli,fails,until});
    assert.deepEqual(errors,[]);
  }else if(process.argv.includes('--brief')){
    const {checkBrief}=await import('./chromove-brief-flow.mjs');
    await checkBrief({page,cli,api,route,until});
    assert.deepEqual(errors,[]);
  }else if(process.argv.includes('--consented-visual-once')){
    const {checkVisual}=await import('./chromove-visual-once.mjs');
    await checkVisual({page,until,api,route});
    assert.deepEqual(errors,[]);
  }else if(process.argv.includes('--offline-tools')){
    const root=page.locator('#chromove-assistant');
    const rev=doc.revision;
    await page.locator('#assistant-open').click();
    await root.locator('#tools').click();
    await root.locator('[data-tab=images]').click();
    await until(()=>root.locator('#image-kind').evaluate(s=>['chat','vision','generate','edit'].every(v=>s.querySelector('[value="'+v+'"]')?.disabled)),'unavailable image services');
    assert.deepEqual(await root.locator('#image-kind').evaluate(s=>Array.from(s.options).filter(o=>!o.disabled).map(o=>o.value)),['cutout','upscale']);
    await root.locator('#design-open').click();
    const studio=page.locator('#chromove-design');
    await studio.locator('#strip button').first().waitFor();
    await studio.locator('[data-tab=edit]').click();
    assert.equal(await studio.locator('#edit-model').isVisible(),false);
    assert.ok(await studio.locator('#repair').isVisible());
    await studio.locator('[data-tab=flow]').click();
    await studio.locator('#template').selectOption('fix');
    await studio.locator('#loadflow').click();
    assert.equal(await studio.locator('#steps button').count(),1);
    await studio.locator('[data-tab=layers]').click();
    assert.equal(await studio.locator('#identify').isVisible(),false);
    await studio.locator('#local-layers summary').click();
    assert.ok(await studio.locator('#auto').isVisible());
    assert.equal((await api(route)).revision,rev);
    assert.deepEqual(errors,[]);
    console.log('PASS offline image tools, local repair template, no model controls, no writes');
  }else if(process.argv.includes('--consented-text-once')){
    const {oneTextTurn}=await import('./chromove-2e-codex.mjs');
    await oneTextTurn({page,api,route,uv,doc,until});
    assert.deepEqual(errors,[]);
  }else if(process.argv.includes('--proposal')||process.argv.includes('--observe-proposal')){
    const {checkProposal}=await import('./chromove-2e-proposal.mjs');
    await checkProposal({data,doc,page,cli,until,api,route,uv,projected,preview,before,fails});
    assert.deepEqual(errors,[]);
  }else if(process.argv.includes('--joint')){
    const {checkJoint}=await import('./chromove-joint-acceptance.mjs');
    await checkJoint({base,data,api,route,doc,cli,page,until,uv,projected,original,preview});
    assert.deepEqual(errors,[]);
  }else if(process.argv.includes('--design')){
    const {checkDesign}=await import('./chromove-design-workbench.mjs');
    await checkDesign({page,until,api,route,doc,fixture:imageServer,base,projected,uv});
    assert.deepEqual(errors,[]);
  }else if(imageServer){
    const {checkImages}=await import('./chromove-images-workbench.mjs');
    await checkImages({page,until,api,route,doc,fixture:imageServer,base});
    assert.deepEqual(errors,[]);
  }else if(process.argv.includes('--assistant-loft')||process.argv.includes('--assistant-delivery')||process.argv.includes('--assistant-scene')||process.argv.includes('--assistant-extended')){
    const {checkScene}=await import('./chromove-assistant-scene.mjs');
    await checkScene({page,base,api,until,data});
    assert.deepEqual(errors,[]);
  }else if(process.argv.includes('--assistant-textures')){
    const {checkAssistantTextures}=await import('./chromove-assistant-textures.mjs');
    await checkAssistantTextures({page,base,api,until,data,png});
    assert.deepEqual(errors,[]);
  }else if(process.argv.includes('--assistant-windows')){
    const {checkAssistantWindow}=await import('./chromove-assistant-desktop.mjs');
    await checkAssistantWindow({base,doc,data,uv,api,route,until,cli});
  }else if(process.argv.includes('--assistant')){
    const {checkAssistant}=await import('./chromove-assistant-workbench.mjs');
    await checkAssistant({page,doc,route,api,until,uv,projected,data,original});
    assert.deepEqual(errors,[]);
  }else if(process.argv.includes('--tasks')){
    const {checkLocalTasks}=await import('./chromove-task-workbench.mjs');
    await checkLocalTasks({api,base,data,route,doc,uv,projected,preview,original,fails,until});
    assert.deepEqual(errors,[]);
  }else if(process.argv.includes('--observe')){
    // A separate Agent process supplies the writes. This process only verifies them.
    await page.locator('[data-canvas=both]').click();
    await page.getByLabel('UV 画布',{exact:true}).waitFor();
    console.log('READY '+JSON.stringify({data,project:doc.id,revision:state.revision,slot:state.slot}));
    for(const [step,id] of [uv,projected].entries()){
      const revision=state.revision+step*2;
      for(let i=0;i<480;i++){
        if((await api(route)).revision>revision)break;
        await delay(500);
      }
      assert.equal((await api(route)).revision,revision+1);
      await until(async()=>page.locator('#layers [data-layer-id="'+id+'"][data-cli-flash]').count(),'外部图层高亮');
      await delay(1200);
      await page.screenshot({path:'test-data/cli-follow-'+step+'.png'});
      const image=await preview('external-'+step);
      assert.notDeepEqual(image,before);
      console.log('OBSERVED',step,revision+1);
      for(let i=0;i<360;i++){
        if((await api(route)).revision>revision+1)break;
        await delay(500);
      }
      assert.deepEqual((await api(route)).paint.layers,original);
      assert.deepEqual(await preview('external-undo-'+step),before);
      console.log('RESTORED',step,revision+2);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS external Agent writes in both spaces, events, CLI preview and restoration');
    process.exitCode=0;
  }else{
    for(const [id,space,dx] of [[uv,'uv',.125],[projected,'projector',.1]]){
      const start=await list(),rev=start.revision;
      const selected=await cli('decal','select','--layer-id',id,'--if-revision',String(rev),'--request-id','move-'+space);
      assert.equal(selected.layerId,id);
      const one=['decal','transform','--layer-id',id,'--space',space,'--if-revision',String(rev),
        '--request-id','move-'+space,'--dx',String(dx),'--scale-by','0.85'];
      assert.equal((await cli(...one,'--dry-run')).action,'plan');
      assert.equal((await list()).revision,rev);
      const done=await cli(...one);
      assert.equal(done.revision,rev+1);
      assert.ok(Object.values(done.verification).every(Boolean));
      await until(async()=>page.locator('#cli-material-notice').isVisible(),'工作台变更通知');
      await until(async()=>page.locator('#cli-material-notice output').innerText().then(t=>t.includes(space==='uv'?'横向':'中心')),'高亮目标');
      const after=(await list()).layers.find(l=>l.id===id);
      if(space==='uv'){
        assert.equal(after.x,.625);assert.equal(after.scale,.22*.85);
      }else{
        assert.deepEqual(after.center,[.1,0,0]);assert.equal(after.size,Math.sqrt(3)*.85);assert.ok(Math.abs(after.depth-1.2*.85)<1e-10);
      }
      const changed=await preview('changed-'+space);
      assert.notDeepEqual(changed,before);
      assert.equal((await cli(...one)).replayed,true);
      await fails('conflict',...one.map(v=>v==='move-'+space?'another-'+space:v));
      await fails('conflict',...one.map(v=>v==='0.85'?'0.9':v));
      await fails('conflict','decal','undo','--request-id','wrong','--if-revision',String(done.revision));
      const undo=await cli('decal','undo','--request-id','move-'+space,'--if-revision',String(done.revision));
      assert.equal(undo.revision,rev+2);
      assert.deepEqual((await api(route)).paint.layers,original);
      assert.deepEqual(await preview('restored-'+space),before);
      const trace=await cli('decal','trace','--request-id','move-'+space);
      assert.deepEqual(trace.events.map(e=>e.phase),['select','plan','transform','failed','undo']);
      const tail=await cli('decal','trace','--cursor',String(trace.events.at(-2).cursor),'--request-id','move-'+space);
      assert.deepEqual(tail.events.map(e=>e.phase),['undo']);
      console.log('PASS',space,done.changes,done.verification,'restored PNG',before.length);
    }
    const rev=(await list()).revision;
    const moves=[{id:uv,space:'uv',image:importedImage.asset.id},{id:projected,space:'projector',scaleBy:.9}];
    const batch=path.join(data,'batch.json');
    const commit=['decal','batch','--file',batch,'--if-revision',String(rev),'--request-id','pair'];
    await writeFile(batch,JSON.stringify([moves[0],{...moves[1],id:'missing'}]));
    await fails('not_found',...commit);
    assert.equal((await list()).revision,rev);
    await writeFile(batch,JSON.stringify(moves));
    const pair=await cli(...commit);
    assert.equal(pair.revision,rev+1);
    assert.equal((await list()).layers.find(l=>l.id===uv).image,importedImage.asset.id);
    const proc=spawn(bin,[...args,'decal','serve'],{env,windowsHide:true});
    const closed=once(proc,'close');
    try{
      const lines=createInterface({input:proc.stdout})[Symbol.asyncIterator]();
      async function ask(q){
        proc.stdin.write(JSON.stringify(q)+'\n');
        return JSON.parse((await lines.next()).value);
      }
      assert.equal((await ask({action:'events',since:rev})).events.length,1);
      assert.equal((await ask({action:'bad'})).error.code,'usage');
      assert.equal((await ask({action:'list',project:'not-this-session'})).error.code,'usage');
      assert.equal((await ask({action:'transform',revision:rev+1,requestId:'invalid-op',
        moves:[{id:uv,space:'uv',delta:[.05,0,0],locked:false}]})).error.code,'usage');
      assert.equal((await ask({action:'undo',revision:rev+1,requestId:'pair'})).revision,rev+2);
      assert.equal((await ask({action:'list'})).revision,rev+2);
    }finally{proc.stdin.end();await closed;}
    assert.deepEqual((await api(route)).paint.layers,original);
    await api(paint+'/commands',{revision:rev+2,operations:[{op:'update',id:uv,patch:{locked:true}}]});
    await fails('locked',...commit.map(v=>v===String(rev)?String(rev+3):v==='pair'?'locked':v));
    assert.equal((await list()).revision,rev+3);
    assert.deepEqual(errors,[]);
    const edits=[{op:'update',id:uv,patch:{locked:false}}];
    await api(paint+'/commands',{revision:rev+3,operations:edits});
    await fails('conflict',...commit.map(v=>v===String(rev)?String(rev+3):v==='pair'?'manual-wins':v));
    assert.equal((await list()).revision,rev+4);
    console.log('PASS batch rollback, replacement, lock, JSONL, revision and history');
  }
}finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}

