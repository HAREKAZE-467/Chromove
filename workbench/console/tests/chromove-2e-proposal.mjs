// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile,readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {unzipSync} from 'three/addons/libs/fflate.module.js';
import sharp from 'sharp';

// Exercise the actual editor. In observation mode the proposal has to arrive
// from a separate local client. Only the test profile simulates user clicks.
export async function checkProposal({data,doc,page,cli,until,api,route,uv,projected,preview,before,fails}){
  const observe=process.argv.includes('--observe-proposal');
  const prompt=page.locator('#chromove-assistant');
  const ui=s=>prompt.locator(s);
  const click=name=>prompt.getByRole('button',{name,exact:true}).click();
  const get=async()=>(await api(route+'/tasks',{action:'status'})).task;
  const state=value=>until(async()=>(await get())?.state===value,value);
  const download=[];
  page.on('download',d=>download.push(d));
  page.setDefaultTimeout(18000);
  const initialMode=await page.locator('#assistant-mode').inputValue();
  await page.locator('[data-canvas=both]').click();
  await page.locator('#assistant-open').click();
  await ui('#tools').click();
  await ui('[data-tab=tasks]').click();
  const request='review-2e';
  const progress=()=>cli('decal','progress','--request-id',request);
  const file=path.join(data,'proposal.json');
  const submit=['decal','propose','--file',file,'--request-id',request,'--if-revision',String(doc.revision)];
  if(observe){
    console.log('READY '+JSON.stringify({data,project:doc.id,revision:doc.revision,request}));
    for(let i=0;i<480&&!(await get());i++)await delay(500);
  }else{
    const moves=[{id:uv,space:'uv',delta:[.092,0,0],scaleBy:.88},{id:projected,space:'projector',delta:[.08,0,0]}];
    await writeFile(file,JSON.stringify(moves));
    await fails('conflict',...submit.slice(0,-1),String(doc.revision-1));
    await fails('proposal_missing','decal','progress','--request-id',request);
    await writeFile(file,JSON.stringify([{...moves[0],unknown:true}]));
    await fails('usage',...submit);
    assert.equal(await get(),null);
    await writeFile(file,JSON.stringify(moves));
    const result=await cli(...submit);
    assert.equal(result.state,'paused');assert.equal(result.writes,0);
    assert.equal((await cli(...submit)).replayed,true);
    await fails('task_exists',...submit.map(s=>s===request?'other-2e':s));
  }
  await state('paused');
  const start=await progress();
  assert.equal(start.steps.length,4);assert.equal(start.writes,0);
  assert.ok(!('notes' in start)&&!('context' in start));
  assert.equal((await api(route)).revision,doc.revision);
  await ui('#tasks').filter({hasText:'本机 CLI 提案'}).waitFor();
  await page.screenshot({path:'test-data/w19-proposal.png'});
  await click('继续');await state('awaiting_approval');
  await click('确认应用');
  await until(async()=>{const t=await get();return t.writes===1&&t.state==='awaiting_approval';},'下一步');
  const intermediate=await api(route);
  assert.equal(intermediate.revision,doc.revision+1);
  await fails('conflict','decal','transform','--layer-id',projected,'--space','projector','--dx','.3',
    '--if-revision',String(intermediate.revision),'--request-id','cross-write');
  assert.deepEqual(intermediate.paint.layers.find(l=>l.id===projected),doc.paint.layers.find(l=>l.id===projected));
  console.log('PASS initial review, one confirmed edit, second held');
  await ui('#mode').selectOption('autonomous');
  await state('paused');await click('继续');
  await click('暂停');await state('paused');
  const paused=(await api(route)).revision;await delay(900);assert.equal((await api(route)).revision,paused);
  await click('继续');await state('done');
  await until(async()=>await page.locator('#assistant-mode').inputValue()===initialMode,'提案结束后恢复原模式');
  const finish=await progress();
  assert.equal(finish.writes,2);assert.ok(finish.steps.every(s=>s.state==='done'));
  assert.equal(finish.revision,doc.revision+2);
  const final=await api(route);
  if(!observe){
    const replay=await cli(...submit);assert.equal(replay.replayed,true);assert.equal(replay.state,'done');
    assert.equal((await api(route)).revision,final.revision);
  }
  const out=await preview('after-2e');
  assert.ok(!out.equals(before));
  assert.equal(download.length,0);
  await page.screenshot({path:'test-data/w19-done.png'});
  console.log('PASS collaborative review, pause, bounded autonomous resume, live progress, changed UV and model preview',JSON.stringify(finish));
  if(observe&&process.argv.includes('--observe-render')){
    console.log('RENDER '+JSON.stringify({revision:final.revision,output:path.join(data,'display.png')}));
    let image;
    for(let i=0;i<600&&!image;i++){
      await delay(500);
      try{const bytes=await readFile(path.join(data,'display.png'));if(bytes.toString('ascii',-8+bytes.length,bytes.length-4)==='IEND')image=bytes;}
      catch(e){if(e.code!=='ENOENT')throw e;}
    }
    assert.ok(image,'未收到外部命令行生成的 PNG');
    const meta=await sharp(image).metadata();
    assert.deepEqual([meta.width,meta.height],[640,400]);
    const raw=await sharp(image).ensureAlpha().raw().toBuffer();
    let subject=0;
    for(let i=0;i<raw.length;i+=4)if(raw[i+3]>160&&Math.max(...raw.subarray(i,i+3))-Math.min(...raw.subarray(i,i+3))>40)subject++;
    assert.ok(subject>1000,'主体像素不足 '+subject);
    assert.equal((await api(route)).revision,final.revision);
    await writeFile('test-data/w19-external.png',image);
    console.log('PASS external agent render PNG, frozen revision and foreground pixels',subject);
  }
  await ui('[data-action=close]').click();
  await page.reload();await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:35000});
  await page.locator('#open-photo-studio').evaluate(b=>b.click());
  const studio=page.locator('.photo-studio[open]');
  await studio.getByRole('button',{name:'前视',exact:true}).click();
  await studio.getByLabel('出图边长').selectOption('512');
  await studio.locator('output').filter({hasText:'已试拍'}).waitFor({timeout:45000});
  await studio.getByRole('button',{name:'置入画布',exact:true}).click();
  await studio.waitFor({state:'hidden',timeout:45000});
  await page.locator('#open-artboards').evaluate(b=>b.click());
  const editor=page.locator('.board-studio');
  await editor.getByLabel('标题',{exact:true}).fill('Surface study');
  await editor.getByLabel('说明',{exact:true}).fill('CHROMOVE   /   02');
  await editor.getByText('创建画板',{exact:true}).click();
  await editor.waitFor({state:'hidden',timeout:45000});
  const saved=await api(route);
  assert.deepEqual(saved.paint.layers,final.paint.layers);
  assert.equal(saved.paint.modelViews.length,1);
  assert.equal(download.length,0);
  await page.locator('#open-delivery').evaluate(b=>b.click());
  if(await page.locator('#export-more[aria-expanded=false]').isVisible())await page.locator('#export-more').click();
  await page.locator('[data-export=boards]').click();
  const next=page.waitForEvent('download',{timeout:60000});
  await page.locator('#purpose-save').click();
  const files=unzipSync(await readFile(await (await next).path()));
  const info=JSON.parse(Buffer.from(files['manifest.json']));
  assert.equal(info.revision,saved.revision);
  assert.equal(info.files.length,3);
  for(const [i,f] of info.files.entries()){
    const b=files[f.file],meta=await sharp(b).metadata();
    assert.deepEqual([meta.width,meta.height],[[1920,1080],[1080,1350],[1080,1080]][i]);
    const raw=await sharp(b).removeAlpha().raw().toBuffer();
    let ink=0;for(let p=0;p<raw.length;p+=3)if(raw[p+1]>115&&raw[p]<raw[p+1]*.7)ink++;
    assert.ok(ink>100,'主体图案像素缺失 '+ink);
    if(!i)await sharp(b).resize(720).png().toFile('test-data/w19-wide.png');
  }
  assert.equal(download.length,1);
  console.log('PASS explicit studio, three linked artboards, one authorized ZIP, pixel and revision checks');
}