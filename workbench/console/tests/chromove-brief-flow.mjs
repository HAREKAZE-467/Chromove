// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
export async function checkBrief({page,cli,api,route,until}){
  const root=page.locator('#chromove-assistant'),ui=s=>root.locator(s);
  const open=async()=>{
    if(!await root.isVisible())await page.locator('#assistant-open').click();
    if(!await ui('#brief-panel').isVisible()){
      if(!await ui('nav').isVisible())await ui('#tools').click();
      await ui('[data-tab=chat]').click();
    }
    await ui('#brief-panel>summary').click();
    await until(()=>ui('#brief-save').isEnabled(),'read brief');
  };
  await open();
  assert.equal((await cli('project','brief')).brief,null);
  const old=await api('/api/projects',{workflowType:'pbr_paint',modelTemplate:'plane',name:'Private reference',workingColorSpace:'srgb'},201);
  await api('/api/projects/'+old.id+'/paint/commands',{revision:old.revision,operations:[{op:'add',kind:'fill',patch:{values:{color:'#ac3157',metallic:.3,roughness:.5}}}]});
  await ui('#brief-works').click();
  await ui('#brief-other').selectOption(old.id);
  await until(async()=>(await ui('#brief-reference').inputValue()).includes('#AC3157'),'reference colors');
  assert.doesNotMatch(await ui('#brief-reference').inputValue(),/Private/);
  await ui('#brief-rules').fill('保留白色圆形');
  await ui('#brief-goal').fill('双色纹样');
  await ui('#brief-attach').check();
  await ui('#brief-share').check();
  await ui('#brief-save').click();
  await until(async()=>(await ui('#brief-status').innerText()).includes('第 1 版'),'save brief');
  const state=await cli('project','brief');
  assert.equal(state.brief.rules,'保留白色圆形');
  const prompt=async()=>page.evaluate(async id=>(await import('/chromove-brief.mjs')).projectPrompt(id,'画一张纹样'),state.project);
  assert.match(await prompt(),/保留白色圆形/);
  await ui('summary').filter({hasText:'引用 SKILL.md'}).click();
  await ui('#brief-file').setInputFiles({name:'SKILL.md',mimeType:'text/markdown',buffer:Buffer.from('---\nname: private\n---\n分开图层\nprivate-notes')});
  await until(async()=>(await ui('#brief-skill').inputValue()).startsWith('分开图层'),'file preview');
  await ui('#brief-skill').evaluate(el=>el.setSelectionRange(0,4));
  await ui('#brief-copy').click();await ui('#brief-use').check();
  const composed=await prompt();
  assert.match(composed,/分开图层/);assert.doesNotMatch(composed,/private/);
  assert.doesNotMatch(JSON.stringify(await cli('project','brief')),/分开图层|private/);
  await page.reload();await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:35000});
  await open();
  assert.equal(await ui('#brief-goal').inputValue(),'双色纹样');
  assert.doesNotMatch(await prompt(),/分开图层/);
  await ui('summary').filter({hasText:'接手工程与编辑图层'}).click();
  const before=await api(route);
  await ui('#brief-color').fill('#715432');
  await ui('#brief-write').click();
  await until(async()=>{const msg=await ui('#brief-result').textContent();if(msg&&!msg.includes('已应用'))throw Error(msg);return msg;},'apply fill');
  const updated=await api(route);
  assert.equal(updated.revision,before.revision+1);
  assert.equal(updated.paint.layers[0].values.color,'#715432');
  assert.equal(updated.paint.layers[0].values.metallic,before.paint.layers[0].values.metallic);
  await page.screenshot({path:'test-data/acceptance-06/brief.png'});
  assert.equal(await ui('#brief-color').inputValue(),'#715432');
  await ui('#brief-share').uncheck();await ui('#brief-save').click();
  await until(async()=>(await cli('project','brief')).brief===null,'revoke');
  console.log('PASS project brief, CLI sharing and revocation, temporary skill excerpt, reload, layer change preserving PBR');
}