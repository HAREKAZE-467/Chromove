// SPDX-License-Identifier: GPL-3.0-only
import {app,BrowserWindow,ipcMain,screen} from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import {bindDirectory} from '../release-support/windows/work-directory.mjs';
import {setupAssistantWindow} from '../release-support/windows/window-state.mjs';

const target=new URL(process.env.ASSISTANT_URL);
if(target.hostname!=='127.0.0.1'||target.protocol!=='http:')throw Error('Loopback fixture required');
const sameOrigin=url=>new URL(url).origin===target.origin;
app.whenReady().then(async()=>{
const win=new BrowserWindow({width:1200,height:750,autoHideMenuBar:true,webPreferences:{
  preload:path.resolve(import.meta.dirname,'../release-support/windows/preload.cjs'),
  sandbox:true,contextIsolation:true,nodeIntegration:false}});
const base=app.getPath('userData');
const sample=path.join(path.dirname(base),'test-directory');
fs.mkdirSync(sample,{recursive:true});
bindDirectory(win,{base,current:base,ipcMain,trusted:e=>e.sender===win.webContents&&e.senderFrame===win.webContents.mainFrame&&sameOrigin(e.senderFrame.url),
  dialog:{showMessageBox:async()=>({response:0}),showOpenDialog:async()=>({filePaths:[sample]})}});
const options=setupAssistantWindow(win,{screen,ipcMain,state:{},sameOrigin,saveState(){}});
win.webContents.setWindowOpenHandler(({url})=>sameOrigin(url)&&new URL(url).pathname==='/chromove-companion.html'?options():{action:'deny'});
await win.loadURL(target.href);
}).catch(error=>{console.error(error);app.exit(1);});
