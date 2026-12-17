// SPDX-License-Identifier: GPL-3.0-only
import {createTestRun} from './test-run-directory.mjs';
import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {zipSync} from 'three/addons/libs/fflate.module.js';
import {execFileSync} from 'node:child_process';
await using run=await createTestRun('chromove-skin-');
const directory=run.path,exe=path.resolve('chromove-wt.exe');
function dds(){
  const b=Buffer.alloc(128+256*256*4);b.write('DDS ');
  for(const [i,value] of [[4,124],[12,256],[16,256],[28,1],[76,32],[80,65],[88,32],[92,0xff0000],[96,0xff00],[100,255],[104,0xff000000]])b.writeUInt32LE(value,i);
  b.fill(Buffer.from([0x23,0x51,0xd0,255]),128);return b;
}
const tga=Buffer.alloc(18+256*256*4);tga[2]=2;tga[16]=32;tga[17]=40;tga[13]=1;tga[15]=1;
tga.fill(Buffer.from([0x51,0xd0,0x23,255]),18);
const body=Buffer.from('name:t="user"\n'+['one_c','one_n','two_c','lost_c'].map(k=>
 'replace_tex{from:t="'+k+'*" to:t="'+(k==='two_c'?'图.tga':k+'.dds')+'"}').join('\n'));
const files={'目录/红色.blk':body,'目录/one_c.dds':dds(),'目录/one_n.dds':dds(),'目录/图.tga':tga,'其他/空.blk':Buffer.from('bad')};
const pack=path.join(directory,'选项.zip');
const invoke=(...args)=>JSON.parse(execFileSync(exe,args,{windowsHide:true,stdio:'pipe'}));
for(const key of ['../evil.dds','Z:/root.dds','目录/ONE_C.DDS','目录/nul.dds']){
  await fs.writeFile(pack,zipSync({...files,[key]:dds()}));
  assert.throws(()=>invoke('skin-list',pack));
}
{
  const entries=Object.fromEntries(Array.from({length:129},(_,i)=>['涂装/'+i+'.blk',body]));
  await fs.writeFile(pack,zipSync(entries));
  const templates=invoke('skin-list',pack).items;
  assert.equal(templates.length,129);
  assert.deepEqual(new Set(templates.map(item=>item.name)),new Set(Object.keys(entries)));
  console.log('PASS 129 selectable BLK files in one zip');
}
await fs.writeFile(pack,zipSync(files));
const {items}=invoke('skin-list',pack);assert.equal(items.length,2);
const template=path.join(directory,'红色.blk');
for(const [key,bytes] of Object.entries(files))if(key.startsWith('目录/'))await fs.writeFile(path.join(directory,path.basename(key)),bytes);
const [selected]=invoke('skin-list',template).items;
const {parseBLK}=await import('../public/chromove-wt-plan.mjs');
const config=path.join(directory,'plan.json');
await fs.writeFile(config,JSON.stringify({...selected,maps:parseBLK(selected.text)}));
const report=invoke('skin-build',template,config,path.join(directory,'planes'));
assert.deepEqual(report.slots.map(s=>s.slot),['one_c','two_c']);
assert.equal(report.slots[0].normal,'one_n');assert.equal(report.slots[1].normal,null);
assert.match(report.issues.join(' '),/lost_c/);
await fs.appendFile(template,' ');
assert.throws(()=>invoke('skin-build',template,config,path.join(directory,'stale')));
console.log('PASS BLK folder, TGA + DDS, missing reference, changed template and unsafe ZIP names');
{
  const names=Array.from({length:73},(_,i)=>'material_'+String(i).padStart(4,'0')+'_c');
  const {buildSkinPlan}=await import('../public/chromove-wt-plan.mjs');
  const plan=buildSkinPlan(names.map(name=>({name,slot:name})),{bundle:'all_maps'});
  const archive=path.join(directory,'all_maps.zip'),parts={};
  for(const name of names)parts[name+'.dds']=dds();
  parts['all_maps.blk']=Buffer.from(plan.blk);
  await fs.writeFile(archive,zipSync(parts));
  const [entry]=invoke('skin-list',archive).items;
  await fs.writeFile(config,JSON.stringify({...entry,maps:parseBLK(entry.text)}));
  const out=path.join(directory,'all_planes'),full=invoke('skin-build',archive,config,out);
  assert.deepEqual(full.slots.map(s=>s.slot),names);assert.deepEqual(full.issues,[]);
  const bytes=await fs.readFile(path.join(out,'surface.glb'));
  const glb=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  assert.deepEqual(glb.extras.chromoveWtBindings,names.map(name=>[name,null]));
  const client=path.join(directory,'fixture-client');
  await fs.mkdir(path.join(client,'content/base/res'),{recursive:true});
  assert.equal(invoke('install',client,'all_maps',archive).count,names.length);
  console.log('PASS 73 DDS files, BLK, full GLB bindings, isolated install');
}
if(process.env.CHROMOVE_SKIN_PROOFS){
  const directory=process.env.CHROMOVE_SKIN_PROOFS;
  const {default:sharp}=await import('sharp');
  for(const item of JSON.parse(await fs.readFile(path.join(directory,'results.json'),'utf8'))){
    const zip=path.join(directory,item.kind+'.zip');
    const [entry]=invoke('skin-list',zip).items;
    await fs.writeFile(config,JSON.stringify({...entry,maps:parseBLK(entry.text)}));
    const dir=path.join(run.path,item.kind);
    const result=invoke('skin-build',zip,config,dir);
    assert.deepEqual(result.issues,[]);
    const {colorSource,normalSource}=result.slots[0];
    assert.equal(colorSource.sha256,item.dds);
    for(const source of [colorSource,normalSource]){
      assert.deepEqual([source.width,source.height,source.mips],[4096,4096,13]);
      assert.deepEqual(source.preview,[2048,2048]);
    }
    const gltf=JSON.parse(await fs.readFile(path.join(dir,'surface.gltf'),'utf8'));
    const material=gltf.materials[0].pbrMetallicRoughness;
    const png=gltf.images[gltf.textures[material.baseColorTexture.index].source].uri;
    const pixels=await sharp(path.join(dir,png)).raw().toBuffer();
    const [x,y,s]={racer:[.52,.51,.217],helmet:[.349,.5,.192],glider:[.704,.489,.197],radio:[.535,.492,.286]}[item.kind];
    for(const [step,rgb] of [[-6,'ff5638'],[-3,'f8f5ec'],[0,'0d1829'],[4,'f8f5ec']]){
      const at=4*(Math.floor(y*2048)*2048+Math.floor((x+s*step/20)*2048));
      assert.equal(pixels.subarray(at,at+3).toString('hex'),rgb);
    }
    console.log('PASS 4K ZIP digest, mip count, material and decoded 2K RGB',item.kind);
  }
}
const env={...process.env,ARACHNE_USER_DATA_DIR:directory,CHROMOVE_NODE:process.execPath};
delete env.ELECTRON_RUN_AS_NODE;
const desktop=await _electron.launch({executablePath:env.CHROMOVE_ELECTRON,env,timeout:60000,
  args:[path.resolve('release-support/windows/main.mjs'),'--user-data-dir='+path.join(directory,'web-profile'),
    '--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  const page=await desktop.firstWindow({timeout:60000});page.setDefaultTimeout(30000);
  await page.locator('#welcome-model').waitFor();
  await desktop.evaluate(({dialog,BrowserWindow},file)=>{
    BrowserWindow.getAllWindows()[0].focus();
    dialog.showOpenDialog=async()=>({filePaths:[file]});
  },pack);
  await page.keyboard.press('Escape');
  await page.locator('#new').evaluate(b=>b.click());
  await page.locator('#wt-local-source summary').click();
  const box=page.locator('[data-wt-skin]');
  await desktop.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].focus());
  await page.waitForFunction(()=>document.hasFocus());
  await box.locator('button').first().click();
  try{
    const select=box.locator('select');
    await select.waitFor();
    const index=items.findIndex(r=>r.name.includes('红色'));
    await select.selectOption({index:1-index});
    assert.ok((await box.locator('small').innerText()).length);
    await select.selectOption({index});
    await box.locator('button').last().waitFor();
    const info=await box.locator('small').innerText();
    assert.match(info,/lost_c/);assert.match(info,/256×256/);
    const exported=path.join(directory,'report.json');
    await desktop.evaluate(({dialog},file)=>{dialog.showSaveDialogSync=()=>file;},exported);
    await box.getByText('保存贴图核对清单…').click();
    for(let i=0;i<100&&!await fs.stat(exported).catch(()=>null);i++)await page.waitForTimeout(100);
    const record=JSON.parse(await fs.readFile(exported,'utf8'));
    assert.deepEqual(record.slots,report.slots.map(s=>({...s,colorSource:{...s.colorSource,file:'目录/'+s.colorSource.file},
      normalSource:s.normalSource?{...s.normalSource,file:'目录/'+s.normalSource.file}:null})));
    assert.equal(record.gameVerified,false);
    const imported=page.waitForResponse(r=>r.url().includes('/api/projects/model-import?'));
    await box.locator('button').last().click();
    const response=await imported,doc=await response.json();
    assert.ok(response.ok(),doc.error);
    assert.deepEqual(doc.paint.wtBinding.slots,[['one_c','one_n'],['two_c',null]]);
    assert.ok(doc.paint.layers.some(l=>l.maps?.color&&!l.visible));
    await page.locator('#new-paint-dialog').waitFor({state:'hidden'});
    await page.locator('.editor-viewport[data-state=ready]').first().waitFor();
    const source=doc.paint.layers.find(l=>l.maps?.color&&!l.visible);
    const row=page.locator('#layers .layer-row[data-layer-id="'+source.id+'"] .layer-select');
    await row.click();
    const change=page.locator('.editor-area[data-editor=properties]:visible [data-replace-map="color"]').first();
    await change.evaluate(b=>{for(let p=b.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;});
    const [picker]=await Promise.all([page.waitForEvent('filechooser'),change.click()]);
    const applied=page.waitForResponse(r=>r.url().includes('replaceChannel=color'));
    await picker.setFiles({name:'玩家.tga',mimeType:'image/x-tga',buffer:tga});
    const result=await applied,body=await result.json();
    assert.equal(result.status(),201,body.error);
    const changed=body.document.paint.layers.find(l=>l.id===source.id);
    assert.notEqual(changed.maps.color,source.maps.color);
    assert.deepEqual(changed,{...source,maps:{...source.maps,color:changed.maps.color}});
    assert.deepEqual(body.document.paint.wtBinding,doc.paint.wtBinding);
    console.log('PASS offline desktop ZIP scheme selection, TGA replacement, two editable slots, hidden source, original UV');
  }catch(e){console.error(await box.textContent());throw e;}
}finally{
  await desktop.evaluate(({app})=>app.exit(0)).catch(()=>{});
  await desktop.close().catch(()=>{});
}
