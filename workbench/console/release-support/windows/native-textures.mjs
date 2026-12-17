// SPDX-License-Identifier: GPL-3.0-only
import {realpath,mkdtemp,rename,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';

export function cacheFile(profile,root){
  const hash=createHash('sha256').update(path.resolve(root).toLowerCase()).digest('hex').slice(0,24);
  return path.join(profile,'wt-dxp-v1-'+hash+'.json');
}
export function signature(report){
  return createHash('sha256').update(JSON.stringify([report.token,report.textures],
    (k,v)=>k==='png'||k==='raw'?undefined:v)).digest('hex');
}
export async function textureSources({ctx,hit,action,request,win,dialog,fresh,userRoot,run,pins=[]}){
  const args=[hit.group+'/'+hit.pack+'.grp',hit.model,hit.token,cacheFile(userRoot,ctx.root)];
  const job={root:ctx.root,abort:new AbortController()};
  const stop=()=>job.abort.abort();
  ctx.abort.signal.addEventListener('abort',stop,{once:true});
  ctx.textureJob={stop,token:hit.token};
  const active=async()=>!job.abort.signal.aborted&&await fresh()&&!job.abort.signal.aborted;
  try{
    if(action==='inspect'){
      ctx.inspection=null;
      const report=await run(job,'inspect',...args,...pins);
      if(!await active())return {status:'stale'};
      const digest=signature(report);
      ctx.inspection={digest,token:hit.token,rows:report.textures};
      return {status:'ok',report,digest};
    }
    const checked=ctx.inspection;
    if(!checked||checked.token!==hit.token||request.digest!==checked.digest)return {status:'stale'};
    const picked=await dialog.showOpenDialog(win,{title:'选择游戏目录以外的位置保存原始贴图与解码图',properties:['openDirectory']});
    if(picked.canceled||!await active())return {status:'cancelled'};
    const parent=await realpath(picked.filePaths[0]),game=await realpath(ctx.root);
    const rel=path.relative(game,parent);
    if(!rel||(!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel)&&rel!=='..'))return {status:'game-path'};
    const base=await mkdtemp(path.join(parent,'Chromove-textures-'));
    const stage=path.join(base,'pending'),dir=path.join(base,'Textures');
    try{
      const report=await run(job,'acquire',...args,stage,...pins);
      if(!await active()||signature(report)!==checked.digest)return {status:'stale'};
      await rename(stage,dir);
      return {status:'ok',dir,report};
    }finally{
      await rm(stage,{recursive:true,force:true,maxRetries:3});
      const {rmdir}=await import('node:fs/promises');
      await rmdir(base).catch(()=>{});
    }
  }catch(e){
    if(job.abort.signal.aborted)return {status:'cancelled'};
    throw e;
  }finally{
    ctx.abort.signal.removeEventListener('abort',stop);
    ctx.textureJob=null;
  }
}

// Only a native file chooser may supply a path. A ticket is tied to the
// installation, model token, exact source key and the bytes that were decoded.
export function boundFiles(ctx,token,requested=[]){
  if(!Array.isArray(requested))return null;
  const result=new Map();
  for(const pair of requested){
    if(!Array.isArray(pair)||pair.length!==2)return null;
    const [key,ticket]=pair;
    const entry=ctx.localTextures?.get(ticket);
    if(!entry||entry.token!==token||entry.key!==key||result.has(key))return null;
    result.set(key,[entry.file,entry.sha256]);
  }
  return Object.fromEntries(result);
}

export function matchFiles(rows,mode,key,items){
  const targets=new Map(rows.map(row=>[row.key.toLowerCase(),row]));
  const groups=new Map(),issues=[],matches=[];
  for(const [index,item] of items.entries()){
    const stem=path.parse(item.file).name.toLowerCase();
    const row=mode==='one'?rows.find(r=>r.key===key):targets.get(stem);
    if(item.error){issues.push(item.file+' · '+item.error);continue;}
    if(!row){issues.push(item.file+' · 没有同名引用');continue;}
    if(mode==='missing'&&row.source){issues.push(item.file+' · 已有可用来源，保留原选择');continue;}
    if(!row.bindings.some(b=>b.slot==='t0'||b.slot==='t2')){
      issues.push(item.file+' · 不属于模型颜色或材质槽');continue;
    }
    if(!groups.has(row.key))groups.set(row.key,[]);
    groups.get(row.key).push({index,row,item});
  }
  for(const [name,group] of groups){
    if(new Set(group.map(g=>g.item.sha256)).size>1){
      issues.push(name+' · 同名文件内容不同，请逐项指定');continue;
    }
    const {index,row,item}=group[0];
    const slots=[...new Set(row.bindings.map(b=>b.slot))];
    if(slots.includes('t2')&&!item.alpha)issues.push(name+' · 缺少独立 Alpha，法线 X 会使用默认值');
    if(row.bindings.length>1)issues.push(name+' · 共用此图的 '+row.bindings.length+' 处引用将一起更新');
    matches.push({index,key:name,info:item});
  }
  return {issues,matches};
}

export async function pickTextureFiles({ctx,hit,request,win,dialog,fresh,run,temp}){
  const review=ctx.inspection;
  if(!review||review.token!==hit.token||review.digest!==request.digest)return {status:'stale'};
  const {mode,key}=request;
  if(!['one','matching','missing'].includes(mode)||
    mode==='one'&&!review.rows.some(row=>row.key===key))return {status:'invalid'};
  const one=mode==='one';
  const pick=await dialog.showOpenDialog(win,{
    title:one?'为 '+key+' 选择本地贴图':'选择同名本地贴图',
    properties:one?['openFile']:['openFile','multiSelections'],
    filters:[{name:'贴图',extensions:['dds','tga','png','jpg','jpeg','webp']}]
  });
  if(pick.canceled||!pick.filePaths?.length)return {status:'cancelled'};
  if(!await fresh()||review!==ctx.inspection)return {status:'stale'};
  return temp(async dir=>{
    const file=path.join(dir,'images.json');
    await writeFile(file,JSON.stringify(pick.filePaths),{flag:'wx'});
    const {items}=await run({...ctx,root:file},'texture-files');
    if(items.length!==pick.filePaths.length||!await fresh()||review!==ctx.inspection)return {status:'stale'};
    const {matches,issues}=matchFiles(review.rows,mode,key,
      items.map((info,i)=>({...info,file:path.basename(pick.filePaths[i])})));
    const added=[];
    ctx.localTextures??=new Map();
    for(const {index,key,info} of matches){
      const ticket=globalThis.crypto.randomUUID();
      ctx.localTextures.set(ticket,{token:hit.token,key,file:pick.filePaths[index],sha256:info.sha256});
      added.push({key,ticket,info});
    }
    return {status:'ok',added,issues};
  });
}
