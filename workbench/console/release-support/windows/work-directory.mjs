// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';

const setting=base=>path.join(base,'work-directory.json');
function validate(base,selected){
  if(typeof selected!=='string'||!path.isAbsolute(selected))throw Error('请选择绝对路径');
  const root=fs.realpathSync(selected);
  const relative=path.relative(base,root);
  if(!relative)return base;
  if(root===path.parse(root).root||(!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep)))
    throw Error('请选择默认工作目录之外的独立文件夹');
  const entries=fs.readdirSync(root);
  const directory=p=>fs.lstatSync(p,{throwIfNoEntry:false})?.isDirectory();
  if(entries.length&&(!directory(path.join(root,'data'))||!directory(path.join(root,'data','projects'))))
    throw Error('请选择空文件夹，或已有的 Chromove 工作目录（包含 data/projects）');
  fs.accessSync(root,fs.constants.W_OK);
  return root;
}

export function activeDirectory(base){
  if(!fs.existsSync(setting(base)))return base;
  return validate(base,JSON.parse(fs.readFileSync(setting(base),'utf8')).root);
}
export function cacheDirectory(base,root){
  return root===base?path.join(base,'desktop'):path.join(base,'desktop-profiles',createHash('sha256').update(root).digest('hex'));
}
export function chooseDirectory(base,selected){
  const root=selected===base?base:validate(base,selected);
  const file=setting(base),tmp=file+'.'+randomUUID();
  try{
    fs.writeFileSync(tmp,JSON.stringify({root}),{flag:'wx'});
    fs.renameSync(tmp,file);
  }finally{fs.rmSync(tmp,{force:true});}
  return root;
}
export function bindDirectory(win,{base,current,dialog,ipcMain,trusted}){
  ipcMain.handle('chromove:directory',async event=>{
    if(!trusted(event))return;
    try{
      let pending=current;
      try{pending=activeDirectory(base);}catch{/* Allow choosing a replacement for a disconnected drive. */}
      const {response}=await dialog.showMessageBox(win,{type:'info',title:'工作目录',
        message:'当前工作目录',detail:current+(pending!==current?'\n下次启动将使用 '+pending:'')+
          '\n\n切换目录后，工程、个人素材库及自动化设置分别保存。旧目录保持原样。仅打开可信的本机目录。需要带走当前工程时，请使用「导出 → 工程文件 → 个人迁移」。',
        buttons:['选择目录…','恢复默认目录','关闭'],cancelId:2,defaultId:2});
      if(response===2)return;
      let root=base;
      if(!response){
        const choice=await dialog.showOpenDialog(win,{title:'选择空文件夹或已有工作目录',properties:['openDirectory','createDirectory']});
        if(choice.canceled||!choice.filePaths.length)return;
        root=choice.filePaths[0];
      }
      if(!trusted(event))return;
      const selected=chooseDirectory(base,root);
      return selected===current?'继续使用当前工作目录':'下次启动使用 '+selected+'。当前工程未移动。';
    }catch(e){return '工作目录未更改。'+e.message;}
  });
}
