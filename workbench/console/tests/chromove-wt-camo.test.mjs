// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {activeSlots,camoAction} from '../release-support/windows/native-camo.mjs';

test('UV2 is opt-in per Reused group and requires a verified material',()=>{
  const valid={eligible:8,matched:9,reused:12};
  const rows=[valid,{...valid,eligible:0},{...valid,matched:0},{...valid,reused:0}];
  assert.deepEqual(activeSlots({slots:rows}),[valid]);
  assert.deepEqual(activeSlots({slots:rows.slice(1)}),[]);
});
test('missing optional module has no file picker or model side effects',async()=>{
  const args={request:{op:'parts',id:'demo',scale:200},tools:path.resolve('tests/not-installed/paint.exe')};
  assert.equal((await camoAction(args)).status,'no-camo');
  for(const id of ['../bad','a/b','--foo'])assert.equal((await camoAction({...args,request:{...args.request,id}})).status,'invalid');
});
