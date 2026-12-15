// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {gunzipSync} from 'node:zlib';
import {exportGame} from './chromove-acceptance-export.mjs';
import {chromium} from 'playwright-core';
import {unzipSync} from 'three/addons/libs/fflate.module.js';
import {createTestRun} from './test-run-directory.mjs';

const until=async(fn,label)=>{
  for(let i=0;i<600;i++){const v=await fn();if(v)return v;await delay(100);}
  throw Error('等待超时 '+label);
};
const transfer=process.argv.includes('--migration')?await import('./chromove-migration-acceptance.mjs'):null;
const marker='fixture-'+crypto.randomUUID();
const forbidden=[marker];
// Native model guides use ZIP64. Inspect arrays in chunks without allocating
// from 32-bit placeholder sizes or exposing path markers on the command line.
function scanGuide(data){
  const tokens=forbidden.flatMap(s=>[s,s.replaceAll('\\','/'),JSON.stringify(s).slice(1,-1)]);
  execFileSync(process.env.PYTHON||'python',['-I','-c',`
import io, sys, zipfile, json
tokens = [s.encode(enc) for s in json.loads(sys.stdin.buffer.readline()) for enc in ("utf-8","utf-16le")]
overlap = max(map(len, tokens))
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as src:
    remaining = 512 * 1024 * 1024
    for entry in src.infolist():
        with src.open(entry) as stream:
            tail = entry.filename.encode()
            while True:
                chunk = stream.read(1024 * 1024)
                remaining -= len(chunk)
                block = tail + chunk
                if remaining < 0 or any(t in block for t in tokens):
                    raise ValueError("invalid guide size or private field")
                if not chunk:
                    break
                tail = chunk[-overlap:]
`],{input:Buffer.concat([Buffer.from(JSON.stringify(tokens)+'\n'),data]),windowsHide:true});
}
function scan(bytes,label,depth=0,tokens=forbidden){
  const data=Buffer.from(bytes);
  assert.ok(depth<6);
  for(const token of tokens){
    for(const name of new Set([token,token.replaceAll('\\','/'),JSON.stringify(token).slice(1,-1)])){
      assert.ok(!data.includes(name)&&!data.includes(name,'utf16le'),'private field in '+label);
    }
  }
  if(data.length>4&&data.readUInt32LE(0)===0x04034b50){
    if(label.endsWith('.npz'))return scanGuide(data);
    let size=0;
    const entries=unzipSync(data,{filter:entry=>{
      size+=entry.originalSize;
      assert.ok(size<=512*1024*1024,'oversized or ZIP64 archive '+label+' '+entry.name+' '+size);
      return true;
    }});
    for(const [k,v] of Object.entries(entries)){
      scan(k,'archive name',depth+1);scan(v,k,depth+1);
      assert.doesNotMatch(k,/(?:^|\/)(?:automation|registry\.json|usage\.json|credential-[^/]+\.json|skill\.json)(?:\/|$)/);
    }
    return entries;
  }
  if(data[0]===31&&data[1]===139)scan(gunzipSync(data),label,depth+1);
}
async function host(data){
  const socket=net.createServer().listen(0,'127.0.0.1');await once(socket,'listening');
  const port=socket.address().port,base='http://127.0.0.1:'+port;
  await new Promise(r=>socket.close(r));
  const env={...process.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',ARACHNE_SERVICE_STDIN:'1',PYTHONDONTWRITEBYTECODE:'1'};
  for(const key of Object.keys(env))if(/^(CHROMOVE_|OPENAI_|ANTHROPIC_|GEMINI_|CODEX_|DSH_|ANTIGRAVITY_)/i.test(key))delete env[key];
  const cwd=process.env.CHROMOVE_ACCEPT_STAGE||new URL('..',import.meta.url);
  if(process.env.CHROMOVE_ACCEPT_STAGE)delete env.PYTHON;
  const child=spawn(process.execPath,['--import',new URL('./chromove-offline-host.mjs',import.meta.url).href,
    ...(process.env.CHROMOVE_ACCEPT_STAGE?['--import',new URL('./chromove-stage-guard.mjs',import.meta.url).href]:[]),'server.mjs','--port',String(port)],{cwd,env,stdio:['pipe','inherit','inherit'],windowsHide:true});
  const done=once(child,'exit');
  const headers={Origin:base,'Content-Type':'application/json'};
  async function api(route,body,status=200,extra={}){
    const r=await fetch(base+route,body===undefined?{}:{method:'POST',headers:{...headers,...extra},body:JSON.stringify(body)});
    const value=await r.json();
    if(r.status!==status)throw Error(route+' '+r.status+' '+(value.code??value.error??''));
    return value;
  }
  await until(()=>{if(child.exitCode!==null)throw Error('service stopped');return fetch(base+'/api/health').then(r=>r.ok,()=>false);},'service');
  return {base,headers,api,async [Symbol.asyncDispose](){
    if(child.exitCode===null)child.stdin.end();
    assert.equal((await done)[0],0);
  }};
}
const unexpected=[];
async function workspace(browser,h,id){
  const p=await browser.newPage({viewport:{width:1400,height:850},serviceWorkers:'block'});
  p.setDefaultTimeout(15000);
  p.on('pageerror',e=>{unexpected.push(e.message);console.error('workbench',e.message);});
  await p.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url());
    if(u.origin!==h.base&&!['blob:','data:'].includes(u.protocol)||
       /^\/api\/automation\/(images|dialog|agents|credentials)/.test(u.pathname)){
      unexpected.push(u.pathname);return r.abort();
    }
    return r.continue();
  });
  await p.goto(h.base+'/paint.html?project='+id);
  if(await p.locator('#welcome-dialog[open]').isVisible())await p.keyboard.press('Escape');
  await p.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:40000});
  return p;
}
const view=p=>p.locator('#chromove-design');
async function openLayer(p,id){
  await p.locator('#layers [data-layer-id="'+id+'"]').first().click({button:'right'});
  await p.getByText('设计与拆层…',{exact:true}).filter({visible:true}).first().click();
  await view(p).locator('#strip button').first().waitFor();
}
async function output(h,id){
  const route='/api/projects/'+id;
  const {revision}=await h.api(route);
  const task=await h.api(route+'/paint/backup',{revision,requestId:crypto.randomUUID()},202);
  const job=await until(async()=>{
    const j=await h.api(route+'/jobs/'+task.id);
    if(j.status==='failed')throw Error(j.error);
    return j.status==='completed'&&j;
  },'工程包');
  const response=await fetch(new URL(job.archiveUrl,h.base));assert.ok(response.ok);
  const zip=Buffer.from(await response.arrayBuffer());
  assert.ok(Object.keys(scan(zip,'project')).length);
  scan(JSON.stringify(await h.api(route+'/jobs/'+task.id+'/log')),'job log');
  return zip;
}
async function register(h,folder){
  const root=path.join(folder,marker);await fs.mkdir(root);
  await fs.writeFile(path.join(root,'skill.json'),JSON.stringify({schema:1,id:'public.fixture',version:'1.0.0',stages:['preview'],
    inputs:['image'],outputs:['image'],permissions:['project.read'],requires:[]}));
  await fs.writeFile(path.join(root,'private.txt'),marker);
  const call=q=>h.api('/api/automation/skills',q,200,{'X-Chromove-Workspace':'skills'});
  const result=await call({action:'add',root,source:marker,license:'fixture'});
  const key=result.registrations[0].key;
  scan(JSON.stringify(await call({action:'enable',key})),'catalog');
  return async()=>{
    assert.deepEqual((await call({action:'remove',key})).registrations,[]);
    assert.equal(await fs.readFile(path.join(root,'private.txt'),'utf8'),marker);
  };
}
const sendTask=async(h,id,t,action,extra={})=>(await h.api('/api/projects/'+id+'/tasks',{
  action,task:t?.id,version:t?.version,revision:t?.revision,requestId:crypto.randomUUID(),...extra
})).task;
async function checkIsolation(dir){
  for(const f of ['./package.json','../../package.json','../../workspace-paths.json']){
    scan(await fs.readFile(new URL('../'+f,import.meta.url)),f);
  }
  for(const f of await fs.readdir(dir,{recursive:true,withFileTypes:true})){
    const full=path.join(f.parentPath,f.name),name=path.relative(dir,full).replaceAll('\\','/');
    if(!f.isFile()||/^automation\//.test(name))continue;
    scan(name,'cache path');
    // A local job snapshot can point at the working data root for its own assets.
    // Never allow library paths or note contents there. Archives enforce every token.
    const localSnapshot=/\/jobs\/[^/]+\/snapshot\.json$/.test(name);
    const file=await fs.readFile(full);
    // Outside the installation directory, portableSource preserves absolute
    // local model references. Verify each path against the actual data root.
    // This exception is never used for archives, imported data, or logs.
    if(process.env.CHROMOVE_ACCEPT_STAGE&&/^projects\/[^/]+\/(?:project(?:-draft)?\.json|history-snapshots\/[a-f0-9]{64}\.json\.gz)$/.test(name)){
      const raw=name.endsWith('.gz')?gunzipSync(file):file;
      const record=JSON.parse(raw);
      scan(raw,name,0,forbidden.filter(t=>t!==dir));
      async function localPath(value,key){
        if(typeof value!=='string'||!path.isAbsolute(value))return value;
        const resolved=await fs.realpath(value);
        const relative=path.relative(await fs.realpath(dir),resolved);
        assert.ok(relative&&!relative.startsWith('..')&&!path.isAbsolute(relative),'source outside user data '+key);
        assert.equal(path.normalize(value),resolved,'redirected source '+key);
        return relative;
      }
      async function verifyRecord(record){
        if(!record||typeof record!=='object')return;
        if(!record.source){for(const child of Object.values(record))await verifyRecord(child);return;}
        for(const key of ['bundle','cacheRun','reviewSource','baseImage'])
          if(record.source?.[key])record.source[key]=await localPath(record.source[key],key);
        const files=record.source?.files;
        if(files)for(const [k,hash] of Object.entries(files)){
          const key=await localPath(k,'files');
          if(key!==k){delete files[k];files[key]=hash;}
        }
      }
      await verifyRecord(record);
      scan(JSON.stringify(record),name);
      continue;
    }
    scan(file,name,0,localSnapshot?forbidden.filter(t=>t!==dir):forbidden);
  }
}
async function restart(dir,{id,queued,doc}){
  await using h=await host(dir);
  const route='/api/projects/'+id;
  const status=()=>sendTask(h,id,null,'status');
  const paused=await status();
  assert.equal(paused.id,queued.id);assert.equal(paused.state,'paused');
  assert.equal(paused.events.at(-1).event,'reopened');
  await delay(1600);
  assert.equal((await h.api(route)).revision,doc.revision);
  assert.equal((await status()).writes,0);
  await sendTask(h,id,paused,'resume');
  const completed=await until(async()=>{const t=await status();return t.state==='done'&&t;},'恢复');
  assert.equal(completed.writes,1);
  assert.equal((await h.api(route)).revision,doc.revision+1);
  console.log('PASS interrupted queue paused after service restart, one write after explicit resume');
}
async function manual(browser,dir,lib){
  await using h=await host(dir);
  let doc=await h.api('/api/projects',{workflowType:'pbr_paint',name:'手动 · 七色版',modelTemplate:'plane'},201);
  const {id}=doc,route='/api/projects/'+id,paint=route+'/paint';
  const p=await workspace(browser,h,id);
  assert.equal(await p.locator('#assistant-mode').inputValue(),'manual');
  const data=await p.evaluate(()=>{
    const c=document.createElement('canvas');c.width=320;c.height=192;
    const g=c.getContext('2d');
    const rect=(color,...v)=>{g.fillStyle=color;g.fillRect(...v);};
    rect('#2d3847',10,10,300,172);rect('#f6e7cc',20,20,280,152);
    rect('#537693',30,30,148,132);
    for(let x=40;x<170;x+=16)rect('#98c0b9',x,35,5,122);
    for(const x of [192,228,264]){rect('#d88780',x,34,7,21);rect('#d88780',x-7,41,21,7);}
    rect('#805473',74,52,38,38);rect('#805473',57,90,72,62);
    for(let x=195;x<275;x+=45){
      rect('#b85635',x,84,9,52);rect('#b85635',x,84,30,8);rect('#b85635',x,106,28,7);
    }
    return c.toDataURL().split(',')[1];
  });
  await p.close();
  const upload=await h.api(paint+'/assets',{revision:doc.revision,name:'七色稿.png',data},201);
  doc=await h.api(paint+'/commands',{revision:upload.document.revision,operations:[
    {op:'add',kind:'fill',patch:{name:'底色',values:{color:'#405467',roughness:.4,metallic:.2}}},
    {op:'add',kind:'decal',patch:{name:'图案',image:upload.asset.id,space:'uv',x:.5,y:.5,scale:.45,maskEnabled:true,maskBase:1}}
  ]});
  const original=doc.paint.layers.at(-1),layer=original.id;
  const page=await workspace(browser,h,id);
  const root=view(page),el=s=>root.locator('#'+s),hit=s=>el(s).click();
  try{
    await page.locator('[data-canvas=both]').click();
    await openLayer(page,layer);await hit('tint');
    assert.equal((await h.api(route)).revision,doc.revision);
    await hit('apply');await root.waitFor({state:'hidden'});
    doc=await h.api(route);
    const applied=doc.paint.layers.at(-1);
    assert.notEqual(applied.image,original.image);
    assert.deepEqual({...applied,image:original.image},original);
    assert.ok(doc.paint.assets[original.image]);
    if(transfer)await openLayer(page,layer);
    else{
      await page.keyboard.press('F6');
      await page.locator('#assets [data-asset-id="'+original.image+'"]').first().click({button:'right'});
      await page.getByText('设计与拆层…',{exact:true}).filter({visible:true}).first().click();
      await el('strip button').first().waitFor();
    }
    await root.locator('[data-tab=layers]').click();await hit('freeze');
    await root.locator('#local-layers>summary').click();
    await el('tool').selectOption('pick');
    const sample=[['底色',23,22],['色块',32,37],['纹样',42,45],['花瓣',195,42],['人物',80,63],['字标',198,95]];
    for(const [name,x,y] of sample){
      const box=await el('art').boundingBox();
      await page.mouse.click(box.x+box.width*x/320,box.y+box.height*y/192);
      await el('name').fill(name);await hit('add');
      assert.ok((await el('tree').textContent()).includes(name),name+' '+await el('status').textContent());
    }
    assert.equal(await el('tree input').count(),7);
    assert.match(await el('report').textContent(),/全层差异 0 px/);
    const hidden=async name=>{
      const eye=root.getByLabel('显示'+name,{exact:true});
      await eye.uncheck();
      const d=page.waitForEvent('download');await hit('zip');
      const archive=scan(await fs.readFile(await (await d).path()),'layers');
      assert.deepEqual(archive['original.png'],archive['check/full.png']);
      assert.notDeepEqual(archive['check/visible.png'],archive['check/full.png']);
      for(const key of ['original.png','check/full.png','check/visible.png',...Object.keys(archive).filter(k=>/^\d\d-/.test(k))]){
        const b=Buffer.from(archive[key]);
        assert.equal(b.readUInt32BE(16),320);assert.equal(b.readUInt32BE(20),192);assert.equal(b[25],6);
      }
      const b=Buffer.from(archive['check/visible.png']);
      await eye.check();return b;
    };
    assert.notDeepEqual(await hidden('人物'),await hidden('字标'));
    await hit('document');await root.waitFor({state:'hidden',timeout:30000});
    doc=await h.api(route);
    const [drawing]=Object.values(doc.paint.imageDocuments);
    assert.equal(drawing.layers.filter(l=>l.maskEnabled&&l.parentId).length,7);
    await page.waitForTimeout(300);
    await page.screenshot({path:'test-data/acceptance-seven.png'});
    await page.close();
    assert.deepEqual((await h.api('/api/automation/skills',{action:'list'},200,{'X-Chromove-Workspace':'skills'})).registrations,[]);
    assert.equal((await h.api('/api/automation/usage',{action:'status'},200,{'X-Chromove-Workspace':'settings'})).total.calls,0);
    console.log('PASS manual edits completed offline before temporary library registration');
    const remove=await register(h,lib);
    const job=await sendTask(h,id,null,'create',{revision:doc.revision,mode:'autonomous',
      context:{view:'uv',layers:[layer]},policy:{pace:1400,maxWrites:1},
      steps:[{type:'transform',id:'move',moves:[{id:layer,space:'uv',delta:[.04,0,0]}]}]});
    const noted=await sendTask(h,id,job,'note',{text:marker});
    assert.equal(noted.notes.at(-1).text,marker);
    const migration=await transfer?.pack({browser,h,doc,workspace,scan,marker});
    const zip=await output(h,id);
    scan(JSON.stringify(await h.api('/api/health')),'health');
    await remove();
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir,'automation','registry.json'),'utf8')),[]);
    assert.ok(!(await fs.readdir(path.join(dir,'automation'))).some(s=>s==='usage.json'||s.startsWith('credential-')));
    assert.deepEqual(unexpected,[]);
    console.log('PASS manual dual view, original decal retained, seven native masks, two hidden checks and share archive');
    const queued=await sendTask(h,id,noted,'resume');
    assert.equal(queued.state,'running');
    return {zip,id,layer,drawing,doc,queued,migration};
  }catch(e){
    if(!page.isClosed()){console.error('manual',await el('status').textContent());await page.screenshot({path:'test-data/acceptance-error.png'});}
    throw e;
  }
}
async function restore(browser,dir,previous){
  await using h=await host(dir);
  if(transfer){
    await transfer.verify({browser,h,workspace,previous,until});
    assert.deepEqual(unexpected,[]);
    return;
  }
  const resp=await fetch(h.base+'/api/projects/paint-import',{method:'POST',headers:{Origin:h.base,'Content-Type':'application/zip'},body:previous.zip});
  const d=await resp.json();assert.ok(resp.ok,d.error);
  assert.deepEqual(d.paint.layers,previous.doc.paint.layers);
  assert.deepEqual(Object.values(d.paint.imageDocuments)[0],previous.drawing);
  const route='/api/projects/'+d.id;
  const changed=await h.api(route+'/paint/commands',{revision:d.revision,operations:[
    {op:'update',id:previous.layer,patch:{x:.4}}
  ]});
  assert.equal(changed.paint.layers.at(-1).x,.4);
  const p=await workspace(browser,h,d.id);
  await p.locator('[data-canvas=both]').click();await exportGame(p,scan);
  await p.close();
  assert.deepEqual(unexpected,[]);
  assert.deepEqual((await h.api('/api/automation/skills',{action:'list'},200,{'X-Chromove-Workspace':'skills'})).registrations,[]);
  assert.equal((await h.api('/api/automation/usage',{action:'status'},200,{'X-Chromove-Workspace':'settings'})).total.calls,0);
  console.log('PASS separate profile without external library, edit after reopen, 4K DDS + BLK and zero model calls');
}
await using dir=await createTestRun('chromove-manual-');
await using fresh=await createTestRun('chromove-share-');
await using lib=await createTestRun('chromove-synthetic-');
forbidden.push(dir.path,lib.path);
const browser=await chromium.launch({executablePath:process.env.ARACHNE_BROWSER,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  const previous=await manual(browser,dir.path,lib.path);
  await checkIsolation(dir.path);
  await restart(dir.path,previous);
  await restore(browser,fresh.path,previous);
}finally{await browser.close();}
