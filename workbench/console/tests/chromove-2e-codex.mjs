// SPDX-License-Identifier: GPL-3.0-only
// Explicit opt-in ONLY. Never included in the local or packaging test suites.
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
export async function oneTextTurn({page,api,route,uv,doc,until}){
  assert.equal(process.env.CHROMOVE_TEST_TEXT_ONCE,'explicit-consent');
  const text='公开合成样例。请为一张二维贴花给出右移 12.5% 的建议。仅回复一行“建议指令：右移 12.5%”，不使用任何工具。';
  const root=page.locator('#chromove-assistant'),ui=s=>root.locator(s);
  const click=s=>ui(s).click(),button=name=>root.getByRole('button',{name,exact:true});
  const tab=name=>click('[data-tab="'+name+'"]');
  page.setDefaultTimeout(30000);
  let count=0,preview=false;
  await page.route('**/api/automation/dialog',async r=>{
    const q=r.request().postDataJSON();
    if(q.action==='preview'){
      if(q.text!==text||preview)return r.abort();
      preview=true;
    }
    if(q.action==='send'){
      if(!preview||count||!q.acceptUsage)return r.abort();
      count++;
      console.log('SINGLE_SEND one public text; no automatic retry');
    }
    return r.continue();
  });
  await page.locator('#assistant-mode').selectOption('collaborative');
  await page.locator('#assistant-open').click();
  await tab('chat');await ui('#target').selectOption(uv);
  await tab('codex');await click('#dialog-connect');
  await button('检查登录').click();
  await until(async()=>(await ui('#agent-list').innerText()).includes('ChatGPT 已登录'),'ChatGPT login');
  await button('连接 Codex').click();await button('断开 Codex').waitFor();
  assert.match(await ui('#agent-list').innerText(),/ChatGPT 已登录/);
  await tab('codex');
  await ui('#question').fill(text);await click('#preview-text');
  await ui('#submit-text').waitFor();
  assert.equal(await ui('#outbound').textContent(),text);
  assert.ok(await ui('#submit-text').isDisabled());
  let status='pending',reply='',pieces=0;
  page.on('response',async r=>{
    if(!r.url().endsWith('/api/automation/dialog'))return;
    const result=await r.json().catch(()=>null),row=result?.rounds?.at(-1);
    if(row){
      if(row.reply&&row.reply!==reply)pieces++;
      reply=row.reply;status=row.status;
    }
  });
  await ui('#accept-usage').check();await click('#submit-text');
  for(let i=0;i<900&&['pending','sending','responding'].includes(status);i++)await delay(200);
  console.log('TURN',count,status,'updates',pieces,'chars',reply.length);
  assert.equal(count,1);assert.equal(status,'completed');
  assert.ok(reply.includes('右移 12.5%'));
  assert.equal((await api(route)).revision,doc.revision);
  console.log('PASS single text reply, zero automatic writes');
  await button('转到本地指令').click();
  assert.equal(await ui('#prompt').inputValue(),'右移 12.5%');
  assert.ok(await ui('#confirm').isChecked());
  await click('#send');
  const task=async()=>(await api(route+'/tasks',{action:'status'})).task;
  await until(async()=>(await task())?.state==='awaiting_approval','approval');
  assert.equal((await api(route)).revision,doc.revision);
  await button('确认应用').click();
  await until(async()=>(await task())?.state==='done','committed');
  const next=await api(route);
  assert.equal(next.revision,doc.revision+1);
  const expected=structuredClone(doc.paint.layers);
  expected.find(l=>l.id===uv).x=.625;
  assert.deepEqual(next.paint.layers,expected);
  console.log('PASS Codex suggestion to approval, r'+doc.revision+' -> r'+next.revision+', UV .5 -> .625, other layers intact');
}
