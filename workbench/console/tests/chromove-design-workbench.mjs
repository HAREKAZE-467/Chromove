// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {unzipSync} from 'three/addons/libs/fflate.module.js';

export async function checkDesign({page,until,api,route,doc,fixture,base,projected,uv}){
  const root=page.locator('#chromove-design'),el=id=>root.locator('#'+id),hit=id=>el(id).click();
  const tab=k=>root.locator('[data-tab='+k+']').click();
  const shot=n=>page.screenshot({path:'test-data/design-'+n+'.png'});
  const layer=id=>doc.paint.layers.find(l=>l.id===id);
  page.setDefaultTimeout(7000);
  page.on('dialog',d=>d.accept());
  async function open(id){
    await page.locator('#layers [data-layer-id="'+id+'"]').first().click({button:'right'});
    await page.getByText('设计与拆层…',{exact:true}).filter({visible:true}).first().click();
    await root.waitFor();
    await until(async()=>(await el('strip button').count())>0,'input');
    assert.ok(await el('apply').isEnabled());
  }
  async function apply(id){
    const prev=layer(id);await hit('apply');
    await root.waitFor({state:'hidden'});
    doc=await api(route);
    assert.notEqual(layer(id).image,prev.image);
    assert.deepEqual({...layer(id),image:prev.image},prev);
    assert.ok(doc.paint.assets[prev.image]);
  }
  const area=async(x,y,u,v)=>{
    const b=await el('art').boundingBox();
    await page.mouse.move(b.x+b.width*x,b.y+b.height*y);await page.mouse.down();
    await page.mouse.move(b.x+b.width*u,b.y+b.height*v,{steps:3});await page.mouse.up();
  };
  try{
    await page.locator('[data-canvas=both]').click();
    await open(uv);
    await hit('palette');assert.equal(await el('strip button').count(),4);
    await el('wipe').fill('50');await shot('compare');
    await area(.3,.15,.7,.6);await hit('mix');await hit('clear');
    assert.equal((await api(route)).revision,doc.revision);
    await apply(uv);
    console.log('PASS 2D selection mix, compare and original UV placement');
    await open(projected);
    await area(.1,.15,.8,.8);
    await el('tool').selectOption('guard');await area(.4,.25,.4,.7);
    await tab('edit');await hit('repair');await shot('repair');
    fixture.png=await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=c.height=256;
      const g=c.getContext('2d');g.fillStyle='#ff9933';g.fillRect(0,0,256,256);
      return c.toDataURL().split(',')[1];
    });
    await el('service').selectOption('local');await el('prompt').fill('测试填色');
    await hit('edit-model');await el('preview').waitFor();assert.equal(fixture.requests.length,0);
    await hit('cancel');await hit('edit-model');await el('approve').check();await hit('send');
    await el('review').waitFor({state:'hidden'});assert.equal(fixture.requests.length,1);
    await page.locator('.decal-candidate.candidate-bar').waitFor();
    assert.equal((await api(route)).revision,doc.revision);
    if(process.argv.includes('--copy')){
      const original=doc.paint.layers;
      await page.screenshot({path:'test-data/review-1215/decal-preview.png'});
      await page.keyboard.press('Escape');
      await page.getByRole('button',{name:'保存为新图层',exact:true}).click();
      await page.locator('.decal-candidate').waitFor({state:'detached',timeout:20000});
      const after=await api(route);
      assert.equal(after.revision,doc.revision+1);
      assert.equal(after.paint.layers.length,original.length+1);
      const copy=after.paint.layers.find(l=>!original.some(v=>v.id===l.id));
      assert.deepEqual(copy.projector,layer(projected).projector);
      assert.notEqual(copy.image,layer(projected).image);
      assert.deepEqual(after.paint.layers.filter(l=>l.id!==copy.id),original);
      await page.keyboard.press('Control+z');
      await page.waitForTimeout(1100);
      const reverted=await api(route);
      console.log('undo',after.revision,reverted.revision,await page.evaluate(()=>[document.activeElement.id,document.activeElement.nodeName,document.getElementById('status').textContent]));
      await until(async()=>(await api(route)).revision!==after.revision,'撤销候选');
      assert.deepEqual((await api(route)).paint.layers,original);
      console.log('PASS projected layer candidate, copy, save and undo once');return;
    }
    await page.getByRole('button',{name:'继续修图',exact:true}).click();
    await hit('clear');await hit('unprotect');await tab('flow');
    await hit('saveflow');await hit('savepref');await hit('empty');
    await el('template').selectOption('mine');await hit('loadflow');
    assert.equal(await el('steps button').count(),2);
    const stored=await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('chromove.design.')));
    assert.doesNotMatch(JSON.stringify(stored),/测试填色|fixture-only/);
    await apply(projected);
    const values=await page.evaluate(async url=>{
      const img=new Image();img.src=url;await img.decode();
      const c=document.createElement('canvas');c.width=c.height=256;
      const g=c.getContext('2d');g.drawImage(img,0,0);
      return [5,60,102,232].map(x=>[...g.getImageData(x,122,1,1).data]);
    },route+'/paint/assets/'+layer(projected).image);
    assert.deepEqual(values,[[255,22,58,255],[255,153,51,255],[33,255,85,255],[255,22,58,255]]);
    console.log('PASS local repair, protected model edit, saved steps, 3D projector unchanged');
    await open(projected);await tab('edit');await el('service').selectOption('local');
    await tab('layers');await hit('freeze');await el('local-layers summary').click();await el('name').fill('标记色块');
    fixture.png=await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=c.height=256;
      const g=c.getContext('2d');g.fillStyle='black';g.fillRect(0,0,256,256);
      g.fillStyle='white';g.fillRect(20,42,46,85);
      return c.toDataURL().split(',')[1];
    });
    await hit('identify');await el('preview').waitFor();await el('approve').check();await hit('send');
    await el('review').waitFor({state:'hidden'});await hit('add');
    assert.match(await el('tree').textContent(),/标记色块/);
    assert.match(await el('report').textContent(),/全层差异 0 px/);
    await area(.25,.2,.5,.6);await hit('replace');
    assert.match(await el('report').textContent(),/全层差异 0 px/);
    await hit('auto');
    await el('tree input').first().waitFor();
    assert.match(await el('report').textContent(),/全层差异 0 px/);
    await el('tree input').first().uncheck();await shot('layers');
    const zip=page.waitForEvent('download');await hit('zip');
    const files=unzipSync(await readFile(await (await zip).path()));
    assert.ok(files['check/visible.png']&&files['check/inferred.png']&&files['check/edges.png']);
    assert.deepEqual(files['original.png'],files['check/full.png']);
    assert.equal((await api(route)).revision,doc.revision);
    await hit('document');await root.waitFor({state:'hidden',timeout:20000});
    doc=await api(route);
    const id=Object.keys(doc.paint.imageDocuments).at(-1),d=doc.paint.imageDocuments[id];
    assert.ok(d.layers.every(l=>l.kind==='group'||l.maskEnabled&&l.parentId&&l.maskStrokes[0].coverage));
    const res=await fetch(base+route+'/paint/image-export',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},
      body:JSON.stringify({revision:doc.revision,documentId:id,outputSpace:'srgb'})});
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
    await shot('document');
    await page.locator('#assistant-open').click();
    const assistant=page.locator('#chromove-assistant');
    await assistant.locator('#tools').click();
    await assistant.locator('[data-tab=images]').click();
    await assistant.locator('#design-open').click();await root.waitFor();
    await el('strip button').first().waitFor();
    assert.equal(await el('source').inputValue(),'doc:'+id);
    await tab('edit');await hit('scale');await hit('extend');
    assert.match(await el('info').textContent(),/576 × 576/);
    await tab('input');await hit('ortho');
    await until(async()=>{
      const s=await el('status').textContent();
      if(/无法|没有|不同/.test(s))throw Error(s);
      return s.includes('已载入正交');
    },'orthographic');
    await shot('ortho');
    await tab('edit');await el('service').selectOption('local');await el('prompt').fill('模拟预览');
    await hit('edit-model');await el('preview').waitFor();await hit('cancel');
    assert.equal(fixture.requests.length,2);
    await hit('generate');await el('approve').check();await hit('send');await el('review').waitFor({state:'hidden'});
    assert.equal(fixture.requests.length,3);
    assert.deepEqual(Object.keys(JSON.parse(fixture.requests.at(-1).data)).sort(),['model','n','prompt']);
    await tab('input');await hit('drop');
    await el('ref').selectOption(layer(uv).image);await hit('reference');
    await tab('flow');await hit('saveflow');await tab('input');
    await el('ref').selectOption(layer(projected).image);await tab('flow');
    await el('steps button').last().click();
    assert.equal(await el('strip button').count(),3);
    assert.equal((await api(route)).revision,doc.revision);
    await shot('workflow');await hit('uv');await root.waitFor({state:'hidden'});
    const afterPlace=await api(route);
    assert.equal(afterPlace.paint.layers.length,doc.paint.layers.length+1);
    assert.equal(afterPlace.paint.layers.at(-1).space,'uv');
    assert.deepEqual(afterPlace.paint.layers.slice(0,-1),doc.paint.layers);
    await assistant.locator('#design-open').click();await root.waitFor();
    await el('strip button').first().waitFor();await hit('dds');
    await page.locator('#delivery-dialog[open] #wt-skin').waitFor();
    console.log('PASS drawing source, expansion, top view and DDS handoff');
    console.log('PASS layered document, full-size alpha PNG, masks, hidden check, pixel-perfect native readback');
  }catch(e){
    console.error('Design',await el('status').textContent({timeout:1000}),await el('progress').textContent());
    await shot('error');throw e;
  }
}
