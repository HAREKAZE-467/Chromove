// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createTestRun} from './test-run-directory.mjs';
import {boundFiles,matchFiles,pickTextureFiles,cacheFile,signature,textureSources} from '../release-support/windows/native-textures.mjs';

const report={token:'test',textures:[{key:'film',source:{sha256:'first'}}]};
const hit={model:'demo',token:'test',pack:'demo',group:'units'};
test('cache is per installation and the review binds source bytes, not output filenames',()=>{
  assert.notEqual(cacheFile('editor','one'),cacheFile('editor','two'));
  assert.equal(signature(report),signature({...report,textures:[{key:'film',source:{sha256:'first',raw:'file.ddsx',png:'image.png'}}]}));
  assert.notEqual(signature(report),signature({...report,textures:[{key:'film',source:{sha256:'changed'}}]}));
});
test('stale review, interrupted export and game subfolders never receive a published folder',async()=>{
  await using run=await createTestRun('wt-inventory-');
  const root=path.join(run.path,'game');
  const sub=path.join(root,'UserSkins');
  await fs.mkdir(sub,{recursive:true});
  const ctx={root,abort:new AbortController()};
  const call=(action,runJob,folder=run.path,digest=signature(report))=>textureSources({action,ctx,hit,
    userRoot:run.path,request:{digest},fresh:async()=>true,run:runJob,
    dialog:{showOpenDialog:async()=>({filePaths:[folder]})}});
  const seen=await call('inspect',async()=>report);
  assert.equal(seen.status,'ok');
  for(const folder of [root,sub])assert.equal((await call('acquire',assert.fail,folder)).status,'game-path');
  assert.equal((await call('acquire',assert.fail,run.path,'old')).status,'stale');
  const draft=async(job,cmd,...args)=>{
    assert.equal(cmd,'acquire');
    await fs.mkdir(args.at(-1));await fs.writeFile(path.join(args.at(-1),'test.ddsx'),'pending');
  };
  for(const op of ['stale','stop','error']){
    const result=call('acquire',async(...args)=>{
      await draft(...args);
      if(op==='stop'){ctx.textureJob.stop();throw Error('cancel');}
      if(op==='error')throw Error('read error');
      return {...report,token:'new'};
    });
    if(op==='error')await assert.rejects(result,/read error/);
    else assert.equal((await result).status,op==='stop'?'cancelled':'stale');
    assert.deepEqual(await fs.readdir(run.path),['game']);
    assert.equal(ctx.textureJob,null);
  }
  const saved=await call('acquire',async(...args)=>{await draft(...args);return report;});
  assert.equal(saved.status,'ok');
  assert.equal(await fs.readFile(path.join(saved.dir,'test.ddsx'),'utf8'),'pending');
  assert.deepEqual(await fs.readdir(sub),[]);
});

const row=(key,source=null,slots=['t0'])=>({key,source,bindings:slots.map(slot=>({slot}))});
test('match every name, respect the missing-only mode and expose ambiguous files',()=>{
  const rows=Array.from({length:149},(_,i)=>row('plane_'+i,i%2?{}:null));
  const items=rows.map(({key},i)=>({file:key.toUpperCase()+'.png',sha256:String(i)}));
  const all=matchFiles(rows,'matching',null,items);
  assert.deepEqual(all.matches.map(entry=>entry.key),rows.map(r=>r.key));
  assert.equal(matchFiles(rows,'missing',null,items).matches.length,75);
  const shared=row('panel_n',{},['t2','t2']);
  const file={file:'panel_n.dds',sha256:'a'};
  assert.deepEqual(matchFiles([shared],'matching',null,[file,{...file,sha256:'b'}]).matches,[]);
  const same=matchFiles([shared],'matching',null,[file,file]);
  assert.equal(same.matches.length,1);
  assert.match(same.issues.join(' '),/Alpha.*共用/);
  const more=matchFiles([row('panel_n',null,['t1'])],'matching',null,[file,{file:'other.tga'},{...file,error:'坏图'}]);
  assert.equal(more.matches.length,0);
  assert.equal(more.issues.length,3);
  assert.equal(matchFiles([shared],'one','panel_n',[{...file,file:'另一个名字.tga'}]).matches[0].key,'panel_n');
});
test('only the local picker grants a model and key specific image, with no host path in the reply',async()=>{
  await using dir=await createTestRun('wt-picker-');
  const ctx={inspection:{token:hit.token,digest:'checked',rows:[row('paint')]}};
  const file=path.join(dir.path,'my work.png');
  const dialog={showOpenDialog:async()=>({filePaths:[file]})};
  const request={digest:'checked',mode:'one',key:'paint'};
  const params={ctx,hit,dialog,request,fresh:async()=>true,temp:fn=>fn(dir.path),
    run:async(job,cmd)=>{
      assert.equal(cmd,'texture-files');
      assert.deepEqual(JSON.parse(await fs.readFile(job.root,'utf8')),[file]);
      return {items:[{sha256:'hash',width:2,height:2}]};
    }};
  const reply=await pickTextureFiles(params);
  assert.equal(reply.status,'ok');
  assert.equal(reply.added[0].info.file,'my work.png');
  assert.ok(!JSON.stringify(reply).includes(path.basename(dir.path)));
  const pair=['paint',reply.added[0].ticket];
  assert.deepEqual(boundFiles(ctx,hit.token,[pair]),{paint:[file,'hash']});
  assert.equal(boundFiles(ctx,'other',[pair]),null);
  assert.equal(boundFiles(ctx,hit.token,[['hijack',pair[1]]]),null);
  assert.equal(boundFiles(ctx,hit.token,[['paint',file]]),null);
  assert.equal(boundFiles(ctx,hit.token,[pair,pair]),null);
  assert.equal((await pickTextureFiles({...params,fresh:async()=>false})).status,'stale');
  dialog.showOpenDialog=async()=>({canceled:true});
  assert.equal((await pickTextureFiles(params)).status,'cancelled');
  ctx.inspection=null;
  assert.equal((await pickTextureFiles(params)).status,'stale');
});
