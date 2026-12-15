// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createTestRun} from './test-run-directory.mjs';
import {skillCatalog,describeSkill} from '../skill-catalog.mjs';

const demo={schema:1,id:'sample',version:'1.0.0',inputs:['image'],outputs:['preview'],
  stages:['preview'],permissions:['project.read'],requires:['image.preview']};
const allow={grants:['project.read'],capabilities:['image.preview']};

test('empty profile and disabled roots are inert',()=>{
  const empty={available:[],issues:[]};
  assert.deepEqual(skillCatalog(),empty);
  assert.deepEqual(skillCatalog([{enabled:false,get root(){throw Error('unexpected access')}}]),empty);
});
test('only registered, compatible descriptors may be returned',async()=>{
  await using box=await createTestRun('skill-isolation-');
  const marker='synthetic-'+crypto.randomUUID();
  const reg={root:box.path,enabled:true};
  const file=path.join(box.path,'skill.json');
  fs.writeFileSync(path.join(box.path,'index.mjs'),"throw Error('"+marker+"')");
  fs.writeFileSync(file,JSON.stringify(demo));
  const hidden=path.join(box.path,marker);
  fs.mkdirSync(hidden);
  fs.writeFileSync(path.join(hidden,'skill.json'),JSON.stringify({...demo,id:'hidden'}));
  assert.deepEqual(skillCatalog([reg],allow),{available:[demo],issues:[]});
  assert.equal(skillCatalog([reg]).issues[0].code,'permission_required');
  assert.equal(skillCatalog([reg],{grants:allow.grants}).issues[0].code,'missing_capability');
  assert.equal(skillCatalog([{...reg,version:'2.0.0'}],allow).issues[0].code,'version_mismatch');
  assert.equal(skillCatalog([reg,reg],allow).issues[0].code,'duplicate_id');
  fs.writeFileSync(file,marker);
  assert.deepEqual(skillCatalog([reg],allow),{available:[],issues:[{index:0,code:'invalid_manifest'}]});
  assert.deepEqual(skillCatalog(),{available:[],issues:[]});
});
test('reject unknown fields, version, permissions and unsafe identifiers',()=>{
  for(const bad of [{schema:2},{id:'../test'},{version:'dev'},{permissions:['admin']},{script:'run'},{outputs:[]}]){
    assert.throws(()=>describeSkill({...demo,...bad}));
  }
});
