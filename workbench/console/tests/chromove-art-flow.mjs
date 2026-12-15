// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {writeFile,readFile} from 'node:fs/promises';
import {directionPrompt} from '../public/chromove-art-direction.mjs';
import {setTimeout as wait} from 'node:timers/promises';

const brief='为这块方形展示板设计一张深蓝、珊瑚橙和奶白色的抽象丝网版画。将中央色带转化为日出与潮汐的剪纸构图，用色块组织波峰和半圆。画面满版，保留中部的主要形状。';
export async function checkArt({page,doc,route,api,projected,fixture,until,mode,base}){
  const chain=mode==='chain',replay=mode==='replay',live=!chain&&!replay&&mode!=='fixture';
  const order='设计贴花再拍一张海报，使用深海配色。';
  if(replay)assert.ok(fixture);
  if(live)assert.equal(process.env.CHROMOVE_GHI_REVIEW,'two-isolated-codex-edits');
  const prefix='test-data/ghi-'+mode,shot=name=>page.screenshot({path:prefix+'-'+name+'.png'});
  const studio=page.locator('#chromove-design'),ui=id=>studio.locator('#'+id);
  const assist=page.locator('#chromove-assistant'),byName=(root,name)=>root.getByRole('button',{name,exact:true});
  const open=()=>page.locator('#assistant-open').click();
  const panel=page.locator('dialog[open]:has(.review-form)'),click=name=>byName(panel,name).click();
  page.setDefaultTimeout(25000);
  let expected,allow,count=0;
  const sends=[];
  if(live){
    await page.route('**/api/automation/**',async r=>{
      const req=r.request(),path=new URL(req.url()).pathname;
      const q=req.postDataJSON()||{};
      if(q.action==='preview'&&path.endsWith('/creative')){
        if(count||!expected||q.provider!=='codex'||q.project!==doc.id||q.kind!=='edit'||q.prompt!==expected.prompt||
          q.studioSource!==expected.source||q.data!==expected.data||q.asset||q.design)return r.abort();
        allow=true;
      }
      if(q.action==='send'){
        if(!path.endsWith('/creative')||count||!allow||!q.acceptUsage||q.ticket!==expected.ticket)return r.abort();
        allow=false;count++;
        await writeFile(prefix+'.sent',new Date().toISOString(),{flag:'wx'});
        console.log('AUTHORIZED ONCE',mode);
      }
      await r.continue();
    });
    await page.locator('#assistant-mode').selectOption('collaborative');
    await open();await assist.locator('#connection').click();
    await byName(assist,'检查登录').click();
    await until(async()=>(await assist.locator('#agent-list').innerText()).includes('ChatGPT 已登录'),'ChatGPT login');
    await byName(assist,'连接 Codex').click();await byName(assist,'断开 Codex').waitFor();
    await open();
  }
  async function approved(source,prompt){
    await panel.waitFor();
    const data=await panel.locator('canvas').evaluate(c=>c.toDataURL().split(',')[1]);
    assert.equal(await panel.getByLabel('发送指令').inputValue(),prompt);
    await until(async()=>await panel.getByLabel('图像服务').inputValue()===(live?'codex':'local'),'image model');
    expected={source,prompt,data};
    await writeFile(prefix+'-'+source+'-reference.png',Buffer.from(data,'base64'));
    const n=fixture?.requests.length;
    const address=live?'/api/automation/creative':'/api/automation/images';
    const match=action=>r=>r.url().endsWith(address)&&r.request().postDataJSON()?.action===action;
    const preview=page.waitForResponse(match('preview'));
    await click('核对发送内容');
    const quote=await (await preview).json();expected.ticket=quote.ticket;
    assert.ok(quote.ticket,quote.code);
    assert.equal(quote.prompt,prompt);
    if(!live)assert.equal(fixture.requests.length,n);
    await panel.getByRole('checkbox').check();
    const pending=page.waitForResponse(match('send'),{timeout:540000});
    await click('确认发送');
    const res=await pending;
    const result=await res.json();
    assert.ok(res.ok()&&result.data,result.code||'no image');
    await writeFile(prefix+'-'+source+'-result.png',Buffer.from(result.data,'base64'));
    sends.push({source,model:quote.model,reference:[quote.reference.width,quote.reference.height],result:[result.width,result.height]});
    await writeFile(prefix+'-receipts.json',JSON.stringify(sends,null,2));
    await panel.waitFor({state:'hidden'});
    if(!live)assert.equal(fixture.requests.length,n+1);
    console.log('PASS reviewed',source,result.width,result.height);
  }
  async function compare(){
    const modal=page.locator('.art-comparison[open]');await modal.waitFor();
    await shot('compare-'+sends.length);
    if(live||replay){await byName(modal,'返回调整').click();return;}
    await modal.locator('input[type=radio]').first().check();
    await byName(modal,'记录并采用').click();assert.match(await modal.locator('output').innerText(),/评分/);
    for(const pick of await modal.locator('select').all())await pick.selectOption('3');
    await byName(modal,'记录并采用').click();await modal.waitFor({state:'hidden'});
  }
  try{
    if(mode!=='poster'&&!replay){
      if(chain){
        await page.locator('#assistant-mode').selectOption('collaborative');
        await page.locator('#layers [data-layer-id="'+projected+'"] .layer-select').first().click();
        await open();await assist.locator('#question').fill(order);
        await assist.locator('#preview-text').click();
        await ui('art-brief').waitFor();
        assert.equal(await ui('art-brief').inputValue(),order);
      }else{
      await page.locator('#layers [data-layer-id="'+projected+'"]').first().click({button:'right'});
      await page.getByText('设计与拆层…',{exact:true}).filter({visible:true}).first().click();
      await ui('strip button').first().waitFor();
      await ui('art-panel summary').click();
      }
      await ui('art-brief').fill(brief);
      await ui('art-direction').selectOption('rhythm');
      if(fixture)fixture.png=await page.evaluate(()=>{
        const c=document.createElement('canvas');c.width=c.height=256;
        const g=c.getContext('2d');g.fillStyle='#123256';g.fillRect(0,0,256,256);
        g.fillStyle='#fd8840';g.beginPath();g.arc(120,100,65,0,Math.PI*2);g.fill();
        return c.toDataURL().split(',')[1];
      });
      await ui('art-generate').click();
      await approved('region',directionPrompt(brief,'rhythm',false));
      await until(async()=>await ui('strip button').count()===3,'two directions');
      await ui('art-proof').click();
      const proof=page.locator('.art-comparison[open]');
      await proof.locator('canvas').nth(3).waitFor({timeout:55000});
      await shot('proof');
      await byName(proof,'关闭').click();
      await ui('art-ballot').click();await compare();
      assert.equal((await api(route)).revision,doc.revision);
      if(chain){
        await ui('art-copy').click();
        await page.locator('.photo-studio[open]').waitFor();
        const copy=await api(route);
        assert.equal(copy.revision,doc.revision+1);
        assert.equal(copy.paint.layers.length,doc.paint.layers.length+1);
        for(const original of doc.paint.layers)assert.deepEqual(copy.paint.layers.find(l=>l.id===original.id),original);
        console.log('PASS assistant design to separate new decal to live camera');
      }else await ui('close').click();
      console.log('PASS non-destructive design, four camera angles, blind comparison');
    }
    if(mode!=='design'){
      const text=chain?order:'拍摄一张海报，深海蓝丝网印刷质感，边缘一轮明亮的橙色弯月，极简日式抽象海浪，背景从靛蓝过渡到青绿，主体周围保持清爽。';
      if(!chain){
      if(!await assist.isVisible())await open();
      await assist.locator('#question').fill(text);
      await assist.locator('#preview-text').click();
      }
      const camera=page.locator('.photo-studio[open]');
      await byName(camera,'斜视').click();
      for(const [label,value] of [['俯仰',58],['距离',3.8],['旋转',-12]])
        await camera.locator('input[type=range][aria-label="'+label+'"]').evaluate((field,v)=>{field.value=v;field.dispatchEvent(new Event('input',{bubbles:true}));},value);
      await camera.getByLabel('出图边长').selectOption('512');
      await camera.locator('output').filter({hasText:'已试拍'}).waitFor({timeout:60000});
      await byName(camera,'拍摄并设计海报').click();
      const board=page.locator('.board-studio[open]');
      await board.waitFor({timeout:60000});
      await board.getByLabel('标题',{exact:true}).fill('TIDE');
      await board.getByLabel('说明',{exact:true}).fill('SURFACE STUDIES   /   01');
      const photo=await api(route),view=photo.paint.modelViews.at(-1);
      assert.ok(view.settings.transparent);
      assert.equal(await board.getByLabel('主画布').inputValue(),view.documentId);
      assert.equal(await board.getByLabel('海报创作方向').inputValue(),text);
      await wait(700);
      await shot('board-local');
      if(fixture)fixture.png=await page.evaluate(()=>{
        const c=document.createElement('canvas');c.width=c.height=768;
        const g=c.getContext('2d'),gradient=g.createLinearGradient(0,0,768,768);
        gradient.addColorStop(0,'#214973');gradient.addColorStop(1,'#222f38');
        g.fillStyle=gradient;g.fillRect(0,0,768,768);
        g.fillStyle='#e99257';g.beginPath();g.arc(100,300,100,0,Math.PI*2);g.fill();
        return c.toDataURL().split(',')[1];
      });
      if(replay)fixture.png=(await readFile('test-data/ghi-poster-poster-result.png')).toString('base64');
      await byName(board,'生成独立背景…').click();
      const {posterPrompt}=await import('../public/chromove-art-direction.mjs');
      await approved('poster',posterPrompt(text));
      await board.locator('output').filter({hasText:'已合成预览'}).waitFor();
      assert.equal((await api(route)).revision,photo.revision);
      await shot('board-generated');
      await byName(board,'盲选海报').click();await compare();
      if((await board.innerText()).includes('已切回本地排版'))await byName(board,'切换本地与生成背景').click();
      await byName(board,'创建画板').click();
      await until(async()=>{
        if(!await board.isVisible())return true;
        const status=await board.locator('output').textContent();
        if(status&&!status.includes('正在生成')&&!status.includes('已采用'))throw Error(status);
      },'save board');
      const after=await api(route);
      const [id,output]=Object.entries(after.paint.imageDocuments).at(-1);
      const subject=output.layers.find(l=>l.name==='实拍主体'),back=output.layers.find(l=>l.name==='氛围背景');
      assert.equal(subject.embedded.documentId,view.documentId);assert.ok(subject.locked);
      assert.ok(back.asset&&back.asset!==view.asset);
      assert.equal(output.layers.filter(l=>l.text).length,3);
      assert.equal(after.revision,photo.revision+1);
      assert.deepEqual(after.paint.imageDocuments[view.documentId],photo.paint.imageDocuments[view.documentId]);
      const exported=async()=>page.evaluate(async q=>{
        const res=await fetch(q.url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(q.input)});
        if(!res.ok||res.status===204)throw Error('export failed '+res.status);
        const blob=await res.blob();
        return await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(blob);});
      },{url:route+'/paint/image-export',input:{revision:after.revision,documentId:id,outputSpace:'srgb'}});
      const bytes=await exported();
      await writeFile(prefix+'-board.png',Buffer.from(bytes,'base64'));
      await page.reload();
      await page.getByText('实拍主体',{exact:true}).filter({visible:true}).first().waitFor({timeout:60000});
      await shot('reopened');
      assert.ok(await exported()===bytes,'same poster after reload');
      if(replay){
        assert.ok((await readFile('test-data/ghi-poster-board.png')).equals(Buffer.from(bytes,'base64')),'live and local replay outputs match');
        const task=await api(route+'/paint/backup',{revision:after.revision,requestId:crypto.randomUUID()},202);
        const job=await until(async()=>{
          const j=await api(route+'/jobs/'+task.id);if(j.status==='failed')throw Error(j.error);
          return j.status==='completed'&&j;
        },'backup');
        const bundle=await fetch(new URL(job.archiveUrl,base));assert.ok(bundle.ok);
        const zip=Buffer.from(await bundle.arrayBuffer());
        const imported=await fetch(base+'/api/projects/paint-import',{method:'POST',headers:{Origin:base,'Content-Type':'application/zip'},body:zip});
        const other=await imported.json();assert.ok(imported.ok,other.error);
        assert.equal(other.paint.imageDocuments[id].layers.filter(l=>l.text).length,3);
        const check=await fetch(base+'/api/projects/'+other.id+'/paint/image-export',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},
          body:JSON.stringify({revision:other.revision,documentId:id,outputSpace:'srgb'})});
        assert.ok(check.ok&&Buffer.from(await check.arrayBuffer()).equals(Buffer.from(bytes,'base64')),'archive export consistent');
        await writeFile('test-data/ghi-TIDE.arcd',zip);
        console.log('PASS reimported editable .arcd has all three text layers and identical PNG');
      }
      console.log('PASS photo to approved backdrop, locked subject, editable text, one commit and matching re-export');
    }
    if(live)assert.equal(count,1);
  }catch(e){
    await shot('failure');
    console.error('STATE',await ui('status').textContent(),await page.locator('dialog[open] output').allTextContents());
    throw e;
  }
}
