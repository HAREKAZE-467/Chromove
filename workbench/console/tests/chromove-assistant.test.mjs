// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {fit,localOrder,report} from '../public/chromove-task-tools.mjs';
import {restoreWindowState} from '../release-support/windows/window-state.mjs';

const layer={id:'one',kind:'decal',image:'a',space:'uv'};
const projection={...layer,space:'object',projector:{}};
test('strict commands keep UV percentage and projector units separate',()=>{
  assert.deepEqual(localOrder('右移 12.5%，缩放至 85％',layer).moves[0],
    {id:'one',space:'uv',delta:[.125,0,0],scaleBy:.85});
  assert.deepEqual(localOrder('左移 0.1',projection).moves[0].delta,[-.1,0,0]);
  assert.equal(report({spec:localOrder('右移 12.5% 缩放至 85%',layer)}),'右移 12.5% · 缩放至当前的 85%');
  assert.equal(report({spec:localOrder('上移 10%',layer)}),'上移 10%');
  assert.equal(report({spec:localOrder('左移 0.1',projection)}),'模型 X -0.1');
  assert.throws(()=>localOrder('右移 1',layer));
  assert.throws(()=>localOrder('上移 20%',projection));
  assert.throws(()=>localOrder('右移 5% 删除原件',layer));
  assert.throws(()=>localOrder('缩放至 0%',layer));
  assert.throws(()=>localOrder('替换图片',layer,'a'));
  assert.equal(localOrder('替换图片',layer,'b').moves[0].image,'b');
  assert.equal(localOrder('保存素材',null,'a').asset,'a');
});
test('temporary assistant and independent window fit disconnected and scaled screens',()=>{
  assert.deepEqual(fit(987,650,382,474,1024,680),[634,198]);
  assert.deepEqual(fit(-5,5,382,150,1366,768),[8,8]);
  const primary={x:0,y:0,width:1366,height:727},other={x:-1440,y:0,width:1440,height:900};
  const saved={bounds:{x:-1234,y:34,width:462,height:604}};
  const restore=areas=>restoreWindowState(saved,areas,primary,{width:346,height:300},{width:462,height:604});
  assert.deepEqual(restore([primary,other]).bounds,saved.bounds);
  const returned=restore([primary]).bounds;
  assert.ok(returned.x>=0&&returned.y>=0&&returned.x+returned.width<=primary.width&&returned.y+returned.height<=primary.height);
});
test('inspect keeps numeric region and receipts legible',()=>{
  assert.match(report({output:{selection:[.2,.3,.5,.8]}}),/30%.*50%/);
  assert.match(report({receipt:{changes:[{field:'x',before:.5,after:.625}]}}),/0.5 → 0.625/);
});
