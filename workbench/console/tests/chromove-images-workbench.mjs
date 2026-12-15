// SPDX-License-Identifier: GPL-3.0-only
import http from 'node:http';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';

export async function imageFixture(){
  const requests=[];
  const fixture={requests};
  const server=http.createServer(async(req,res)=>{
    const parts=[];
    for await(const b of req)parts.push(b);
    requests.push({url:req.url,headers:req.headers,data:Buffer.concat(parts)});
    res.setHeader('Content-Type','application/json');
    if(fixture.limited){res.writeHead(429);res.end('{"error":"private-diagnostic"}');return;}
    const data=req.url==='/v1/models'?{data:[{id:'fixture'}]}:
      req.url==='/v1/chat/completions'?{choices:[{message:{content:fixture.text??'合成色块分析'}}],usage:{prompt_tokens:36,completion_tokens:8}}:
      {data:[{b64_json:fixture.png}]};
    res.end(JSON.stringify(data));
  }).listen(0,'127.0.0.1');
  await once(server,'listening');
  fixture.env={CHROMOVE_TEST_IMAGE_FIXTURE:'1',CHROMOVE_LOCAL_URL:'http://127.0.0.1:'+server.address().port+'/v1',CHROMOVE_LOCAL_KEY:'fixture-only',
    CHROMOVE_LOCAL_VISION:'fixture',CHROMOVE_LOCAL_GENERATE:'fixture',CHROMOVE_LOCAL_EDIT:'fixture',
    CHROMOVE_COMPAT_URL:'',CHROMOVE_OPENAI_KEY:''};
  fixture[Symbol.asyncDispose]=async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));};
  return fixture;
}

export async function checkImages({page,until,api,route,doc,fixture,base}){
  const root=page.locator('#chromove-assistant');
  const ui=id=>root.locator('#image-'+id);
  const click=id=>ui(id).click();
  const choose=op=>ui('kind').selectOption(op);
  const requests=fixture.requests;
  const shot=async name=>{
    await wait(220);
    await page.screenshot({path:'test-data/assistant-image-'+name+'.png'});
    assert.deepEqual(await root.evaluate(el=>[...el.shadowRoot.querySelectorAll('nav,.column,footer')]
      .filter(n=>n.scrollWidth>n.clientWidth+2).map(n=>n.tagName)),[]);
  };
  page.setDefaultTimeout(8000);
  try{
    fixture.png=await page.evaluate(()=>{
      const canvas=document.createElement('canvas');canvas.width=256;canvas.height=128;
      const g=canvas.getContext('2d');
      g.fillStyle='#a1b6c6';g.fillRect(20,25,216,78);
      g.fillStyle='#fc8515';g.fillRect(80,10,24,100);
      return canvas.toDataURL().split(',')[1];
    });
    const source=doc.paint.layers.find(l=>l.projector).image;
    const address=base+'/api/automation/images';
    assert.equal((await fetch(address,{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:'{}'})).status,403);
    await page.locator('.editor-viewport[data-state=ready] canvas').first().focus();
    await page.keyboard.press('F6');
    const tile=page.locator('#assets [data-asset-id="'+source+'"]');
    await tile.click({button:'right'});
    await page.getByText('图像处理…',{exact:true}).last().click();
    assert.equal(await ui('source').inputValue(),source);
    await click('prepare');await ui('import').waitFor();
    const pixels=await ui('after').evaluate(async img=>{
      await img.decode();const c=document.createElement('canvas');c.width=c.height=256;
      const g=c.getContext('2d');g.drawImage(img,0,0);
      return [g.getImageData(2,2,1,1).data[3],g.getImageData(100,2,1,1).data[3]];
    });
    assert.deepEqual(pixels,[0,255]);
    await shot('matte');
    await click('reset');
    await choose('upscale');await click('prepare');await ui('import').waitFor();
    assert.match(await ui('after-label').innerText(),/512 × 512/);
    assert.equal(requests.length,0);
    await click('reset');
    await choose('vision');await ui('service').selectOption('local');
    await click('probe');
    await until(async()=>(await ui('status').innerText()).includes('已列出'),'model list');
    assert.match(await ui('capability').innerText(),/待验证/);
    await ui('prompt').fill('分析色块');await click('prepare');await ui('send').waitFor();
    await shot('review');
    assert.equal(requests.length,1);
    assert.ok(await ui('send').isDisabled());
    await click('reset');
    assert.equal(requests.length,1);
    const perform=async()=>{
      await click('prepare');await ui('send').waitFor();
      await ui('accept').check();await click('send');
    };
    await perform();await ui('analysis').waitFor();
    assert.equal(await ui('analysis').innerText(),'合成色块分析');
    assert.equal(requests[1].headers.authorization,'Bearer fixture-only');
    const analyze=JSON.parse(requests[1].data);
    assert.deepEqual(Object.keys(analyze),['model','messages']);
    assert.match(analyze.messages[0].content[1].image_url.url,/^data:image\/png;base64,/);
    await click('reset');await choose('edit');
    await ui('prompt').fill('修改颜色');await perform();await ui('import').waitFor();
    assert.match(requests[2].headers['content-type'],/multipart\/form-data/);
    assert.ok(requests[2].data.includes('reference.png'));
    assert.ok(!requests[2].data.includes(doc.id));
    await root.locator('[data-action=expand]').click();
    assert.equal(await root.locator('aside').isVisible(),false);
    await shot('candidate');
    await root.locator('[data-action=expand]').click();
    await click('reset');await choose('generate');
    await ui('prompt').fill('合成新图');await perform();await ui('import').waitFor();
    assert.deepEqual(JSON.parse(requests[3].data),{model:'fixture',prompt:'合成新图',n:1});
    assert.equal((await api(route)).revision,doc.revision);
    await click('again');
    await until(async()=>(await ui('status').innerText()).includes('已保留上一版'),'save candidate');
    assert.equal(await ui('kind').inputValue(),'edit');
    assert.equal(await ui('prompt').inputValue(),'');
    const after=await api(route);
    assert.deepEqual(after.paint.layers,doc.paint.layers);
    assert.equal(Object.keys(after.paint.assets).length,Object.keys(doc.paint.assets).length+1);
    const added=after.paint.assets[await ui('source').inputValue()];
    assert.equal(await root.locator('#asset').inputValue(),added.id);
    assert.equal(added.width,256);assert.equal(added.height,128);
    assert.deepEqual(requests.map(r=>r.url),['/v1/models','/v1/chat/completions','/v1/images/edits','/v1/images/generations']);
    await choose('generate');await ui('prompt').fill('合成新图');
    const {checkUsage}=await import('./chromove-usage-workbench.mjs');
    await checkUsage({page,root,api,route,fixture,until,shot,base});
    console.log('PASS offline transparent matte, resize, service list, preview, cancellation, vision, edit, generation, import without layer writes');
  }catch(e){
    console.error('image UI',await ui('status').textContent({timeout:800}).catch(()=>'unavailable'));
    await page.screenshot({path:'test-data/assistant-image-error.png'});throw e;
  }
}
