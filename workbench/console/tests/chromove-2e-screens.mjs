// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
export async function checkScreens({app,main,panel,root,cli,doc,data,uv,api,route,until}){
  const pair=await app.evaluate(({BrowserWindow,screen})=>{
    const [primary,secondary]=[screen.getPrimaryDisplay(),screen.getAllDisplays().find(d=>d.id!==screen.getPrimaryDisplay().id)];
    if(!secondary)return null;
    const windows=BrowserWindow.getAllWindows();
    const pop=windows.find(w=>w.isAlwaysOnTop()),owner=windows.find(w=>!w.isAlwaysOnTop());
    if(!pop||!owner)throw Error('窗口未就绪');
    if(owner.isMaximized())owner.unmaximize();
    owner.setBounds({x:primary.workArea.x+20,y:primary.workArea.y+20,width:1280,height:780});
    pop.setBounds({x:secondary.workArea.x+52,y:secondary.workArea.y+72,width:490,height:600});
    return [primary.id,secondary.id];
  });
  assert.ok(pair,'需要系统识别两块显示器');
  const screens=()=>app.evaluate(({BrowserWindow,screen})=>BrowserWindow.getAllWindows()
    .sort((a,b)=>Number(a.isAlwaysOnTop())-Number(b.isAlwaysOnTop()))
    .map(w=>screen.getDisplayMatching(w.getBounds()).id));
  await until(async()=>JSON.stringify(await screens())===JSON.stringify(pair),'跨屏移动');
  const file=path.join(data,'screen.json');
  await writeFile(file,JSON.stringify([{id:uv,space:'uv',delta:[.067,0,0]}]));
  const request='screen-proposal';
  const state=async()=>(await api(route+'/tasks',{action:'status'})).task;
  const wait=async value=>until(async()=>(await state())?.state===value,value);
  const p=panel.locator(root),button=name=>p.getByRole('button',{name,exact:true}).click();
  if(!await p.locator('nav').isVisible())await p.locator('#tools').click();
  await p.locator('[data-tab=tasks]').click();
  const initial=await cli('decal','propose','--file',file,'--request-id',request,'--if-revision',String(doc.revision));
  assert.equal(initial.state,'paused');
  await p.locator('#tasks').filter({hasText:'本机 CLI 提案'}).waitFor();
  await button('继续');await wait('awaiting_approval');
  await p.locator('#state').filter({hasText:'等待确认'}).waitFor();
  await panel.screenshot({path:'test-data/w19-second.png'});
  await button('接管');await wait('paused');await delay(850);
  assert.equal((await state()).mode,'manual');
  assert.equal((await api(route)).revision,doc.revision);
  await p.locator('#mode').selectOption('collaborative');
  await until(async()=>(await state()).mode==='collaborative','交还助手');
  await button('继续');await wait('awaiting_approval');await button('确认应用');await wait('done');
  assert.equal((await api(route)).revision,doc.revision+1);
  await button('撤回本次调整');await wait('paused');await button('停止');await wait('stopped');
  assert.deepEqual((await api(route)).paint.layers,doc.paint.layers);
  assert.deepEqual(await screens(),pair);
  await p.locator('[data-tab=chat]').click();
  console.log('PASS two OS displays, detached CLI review, takeover, user approval, undo and stop');
}