// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {createTestRun} from './test-run-directory.mjs';
import {generateUpdate} from '../scripts/update-release.mjs';
import {publishPatch} from '../scripts/windows-workspace-patch.mjs';
import {atomic,decode,slotInfo,state,stateFile} from '../update-format.mjs';
import {connectUpdate,discover,plan,stage,offlineIndex} from '../update-transfer.mjs';
import {updateCenter} from '../update-center.mjs';
import {boot} from '../update-boot.mjs';

const signal=new AbortController().signal,name='chromove-preview-windows-x64',prefix='workbench/console/';
const feed=version=>new Response('<entry><link href="https://github.com/HAREKAZE-467/Chromove/releases/tag/v'+version+'"/></entry>');
const listing=(version,patch=false)=>({prerelease:true,tag_name:'v'+version,
  assets:(patch?['.patch.json','.arcpatch']:['.json','.arcupdate']).map(ext=>({name:name+ext,state:'uploaded'}))});
async function write(root,file,data=file){
  const p=path.join(root,file);
  await fs.mkdir(path.dirname(p),{recursive:true});
  await fs.writeFile(p,data);
}
async function fixture(tmp){
  const {privateKey:key,publicKey}=generateKeyPairSync('ed25519');
  const updateKey=publicKey.export({type:'spki',format:'pem'});
  const host={updateProtocol:2,platform:'windows-x64',version:'0.1.5',buildId:randomUUID(),updateKey};
  const resources=path.join(tmp,'resources'),root=path.join(resources,'workspace'),dir=path.join(tmp,'updates');
  await atomic(path.join(resources,'build-info.json'),host);
  await write(root,'workspace-paths.json','{}');
  for(const f of ['server.mjs','public/paint.html','arachne.exe','arachne-paint-tools.exe','arachne_paint.dll',
    'seed/projects/d79dcdd3-fd07-4482-842e-1aba21cf2332/project.json'])await write(root,prefix+f);
  await write(root,prefix+'public/app-version.mjs',"export const APP_VERSION='0.1.5';");
  return {host,resources,root,dir,key,updateKey};
}
test('legacy discovery failures: stale mirror, unordered releases, restart, blocked API and offline diagnosis',async t=>{
  await using run=await createTestRun('chromove-discovery-');
  const tmp=run.path,{host,root,key,dir}=await fixture(tmp);
  const old=await generateUpdate({workspace:root,output:tmp,host,key});
  const next={...host,version:'0.1.6',buildId:randomUUID()},output=path.join(tmp,'new');
  await fs.mkdir(output);
  const m=await generateUpdate({workspace:root,output,host:next,key});
  let mode='ok';
  t.mock.method(globalThis,'fetch',async url=>{
    if(mode==='offline')throw new TypeError('fetch failed',{cause:{code:'ENOTFOUND'}});
    if(url.includes('mirror.invalid'))return new Response(old.bytes);
    if(url.includes('api.github.com')){
      if(mode==='blocked')return new Response('',{status:403});
      if(mode==='network')throw new TypeError('fetch failed',{cause:{code:'ECONNRESET'}});
      return Response.json([listing('0.1.5'),listing('0.1.6')]);
    }
    if(url.endsWith('.atom'))return feed('0.1.6');
    if(url.endsWith('/'+name+'.json'))return new Response(mode==='bad-signature'?Buffer.from(m.bytes.toString().replace('0.1.6','0.1.9')):m.bytes);
    return new Response('',{status:404});
  });
  for(mode of ['ok','blocked','network']){
    const hit=await discover(host,{channel:'preview',mirror:'https://mirror.invalid'},signal);
    assert.equal(hit.m.version,'0.1.6');
    assert.match(hit.urls[0],/v0\.1\.6/);
  }
  for(let i=0;i<2;i++){
    const center=updateCenter({host,root,dir,version:host.version});
    await center.auto();
    assert.equal((await center.status()).offer.version,'0.1.6');
  }
  mode='bad-signature';
  await assert.rejects(discover(host,{channel:'preview',mirror:'https://mirror.invalid'},signal),/签名/);
  mode='offline';
  await assert.rejects(discover(host,{channel:'preview'},signal),/域名解析失败.*ENOTFOUND/);
  const response=await connectUpdate('https://example.invalid',{signal,headers:{}},async()=>new Response('system'));
  assert.equal(await response.text(),'system');
  const paused=updateCenter({host,root,dir,version:host.version});
  await atomic(stateFile(dir),{active:'base',mode:'manual'});
  await paused.auto();
  assert.equal((await paused.status()).phase,'idle');
});
test('Windows patch compares the HD worker against a separate build before signing',async()=>{
  await using run=await createTestRun('chromove-hd-patch-');
  const tmp=run.path,{resources,root,key,updateKey}=await fixture(tmp);
  const workspace=path.join(tmp,'target'),output=path.join(tmp,'out'),previewArtifact=path.join(tmp,'built.exe');
  const member=prefix+'chromove-hd-preview.exe',bin=Buffer.alloc(128);
  bin.write('MZ');bin.writeUInt32LE(64,60);bin.writeUInt32LE(0x4550,64);bin.writeUInt16LE(0x8664,68);
  await fs.writeFile(previewArtifact,bin);
  await write(root,member,'stale');await fs.cp(root,workspace,{recursive:true});
  await write(workspace,prefix+'public/app-version.mjs',"export const APP_VERSION='0.1.6';");
  const args={workspace,resources,output,key,updateKey};
  await assert.rejects(publishPatch(args),/高清预览/);
  await assert.rejects(publishPatch({...args,previewArtifact}),/differs/);
  assert.deepEqual(await fs.readdir(output),[]);
  await write(workspace,member,bin);
  const m=await publishPatch({...args,previewArtifact});
  assert(m.files.some(f=>f.name===member&&f.packed&&f.exec));
});
test('signed cumulative patches support multiple upgrades, restored base files, deletion, offline and rollback',async t=>{
  await using run=await createTestRun('chromove-patch-');
  const tmp=run.path,{resources,root,host,key,updateKey,dir}=await fixture(tmp);
  const workspace=path.join(tmp,'target');
  await fs.cp(root,workspace,{recursive:true});
  const make=async version=>{
    await write(workspace,prefix+'public/app-version.mjs',"export const APP_VERSION='"+version+"';");
    const output=path.join(tmp,version);
    const m=await publishPatch({workspace,resources,output,key,updateKey});
    const file=path.join(output,name+'.arcpatch');
    assert.equal((await offlineIndex(file,host,'preview')).buildId,m.buildId);
    assert.equal((await fs.stat(file)).size,m.length);
    return {file,m};
  };
  await write(workspace,'new.txt','new');
  await write(workspace,prefix+'public/paint.html','changed');
  const {file,m}=await make('0.1.6');
  assert.equal(m.files.filter(f=>f.packed).length,3);
  assert.throws(()=>decode(Buffer.from(m.bytes.toString().replace('new.txt','bad.txt')),host),/签名/);
  t.mock.method(globalThis,'fetch',async url=>url.includes('api.github.com')?
    Response.json([listing('0.1.6',true)]):new Response(m.bytes));
  const hit=await discover(host,{channel:'preview'},signal);
  assert.ok(hit.urls[0].endsWith('.arcpatch'));
  const body=await fs.readFile(file),options={dir,root,signal,progress(){},...hit};
  const delta=await plan(root,m,signal);
  const fetcher=async(url,signal,{Range})=>{
    const [a,b]=Range.slice(6).split('-').map(Number);
    return new Response(body.subarray(a,b+1),{status:206,headers:{'content-range':'bytes '+a+'-'+b+'/'+body.length}});
  };
  await stage({...options,delta,fetcher});
  const first=path.join(dir,'slots',m.buildId,'workspace');
  await slotInfo(dir,host,m.buildId,true);
  await assert.rejects(slotInfo(dir,{...host,buildId:randomUUID()},m.buildId,true),/基线/);
  await atomic(stateFile(dir),{active:'base',pending:m.buildId});
  await boot(dir,host,'select');await boot(dir,host,'confirm');
  await fs.unlink(path.join(workspace,'new.txt'));
  await fs.copyFile(path.join(root,prefix+'public/paint.html'),path.join(workspace,prefix+'public/paint.html'));
  const next=await make('0.1.7');
  assert.equal(next.m.files.filter(f=>f.packed).length,1);
  await assert.rejects(plan(first,next.m,signal),/原文件/);
  await stage({dir,root:first,baseRoot:root,m:next.m,signal,progress(){},offline:next.file});
  const out=path.join(dir,'slots',next.m.buildId,'workspace');
  await slotInfo(dir,host,next.m.buildId,true);
  assert.equal(await fs.readFile(path.join(out,prefix+'public/paint.html'),'utf8'),prefix+'public/paint.html');
  await assert.rejects(fs.access(path.join(out,'new.txt')));
  await atomic(stateFile(dir),{active:m.buildId,pending:next.m.buildId});
  await boot(dir,host,'select');
  await boot(dir,host,'reject');
  assert.equal((await state(dir)).active,m.buildId);
  const bad=await fs.readFile(next.file);bad[bad.length-1]^=1;await fs.writeFile(next.file,bad);
  await assert.rejects(stage({dir:path.join(tmp,'broken'),root,m:next.m,offline:next.file,signal,progress(){}}));
});
