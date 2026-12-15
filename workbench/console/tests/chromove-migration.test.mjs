// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createTestRun} from './test-run-directory.mjs';
import {createRegistry} from '../skill-registry.mjs';
import {attachLinks,currentLinks,updateLinks} from '../artwork-links.mjs';
import {artworkLink,createArtworkTools} from '../public/chromove-artwork.mjs';
import {stopProjectStorage} from '../project-transaction.mjs';
import {makeMigration,openMigration} from '../project-migration.mjs';

test.after(()=>stopProjectStorage());
const image='f'.repeat(64);
const doc={id:'example',revision:4,paint:{layers:[{id:'target',image,kind:'decal'}],
  assets:{[image]:{name:'image.png'}},imageDocuments:{drawing:{name:'drawing'}}}};
const record={source:image,documentId:'drawing',target:{id:'target',image}};

test('recover valid older browser links once and retain only IDs across project folders',async t=>{
  await using d=await createTestRun('link-');
  const api=(_,q)=>q?updateLinks(d.path,doc,q):currentLinks(d.path,doc);
  const tools=createArtworkTools({api});
  const prior=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  t.after(()=>{if(prior)Object.defineProperty(globalThis,'localStorage',prior);else delete globalThis.localStorage;});
  let reads=0;
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(key){
    reads++;assert.equal(key,'chromove-artwork:example:drawing');
    return JSON.stringify({...record,project:'example',note:'omit',path:d.path});
  }}});
  await tools.restore(doc);await tools.restore(doc);
  assert.equal(reads,1);
  assert.equal(artworkLink('example','drawing').target.id,'target');
  assert.deepEqual(currentLinks(d.path,doc).links,[record]);
  const newDoc=structuredClone(doc);newDoc.paint.layers[0].image='0'.repeat(64);
  assert.deepEqual(currentLinks(d.path,newDoc).links,[]);
  assert.deepEqual(currentLinks(d.path,doc).links,[record]);
  assert.throws(()=>updateLinks(d.path,doc,{revision:3,link:record}),/工程已变化/);
  assert.throws(()=>updateLinks(d.path,newDoc,{revision:4,link:record}),/停止关联/);
  assert.deepEqual(attachLinks(d.path,doc,[record,record,{documentId:'missing'}]),{restored:1,skipped:2});
});

test('migration accepts only the original two entries, rejecting extra paths or modified data',async()=>{
  await using dir=await createTestRun('zip-');
  const file=name=>path.join(dir.path,name);
  await fs.mkdir(file('backup'));
  await fs.writeFile(file('backup/project.zip'),Buffer.alloc(400,3));
  const zip=file(await makeMigration(dir.path,[record]));
  const bytes=await fs.readFile(zip);
  assert.equal(await openMigration(file('backup/project.zip'),dir.path),null);
  assert.ok(bytes.indexOf('project.arcd')>0);
  const changed=Buffer.from(bytes);changed.write('../outside.x',bytes.indexOf('project.arcd'));
  for(const bad of [bytes.subarray(0,90),Buffer.concat([bytes,Buffer.alloc(20)]),changed]){
    await fs.writeFile(file('bad.zip'),bad);
    await assert.rejects(openMigration(file('bad.zip'),dir.path),/迁移包损坏/);
  }
  assert.deepEqual((await openMigration(zip,dir.path)).links,[record]);
});

test('separate fixture library restores by explicit registration and version switch, without credentials',async()=>{
  await using d=await createTestRun('registry-');
  const original=path.join(d.path,'original'),copy=path.join(d.path,'separate'),next=path.join(d.path,'v2');
  const metadata={schema:1,id:'test.separate',stages:['preview'],inputs:['image'],outputs:['image'],
    permissions:['project.read'],requires:[]};
  async function fixture(dir,version){
    await fs.mkdir(dir);
    await fs.writeFile(path.join(dir,'skill.json'),JSON.stringify({...metadata,version}));
  }
  await fixture(original,'1.0.0');await fixture(next,'2.0.0');
  await fs.cp(original,copy,{recursive:true});
  const registry=createRegistry(path.join(d.path,'new-profile'));
  const add=root=>registry.add({root,source:'synthetic',license:'fixture'});
  const oldKey=add(copy),newKey=add(next);
  assert.deepEqual(registry.catalog().available,[]);
  for(const [key,version] of [[oldKey,'1.0.0'],[newKey,'2.0.0'],[oldKey,'1.0.0']]){
    registry.change(key,'enable');
    assert.deepEqual(registry.catalog().available.map(s=>s.version),[version]);
  }
  await fs.rename(copy,copy+'-offline');
  assert.equal(registry.catalog().available.length,0);
  assert.equal(registry.catalog().issues.length,1);
  assert.equal(JSON.parse(await fs.readFile(path.join(original,'skill.json'))).version,'1.0.0');
});
