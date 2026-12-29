// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {actions,describeAction,intents} from '../public/cli-actions.mjs';
import {assistantHelp} from '../public/cli-assistant.mjs';
import {catalogDigest,lookup,requiredFields} from '../ai-catalog.mjs';

const find=(query,opts={})=>lookup({op:'find',query,...opts});
const describe=(query,opts={})=>lookup({op:'describe',query,...opts});

test('index tracks the live registry, exact IDs, examples and default values',()=>{
  assert.equal(catalogDigest,createHash('sha256').update(JSON.stringify([
    actions.map(a=>describeAction(a.id)),intents])).digest('hex'));
  for(const a of actions){
    const d=describe(a.id);
    if(a.mode==='handoff'){
      assert.equal(d.error,'human_required');
      assert.equal(d.gui,a.gui);
      continue;
    }
    assert.deepEqual(find(a.id).matches.map(x=>x.id),[a.id]);
    assert.equal(d.id,a.id);
    assert.equal(d.batch,a.batch);
    assert.equal(d.permission,a.permission);
    assert.deepEqual(d.params,a.params);
    assert.deepEqual(requiredFields(a.id,d.example),[]);
    assert(Object.keys(d.example).every(k=>Object.hasOwn(a.params,k)),a.id);
    assert(Object.keys(d.defaults).every(k=>Object.hasOwn(a.params,k)),a.id);
  }
  assert.equal(describe('observe.model').defaults.size,1024);
  assert.equal(describe('surface.unwrap').defaults.resolution,4096);
  assert.equal(describe('export.channel').defaults.size,4096);
  assert.equal(describe('canvas.create').defaults.width,4096);
  assert.deepEqual(requiredFields('layer.opacity',{opacity:0}),[]);
  assert.deepEqual(requiredFields('layer.opacity',{session:'bound'}),['opacity']);
  assert.deepEqual(requiredFields('surface.project',{image:'image'}),['projector']);
  assert.deepEqual(requiredFields('surface.unwrap',{}),['selectionId']);
});
test('trilingual single-purpose search stays compact',()=>{
  for(const [id,phrases] of Object.entries({
    'layer.opacity':['把图层透明度改到60%','set layer opacity','レイヤーの不透明度を変更'],
    'uv.second':['第二套 UV','second UV','ＵＶ２'],
    'surface.select':['选面','select faces','面を選択'],
    'surface.unwrap':['重新展开','unwrap','UV再展開'],
    'surface.project':['投影','project decal','投影デカール'],
    'edit.batch':['批量修改','batch edit','一括編集'],
    'observe.model':['编号有没有被挡','contact sheet','プレビュー'],
    'studio.transform':['自由变换','flip','自由変形'],
    'studio.viewport':['隔离','isolate','単独表示'],
    'asset.import':['导入素材','import png','画像を読み込む'],
    'export.game':['游戏包','game export','ゲーム用']
  })){
    for(const q of phrases){
      const hits=find(q).matches;
      assert.equal(hits[0]?.id,id,q);
      assert(hits.length<=4&&hits.every(h=>!h.params&&h.permission));
    }
  }
  assert.equal(assistantHelp('面を選択')[0][0],'surface.select');
  assert.equal(assistantHelp('unwrap')[0][0],'surface.unwrap');
  assert.equal(assistantHelp('一括編集')[0][0],'edit.batch');
});
test('scope filtered each time, no search-derived grant or fallback target',()=>{
  const ro={readOnly:true};
  assert.equal(describe('layer.opacity',ro).error,'read_only');
  assert.equal(find('layer.opacity',ro).error,'read_only');
  assert(find('图层',ro).matches.every(a=>a.mode==='read'));
  assert.equal(find('layer.opacity').matches[0].id,'layer.opacity');
  assert.deepEqual(find('layer',{allowed:()=>false}).matches,[]);
  assert.equal(describe('layer.get',{allowed:()=>false}).error,'permission_denied');
  assert.equal(describe('permission.library').error,'human_required');
  assert.equal(describe('arbitrary.path').error,'unknown_action');
  assert.equal(find('  ').error,'missing_query');
  assert.deepEqual(find('*').matches,[]);
  assert.equal(find('x'.repeat(161)).error,'query_too_long');
  assert(!assistantHelp('一括編集',{maxWrites:0}).some(([id])=>id==='edit.batch'));
  assert(!assistantHelp('面選択',{canvasOnly:true}).some(([id])=>id==='surface.select'));
});

test('official launch hints and release text match the shipping registry',async()=>{
  const {readFileSync}=await import('node:fs');
  const {releaseCopy,releaseFor}=await import('../public/release-notes.mjs');
  const read=file=>readFileSync(new URL(file,import.meta.url),'utf8').replaceAll('\r\n','\n');
  assert.equal(read('../notices/0.2.3.md'),releaseCopy('0.2.3').markdown);
  for(const lang of ['zh-CN','en','ja'])assert(releaseFor('0.2.3',lang).some(x=>x.text.includes('Rust CLI')));
  const guide=read('../VISUAL.md').split('## 兼容入口')[0];
  for(const command of ['connect','find','describe','run','batch','pipe','observe'])assert(guide.includes('ai '+command));
  assert(guide.includes('ai run layer.opacity'));
  assert(guide.indexOf('ai run layer.opacity')<guide.indexOf('ai connect'));
  const skill=read('../../../skills/chromove-workbench/SKILL.md');
  assert(skill.includes('ai run layer.opacity'));
  assert(!skill.includes('node visual-cli.mjs'));
});
