// SPDX-License-Identifier: GPL-3.0-only
import {createHash,verify} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,lstat} from 'node:fs/promises';
import path from 'node:path';

const run=promisify(execFile);
const required={
  wt:['catalog','inspect','acquire','build','skin-list','skin-build','install'],
  camo:['parts','prepare','review','export','archive']
};

export function binary(plugin){
  if(!Object.hasOwn(required,plugin))throw Error('PLUGIN_ID');
  return 'chromove-'+plugin+'.exe';
}
export async function digest(file){
  const meta=await lstat(file);
  if(!meta.isFile()||!meta.size||meta.size>256<<20)throw Error('PLUGIN_FILE');
  return createHash('sha256').update(await readFile(file)).digest('hex');
}
export async function verifyPlugin(folder,plugin,publicKey,invoke=run){
  const file=path.join(folder,binary(plugin));
  const sha256=await digest(file);
  if(publicKey!==null){
    const manifest=path.join(folder,'wt-extensions.json');
    if(!publicKey||(await lstat(manifest)).size>65536)throw Error('PLUGIN_MANIFEST');
    const {payload,signature}=JSON.parse(await readFile(manifest,'utf8'));
    if(!verify(null,Buffer.from(payload),publicKey,Buffer.from(signature,'base64')))throw Error('PLUGIN_SIGNATURE');
    const index=JSON.parse(payload);
    if(index.protocol!==1||index.plugins?.[plugin]!==sha256)throw Error('PLUGIN_DIGEST');
  }
  const {stdout}=await invoke(file,['capabilities'],{windowsHide:true,encoding:'utf8',timeout:5000,maxBuffer:16384});
  const caps=JSON.parse(stdout);
  if(caps.plugin!==plugin||caps.protocol!==1||typeof caps.version!=='string'||!/^\d+\.\d+\.\d+$/.test(caps.version)||
      !Array.isArray(caps.features)||!required[plugin].every(feature=>caps.features.includes(feature)))throw Error('PLUGIN_PROTOCOL');
  return {file,version:caps.version,verified:publicKey!==null};
}

export async function runtime(tools,plugin,resources){
  // Only an unpackaged source session may run local development binaries.
  let key=null;
  if(resources){
    const host=JSON.parse(await readFile(path.join(resources,'build-info.json'),'utf8'));
    key=host.updateKey||host.pluginKey;
    if(!key)throw Error('PLUGIN_KEY');
  }
  return verifyPlugin(path.dirname(tools),plugin,key);
}
