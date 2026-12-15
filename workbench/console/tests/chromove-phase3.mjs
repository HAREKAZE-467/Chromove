// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {unzipSync} from 'three/addons/libs/fflate.module.js';

export async function check({page,api,route,doc,fixture,base,uv,projected,cli,fails,until}){
  const assistant=page.locator('#chromove-assistant'),ui=id=>assistant.locator('#'+id);
  const studio=page.locator('#chromove-design'),el=id=>studio.locator('#'+id),hit=id=>el(id).click();
  const shot=name=>page.screenshot({path:'test-data/phase3-'+name+'.png'});
  const open=async()=>{
    if(!await assistant.isVisible())await page.locator('#assistant-open').click();
    await ui('question').waitFor();
  };
  page.setDefaultTimeout(8500);
  const hold=async on=>{
    await ui('external-switch').click();
    await until(async()=>await ui('external-switch').getAttribute('aria-pressed')===String(on),'hold');
  };
  try{
    await open();
    assert.equal(await assistant.locator('nav').isVisible(),false);
    await hold(true);
    const args=['decal','transform','--layer-id',uv,'--space','uv','--if-revision',String(doc.revision),'--request-id','phase-3e','--dx','0.1'];
    await fails('conflict',...args);
    assert.equal((await cli('decal','list')).revision,doc.revision);
    await hold(false);
    assert.equal((await cli(...args)).revision,doc.revision+1);
    await until(async()=>await assistant.locator('[data-entry]').count()>=3,'activity');
    const receipt=await assistant.locator('[data-entry]').last().getAttribute('data-entry');
    await page.reload();
    await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:35000});
    await open();
    await assistant.locator('[data-entry="'+receipt+'"]').waitFor();
    assert.equal(await assistant.locator('[data-entry="'+receipt+'"]').count(),1);
    assert.equal((await api(route)).revision,doc.revision+1);
    console.log('PASS 3E external hold, read-only access, resume and reconnect with receipts only');
    await ui('question').evaluate(async node=>{
      const dt=new DataTransfer(),c=document.createElement('canvas');c.width=c.height=256;
      const g=c.getContext('2d');g.fillStyle='#ee11aa';g.fillRect(0,0,256,256);
      const png=await new Promise(r=>c.toBlob(r));
      dt.items.add(new File([png],'reference.png',{type:'image/png'}));
      node.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData:dt}));
    });
    await ui('attached').waitFor();
    await ui('question').fill('把图案改成蓝色');
    await shot('home');
    await ui('preview-text').click();
    await ui('image-accept').waitFor();
    assert.equal(await ui('image-kind').inputValue(),'edit');
    assert.equal(fixture.requests.length,0);
    await ui('image-reset').click();
    console.log('PASS 3D pasted file, automatic edit routing, local review, zero network submissions');
    await page.locator('#layers [data-layer-id="'+projected+'"] .layer-select').first().click();
    await until(async()=>/弧面校正/.test(await ui('chat-context').textContent()),'selected target');
    await ui('question').fill('先分析这张图，再把红色改成蓝色');
    await ui('question').press('Enter');
    await ui('image-accept').waitFor();
    assert.equal(await ui('image-kind').inputValue(),'vision');
    await ui('image-accept').check();await ui('image-send').click();
    await until(async()=>await ui('image-kind').inputValue()==='edit'&&await ui('image-accept').isVisible(),'mixed edit review');
    assert.equal(fixture.requests.length,1);
    assert.equal(await ui('image-accept').isChecked(),false);
    assert.match(await ui('image-description').textContent(),/合成色块分析/);
    await ui('image-reset').click();
    console.log('PASS 3D mixed visual analysis, edit requires a second approval');
    const beforeCopy=await api(route);
    await ui('tools').click();await assistant.locator('[data-tab=chat]').click();
    await ui('mode').selectOption('autonomous');await ui('options summary').click();
    await ui('confirm').uncheck();await ui('home').click();
    fixture.png=await page.evaluate(()=>{
      const c=document.createElement('canvas');c.height=c.width=256;
      const g=c.getContext('2d');g.fillStyle='#7755ff';g.fillRect(0,0,256,256);
      return c.toDataURL().split(',')[1];
    });
    await ui('question').fill('把这张改成蓝紫色');await ui('preview-text').click();
    await ui('image-accept').waitFor();assert.match(await ui('image-manifest').textContent(),/副本/);
    await ui('image-accept').check();await ui('image-send').click();
    await until(async()=>(await ui('events').textContent()).includes('独立副本'),'copy accepted');
    const afterCopy=await api(route);
    assert.equal(afterCopy.revision,beforeCopy.revision+1);
    assert.equal(afterCopy.paint.layers.length,beforeCopy.paint.layers.length+1);
    assert.deepEqual(afterCopy.paint.layers.filter(l=>beforeCopy.paint.layers.some(b=>b.id===l.id)),beforeCopy.paint.layers);
    await ui('mode').selectOption('manual');
    await page.locator('#layers [data-layer-id="'+projected+'"] .layer-select').first().click();
    await until(async()=>/弧面校正/.test(await ui('chat-context').textContent()),'original layer');
    console.log('PASS 3D autonomous image writes one new copy and preserves the original layers');
    await ui('question').fill('请拆分图层');
    await ui('preview-text').click();
    await el('freeze').waitFor();
    await hit('freeze');
    await el('redraw-names').fill('绿色条纹');
    await until(async()=>await el('redraw-provider').inputValue()==='local','provider');
    await hit('redraw-start');
    await el('approve').waitFor();
    const frozen=await el('preview').getAttribute('src');
    const reply=async foreground=>{
      await el('approve').waitFor();
      assert.ok(await el('preview').getAttribute('src')===frozen,'same approved full image');
      const n=fixture.requests.length;
      fixture.png=await page.evaluate(f=>{
        const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
        const g=canvas.getContext('2d');g.fillStyle=f?'#21ff55':'#ff163a';
        g.fillRect(f?64:0,0,f?128:256,256);
        return canvas.toDataURL().split(',')[1];
      },foreground);
      assert.equal(await el('send').isEnabled(),false);
      await el('approve').check();await hit('send');
      await el('review').waitFor({state:'hidden'});
      assert.equal(fixture.requests.length,n+1);
    };
    assert.equal(fixture.requests.length,2);
    assert.match(await el('manifest').textContent(),/移除上述全部前景/);
    await reply(false);
    const next=()=>studio.locator('[data-redraw="1"]').click();
    await next();await el('approve').waitFor();await hit('cancel');assert.equal(fixture.requests.length,3);
    await next();await reply(false);
    assert.match(await el('status').textContent(),/缺少透明/);
    await next();await reply(true);
    assert.match(await el('report').textContent(),/叠回差异 0 px/);
    await hit('document');
    assert.match(await el('status').textContent(),/先核对/);
    await el('tree input').first().uncheck();
    await shot('redraw');
    await el('redraw-accept').check();
    const zip=page.waitForEvent('download');await hit('zip');
    const files=unzipSync(await readFile(await (await zip).path()));
    const manifest=JSON.parse(new TextDecoder().decode(files['manifest.json']));
    assert.equal(manifest.sourceSHA256.length,64);
    assert.deepEqual(manifest.layers.map(row=>row.sent),[[256,256],[256,256]]);
    assert.deepEqual(manifest.layers.map(row=>row.received),[[256,256],[256,256]]);
    assert.deepEqual(files['check/full.png'],files['original.png']);
    assert.deepEqual(files['check/without-02.png'],files['check/background.png']);
    assert.deepEqual(files['check/visible.png'],files['check/background.png']);
    assert.notDeepEqual(files['check/visible.png'],files['original.png']);
    const rev=(await api(route)).revision;
    await hit('document');await studio.waitFor({state:'hidden',timeout:25000});
    const after=await api(route);
    assert.equal(after.revision,rev+1);
    const [id,d]=Object.entries(after.paint.imageDocuments).at(-1);
    const layers=d.layers.filter(l=>l.kind==='image');
    assert.equal(layers.length,2);
    assert.ok(layers.every(l=>l.parentId&&l.asset&&!l.maskEnabled));
    assert.notEqual(layers[0].asset,layers[1].asset);
    const res=await fetch(base+route+'/paint/image-export',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},
      body:JSON.stringify({revision:after.revision,documentId:id,outputSpace:'srgb'})});
    assert.equal(res.status,200);
    const out=Buffer.from(await res.arrayBuffer()).toString('base64');
    const diff=await page.evaluate(async([x,y])=>{
      async function rgba(s){
        const img=new Image();img.src='data:image/png;base64,'+s;await img.decode();
        const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
        const g=c.getContext('2d');g.drawImage(img,0,0);return g.getImageData(0,0,img.width,img.height).data;
      }
      const a=await rgba(x),b=await rgba(y);return a.length===b.length?a.reduce((n,v,i)=>n+(v!==b[i]),0):-1;
    },[out,Buffer.from(files['original.png']).toString('base64')]);
    assert.equal(diff,0);
    console.log('PASS 3F frozen input, independent retries, reject opaque, actual hidden checks and editable document readback');
  }catch(e){
    await shot('failure');
    console.error('STATUS',await el('status').textContent(),(await assistant.innerText().catch(()=>'' )).slice(-320));
    throw e;
  }
}
