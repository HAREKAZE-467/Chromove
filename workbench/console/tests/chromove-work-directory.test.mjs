// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createTestRun} from './test-run-directory.mjs';
import {chooseDirectory,activeDirectory,cacheDirectory,bindDirectory} from '../release-support/windows/work-directory.mjs';

test('directory choice only changes next launch and separates desktop cache',async()=>{
  await using dir=await createTestRun('directory-');
  const folder=name=>{const f=path.join(dir.path,name);fs.mkdirSync(f);return fs.realpathSync(f);};
  const base=folder('initial'),other=folder('独立目录'),unrelated=folder('unrelated');
  fs.writeFileSync(path.join(unrelated,'keep'),'original');
  assert.equal(activeDirectory(base),base);
  let handler;
  const options={current:base,base,ipcMain:{handle:(key,fn)=>{handler=fn;}},trusted:e=>e===1,
    dialog:{showMessageBox:async()=>({response:0}),showOpenDialog:async()=>({filePaths:[other]})}};
  bindDirectory({},options);
  assert.equal(await handler(0),undefined);
  assert.match(await handler(1),/下次启动/);
  assert.equal(activeDirectory(base),other);
  assert.deepEqual(fs.readdirSync(other),[]);
  assert.notEqual(cacheDirectory(base,other),cacheDirectory(base,base));
  assert.throws(()=>chooseDirectory(base,unrelated),/空文件夹/);
  assert.equal(activeDirectory(base),other);
  fs.mkdirSync(path.join(other,'data','projects'),{recursive:true});
  assert.equal(activeDirectory(base),other);
  fs.renameSync(other,other+'-offline');
  assert.throws(()=>activeDirectory(base));
  options.dialog.showMessageBox=async()=>({response:1});
  assert.match(await handler(1),/当前/);
  assert.equal(activeDirectory(base),base);
  assert.equal(fs.readFileSync(path.join(unrelated,'keep'),'utf8'),'original');
});
