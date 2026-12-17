// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';
import {generateKeyPairSync,createPublicKey,sign} from 'node:crypto';
import {copyFile,mkdir,writeFile,lstat} from 'node:fs/promises';
import {binary,digest} from '../release-support/windows/native-plugins.mjs';

const root=path.resolve(import.meta.dirname,'..');
export async function stagePlugins({app,folder,licenses,source,key,signer}){
  // Keep the bridge with the host. Binaries and manifest follow the active
  // workspace, including an update rollback to the previous workspace.
  await mkdir(app,{recursive:true});
  for(const name of ['native-plugins.mjs','native-textures.mjs','native-skin.mjs','native-camo.mjs'])
    await copyFile(path.join(root,'release-support/windows',name),path.join(app,name));
  if(!source)return {};
  const plugins={};
  for(const id of ['wt','camo']){
    const name=binary(id),input=path.join(source,name);
    const stat=await lstat(input).catch(e=>{if(e.code!=='ENOENT')throw e;return null;});
    if(!stat)continue;
    if(!stat.isFile())throw Error('插件路径无效');
    const file=path.join(folder,name);
    await copyFile(input,file);
    if(signer)signer.sign(file);
    plugins[id]=await digest(file);
  }
  if(!Object.keys(plugins).length)throw Error('未找到指定的 Windows WT 插件');
  await mkdir(licenses,{recursive:true});
  for(const file of ['LICENSE-wt-unpack-MIT',...(plugins.camo?['LICENSE-camo-MIT']:[])])
    await copyFile(path.join(root,'native-wt',file),path.join(licenses,file+'.txt'));
  // Without an update key this offline build can only trust its own manifest.
  const signingKey=key??generateKeyPairSync('ed25519').privateKey;
  const payload=JSON.stringify({protocol:1,plugins});
  const signature=sign(null,Buffer.from(payload),signingKey).toString('base64');
  await writeFile(path.join(folder,'wt-extensions.json'),JSON.stringify({payload,signature}),{flag:'wx'});
  const pluginKey=createPublicKey(signingKey).export({type:'spki',format:'pem'});
  return {pluginKey,extensions:Object.keys(plugins)};
}
