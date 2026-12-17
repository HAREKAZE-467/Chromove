// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFile,writeFile,lstat} from 'node:fs/promises';

// Only native file dialog results can create a source. No renderer-supplied paths or mappings.
export async function skinAction({ctx,action,request,win,dialog,tools,run,temp,active}){
  if(action==='skin-list'){
    const pick=await dialog.showOpenDialog(win,{title:'选择自有涂装 ZIP 或 UserSkins 中的 BLK',
      properties:['openFile'],filters:[{name:'涂装包与模板',extensions:['zip','blk']}]});
    if(!active()||pick.canceled)return {status:'cancelled'};
    ctx.root=pick.filePaths[0];
    const {items}=await run(ctx,'skin-list');
    const {parseBLK}=await import(pathToFileURL(path.join(path.dirname(tools),'public','chromove-wt-plan.mjs')).href);
    ctx.plans=items.map(({name,text,digest})=>{
      const warnings=[];
      try{
        if(!text)throw Error('仅支持 UTF-8 文本模板');
        const maps=parseBLK(text,warnings);
        return {name,digest,maps,warnings};
      }catch(e){return {name,error:e.message.slice(0,140)};}
    });
    return {status:'ok',ticket:ctx.ticket,items:ctx.plans.map(({name,maps,error})=>({name,count:maps?.length,error}))};
  }
  const plan=Number.isInteger(request.index)&&ctx.plans?.[request.index];
  if(!plan?.maps||ctx.ticket!==request.ticket)return {status:'stale'};
  return temp(async dir=>{
    const config=path.join(dir,'plan.json'),out=path.join(dir,'surface');
    await writeFile(config,JSON.stringify(plan),{flag:'wx'});
    const report=await run(ctx,'skin-build',config,out);
    report.issues.push(...plan.warnings);
    const file=path.join(out,'surface.glb');
    if(!active()||report.slots.length&&(await lstat(file)).size>256<<20)return {status:'stale'};
    const bytes=report.slots.length?await readFile(file):null;
    return {status:'ok',report,bytes};
  });
}
