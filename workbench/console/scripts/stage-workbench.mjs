// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs/promises';
import path from 'node:path';
import {PACKAGE_VERSION} from '../public/app-version.mjs';
import {workspaceRoot} from '../workspace-paths.mjs';
const root=path.resolve(import.meta.dirname,'..');
const read=async file=>JSON.parse(await fs.readFile(file,'utf8'));
const copy=async(from,to)=>{await fs.mkdir(path.dirname(to),{recursive:true});await fs.copyFile(from,to);};
const tree=(from,to)=>fs.cp(from,to,{recursive:true,filter:file=>!['.DS_Store','__pycache__'].includes(path.basename(file))&&!file.endsWith('.pyc')});

// Shared by the Windows package and the offline acceptance run.
export async function stageWorkbench(workspace){
  const target=path.join(workspace,'workbench/console'),pkg=await read(path.join(root,'package.json'));
  if(pkg.version!==PACKAGE_VERSION)throw Error('Version metadata disagrees');
  for(const entry of await fs.readdir(root))
    if(entry.endsWith('.mjs')||['package.json','package-lock.json'].includes(entry))
      await copy(path.join(root,entry),path.join(target,entry));
  await tree(path.join(root,'public'),path.join(target,'public'));
  for(const folder of ['element-fonts','notices'])
    await tree(path.join(root,folder),path.join(target,folder));
  if(await fs.stat(path.join(root,'oidn/bin/OpenImageDenoise.dll')).catch(()=>null)){
    for(const name of ['bin','doc'])await tree(path.join(root,'oidn',name),path.join(target,'oidn',name));
  }
  for(const [name,version] of Object.entries(pkg.dependencies)){
    const dependency=path.join(root,'node_modules',name);
    if((await read(path.join(dependency,'package.json'))).version!==version)throw Error('Unexpected dependency version: '+name);
    await tree(dependency,path.join(target,'node_modules',name));
  }
  for(const name of ['workspace-paths.json','LICENSE','THIRD_PARTY.md'])
    await copy(path.join(workspaceRoot,name),path.join(workspace,name));
  // Only the public workbench guide is distributable. Do not traverse user skill roots.
  await copy(path.join(workspaceRoot,'skills/chromove-workbench/SKILL.md'),path.join(workspace,'skills/chromove-workbench/SKILL.md'));
  return target;
}
