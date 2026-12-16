// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {textureIntent} from '../public/chromove-texture-intent.mjs';
import {destination,currentTarget} from '../public/chromove-agent-candidates.mjs';
import {registerTextureSlots,materialView} from '../public/material-focus.mjs';
import {validateContext} from '../agent-studio.mjs';

test('only affirmative whole-map briefs suggest a destination',()=>{
  for(const s of ['给这个立方体做一套复古星空主题的包装设计','给这个模型制作贴图','把六个面都铺成蓝白条纹','将花纹应用到所有贴图'])
    assert.equal(textureIntent(s),'model',s);
  assert.equal(textureIntent('把当前贴图换成复古星空'),'uv');
  for(const s of ['怎么给整个模型做贴图？','给模型做贴图但不要覆盖全部贴图','给模型做一张正面贴图','给模型的把手做贴图','给立方体做纹理但不覆盖所有贴图','只存素材','给模型做贴图，只在左侧','给选区做贴图','生成一张图片','让二维贴花右移 12.5%'])
    assert.equal(textureIntent(s),null,s);
});
test('local surface snapshot excludes names, assets and identifiers from agent context',()=>{
  let d={id:'private',revision:1,source:{material:'Paper'},paint:{assets:{},layers:[]}};
  const hooks={read:()=>d,view:()=> 'model'};
  const request='给立方体做包装设计';
  const snap=()=>destination(hooks,{id:'x',image:'secret'},'private',null,request);
  assert.throws(snap,/加载/);
  registerTextureSlots(d,{Ribbon:{base:{}},Paper:{}});
  const goal=snap();
  assert.deepEqual(validateContext(goal.context),{target:'model',reference:false});
  assert.equal(validateContext({...goal.context,slots:[]}),null);
  assert.deepEqual(goal.surface.slots,['Paper','Ribbon']);
  assert.ok(currentTarget(hooks,goal));
  d=materialView(d,'Ribbon',{base:{}});
  assert.ok(!currentTarget(hooks,goal));
  const next=destination(hooks,null,null,null,'把当前贴图铺满');
  assert.deepEqual(next.surface.slots,['Ribbon']);
  hooks.selection=()=>[0,0,.3,.2];
  assert.equal(snap().context.target,'region');
  assert.ok(!currentTarget(hooks,next));
  hooks.selection=()=>null;
  registerTextureSlots(d,{Ribbon:{base:{}}});
  assert.ok(!currentTarget(hooks,{...goal,textureSet:'Ribbon'}));
  d.revision++;
  assert.ok(!currentTarget(hooks,next));
});
