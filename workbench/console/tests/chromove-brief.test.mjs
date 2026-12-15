// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {projectBrief} from '../project-brief.mjs';
import {assembleBrief,inventory,readSkill,styleNote} from '../public/chromove-brief.mjs';
import {createTestRun} from './test-run-directory.mjs';

test('brief is isolated, opt-in, versioned separately from artwork and never exports excerpts',async()=>{
  await using tmp=await createTestRun('brief-');
  const doc={id:'a',revision:4};
  const read=(action='read',d=doc)=>projectBrief(tmp.path,d,{action});
  const write=q=>projectBrief(tmp.path,doc,{...read(),action:'save',revision:4,...q});
  assert.equal(read('external').brief,null);
  const v=write({goal:'图案',rules:'保留标记',progress:'修改过底色',reference:'参考旧版'});
  assert.equal(assembleBrief(v,'测试'),'测试');
  assert.equal(read('external').brief,null);
  const attached=write({attach:true,share:true});
  assert.match(assembleBrief(attached,'测试','保持平涂'),/保留标记[\s\S]*保持平涂[\s\S]*测试/);
  assert.equal(read('external').brief.progress,'修改过底色');
  assert.doesNotMatch(JSON.stringify(read('external')),/保持平涂/);
  assert.equal(read('read',{id:'b',revision:4}).goal,'');
  assert.throws(()=>write({version:0}),e=>e.status===409);
  assert.throws(()=>write({revision:1}),e=>e.status===409);
  assert.throws(()=>write({rules:'C:\\Users\\test'}),e=>e.taskCode==='sensitive_text');
  assert.throws(()=>write({reference:'x'.repeat(201)}));
  assert.throws(()=>assembleBrief(attached,'y'.repeat(2048)));
  assert.equal(read().version,2);
  write({share:false});
  assert.equal(read('external').brief,null);
});
test('skill selection parses markdown as plain text with no script invocation',()=>{
  assert.equal(readSkill('---\r\nname: example\r\n---\r\n# 公开片段'),'# 公开片段');
  assert.throws(()=>readSkill('\x00'));
  assert.throws(()=>readSkill('x'.repeat(131073)));
});
test('handoff finds multiple stacks and embedded editable text',()=>{
  const v=inventory({source:{material:'A'},paint:{layers:[{kind:'fill'},{kind:'decal'}],
    textureSets:{B:{layers:[{kind:'fill'}]}},imageDocuments:{c:{layers:[{text:{content:'123'}}]}}}});
  assert.deepEqual(v.items.map(t=>t.slot||t.documentId),['A','B','c']);
});
test('style transfer ignores hidden layers and does not copy names or asset ids',()=>{
  const view={name:'private',source:{material:'A'},paint:{layers:[
    {kind:'fill',name:'hidden',visible:false,values:{color:'#111111'}},
    {kind:'fill',values:{color:'#ff9922',metallic:.4,roughness:.25}},
    {kind:'fill',channels:{color:false},values:{color:'#333333',metallic:.6}},
    {kind:'decal',image:'private-id'}
  ]}};
  assert.equal(styleNote(view),'参考填充色 #FF9922，粗糙度 0.25–0.25，金属度 0.40–0.60');
});
