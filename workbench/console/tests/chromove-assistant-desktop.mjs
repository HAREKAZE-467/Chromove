// SPDX-License-Identifier: GPL-3.0-only
// Run the source window controller against a disposable workbench and Electron profile.
import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import {checkRendererClose} from '../release-support/windows/close-check.mjs';
import path from 'node:path';

export async function checkAssistantWindow({base,doc,data,uv,api,route,until,cli}){
  const env={...process.env,ASSISTANT_URL:base+'/paint.html?project='+doc.id};
  delete env.ELECTRON_RUN_AS_NODE;
  const app=await _electron.launch({executablePath:process.env.CHROMOVE_ELECTRON,env,timeout:25000,
    args:[path.join(import.meta.dirname,'chromove-window-host.mjs'),'--user-data-dir='+path.join(data,'web-profile'),
      '--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    const main=await app.firstWindow();
    const dialogs=async d=>{
      console.log('native dialog',d.type(),d.message().slice(0,100));
      try{if(d.type()==='beforeunload')await d.accept();else await d.dismiss();}
      catch(e){if(!e.message.includes('No dialog is showing'))throw e;}
    };
    main.on('dialog',dialogs);
    main.setDefaultTimeout(15000);
    main.on('pageerror',e=>console.error('host error',e.message));
    await main.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:40000});
    if(await main.locator('#welcome-dialog[open]').isVisible())await main.keyboard.press('Escape');
    await main.locator('#work-directory').evaluate(b=>b.click());
    await main.locator('#status').filter({hasText:'下次启动使用'}).waitFor();
    console.log('PASS desktop directory bridge with simulated folder selection');
    await main.locator('#assistant-open').click();
    const root='#chromove-assistant';
    await main.locator(root+' #target').selectOption(uv);
    const open=async()=>{
      const next=app.waitForEvent('window',{timeout:12000});
      await main.locator(root+' [data-action=detach]').click();
      const panel=await next;
      panel.on('dialog',dialogs);
      panel.setDefaultTimeout(15000);
      await panel.locator(root).waitFor();
      await panel.bringToFront();
      return panel;
    };
    const panel=await open();
    await panel.locator(root+' [data-action=prefs]').click();
    await panel.locator(root+' [data-action=pin]').click();
    const pinned=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().some(w=>w.isAlwaysOnTop()));
    const pinState=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().map(w=>[w.isAlwaysOnTop(),w.isMinimized(),w.getBounds()]));
    await panel.waitForTimeout(600);
    console.log('pin',await pinState(),await panel.locator(root+' [data-action=pin]').getAttribute('aria-pressed'),await panel.locator(root+' #notice').textContent());
    await until(pinned,'置顶');
    if(process.argv.includes('--dual')){
      const {checkScreens}=await import('./chromove-2e-screens.mjs');
      await checkScreens({app,main,panel,root,cli,doc,data,uv,api,route,until});
    }
    const window=await app.browserWindow(main);
    await window.evaluate(w=>w.minimize());
    await until(()=>window.evaluate(w=>w.isMinimized()),'最小化');
    await panel.locator(root+' [data-tab=chat]').click();
    await panel.locator(root+' #prompt').fill('检查贴花');
    await panel.locator(root+' #send').click();
    await until(async()=>(await api(route+'/tasks',{action:'status'})).task?.state==='done','最小化时从独立窗口发令');
    assert.equal(await window.evaluate(w=>w.isMinimized()),true);
    await until(pinned,'跨屏置顶状态');
    assert.equal(await pinned(),true);
    await window.evaluate(w=>w.restore());
    await until(()=>window.evaluate(w=>!w.isMinimized()),'恢复主窗口');
    await panel.screenshot({path:'test-data/assistant-native.png',timeout:25000});
    const native=await app.browserWindow(panel);
    const prev=await native.evaluate(w=>{w.setBounds({x:50,y:40,width:492,height:527});return w.getBounds();});
    await panel.locator(root+' [data-action=prefs]').click();
    await panel.locator(root+' [data-action=pin]').click();
    await until(async()=>!(await pinned()),'解除置顶');
    await native.evaluate(w=>w.close());
    await window.evaluate(w=>w.restore());
    await main.locator(root).waitFor();
    const reopened=await open();
    assert.equal(await (await app.browserWindow(reopened)).evaluate(w=>w.getBounds().width),prev.width);
    await Promise.all([
      reopened.waitForEvent('close'),
      reopened.locator(root+' [data-action=detach]').click()
    ]);
    await main.locator(root).waitFor();
    // Use the desktop close handshake so a layout save cannot race teardown.
    const status=await checkRendererClose(()=>main.evaluate(async()=>
      (await window.arachneNativeHost.prepareToCloseAsync()).state));
    assert.equal(status,'ready');
    console.log('PASS native assistant pin, minimized owner, independent command, close and restore bounds');
  }catch(e){
    console.error('desktop test failed',e.message);
    await app.evaluate(({BrowserWindow})=>{for(const w of BrowserWindow.getAllWindows())w.destroy();}).catch(()=>{});
    throw e;
  }
  finally{await app.close();}
}
