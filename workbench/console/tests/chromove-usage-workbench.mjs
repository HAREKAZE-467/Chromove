// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {unzipSync} from 'three/addons/libs/fflate.module.js';

export async function checkUsage({page,root,api,route,fixture,until,shot,base}){
  const el=id=>root.locator('#'+id);
  const has=(id,word)=>until(async()=>(await el(id).innerText()).includes(word),id+' '+word);
  const settings=()=>root.locator('[data-action=prefs]').click();
  const images=()=>root.locator('[data-tab=images]').click();
  const approve=d=>d.accept();
  const secret=crypto.randomUUID();
  function clean(bytes){
    for(const s of [secret,'fixture-only','private-diagnostic','合成新图','credential-openai.json','usage.json'])
      assert.ok(!bytes.includes(s),'sensitive field in output');
  }
  page.on('dialog',approve);
  try{
    await settings();
    await el('usage>summary').click();
    await has('usage-total','今日 3 次');
    await has('usage-breakdown','输入 36 / 输出 8');
    await el('usage-limits>summary').click();
    await el('usage-calls').fill('5');
    await el('usage-limit').fill('2');
    await el('rate-generate').fill('1.25');
    await el('usage-save').click();
    await has('usage-message','已保存');
    await root.locator('[data-action=expand]').click();
    await el('usage').evaluate(n=>n.scrollIntoView({block:'start'}));
    await shot('usage');
    await root.locator('[data-action=expand]').click();
    await images();
    await el('image-prepare').click();
    await has('image-budget','1.25');
    fixture.limited=true;
    await el('image-accept').check();await el('image-send').click();
    await has('image-status','服务用量受限');
    await el('image-prepare').click();
    await has('image-status','服务已暂停');
    await settings();
    await el('usage-holds button').click();
    await has('usage-message','已恢复');
    await images();await el('image-prepare').click();
    await has('image-status','本次将超过今日预留总额');
    await settings();await has('usage-total','今日 4 / 5 次');
    await el('usage-history>summary').click();
    await has('usage-rows','服务限额');
    clean(await el('usage-rows').textContent());
    await el('image-settings>summary').click();
    await el('vault>summary').click();
    await el('vault-secret').fill(secret);
    await el('vault-save').click();
    await has('vault-message','已更新');
    assert.equal(await el('vault-secret').inputValue(),'');
    const doc=await api(route);
    clean(JSON.stringify(doc));
    const backup=await api(route+'/paint/backup',{revision:doc.revision,requestId:crypto.randomUUID()},202);
    const job=await until(async()=>{
      const j=await api(route+'/jobs/'+backup.id);
      if(j.status==='failed')throw Error(j.error);
      return j.status==='completed'&&j;
    },'test project export');
    const response=await fetch(new URL(job.archiveUrl,base));
    assert.equal(response.status,200);
    const members=unzipSync(new Uint8Array(await response.arrayBuffer()));
    assert.ok(Object.keys(members).length);
    for(const [name,bytes] of Object.entries(members)){clean(name);clean(Buffer.from(bytes));}
    clean(JSON.stringify(await api(route+'/jobs/'+backup.id+'/log')));
    await el('vault-delete').click();
    await has('vault-message','已移除');
    await el('usage-clear').click();
    await has('usage-message','已清除');
    await has('usage-rows','还没有传输记录');
    await has('usage-total','今日 4 / 5 次');
    await has('usage-breakdown','1.25');
    await el('usage-purge').click();
    await has('usage-message','已清空');
    assert.equal(await el('image-prompt').inputValue(),'');
    assert.equal(fixture.requests.length,5);
    console.log('PASS budget, no retries, hold and resume, keys, clean project archive and log, history and local purge');
  }finally{page.off('dialog',approve);}
}
