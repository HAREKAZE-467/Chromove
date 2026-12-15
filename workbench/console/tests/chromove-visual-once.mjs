// SPDX-License-Identifier: GPL-3.0-only
// Standalone opt-in integration check. Never run by a default suite.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
export async function checkVisual({page,until,api,route}){
  assert.equal(process.env.CHROMOVE_TEST_VISUAL_ONCE,'explicit-consent');
  const root=page.locator('#chromove-assistant'),ui=s=>root.locator(s);
  const click=s=>ui(s).click(),button=name=>root.getByRole('button',{name,exact:true});
  const tab=name=>click('[data-tab="'+name+'"]');
  const prompts=['生成一张正方形几何纹样，纯深蓝背景，正中央一个大号白色实心圆，四周留白，无文字，无阴影。','修改这张图片，只把中央白色圆形改成橘色，保持圆的位置、大小和深蓝背景，无文字。'];
  let count=0,preview=false,outputId;
  await page.route('**/api/automation/**',async r=>{
    const uri=new URL(r.request().url()).pathname;
    const q=r.request().postDataJSON()||{};
    if(uri.endsWith('/creative')&&q.action==='preview'){
      if(count>1||q.provider!=='codex'||q.prompt!==prompts[count]||q.kind!==['generate','edit'][count]||
        (count===0?(q.data||q.asset):(!outputId||q.asset!==outputId||!q.data)))return r.abort();
      preview=true;
    }
    if(q.action==='send'){
      if(!uri.endsWith('/creative')||!preview||count>=2||!q.acceptUsage)return r.abort();
      preview=false;
      await writeFile('test-data/acceptance-06/visual-'+count+'.sent','one authorized Codex request',{flag:'wx'});
      count++;console.log('SINGLE_SEND',count);
    }
    return r.continue();
  });
  page.setDefaultTimeout(35000);
  await page.locator('#assistant-mode').selectOption('collaborative');
  await page.locator('#assistant-open').click();
  await tab('codex');await click('#dialog-connect');
  await button('检查登录').click();
  await until(async()=>(await ui('#agent-list').innerText()).includes('ChatGPT 已登录'),'ChatGPT login');
  await button('连接 Codex').click();await button('断开 Codex').waitFor();
  const before=Object.keys((await api(route)).paint.assets);
  for(let i=0;i<2;i++){
    await tab('codex');await ui('#question').fill(prompts[i]);await click('#preview-text');
    await ui('#image-prepare').waitFor();
    assert.equal(await ui('#image-service').inputValue(),'codex');
    if(i)await ui('#image-source').selectOption(outputId);
    await click('#image-prepare');
    await ui('#image-accept').waitFor().catch(async e=>{throw Error(await ui('#image-status').textContent()||e.message);});
    assert.equal(await ui('#image-description').textContent(),prompts[i]);
    await ui('#image-accept').check();await click('#image-send');
    for(let n=0;n<225;n++){
      if(await ui('#image-import').isVisible())break;
      if(await ui('#image-prepare').isVisible())throw Error(await ui('#image-status').textContent());
      await delay(1000);
    }
    assert.ok(await ui('#image-import').isVisible(),await ui('#image-status').textContent());
    const data=await ui('#image-after').getAttribute('src');
    assert.match(data,/^data:image\/png;base64,/);
    await writeFile('test-data/acceptance-06/visual-'+i+'.png',Buffer.from(data.split(',')[1],'base64'));
    console.log('PASS PNG',i+1);
    if(!i){
      await click('#image-import');
      await until(async()=>outputId=Object.keys((await api(route)).paint.assets).find(v=>!before.includes(v)),'generated asset');
      await ui('#image-prepare').waitFor();
    }
  }
  assert.equal(count,2);
}