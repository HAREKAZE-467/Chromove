// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {wtCandidates} from '../release-support/windows/native-service.mjs';
test('verified unit mapping wins over similar files',()=>{
  const rows=[{model:'sea_demo',pack:'x'},{model:'other',pack:'demo',units:['sea_demo']}];
  const found=wtCandidates(rows,'sea_demo');
  assert.deepEqual(found.map(x=>x.model),['other']);
  assert.equal(wtCandidates(rows,'missing').length,0);
});
test('ambiguous candidates remain separate, fallback rows require explicit choice',()=>{
  const rows=[{model:'sample_one',pack:'first'},{model:'sample_two',pack:'second'}];
  const found=wtCandidates(rows,'us_sample');
  assert.equal(found.length,2);
  assert.ok(found.every(x=>x.score>1));
});
test('all matching packages remain selectable for a unit with many models',()=>{
  const rows=Array.from({length:91},(_,i)=>({model:'demo_'+i,pack:'variants',units:['demo']}));
  assert.equal(wtCandidates(rows,'demo').length,rows.length);
});
