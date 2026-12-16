// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createTestRun} from './test-run-directory.mjs';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {generateUpdate} from '../scripts/update-release.mjs';
import {atomic,decode,checkPath,stateFile,state,slotInfo,asset} from '../update-format.mjs';
import {plan,stage,discover} from '../update-transfer.mjs';
import {updateCenter} from '../update-center.mjs';
import {boot} from '../update-boot.mjs';
import {startDesktop} from '../release-support/windows/updates.mjs';

test('signed Windows delta, interrupted ranges, controlled activation and fallback',async t=>{
  await using run=await createTestRun('chromove-updates-');
  const tmp=run.path;
  const {privateKey:key,publicKey}=generateKeyPairSync('ed25519');
  const host={platform:'windows-x64',version:'0.1.5',buildId:randomUUID(),
    updateKey:publicKey.export({type:'spki',format:'pem'})};
  const next={...host,version:'0.1.6',buildId:randomUUID()};
  const dir=path.join(tmp,'updates',host.buildId),resources=path.join(tmp,'resources');
  const root=path.join(resources,'workspace'),target=path.join(tmp,'new'),p='workbench/console/';
  await fs.mkdir(path.join(root,p,'public'),{recursive:true});
  await atomic(path.join(resources,'build-info.json'),host);
  for(const name of ['server.mjs','public/paint.html','public/app-version.mjs','arachne.exe','arachne-paint-tools.exe','arachne_paint.dll'])
    await fs.writeFile(path.join(root,p,name),'old');
  for(const name of ['update-boot','update-center','update-format','update-transfer'])
    await fs.copyFile(new URL('../'+name+'.mjs',import.meta.url),path.join(root,p,name+'.mjs'));
  const seed=path.join(root,p,'seed/projects/d79dcdd3-fd07-4482-842e-1aba21cf2332');
  await fs.mkdir(seed,{recursive:true});
  await fs.writeFile(path.join(seed,'project.json'),'{}');
  await fs.writeFile(path.join(root,'workspace-paths.json'),'{}');
  await fs.writeFile(path.join(root,p,'public/app-version.mjs'),"export const APP_VERSION='0.1.5';");
  await fs.mkdir(target);
  for(const file of await fs.readdir(root,{recursive:true})){
    const src=path.join(root,file),dst=path.join(target,file);
    if((await fs.stat(src)).isDirectory())await fs.mkdir(dst,{recursive:true});
    else {await fs.mkdir(path.dirname(dst),{recursive:true});await fs.copyFile(src,dst);}
  }
  await fs.writeFile(path.join(target,p,'public/paint.html'),'new');
  const m=await generateUpdate({workspace:target,output:tmp,host:next,key});
  const name=asset('preview',host.platform);
  const body=await fs.readFile(path.join(tmp,name+'.arcupdate'));
  const {signal}=new AbortController();
  const {groups,bytes}=await plan(root,m,signal);
  assert.deepEqual(groups.flatMap(g=>g.files.map(f=>f.name)),[p+'public/paint.html']);
  assert.ok(bytes<body.length);
  assert.throws(()=>decode(Buffer.from(m.bytes.toString().replace('0.1.6','0.1.7')),host),/签名/);
  assert.throws(()=>checkPath('../bad'));
  assert.throws(()=>decode(m.bytes,host,'stable'));
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>url.includes('api.github.com')?
    Response.json([{prerelease:true,tag_name:'v0.1.6',assets:['.arcupdate','.json'].map(ext=>({name:name+ext,state:'uploaded'}))}]):new Response(m.bytes);
  let found;
  try{found=await discover(host,{channel:'preview'},signal);}
  finally{globalThis.fetch=fetch;}
  assert.ok(found.urls[0].endsWith('/v0.1.6/'+name+'.arcupdate'));
  const offsets=[];
  const fetcher=async(_url,_signal,{Range})=>{
    const [a,b]=Range.slice(6).split('-').map(Number);offsets.push(a);
    return new Response(body.subarray(a,offsets.length===1?a+4:b+1),
      {status:206,headers:{'content-range':'bytes '+a+'-'+b+'/'+body.length}});
  };
  const center=updateCenter({host,dir,root,version:host.version,locate:async()=>found,
    transfer:args=>stage({...args,fetcher})});
  async function finish(){
    for(let i=0;i<400;i++){
      const status=await center.status();
      if(!status.busy)return status;
      await delay(10);
    }
    throw Error('timeout');
  }
  await center.auto();
  assert.equal((await finish()).offer.bytes,bytes);
  assert.equal(offsets.length,0);
  await center.action({action:'download'});
  assert.equal((await finish()).phase,'error');
  assert.equal((await state(dir)).pending,undefined);
  await center.action({action:'download'});
  assert.equal((await finish()).pending.id,next.buildId);
  assert.deepEqual(offsets,[groups[0].start,groups[0].start+4]);
  assert.equal((await state(dir)).active,'base');
  assert.equal(await fs.readFile(path.join(root,p,'public/paint.html'),'utf8'),'old');
  const opts={baseRoot:tmp,resources,signal};
  const failed=await startDesktop({...opts,launch:async({workspace})=>{
    if(workspace!==root)throw Error('simulated failure');
    return {version:host.version};
  }});
  assert.equal(failed.root,root);
  assert.ok((await state(dir)).locked);
  const pending=()=>atomic(stateFile(dir),{active:'base',pending:next.buildId});
  await pending();
  assert.equal((await boot(dir,host,'select')).version,next.version);
  assert.equal(await boot(dir,host,'select'),null);
  await pending();
  const desktop=await startDesktop({...opts,launch:async()=>({version:next.version})});
  await desktop.confirm();
  assert.equal((await state(dir)).active,next.buildId);
  await desktop.center.action({action:'rollback'});
  assert.equal(await boot(dir,host,'select'),null);
  assert.equal((await state(dir)).active,'base');
  await pending();
  await fs.writeFile(path.join(dir,'slots',next.buildId,'workspace',p,'server.mjs'),'tampered');
  await assert.rejects(slotInfo(dir,host,next.buildId,true));
  assert.equal(await boot(dir,host,'select'),null);
  assert.ok((await state(dir)).problem);
});
