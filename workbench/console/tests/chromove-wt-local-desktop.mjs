// SPDX-License-Identifier: GPL-3.0-only
import {createTestRun} from './test-run-directory.mjs';
import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
await using run=await createTestRun('chromove-local-wt-');
const game=path.join(run.path,'本地游戏'),skins=path.join(game,'UserSkins');
const sample=path.join(skins,'demo.blk'),template='name:t="user"\nreplace_tex{from:t="test_c*" to:t="test_c.dds"}';
for(const name of ['win64','UserSkins','content/base/res','content.hq/hq_tex'])await fs.mkdir(path.join(game,name),{recursive:true});
for(const name of ['win64/aces.exe','char.vromfs.bin','aces.vromfs.bin','content/base/res/one.grp','content.hq/hq_tex/test.dxp.bin'])
  await fs.writeFile(path.join(game,name),'fixture');
await fs.writeFile(sample,template);
// A stored archive with synthetic labels. No game data goes in the fixtures.
const csv=Buffer.from(['"<ID>";"<English>";"<Chinese>";"<TChinese>"',
  'sky_demo_shop;Sky Sail 28;蓝帆 28;藍帆 28',
  ...Array.from({length:19},(_,i)=>'demo_'+i+'_shop;Cloud '+i+';云朵 '+i+';')].join('\n'));
const payload=Buffer.alloc(80+csv.length);
[32,1,0,0,40,1,0,0,56,0,80,csv.length].forEach((v,i)=>payload.writeUInt32LE(v,4*i));
payload.write('lang/units.csv',56);csv.copy(payload,80);
const header=Buffer.alloc(16);header.write('VRFs');header.writeUInt32LE(payload.length,8);
await fs.writeFile(path.join(game,'lang.vromfs.bin'),Buffer.concat([header,payload]));
const env={...process.env,ARACHNE_USER_DATA_DIR:run.path,CHROMOVE_NODE:process.execPath};
delete env.ELECTRON_RUN_AS_NODE;
const desktop=await _electron.launch({executablePath:env.CHROMOVE_ELECTRON,env,timeout:60000,
  args:[path.resolve('release-support/windows/main.mjs'),'--user-data-dir='+path.join(run.path,'web-profile'),
    '--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  const page=await desktop.firstWindow({timeout:60000});
  page.setDefaultTimeout(25000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.locator('#welcome-model').waitFor();
  await desktop.evaluate(({dialog,BrowserWindow},args)=>{
    BrowserWindow.getAllWindows()[0].focus();
    dialog.showOpenDialog=async(_w,options)=>{
      if(options.properties.includes('openDirectory'))return {filePaths:[args.game]};
      if(options.defaultPath===args.skins)return {filePaths:[args.sample]};
      return {canceled:true};
    };
  },{game:path.join(game,'win64'),skins,sample});
  await page.keyboard.press('Escape');
  if(env.CHROMOVE_CHECK_BINARIES==='1'){
    await page.locator('#open-settings').evaluate(b=>b.click());
    const panel=page.locator('[data-wt-extensions]');
    await panel.locator('summary').click();
    for(const id of ['wt','camo']){
      const line=panel.locator('[data-extension='+id+']');
      await desktop.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].focus());
      await line.getByText('检查版本').click();
      await line.getByText(/开发版协议已核对/).waitFor();
      await line.getByRole('button',{name:'停用'}).click();
      await line.getByText('已停用').waitFor();
      const result=await page.evaluate(id=>window.arachneDesktop.wtPlugin(id==='wt'?'skin-list':'camo',{}),id);
      assert.equal(result.status,'disabled');
      await line.getByRole('button',{name:'启用'}).click();
      await line.getByText('已启用').waitFor();
    }
    await page.locator('#close-settings').click();
    console.log('PASS local WT and UV2 extension toggles, disabled IPC and protocol');
  }
  await page.locator('#new').evaluate(b=>b.click());
  const root=page.locator('#wt-local-source'),output=root.locator('[role=status]');
  await root.locator('summary').click();
  await page.waitForFunction(()=>{const s=document.querySelector('#wt-local-source [role=status]').textContent;return s&&!s.includes('正在检查');});
  const detected=await output.innerText();
  console.log('First check',detected.split('\n').slice(1).join(' '));
  if(env.CHROMOVE_WT_EXPECT_BUILD)assert.ok(detected.includes(env.CHROMOVE_WT_EXPECT_BUILD));
  // Opt-in only. Read an existing client. All writes go to a fresh test profile.
  const term=env.CHROMOVE_WT_FLOW;
  if(env.CHROMOVE_CAMO_PROJECT){
    await root.locator('input[type=search]').fill(env.CHROMOVE_CAMO_UNIT);
    await root.locator('[data-results] button').filter({hasText:env.CHROMOVE_CAMO_UNIT}).first().click();
    const uv=root.locator('details').filter({hasText:'UV2 复用转换'}).first();
    await uv.locator('summary').click();
    await desktop.evaluate(({dialog,BrowserWindow},dir)=>{
      const prior=dialog.showOpenDialog;
      dialog.showOpenDialog=async(w,options)=>options.title.includes('project.json')?{filePaths:[dir]}:prior(w,options);
      BrowserWindow.getAllWindows()[0].focus();
    },env.CHROMOVE_CAMO_PROJECT);
    await uv.locator('[data-op=open]').click();
    await uv.locator('[data-report] input').first().waitFor({timeout:100000});
    assert.equal(await uv.locator('[data-report] input:checked').count(),0);
    assert.match(await uv.locator('[data-report]').innerText(),/沿用原 UV/);
    await uv.locator('[data-scale]').selectOption('100');
    assert.ok(await uv.locator('[data-publish]').isHidden());
    console.log('PASS optional UV2 selection, missing UV2, scale invalidation');
  }
  if(term){
    const search=root.locator('input[type=search]');
    await search.fill(term);
    const row=root.locator('[data-results] button').filter({hasText:term}).first();
    await row.waitFor();await row.click();
    const selected=root.locator('[data-picked]');
    const build=root.locator('[data-wt-build]');
    try{
      await build.waitFor({timeout:60000});
      const select=root.locator('[data-wt-model]');
      if(await build.isDisabled())await select.selectOption({index:1});
      let chosen;
      const local=env.CHROMOVE_WT_SUPPLEMENT&&term==='a7m2';
      const custom=new Map(),sources=new Map();
      if(local){
        const {default:makeImage}=await import('sharp');
        for(const [name,rgba] of [['a7m_inside_a',[91,101,207,255]],['a7m_inside_n',[11,58,67,170]]]){
          const file=path.join(run.path,name+'.png');
          const data=await makeImage(Buffer.from(Array(64*64).fill(rgba).flat()),{raw:{width:64,height:64,channels:4}}).png().toBuffer();
          await fs.writeFile(file,data);
          custom.set(name,{file,data,rgba});
        }
        await desktop.evaluate(({BrowserWindow,dialog},paths)=>{
          BrowserWindow.getAllWindows()[0].focus();
          const pick=dialog.showOpenDialog;
          dialog.showOpenDialog=async(w,opts)=>opts.title?.includes('本地贴图')?{filePaths:paths}:pick(w,opts);
        },[...custom.values()].map(item=>item.file));
      }
      if(env.CHROMOVE_WT_ORIGINALS){
        const review=root.locator('[data-wt-textures]');
        const inspect=review.locator('[data-textures=inspect]'),save=review.locator('[data-textures=acquire]');
        await desktop.evaluate(({BrowserWindow,dialog},parent)=>{
          BrowserWindow.getAllWindows()[0].focus();
          const pick=dialog.showOpenDialog;
          dialog.showOpenDialog=async(w,opts)=>opts.title?.includes('保存原始贴图')?{filePaths:[parent]}:pick(w,opts);
        },run.path);
        await page.waitForFunction(()=>document.hasFocus());
        async function checked(){
          const summary=review.locator('[role=status]');
          await page.waitForFunction(()=>!document.querySelector('[data-textures=inspect]')?.disabled,null,{timeout:180000});
          console.log('Review',await summary.textContent(),await review.locator('[aria-live=polite]').textContent());
          assert.ok(await save.isVisible(),await summary.textContent());
        }
        await inspect.click();
        await checked();
        assert.ok(await review.locator('details').count()>0);
        if(env.CHROMOVE_WT_PICK){
          const entry=review.locator('details[data-key="'+env.CHROMOVE_WT_PICK+'"]');
          await entry.locator('summary').click();
          await entry.locator('select').selectOption({index:2});
          assert.ok(await save.isHidden());
          await desktop.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].focus());
          await inspect.click();await checked();
        }
        await desktop.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].focus());
        if(local){
          await review.locator('[data-textures=matching]').click();
          await checked();
          for(const key of custom.keys())await review.locator('details[data-key="'+key+'"] summary')
            .filter({hasText:'玩家文件'}).waitFor({timeout:180000});
          await save.waitFor({timeout:180000});
          await desktop.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].focus());
        }
        await save.click();
        const status=review.locator('[role=status]');
        await status.filter({hasText:/已保存|失败|不支持|不可用|超时/}).waitFor({timeout:180000});
        assert.match(await status.innerText(),/已保存/);
        const output=(await fs.readdir(run.path)).find(s=>s.startsWith('Chromove-textures-'));
        const target=path.join(run.path,output,'Textures');
        const report=JSON.parse(await fs.readFile(path.join(target,'textures.json'),'utf8'));
        assert.ok(report.scan.reused>0);
        if(env.CHROMOVE_WT_PICK){
          const row=report.textures.find(t=>t.key===env.CHROMOVE_WT_PICK);
          assert.equal(row.choice,row.variants[1].sha256);
          assert.equal(row.source.sha256,row.choice);
          chosen=row;
        }
        assert.equal(report.fileCount,(await fs.readdir(target)).length-1);
        const {createHash}=await import('node:crypto');
        const {default:sharp}=await import('sharp');
        assert.equal(report.coverage.expected,report.textures.length);
        assert.equal(report.coverage.allSkinsVerified,false);
        if(local){
          assert.equal(report.coverage.byStatus.local,custom.size);
          for(const [key,value] of custom){
            const item=report.textures.find(t=>t.key===key),src=item.source;
            assert.equal(item.status,'local');assert.ok(item.gameSource?.raw);
            assert.equal(src.file,path.basename(value.file));
            assert.equal(src.sha256,createHash('sha256').update(value.data).digest('hex'));
            assert.deepEqual(await fs.readFile(path.join(target,src.raw)),value.data);
            assert.deepEqual([...(await sharp(path.join(target,src.png)).raw().toBuffer()).subarray(0,4)],value.rgba);
            sources.set(key,src);
          }
          console.log('PASS player color and packed normal with original DXP evidence');
        }
        let raw=0,png=0;
        for(const item of report.textures){
          assert.ok(item.bindings.length);
          for(const variant of item.variants.filter(v=>v.raw)){
            const bytes=await fs.readFile(path.join(target,variant.raw));
            assert.equal(createHash('sha256').update(bytes).digest('hex'),variant.sha256);
            assert.equal(bytes.readUInt16LE(12),variant.width);assert.equal(bytes.readUInt16LE(14),variant.height);
            raw++;
          }
          if(item.source?.png){
            const src=item.source,bytes=await fs.readFile(path.join(target,src.png));
            assert.equal(createHash('sha256').update(bytes).digest('hex')+'.png',src.png);
            const m=await sharp(bytes).metadata();
            assert.deepEqual([m.width,m.height,m.channels],[src.width,src.height,4]);png++;
          }
        }
        assert.ok(raw>=png&&png>0);
        console.log('PASS inspect, incremental cache, raw hashes, PNG size and channels',raw,png);
      }
      if(local){
        const value=custom.get('a7m_inside_a');
        await fs.appendFile(value.file,'changed');
        await desktop.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].focus());
        await build.click();
        await selected.filter({hasText:'本地贴图已变化'}).waitFor({timeout:120000});
        await fs.writeFile(value.file,value.data);
        console.log('PASS stale local image rejected before model registration');
      }
      const imported=page.waitForResponse(r=>r.url().includes('/api/projects/model-import?'),{timeout:180000});
      await desktop.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].focus());
      await build.click();
      const response=await Promise.race([imported,selected.filter({hasText:/不支持|失败|超时|陈旧|不可用|组件|安装目录|等待本次/}).waitFor({timeout:180000}).then(()=>{throw Error('WT build failed');})]);
      const doc=await response.json();
      if(!response.ok())throw Error(doc.error);
      if(chosen){
        const glb=response.request().postDataBuffer(),n=glb.readUInt32LE(12);
        const gltf=JSON.parse(glb.subarray(20,20+n));
        const mat=gltf.materials.find(m=>m.name===chosen.key);
        const texture=gltf.textures[mat.pbrMetallicRoughness.baseColorTexture.index];
        const view=gltf.bufferViews[gltf.images[texture.source].bufferView];
        const start=n+28+view.byteOffset;
        const {default:sharp}=await import('sharp');
        const data=await sharp(glb.subarray(start,start+view.byteLength)).metadata();
        assert.deepEqual([data.width,data.height],[chosen.source.width,chosen.source.height]);
        console.log('PASS selected source in archive and model GLB',data.width,data.height);
      }
      assert.ok(doc.paint.gameTemplate);
      assert.equal(doc.paint.wtBinding.id,term);
      const glb=response.request().postDataBuffer(),header=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
      assert.deepEqual(doc.paint.wtBinding.slots,header.extras.chromoveWtBindings);
      if(local){
        const {default:decode}=await import('sharp');
        const selected=doc.paint.wtBinding.sources;
        assert.deepEqual(selected,header.extras.chromoveWtSources);
        for(const [key,src] of sources){
          const entry=selected.find(item=>item.key===key);
          assert.deepEqual(entry,{key,origin:'player',file:src.file,width:64,height:64,sha256:src.sha256});
        }
        if(chosen)assert.equal(selected.find(s=>s.key===chosen.key).sha256,chosen.choice);
        const mat=header.materials.find(m=>m.name==='a7m_inside_a');
        const pixel=async texture=>{
          const view=header.bufferViews[header.images[header.textures[texture.index].source].bufferView];
          const start=28+glb.readUInt32LE(12)+view.byteOffset;
          return [...(await decode(glb.subarray(start,start+view.byteLength)).ensureAlpha().raw().toBuffer()).subarray(0,4)];
        };
        assert.deepEqual(await pixel(mat.pbrMetallicRoughness.baseColorTexture),[91,101,207,255]);
        assert.deepEqual((await pixel(mat.normalTexture)).slice(0,2),[170,197]);
        assert.deepEqual(await pixel(mat.pbrMetallicRoughness.metallicRoughnessTexture),[255,244,67,255]);
        console.log('PASS project provenance, GLB color, normal and ORM channels');
      }
      if(term==='a7m2'){
        const byName=new Map(header.materials.map(m=>[m.name,m]));
        for(const [name] of doc.paint.wtBinding.slots)assert.ok(byName.get(name).pbrMetallicRoughness.baseColorTexture);
        const blades=['4_blade_fast_propmask','4_blade_slow_propmask'].map(name=>byName.get(name));
        assert.equal(blades[0].normalTexture.index,blades[1].normalTexture.index);
        assert.ok(doc.paint.wtBinding.slots.some(([name,normal])=>name==='4_blade_slow_propmask'&&normal==='prop_nm_spec'));
        console.log('PASS native t2 bindings and shared propeller maps',header.images.length);
      }
      assert.equal(doc.paint.wtBinding.slots[0][0],doc.source.material);
      assert.ok(doc.paint.layers.some(l=>l.maps?.color&&!l.visible));
      await root.waitFor({state:'hidden',timeout:70000});
      console.log('PASS native resolve, build, project import, original UV lock and hidden reference',doc.paint.wtBinding.slots.length);
      await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:60000});
      const source=doc.paint.layers.find(l=>l.maps?.color&&!l.visible);
      const {default:sharp}=await import('sharp');
      const blue=await sharp({create:{width:256,height:256,channels:4,background:'#386d87'}}).png().toBuffer();
      await page.locator('#layers .layer-row[data-layer-id="'+source.id+'"] .layer-select').click();
      const change=page.locator('.editor-area[data-editor=properties]:visible [data-replace-map="color"]').first();
      await change.evaluate(b=>{for(let p=b.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;});
      const [picker]=await Promise.all([page.waitForEvent('filechooser'),change.click()]);
      const saving=page.waitForResponse(r=>r.url().includes('replaceChannel=color'));
      await picker.setFiles({name:'player_blue.png',mimeType:'image/png',buffer:blue});
      const changed=await saving;
      assert.equal(changed.status(),201);
      const updated=(await changed.json()).document;
      if(local)assert.deepEqual(updated.paint.wtBinding.sources,doc.paint.wtBinding.sources);
      const revision=updated.revision;
      const fresh=await page.evaluate(async({id,revision,source,second})=>{
        const route='/api/projects/'+id+'/paint/';
        async function post(op,revision,operations){
          const result=await fetch(route+op,{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({revision,operations})});
          const applied=await result.json();if(!result.ok)throw Error(applied.error);
          return applied;
        }
        if(second){
          const withSlot=await post('commands',revision,[{op:'textureSet',name:second,edit:{op:'add',kind:'paint'}}]);
          const reference=withSlot.paint.textureSets[second].layers.find(l=>l.maps?.color);
          if(!reference?.maps.normal)throw Error('missing secondary normal');
          revision=(await post('undo',withSlot.revision)).revision;
        }
        const applied=await post('commands',revision,[{op:'update',id:source,patch:{visible:true}}]);
        return !!applied.paint.wtBinding;
      },{id:doc.id,revision,source:source.id,second:term==='a7m2'?'a7m_inside_a':null});
      assert.equal(fresh,true);
      await page.reload();
      await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:60000});
      await desktop.evaluate(({BrowserWindow,dialog},file)=>{
        BrowserWindow.getAllWindows()[0].focus();
        dialog.showSaveDialogSync=()=>file;
      },path.join(run.path,'demo.zip'));
      await page.locator('#open-delivery').evaluate(b=>b.click());
      await page.locator('[data-export=game]').click();
      const wt=k=>page.locator('[data-wt="'+k+'"]');
      assert.equal(await wt('name').inputValue(),doc.source.material);
      assert.equal(await wt('bundle').inputValue(),term);
      assert.equal(await wt('material').isChecked(),false);
      // Route the native picker to a small independent directory. Check the exact
      // destination again inside the confirmation hook before accepting.
      await desktop.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].focus());
      const hit=await page.evaluate(()=>window.arachneDesktop.wtLocal('choose'));
      assert.equal(hit.root,game);
      await desktop.evaluate(({dialog},expected)=>{
        dialog.showMessageBox=async(_w,opts)=>{
          const match=opts.detail?.split('\n')[0]===expected;
          if(!match)throw Error('Test destination mismatch');
          return {response:1};
        };
      },path.join(skins,term));
      await wt('save').click();
      try{
        await wt('install').waitFor({timeout:180000});
        await desktop.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].focus());
        await page.waitForFunction(()=>document.hasFocus());
        await wt('install').click();
        await wt('status').filter({hasText:'已安装'}).waitFor({timeout:80000});
      }catch(e){console.log('export result',await wt('status').innerText({timeout:3000}).catch(()=>'<unavailable>'));throw e;}
      assert.ok((await fs.stat(path.join(run.path,'demo.zip'))).size>0);
      const dir=path.join(skins,term);
      const blk=await fs.readFile(path.join(dir,term+'.blk'),'utf8');
      assert.ok(blk.includes('from:t="'+doc.source.material+'*"'));
      const dds=await fs.readFile(path.join(dir,blk.match(/to:t="([^"]+)"/)[1]));
      assert.equal(dds.readUInt32LE(0),0x20534444);
      assert.equal(dds.readUInt32LE(12),4096);
      const bgr=dds.readUInt32LE(92)===0xff0000;
      let matches=0;
      const expected=bgr?[0x87,0x6d,0x38]:[0x38,0x6d,0x87];
      for(let at=128;at<128+4096*4096*4;at+=4){
        if(Math.abs(dds[at]-expected[0])<=1&&Math.abs(dds[at+1]-expected[1])<=1&&Math.abs(dds[at+2]-expected[2])<=1)matches++;
      }
      assert.ok(matches>1000,'No player colour in installed DDS');
      console.log('PASS user replacement through 4K DDS',matches,'pixels');
      assert.equal(await fs.readFile(sample,'utf8'),template);
      console.log('PASS 4K design, DDS + BLK, archive readback and confirmed isolated installation');
      await page.locator('#close-delivery').click();
      const before=new Set(await fs.readdir(skins));
      const downloads=[];
      page.on('download',d=>downloads.push(d.suggestedFilename()));
      const blocked=await page.evaluate(source=>window.arachneDesktop.wtPlugin('install-plan',{source,name:'unattended'}),hit.searchId);
      assert.equal(blocked.status,'cancelled');
      assert.equal(await page.locator('#studio-wt-direct').count(),0);
      await page.locator('#studio-export').click();
      await page.locator('[data-export=game]').click();
      await wt('direct').click();
      await wt('status').filter({hasText:'已直装'}).waitFor({timeout:180000});
      const added=(await fs.readdir(skins)).filter(name=>!before.has(name));
      assert.equal(added.length,1);
      const target=path.join(skins,added[0]);
      const direct=await fs.readFile(path.join(target,added[0]+'.blk'),'utf8');
      assert.equal(direct,blk);
      const second=await fs.readFile(path.join(target,direct.match(/to:t="([^"]+)"/)[1]));
      assert.equal(second.readUInt32LE(12),4096);
      assert.equal(second.readUInt32LE(16),4096);
      assert.equal(dds.equals(second),true);
      assert.equal(await fs.readFile(path.join(dir,term+'.blk'),'utf8'),blk);
      assert.deepEqual(downloads,[]);
      console.log('PASS one-click 4K DDS and BLK in a fresh folder without ZIP download');
      assert.deepEqual(errors,[]);
    }catch(e){
      console.log('review state',await root.locator('[data-wt-textures] [role=status]').textContent({timeout:1200}).catch(()=>''));
      console.log('import error',String(e).slice(0,240));console.log('import state',await selected.textContent().catch(()=>''),errors.slice(0,2));
      throw e;
    }
  }
  if(!term){
  const search=root.locator('input[type=search]'),results=root.locator('[data-results] button');
  if(env.CHROMOVE_WT_EXPECT_BUILD){
    await results.first().waitFor();
    assert.equal(await results.count(),12);
    await root.locator('[data-next]').click();
    await root.locator('[aria-live]').filter({hasText:/第 13/}).waitFor();
    await results.first().click();
    assert.ok(await root.locator('[data-picked]').isVisible());
  }
  await root.locator('[data-action=choose]').click();
  await output.filter({hasText:'本地游戏'}).waitFor();
  assert.match(await output.innerText(),/基础包 · 1 个 GRP，0 个 DXP/);
  assert.match(await output.innerText(),/高清包 · 0 个 GRP，1 个 DXP/);
  assert.ok(await root.locator('[data-picked]').isHidden());
  await root.locator('[aria-live]').filter({hasText:/共 20 条/}).waitFor();
  for(const key of ['蓝帆','藍帆','SKY-sail２８','SKY 蓝','skysial28','sky_demo']){
    await search.fill(key);
    await root.locator('[aria-live]').filter({hasText:/共 1 条/}).waitFor();
    assert.equal(await results.count(),1);
    assert.match(await results.first().innerText(),/sky_demo/);
  }
  await search.fill('云朵');await search.fill('不存在');await search.press('Enter');
  await root.locator('[aria-live]').filter({hasText:'没有匹配项'}).waitFor();
  assert.equal(await results.count(),0);
  assert.ok(await page.locator('#new-paint-dialog').isVisible());
  await search.fill('云朵');await root.locator('[aria-live]').filter({hasText:/共 19 条/}).waitFor();
  await root.locator('[data-next]').click();
  await root.locator('[aria-live]').filter({hasText:/第 13/}).waitFor();
  assert.equal(await results.count(),7);
  await root.locator('[data-prev]').click();await results.nth(11).waitFor();
  console.log('PASS live catalog and source reset, Chinese variants, English, partial IDs, fuzzy search, pagination and Enter');
  const call=action=>page.evaluate(key=>window.arachneDesktop.wtLocal(key),action);
  assert.equal(await call('arbitrary'),null);
  const fresh=await call('check');
  assert.equal(fresh.root,game);
  const query=(id,term,skip=0)=>page.evaluate(([k,s,n])=>window.arachneDesktop.wtSearch(k,s,n),[id,term,skip]);
  assert.equal((await query(fresh.searchId-1,'')).status,'stale');
  assert.equal((await query(fresh.searchId,'x',-1)).status,'invalid-query');
  assert.equal((await query(fresh.searchId,'云朵')).total,19);
  const selected=await call('template');
  assert.equal(selected.text,template);assert.equal(selected.name,'demo.blk');
  await page.evaluate(async()=>{
    const button=document.querySelector('[data-wt=localTemplate]');
    if(button.hidden)throw Error('本机模板未启用');
    const modal=button.closest('dialog');
    document.getElementById('new-paint-dialog').close();
    if(!modal.open)modal.showModal();
    button.click();
  });
  await page.waitForFunction(text=>document.querySelector('[data-wt=template]').value===text,template);
  assert.equal(await page.locator('[data-wt=bundle]').inputValue(),'demo');
  assert.equal(await fs.readFile(sample,'utf8'),template);
  assert.equal(JSON.parse(await fs.readFile(path.join(run.path,'desktop.json'),'utf8')).wtRoot,game);
  await fs.writeFile(path.join(game,'char.vromfs.bin'),'');
  assert.equal((await query(fresh.searchId,'云朵')).status,'stale');
  assert.equal((await call('check')).status,'stale');
  assert.deepEqual(errors,[]);
  console.log('PASS local detection, picker, inventory, remembered source, BLK read and stale source');

  }
}finally{
  const child=desktop.process();
  const watchdog=setTimeout(()=>{if(child.exitCode===null)child.kill();},8000);
  await desktop.evaluate(({app})=>app.exit(0)).catch(()=>{});
  clearTimeout(watchdog);
  await desktop.close().catch(()=>{});
}
