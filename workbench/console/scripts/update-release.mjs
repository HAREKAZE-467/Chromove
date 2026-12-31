// SPDX-License-Identifier: GPL-3.0-only
import {createPrivateKey,createPublicKey,generateKeyPairSync,sign} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
import {gzip} from 'node:zlib';
import {pipeline} from 'node:stream/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {asset,compare,decode,ensure,sha,verified,walk} from '../update-format.mjs';

const compress=promisify(gzip);
const publicPem=key=>createPublicKey(key).export({type:'spki',format:'pem'});
export async function signingKey(file){
  ensure(path.isAbsolute(file),'请指定仓库外的更新签名密钥绝对路径');
  const root=await fs.realpath(path.resolve(import.meta.dirname,'../../..'));
  const rel=path.relative(root,await fs.realpath(file));
  ensure(rel.startsWith('..'+path.sep)||path.isAbsolute(rel),'更新私钥必须放在仓库外');
  const key=createPrivateKey(await fs.readFile(file));
  ensure(key.asymmetricKeyType==='ed25519','请选择 Ed25519 更新签名密钥');
  return {key,updateKey:publicPem(key)};
}

// Offsets are relative to a single range-capable release asset. The adjacent
// signed index lets clients plan without first downloading the archive.
export async function generateUpdate({workspace,output,host,key,notes='',channel='preview',base:baseline,validateFiles}){
  const {buildId,version,platform}=host;
  const base=asset(channel,platform);
  if(baseline)ensure(baseline.updateProtocol===2&&baseline.platform===platform&&baseline.updateKey===host.updateKey&&
    compare(version,baseline.version)>0&&baseline.buildId!==buildId,'补丁基线不匹配');
  const files=[],tmp=await fs.mkdtemp(path.join(output,'.update-'));
  const body=path.join(tmp,'content'),archive=base+(baseline?'.arcpatch':'.arcupdate');
  try{
    const handle=await fs.open(body,'wx');
    try{
      for(const name of (await walk(workspace)).sort()){
        const file=path.join(workspace,name),data=await fs.readFile(file);
        const hash=sha(data),exec=(platform==='windows-x64'&&name==='workbench/console/chromove-hd-preview.exe')||!!((await fs.stat(file)).mode&0o111);
        const reuse=baseline&&await verified(baseline.root,{name,size:data.length,hash,exec});
        const packed=reuse?null:await compress(data);
        files.push([name,data.length,hash,packed?.length??0,exec]);
        if(packed)await handle.writeFile(packed);
      }
    }finally{await handle.close();}
    if(validateFiles)await validateFiles(files);
    const mode=baseline?{protocol:2,baseVersion:baseline.version,baseBuildId:baseline.buildId}:{protocol:1};
    const payload=JSON.stringify({...mode,host:1,storage:1,read:[1,2],buildId,version,platform,channel,notes,files});
    const signature=sign(null,Buffer.from(payload),key).toString('base64');
    const bytes=Buffer.from(JSON.stringify({payload,signature}));
    const manifest=decode(bytes,host,channel);
    const header=Buffer.alloc(4);header.writeUInt32BE(bytes.length);
    const dest=path.join(tmp,archive);
    await fs.writeFile(dest,Buffer.concat([header,bytes]));
    await pipeline(createReadStream(body),createWriteStream(dest,{flags:'a'}));
    ensure((await fs.stat(dest)).size===manifest.length,'更新包长度不匹配');
    await fs.copyFile(dest,path.join(output,archive),fs.constants.COPYFILE_EXCL);
    await fs.writeFile(path.join(output,base+(baseline?'.patch.json':'.json')),bytes,{flag:'wx'});
    return manifest;
  }finally{await fs.rm(tmp,{recursive:true,force:true});}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const file=process.argv[3];
  ensure(process.argv[2]==='init'&&file&&path.isAbsolute(file),'init 需要仓库外的绝对路径');
  const parent=await fs.realpath(path.dirname(file));
  const rel=path.relative(await fs.realpath(path.resolve(import.meta.dirname,'../../..')),parent);
  ensure(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel),'请在仓库外保存私钥');
  const {privateKey}=generateKeyPairSync('ed25519');
  await fs.writeFile(file,privateKey.export({type:'pkcs8',format:'pem'}),{mode:0o600,flag:'wx'});
  console.log('已创建更新签名密钥。请妥善备份，切勿随发布包上传。');
}
