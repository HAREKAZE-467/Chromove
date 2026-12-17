import assert from 'node:assert/strict';
import {primitiveGlb} from '../primitive-model.mjs';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('chromove-pattern-');
const data=runDirectory.path;
const socket=net.createServer().listen(0,'127.0.0.1');
await once(socket,'listening');
const port=socket.address().port,base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
const server=spawn(process.execPath,['server.mjs','--port',String(port)],{cwd:new URL('..',import.meta.url),stdio:'inherit',
  env:{...process.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',PYTHONDONTWRITEBYTECODE:'1'}});
let browser;
const headers={Origin:base,'Content-Type':'application/json'};
async function until(read,label){
  for(let i=0;i<300;i++){const result=await read();if(result)return result;await delay(100);}
  throw Error('等待超时：'+label);
}
async function api(route,body,status=200){
  const response=await fetch(base+route,body===undefined?{}:{method:'POST',headers,body:JSON.stringify(body)});
  const result=await response.json();
  assert.equal(response.status,status,JSON.stringify(result).slice(0,500));
  return result;
}
try{
  await until(()=>fetch(base+'/api/health').then(res=>res.ok,()=>false),'服务');
  const doc=await api('/api/projects',{workflowType:'pbr_paint',modelTemplate:'plane',name:'无缝测试',workingColorSpace:'srgb'},201);
  browser=await chromium.launch({args:['--enable-gpu']});
  const page=await browser.newPage({viewport:{width:1140,height:720}}),errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});
  page.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),r.url());});
  page.setDefaultTimeout(13000);
  const dialog=page.locator('.design-dialog[open]'),btn=name=>dialog.getByRole('button',{name,exact:true});
  const field=name=>dialog.getByLabel(name,{exact:true});
  const menu=async(name,id)=>{
    await page.locator('.paint-menu>summary').filter({hasText:name}).first().click();
    await page.locator('#'+id).click();await dialog.waitFor();
  };
  async function saved(action){
    const failed=dialog.locator('output');
    await action();
    await until(async()=>{
      if(!await dialog.count())return true;
      const msg=await failed.textContent({timeout:1000}).catch(()=>'');
      if(msg&&!/生成四张|已取样|正在|已选/.test(msg))throw Error(msg);
    },'提交');
  }
  try{
    await page.goto(base+'/paint.html?project='+doc.id);
    await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:35000});
    await menu('编辑','design-catalog');
    assert.equal(await field('类型').locator('option').count(),7);await btn('关闭').click();
    if(!process.argv.includes('--quick')){
      for(const n of [2048,4096]){
        await menu('编辑','design-tile');
        await field('底图').selectOption('');await field('输出尺寸').selectOption(String(n));
        const view=field('环绕画布'),r=await view.boundingBox(),x=r.x+r.width/3,y=r.y+r.height/3;
        await page.mouse.click(x,y);
        await field('工具').selectOption('clone');
        await page.keyboard.down('Alt');await page.mouse.click(x,y);await page.keyboard.up('Alt');
        await page.mouse.click(x+r.width/6,y+r.height/6);
        await field('半幅偏移').check();await field('预览').selectOption('sphere');await delay(300);
        const sphere=()=>view.evaluate(c=>c.toDataURL().slice(-8000));
        const first=await sphere();await field('灯光角度').fill('110');await delay(300);
        assert.notEqual(first===await sphere(),true);
        await field('预览').selectOption('plane');await delay(150);
        await saved(()=>btn('生成图案填充层').click());
        const current=await api('/api/projects/'+doc.id),maps=current.paint.layers.at(-1).maps;
        assert.equal(Object.keys(maps).length,4);
        for(const [key,id] of Object.entries(maps)){
          assert.equal(current.paint.assets[id].width,n);
          const pixels=await page.evaluate(async({id,pid})=>{
            const im=await createImageBitmap(await (await fetch('/api/projects/'+pid+'/paint/assets/'+id)).blob());
            const c=document.createElement('canvas');c.width=c.height=1;const g=c.getContext('2d');
            const s=im.width-1,pts=[[0,0],[0,s],[s,0],[s,s],[Math.round(s/2),Math.round(s/2)],[s>>2,s>>2]];
            const result=pts.map(([x,y])=>{g.drawImage(im,x,y,1,1,0,0,1,1);return Array.from(g.getImageData(0,0,1,1).data);});
            im.close();return result;
          },{id,pid:doc.id});
          for(const p of pixels.slice(1,5))assert.deepEqual(p,pixels[0],key+' seam or clone mismatch');
          if(key!=='normal')assert.notDeepEqual(pixels[0],pixels[5],key+' blank');
        }
        const p='/api/projects/'+doc.id+'/paint';
        const grouped=await api(p+'/commands',{revision:current.revision,operations:[
          {op:'group',ids:[current.paint.layers.at(-1).id],patch:{name:'平铺 '+n}}
        ]});
        const owner=grouped.paint.layers.find(l=>l.name==='平铺 '+n);
        const savedPreset=await api('/api/personal-library/save',{projectId:doc.id,projectRevision:grouped.revision,
          kind:'smartMaterials',resourceId:owner.id,revision:(await api('/api/personal-library')).revision});
        const other=await api('/api/projects',{workflowType:'pbr_paint',modelTemplate:'cube',workingColorSpace:'srgb',name:'复用图案 '+n},201);
        const reused=await api('/api/projects/'+other.id+'/paint/library-import',{revision:other.revision,
          libraryRevision:(await api('/api/personal-library')).revision,id:savedPreset.item.id});
        assert.deepEqual(reused.document.paint.layers.at(-1).maps,maps);
        const old=await api(p+'/undo',{revision:grouped.revision});assert.deepEqual(old.paint.layers,current.paint.layers);
        await page.reload();await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:35000});
        console.log('PASS',n,'wrap, clone, sphere, lighting, 4 channels and cross-project re-use');
      }
    }
    const root='/api/projects/'+doc.id;
    const before=await api(root);
    const imported=await api(root+'/paint/assets',{revision:before.revision,name:'徽章.png',
      data:'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVR4nO3OMQ0AIBAEsFeCKQwxnQjMQnDAQMLSoXsryXqpzX5rHCUgICAgICAgICAgICAgIPA7sAHTJVpIv2mwBwAAAABJRU5ErkJggg=='},201);
    const badges=await api(root+'/paint/commands',{revision:imported.document.revision,operations:Array.from({length:5},(_,i)=>({
      op:'add',kind:'decal',patch:{name:'徽章 '+i,image:imported.asset.id,space:'uv',x:.1+i*.2,y:.5,scale:.15,rotation:i*7}
    }))});
    await page.reload();const model=page.locator('.editor-viewport[data-state=ready]').first();await model.waitFor({timeout:35000});
    await menu('编辑','design-catalog');await field('类型').selectOption('decal');
    await btn('关联源稿').first().click();
    await dialog.getByText(/原稿校验通过/).waitFor({timeout:10000});
    await dialog.getByText('查看素材引用与版本').click();
    await dialog.getByText('内容摘要 '+imported.asset.id).waitFor();
    await dialog.getByText('查看素材引用与版本').click();
    console.log('PASS embedded original integrity and reference details');
    await api('/api/personal-library/saveImages',{revision:(await api('/api/personal-library')).revision,
      projectId:doc.id,projectRevision:badges.revision,patches:{[imported.asset.id]:{name:'badge'}}});
    await dialog.getByText('本机来源',{exact:true}).click();
    await btn('关联个人库原图').click();
    await dialog.getByText(/个人库 · badge · 与工程一致/).waitFor();
    await btn('解除来源').click();
    await dialog.getByText(/工程已嵌入图片/).waitFor();
    const states=await page.evaluate(async({asset,project})=>{
      const {readSource,sourceLink}=await import('/chromove-source-links.mjs');
      const folder=await navigator.storage.getDirectory();
      const handle=await folder.getFileHandle('original.png',{create:true});
      const save=async bytes=>{const w=await handle.createWritable();await w.write(bytes);await w.close();};
      await save(await (await fetch('/api/projects/'+project+'/paint/assets/'+asset)).blob());
      await sourceLink(project,asset,{kind:'file',handle,name:handle.name});
      const inspect=async()=> (await readSource(await sourceLink(project,asset),asset)).status;
      const same=await inspect();
      await save(new Uint8Array([1,2,3]));
      const changed=await inspect();
      await folder.removeEntry(handle.name);
      const missing=await inspect();
      await sourceLink(project,asset,null);
      return [same,changed,missing];
    },{asset:imported.asset.id,project:doc.id});
    assert.deepEqual(states,['same','changed','missing']);
    assert.equal((await api(root)).revision,badges.revision);
    await dialog.getByText('本机来源',{exact:true}).click();
    console.log('PASS isolated library match, external handle changed/missing and detach');
    const targets=dialog.locator('.instance-row input[type=checkbox]');
    await targets.nth(2).check();await targets.nth(4).check();
    assert.equal(await dialog.locator('.instance-row input:checked').count(),3);
    await btn('编辑选中源稿').click();
    const back=page.getByRole('button',{name:'原位回贴',exact:true}).first();await back.waitFor();
    const opened=await api(root),linked=(await api(root+'/paint/artwork-links')).links[0];
    assert.equal(linked.members.length,3);
    const image=opened.paint.imageDocuments[linked.documentId];
    await api(root+'/paint/commands',{revision:opened.revision,operations:[{op:'image',action:'stroke',
      documentId:linked.documentId,layerId:image.layers.at(-1).id,target:'pixels',stroke:{rect:[0,0,1,1],uv:true,color:'#55bb22',opacity:1,erase:false}}]});
    await page.reload();await back.waitFor();await back.click();await model.waitFor();
    const applied=await api(root);
    const output=applied.paint.layers.at(-1).image;assert.notEqual(output,imported.asset.id);
    assert.deepEqual(applied.paint.layers,badges.paint.layers.map(l=>linked.members.includes(l.id)?{...l,image:output}:l));
    console.log('PASS real scope selection, edited source reload and three targets');
    await page.locator('#layers [data-layer-id="'+applied.paint.layers.at(-1).id+'"] .layer-select').click();
    await menu('编辑','design-finish');await btn('应用').click();await back.waitFor();
    await back.click();await model.waitFor();
    const styled=await api(root);assert.equal(styled.paint.layers.at(-1).values.metallic,1);
    assert.notEqual(styled.paint.layers.at(-1).image,output);
    console.log('PASS gold finish and editable appearance return');
    // Choose an independent copy, then ensure 'all linked' does not select it.
    const undecorated=styled.paint.layers.filter(l=>l.image===imported.asset.id);
    assert.equal(undecorated.length,2);
    async function manage(row){
      await page.locator('#layers [data-layer-id="'+row.id+'"] .layer-select').click({button:'right'});
      await page.getByRole('menuitem',{name:'关联源稿…',exact:true}).click();
      await dialog.waitFor();
    }
    await manage(undecorated[0]);await btn('独立副本').click();await back.waitFor();
    await page.locator('[data-artwork=back]').first().click();await model.waitFor();
    await page.reload();await model.waitFor();
    await manage(undecorated[1]);await btn('全部关联').click();
    assert.equal(await dialog.locator('.instance-row input:checked').count(),1);
    assert.ok(await dialog.locator('input[value="'+undecorated[0].id+'"]').isDisabled());
    const currentBefore=await api(root);
    await dialog.locator('input[type=file]').setInputFiles({name:'alt.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKklEQVR4nO3NsQ0AAAjDsP5/Gz/BE3SzlDnOTqp17wAAAAAAAAAAAOCxA1SvLGow048dAAAAAElFTkSuQmCC','base64')});
    await dialog.waitFor({state:'hidden'});
    const reconnected=await api(root);
    assert.equal(reconnected.revision,currentBefore.revision+1);
    for(const item of undecorated){
      const updated=reconnected.paint.layers.find(l=>l.id===item.id);
      assert.equal(updated.image===item.image,item===undecorated[0]);
    }
    console.log('PASS independent copy survives reload and relink ignores detached target');
    const {pathPatch}=await import('../public/chromove-vector.mjs');
    const geometry={closed:false,anchors:[{point:[.12,.12],outgoing:[.23,.4]},{point:[.86,.8],incoming:[-.2,-.4]}]};
    const patch=pathPatch(geometry,{stroke:'#ffeecc',strokeWidth:4});
    await api(root+'/paint/commands',{revision:reconnected.revision,operations:[
      {op:'image',action:'create',documentId:'path',patch:{width:4096,height:4096,name:'曲线'}},
      {op:'image',action:'addLayer',documentId:'path',layerId:'trace',kind:'shape',patch:{...patch,name:'线'}}]});
    await page.reload();await model.waitFor();
    await menu('编辑','design-repeat');await field('数量').fill('6');
    await saved(()=>btn('生成贴花').click());
    const repeat=(await api(root)).paint.layers.slice(-6);
    assert.ok(repeat.every(l=>l.kind==='decal'&&l.space==='uv'));
    assert.ok(Math.abs(repeat[0].x-.12)<.001&&Math.abs(repeat.at(-1).x-.86)<.001);
    console.log('PASS six placements along a cubic path');
    await page.setViewportSize({width:960,height:580});
    for(const type of ['blank','file','material']){
      await menu('文件','design-new');
      await field('起稿方式').selectOption(type);await field('工程名称').fill('测试 '+type);
      if(type==='file')await field('图片').setInputFiles({name:'tile.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVR4nO3OMQ0AIBAEsFeCKQwxnQjMQnDAQMLSoXsryXqpzX5rHCUgICAgICAgICAgICAgIPA7sAHTJVpIv2mwBwAAAABJRU5ErkJggg==','base64')});
      const bounds=await btn('创建').boundingBox();assert.ok(bounds.y+bounds.height<=580);
      await saved(()=>btn('创建').click());await delay(600);
      const id=new URL(page.url()).searchParams.get('project');
      const data=await api('/api/projects/'+id);
      if(type==='material'){assert.ok(data.paint.layers[0].materialId);}
      else assert.ok(Object.keys(data.paint.imageDocuments).length);
      if(type==='material'){
        await menu('文件','design-attach');
        await field('模型文件').setInputFiles({name:'box.glb',mimeType:'model/gltf-binary',buffer:await primitiveGlb('cube')});
        await saved(()=>btn('添加模型').click());
        const added=await api('/api/projects/'+id);
        assert.deepEqual(added.paint,data.paint);assert.notEqual(added.source.uvSha256,data.source.uvSha256);
        await model.waitFor();
      }
      console.log('PASS standalone',type);
    }
    assert.deepEqual(errors,[]);
  }catch(e){
    console.log('UI',await page.evaluate(()=>document.body.innerText.slice(-500)));
    throw e;
  }

}finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}

