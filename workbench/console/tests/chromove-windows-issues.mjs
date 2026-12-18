// SPDX-License-Identifier: GPL-3.0-only
// Pass a staged Windows application directory. All project data is isolated.
import {_electron} from 'playwright-core';
import {createTestRun} from './test-run-directory.mjs';
import path from 'node:path';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const install=path.resolve(process.argv[2]);
await using run=await createTestRun('chromove-menu-');
const info=JSON.parse(await fs.readFile(path.join(install,'resources/build-info.json')));
const updates=path.join(run.path,'updates',info.buildId);
await fs.mkdir(updates,{recursive:true});
await fs.writeFile(path.join(updates,'state.json'),JSON.stringify({active:'base',mode:'manual'}));
const env={...process.env,ARACHNE_USER_DATA_DIR:run.path,TEMP:run.path,TMP:run.path};
delete env.ELECTRON_RUN_AS_NODE;
const app=await _electron.launch({executablePath:path.join(install,'Chromove.exe'),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],env,timeout:90000});
try{
  await app.evaluate(({shell,dialog})=>{
    globalThis.opened=[];globalThis.warnings=[];
    shell.openPath=async file=>{globalThis.opened.push(file);return globalThis.opened.length===1?'':'simulated failure';};
    dialog.showMessageBox=async(_win,options)=>{globalThis.warnings.push(options.message);return {response:0};};
  });
  const p=await app.firstWindow({timeout:70000});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.locator('#welcome-model').waitFor({timeout:60000});
  await p.keyboard.press('Escape');
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].focus());
  const menu=p.locator('.paint-menu-content button').filter({hasText:'显示工程目录'}).first();
  await menu.evaluate(b=>b.onclick());
  const project=new URL(p.url()).searchParams.get('project');
  const expected=path.join(run.path,'data','projects',project);
  assert.deepEqual(await app.evaluate(()=>globalThis.opened),[expected]);
  await menu.evaluate(b=>b.onclick());
  assert.deepEqual(await app.evaluate(()=>globalThis.warnings),['无法打开工程目录']);
  await p.evaluate(()=>window.arachneDesktop.fileCommand('C:/'));
  assert.equal(await app.evaluate(()=>globalThis.opened.length),2);
  await p.evaluate(()=>document.getElementById('settings-dialog').showModal());
  await p.locator('#settings-title+small+button').click();
  for(const zoom of [1,1.5,2]){
    await app.evaluate(({BrowserWindow},n)=>{
      const win=BrowserWindow.getAllWindows()[0];win.setSize(990,710);win.webContents.setZoomFactor(n);
    },zoom);
    await p.waitForTimeout(200);
    const layout=await p.locator('#chromove-update').evaluate(d=>{
      const bar=d.querySelector('footer').getBoundingClientRect();
      const buttons=[...d.querySelectorAll('footer button')];
      return buttons.length>=2&&d.scrollWidth<=d.clientWidth+1&&buttons.every(button=>{
        const r=button.getBoundingClientRect();
        return r.top>=bar.top-1&&r.bottom<=bar.bottom+1&&r.left>=bar.left-1&&r.right<=bar.right+1;
      });
    });
    assert(layout,'update action outside footer at '+zoom);
  }
  await p.keyboard.press('Escape');await p.keyboard.press('Escape');
  assert.deepEqual(errors,[]);
  console.log('PASS project directory, OS errors, ignored invalid commands and update dialog at 100/150/200%');
}finally{await app.close();}
