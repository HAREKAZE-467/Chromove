// SPDX-License-Identifier: GPL-3.0-only
// Loaded only for an explicit UV2 action. Paths are chosen in native dialogs.
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {access,lstat,mkdtemp,readFile} from 'node:fs/promises';
const execute=promisify(execFile);
const scales=[20,28,36,44,52,60,68,76,84,92,100,110,120,130,140,150,160,170,180,190,200];
export const activeSlots=report=>report.slots.filter(x=>x.eligible>0&&x.matched>0&&x.reused>0);

export async function camoAction({ctx,request,dialog,win,ok,tools,temporary}){
  const {op,id,scale}=request;
  if(!/^[a-z0-9][a-z0-9_.-]{0,95}$/i.test(id)||id.includes('..')||!scales.includes(scale))return {status:'invalid'};
  const exe=path.join(path.dirname(tools),'chromove-camo.exe');
  try{await access(exe);}catch{return {status:'no-camo'};}
  const run=async(...args)=>{
    if(!ok())throw Error('STALE');
    const {stdout}=await execute(exe,args,{windowsHide:true,timeout:480000,encoding:'utf8',
      maxBuffer:8<<20,signal:ctx.abort.signal});
    if(!ok())throw Error('STALE');
    return stdout;
  };
  const choose=async(title,file=false)=>{
    const reply=await dialog.showOpenDialog(win,{title,properties:file?['openFile']:['openDirectory'],
      ...(file?{filters:[{name:'OBJ',extensions:['obj']}]}:{})});
    return ok()&&!reply.canceled?reply.filePaths[0]:null;
  };
  const folder=async title=>{
    const parent=await choose(title);
    if(!parent)return null;
    const rel=path.relative(ctx.root,parent);
    if(!rel||(!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel)))throw Error('GAME');
    return mkdtemp(path.join(parent,'Chromove-'+id+'-'));
  };
  const cancelled={status:'cancelled'};
  const review=async dir=>{
    const input=await lstat(path.join(dir,'project.json'));
    if(!input.isFile()||input.size>1024**3)return {status:'invalid'};
    const report=JSON.parse(await run('review',dir,String(scale)));
    if(report.version!==1||report.unit!==id)return {status:'mismatch'};
    ctx.camo={id,dir,report,size:input.size,mtime:input.mtimeMs};
    return {status:'ok',dir,report};
  };
  try{
    if(op==='parts'||op==='auto'){
      const parts=async(dir,selected)=>{
        const data=JSON.parse(await run('parts',ctx.root,id,dir,JSON.stringify(selected)));
        if(data.version!==1||!Array.isArray(data.parts))throw Error('PROTOCOL');
        return data.parts;
      };
      if(op==='parts'){
        const rows=await temporary(dir=>parts(dir,[]));
        ctx.parts={id,rows};
        return {status:'ok',parts:rows};
      }
      const ids=request.indices,previous=ctx.parts;
      if(!previous||previous.id!==id||!Array.isArray(ids)||!ids.length||ids.length>1024||
        !ids.every(i=>Number.isSafeInteger(i)&&previous.rows[i]?.eligible>0))return {status:'invalid'};
      const parent=await folder('选择独立 UV 工程的上级目录（保留原模型）');
      if(!parent)return cancelled;
      const rows=await parts(parent,ids);
      if(JSON.stringify(previous.rows)!==JSON.stringify(rows))return {status:'stale'};
      const dir=path.join(parent,'Painter');
      await run('prepare','--name',id,'--scene',path.join(parent,'Source.obj'),'--game-root',ctx.root,
        '--vehicle',id,'--out',dir,'--camo-scale',String(scale),'--hidden-faces','keep');
      return await review(dir);
    }
    if(op==='extract'){
      const dir=await folder('选择新建模型 ZIP 的上级目录（游戏目录以外）');
      if(!dir)return cancelled;
      await run('extract','--game-root',ctx.root,'--vehicle',id,'--out',dir);
      return {status:'ok',dir:path.join(dir,id+'.zip')};
    }
    if(op==='prepare'){
      const obj=await choose('选择保留原 UV 和材质槽、标有 Reused 对象的 OBJ',true);
      if(!obj)return cancelled;
      const info=await lstat(obj);
      if(!/\.obj$/i.test(obj)||!info.isFile()||info.size>512<<20)return {status:'invalid'};
      const parent=await folder('选择新建独立 UV 工程的上级目录');
      if(!parent)return cancelled;
      const dir=path.join(parent,'Painter');
      await run('prepare','--name',id,'--scene',obj,'--game-root',ctx.root,'--vehicle',id,
        '--out',dir,'--camo-scale',String(scale),'--hidden-faces','keep');
      return await review(dir);
    }
    if(op==='open'){
      const dir=await choose('选择含 project.json 的 Camo Translator 工程目录');
      return dir?await review(dir):cancelled;
    }
    const session=ctx.camo;
    if(!session||session.id!==id)return {status:'stale'};
    if(op==='check')return await review(session.dir);
    if(op!=='export'||session.report.scale!==scale)return {status:'stale'};
    const {slots,size,material}=request;
    const valid=new Set(activeSlots(session.report).map(row=>row.name));
    if(!Array.isArray(slots)||!slots.length||slots.length>64||!slots.every(name=>valid.has(name))||
       ![512,1024,2048,4096].includes(size)||typeof material!=='boolean')return {status:'invalid'};
    const png=await choose('选择已绘制的 UDIM PNG 文件夹');
    if(!png)return cancelled;
    const parent=await folder('选择新建游戏涂装的上级目录');
    if(!parent)return cancelled;
    const info=await lstat(path.join(session.dir,'project.json'));
    if(!info.isFile()||info.size!==session.size||info.mtimeMs!==session.mtime)return {status:'stale'};
    const dir=path.join(parent,'Skin');
    await run('export','--project',session.dir,'--textures',png,'--out',dir,'--size',String(size),
      '--camo-scale',String(scale),...slots.map(slot=>'--slot='+slot),...(material?['--material']:[]));
    const data=JSON.parse(await readFile(path.join(dir,'export-report.json'),'utf8'));
    ctx.delivery=null;
    try{
      await run('archive',dir,id);
      ctx.delivery={id,archive:path.join(parent,id+'.zip')};
    }catch{} // Folder output is still usable if the ZIP exceeds installation limits.
    return {status:'ok',dir,archive:ctx.delivery?.archive,count:data.slots.length,pixels:data.camo_pixels,conflicts:data.camo_shared_color_conflicts,
      missing:data.slots.reduce((sum,x)=>sum+x.reused_pixels_missing_uv2,0),
      shared:data.slots.reduce((sum,x)=>sum+x.reused_pixels_sharing_unmarked_uv,0)};
  }catch(e){
    return {status:!ok()?'stale':e.message==='GAME'?'outside':e.killed?'timeout':'failed'};
  }
}
