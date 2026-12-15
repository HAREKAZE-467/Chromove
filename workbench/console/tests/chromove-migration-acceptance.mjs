// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

export async function pack({browser,h,doc,workspace,scan,marker}){
  const {id,revision,paint}=doc,route='/api/projects/'+id,layer=paint.layers.at(-1);
  const links=await h.api(route+'/paint/artwork-links');
  assert.equal(links.links.length,1);
  assert.equal(links.links[0].target?.id,layer.id);
  const copy=await h.api(route+'/paint/save-copy',{revision,name:'另存副本'},201);
  assert.deepEqual((await h.api('/api/projects/'+copy.id+'/paint/artwork-links')).links,links.links);
  await h.api(route+'/paint/artwork-links',{revision:revision-1,link:links.links[0]},409);
  const library=await h.api('/api/personal-library');
  const saved=await h.api('/api/personal-library/saveImages',{revision:library.revision,
    projectId:id,projectRevision:revision,patches:{[layer.image]:{favorite:true}}});
  assert.ok(saved.ids.length);
  const page=await workspace(browser,h,id);
  try{
    await page.locator('#open-delivery').evaluate(b=>b.click());
    await page.locator('[data-export=project]').click();
    assert.ok(await page.locator('#transfer-share').isChecked());
    await page.locator('#transfer-personal').check();
    await page.screenshot({path:'test-data/transfer-personal.png'});
    const wait=page.waitForEvent('download',{timeout:30000});
    await page.locator('#export-project').click();
    const download=await wait;
    assert.match(download.suggestedFilename(),/-迁移-r\d+\.zip$/);
    const bytes=await fs.readFile(await download.path());
    const parts=scan(bytes,'personal migration');
    assert.deepEqual(Object.keys(parts),['chromove-migration.json','project.arcd']);
    assert.deepEqual(JSON.parse(Buffer.from(parts['chromove-migration.json'])).links,links.links);
    assert.equal(bytes.includes(marker),false);
    const folder=await page.locator('#migration-download').getAttribute('href');
    assert.ok(folder.includes('/files/migration-'));
    assert.equal((await h.api(route)).revision,revision);
    await h.api(folder.split('/files/')[0]+'/migration',{revision:revision-1},409);
    console.log('PASS independent copy, personal library capture, UI migration ZIP, private marker isolation');
    return bytes;
  }catch(e){
    console.error(await page.locator('#transfer-status').textContent());
    await page.screenshot({path:'test-data/transfer-error.png'});throw e;
  }finally{await page.close();}
}

export async function verify({browser,h,workspace,previous,until}){
  const send=body=>fetch(h.base+'/api/projects/paint-import',{method:'POST',
    headers:{Origin:h.base,'Content-Type':'application/zip'},body});
  const corrupt=Buffer.from(previous.migration);
  corrupt[Math.floor(corrupt.length/2)]^=1;
  const rejected=await send(corrupt);
  assert.equal(rejected.status,400);
  assert.equal((await h.api('/api/projects')).length,0);
  const share=await send(previous.zip);assert.equal(share.status,201);
  const shared=await share.json();
  assert.deepEqual((await h.api('/api/projects/'+shared.id+'/paint/artwork-links')).links,[]);
  const picker=await workspace(browser,h,shared.id);
  let imported;
  try{
    const entry=picker.locator('#open-paint-import');
    await picker.waitForFunction(()=>!document.querySelector('dialog[open]')&&!document.getElementById('open-paint-import').disabled);
    await entry.locator('xpath=ancestor::details[1]/summary').click();
    await entry.click();
    await picker.locator('#paint-import-dialog[open]').waitFor();
    console.log('PASS migration picker opened');
    picker.on('requestfailed',r=>{if(r.url().includes('archive-inspect'))console.error('inspection failed',r.failure());});
    const waiting=picker.waitForResponse(r=>new URL(r.url()).pathname==='/api/archive-inspect',{timeout:60000});
    const failure=picker.locator('#paint-import-error:not(:empty)').waitFor({timeout:60000}).then(async()=>{throw Error(await picker.locator('#paint-import-error').textContent());});
    const [inspection]=await Promise.all([
      Promise.race([waiting,failure]),
      picker.locator('#paint-import-file').setInputFiles({name:'迁移.zip',mimeType:'application/zip',buffer:previous.migration})
    ]);
    const summary=await inspection.json();
    assert.equal(inspection.status(),200,summary.error);
    assert.equal(summary.supported,true);
    assert.equal((await h.api('/api/projects')).length,1,'read-only inspection wrote a project');
    await picker.locator('#archive-preview').waitFor();
    console.log('PASS migration read-only inspection, no project writes');
    const [response]=await Promise.all([
      picker.waitForResponse(r=>new URL(r.url()).pathname==='/api/projects/paint-import',{timeout:60000}),
      picker.locator('#paint-import-submit').click()
    ]);
    imported=await response.json();
    assert.equal(response.status(),201,imported.error);
    await picker.locator('#paint-import-dialog').waitFor({state:'hidden'});
  }finally{await picker.close();}
  assert.deepEqual(imported.migration,{restored:1,skipped:0});
  assert.notEqual(imported.id,shared.id);assert.notEqual(imported.id,previous.id);
  const route='/api/projects/'+imported.id,paint=route+'/paint';
  const link=(await h.api(paint+'/artwork-links')).links[0];
  const {documentId}=link;
  assert.deepEqual(imported.paint.imageDocuments[documentId],previous.drawing);
  assert.deepEqual(imported.paint.layers,previous.doc.paint.layers);
  assert.equal((await h.api('/api/personal-library')).revision,0);
  const layer=imported.paint.layers.at(-1);
  const target=previous.drawing.layers.find(l=>l.maskEnabled&&l.parentId);
  const changed=await h.api(paint+'/commands',{revision:imported.revision,operations:[
    {op:'image',action:'updateLayer',documentId,layerId:target.id,patch:{opacity:.6}}]});
  const page=await workspace(browser,h,imported.id);
  try{
    await page.evaluate(()=>localStorage.clear());
    await page.reload();
    if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
    await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:40000});
    await page.locator('#layers [data-layer-id="'+layer.id+'"] .layer-select').first().click({button:'right'});
    await page.getByText('分层编辑并回贴',{exact:true}).filter({visible:true}).first().click();
    const apply=page.getByRole('button',{name:'原位回贴',exact:true}).first();
    await apply.waitFor();
    await page.getByText(/^回贴目标\s*·\s*1\s*处$/).filter({visible:true}).first().waitFor();
    await page.waitForFunction(()=>/实际预览 320 × 192|画布就绪/.test(document.body.innerText),null,{timeout:30000});
    await page.screenshot({path:'test-data/transfer-restored.png'});
    assert.equal((await h.api(route)).revision,changed.revision);
    await apply.click();
    const doc=await until(async()=>{const d=await h.api(route);return d.revision>changed.revision&&d;},'清缓存回贴');
    const next=doc.paint.layers.at(-1);
    assert.notEqual(next.image,layer.image);
    assert.deepEqual({...next,image:layer.image},layer);
    assert.equal(Object.keys(doc.paint.imageDocuments).length,1);
    await until(async()=>(await h.api(paint+'/artwork-links')).links[0]?.target?.image===next.image,'回贴关联');
    assert.equal((await h.api('/api/projects/'+shared.id)).revision,shared.revision);
    console.log('PASS corrupt archive refused, share separated, imported native layers after clearing storage, reapply original placement');
  }catch(e){
    await page.screenshot({path:'test-data/transfer-error.png'});throw e;
  }finally{await page.close();}
}
