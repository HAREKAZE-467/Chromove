import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('chromove-2c-');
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
import {primitiveGlb} from '../primitive-model.mjs';
import {unpack,rows,writer} from '../mesh-glb.mjs';
const mimeType='model/gltf-binary';
async function glb(url,body,status=200){
  const r=await fetch(base+url,{method:'POST',headers:{Origin:base,'Content-Type':mimeType},body});
  if(r.status!==status)throw Error(url+' '+r.status+' '+(await r.text()).slice(0,500));
  return r.json();
}
try{
  await until(()=>fetch(base+'/api/health').then(r=>r.ok,()=>false),'启动服务');
  // This migration fixture uses the original 3 x 2 UV layout and fixed texel probes.
  const cube=await primitiveGlb('cube',false);
  function variant(change){
    const f=unpack(cube),part=f.doc.meshes[0].primitives[0],out=writer(f.doc,f.bin);
    change(f,part,out);return out.finish();
  }
  const missing=variant((_,p)=>delete p.attributes.TEXCOORD_0);
  const moved=variant((f,p,out)=>{
    const uv=rows(f,p.attributes.TEXCOORD_0,'VEC2');
    for(let i=0;i<4;i++)uv[i][0]+=1/64;
    p.attributes.TEXCOORD_0=out.attribute(uv.flat(),'VEC2',5126);
  });
  const incompatible=variant(f=>f.doc.nodes[0].name='另一部件');
  const shape=variant(f=>f.doc.nodes[0].scale=[1.1,1,1]);
  const game=await glb('/api/projects/model-import?template=game',cube,201);
  assert.equal(game.paint.gameTemplate,true);
  const locked='/api/projects/'+game.id+'/paint',revision=game.revision;
  const operation={type:'uvAtlas',method:'pack',material:game.source.material,rotate:true,margin:8};
  assert.match((await api(locked+'/mesh-edit',{revision,operation},400)).error,/锁定/);
  const blocked=await glb(locked+'/review-glb?revision='+revision,moved);
  assert.equal(blocked.canApply,false);
  await glb(locked+'/review-glb?revision='+revision+'&apply='+blocked.token,moved,400);
  assert.equal((await api('/api/projects/'+game.id)).revision,revision);
  const job=await api(locked+'/backup',{revision,requestId:crypto.randomUUID()},202);
  const archive=await until(async()=>{
    const status=await api('/api/projects/'+game.id+'/jobs/'+job.id);
    if(status.status==='failed')throw Error(status.error);
    return status.status==='completed'&&status.archiveUrl;
  },'模板迁移');
  const copy=await fetch(base+'/api/projects/paint-import',{method:'POST',headers:{Origin:base,'Content-Type':'application/zip'},
    body:await (await fetch(base+archive)).arrayBuffer()});
  const restored=await copy.json();
  assert.equal(copy.status,201,JSON.stringify(restored).slice(0,260));
  assert.equal(restored.paint.gameTemplate,true);
  assert.equal(restored.source.uvSha256,game.source.uvSha256);
  console.log('PASS 游戏模板保留原 UV，拦截打包与外部 UV 更新，迁移保留锁');
  let doc=await glb('/api/projects/model-import?workingColorSpace=srgb',cube,201);
  const route='/api/projects/'+doc.id,paint=route+'/paint',read=()=>api(route);
  const commands=async(...operations)=>doc=await api(paint+'/commands',{revision:doc.revision,operations});
  await commands({op:'add',kind:'fill',patch:{name:'定位色',values:{color:'#ff1808',metallic:0,roughness:.5},maskEnabled:true,maskBase:0}});
  const id=doc.paint.layers[0].id;
  await commands(...[[.10,.12,.18,.25],[.41,.15,.48,.23]].map(rect=>({op:'stroke',target:'mask',id,stroke:{uv:true,rect,value:1,opacity:1}})));
  const old=doc,url=paint+'/review-glb?revision='+doc.revision;
  const report=await glb(url,moved);
  assert.deepEqual(report.counts,{keep:10,move:2,manual:0});
  assert.ok(report.canApply,JSON.stringify(report.reasons));
  assert.equal((await glb(url,shape)).geometry,true);
  const failed=await glb(url,incompatible);
  assert.ok(failed.counts.manual&& !failed.canApply);
  await glb(url+'&apply='+failed.token,incompatible,400);
  await glb(url+'&apply='+report.token,shape,400);
  assert.equal((await read()).revision,old.revision);
  console.log('PASS 换模形变、部分 UV 和无法对应三类预览，错文件与强制提交未写入');
  browser=await chromium.launch({args:['--enable-gpu']});
  const page=await browser.newPage({viewport:{width:1320,height:860}}),errors=[];
  page.setDefaultTimeout(20000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});
  page.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),r.url());});
  await page.goto(base+'/paint.html?project='+doc.id);
  const ready=()=>page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:35000});
  await ready();
  const menu=async item=>{
    await page.locator('.paint-menu summary').getByText('文件',{exact:true}).click();
    await page.locator('#'+item).click();
  };
  await menu('new');
  await page.locator('#new-paint-model').setInputFiles({name:'空白.glb',mimeType,buffer:missing});
  await page.locator('#model-check-copy').waitFor();
  await page.locator('#game-template').check();assert.ok(await page.locator('#model-check-copy').isHidden());
  await page.locator('#game-template').uncheck();
  await page.locator('#model-check-info').click();
  const dialog=page.locator('.design-dialog[open]');
  assert.match(await dialog.innerText(),/无 UV/);
  await dialog.getByText('关闭',{exact:true}).click();
  await page.locator('#model-check-copy').click();
  await page.locator('#model-check-info').filter({hasText:'检查通过'}).waitFor();
  assert.match(await page.locator('#new-paint-model-label').innerText(),/展开副本/);
  await page.locator('#new-paint-close').click();
  console.log('PASS 浏览器新建、定位缺失、锁定及副本展开复检');
  async function preview(bytes){
    const choosing=page.waitForEvent('filechooser');
    await menu('update-project-model');
    await (await choosing).setFiles({name:'新表面.glb',mimeType,buffer:bytes});
    await dialog.waitFor();
  }
  await preview(incompatible);
  assert.match(await dialog.innerText(),/需人工修正/);
  await dialog.getByText('取消',{exact:true}).click();
  assert.equal((await read()).revision,old.revision);
  async function pixels(revision){
    const job=await api(paint+'/preview',{revision,requestId:crypto.randomUUID()},202);
    const result=await until(async()=>{
      const check=await api(route+'/jobs/'+job.id);
      if(check.status==='failed')throw Error(check.error);
      return check.status==='completed'&&check;
    },'4K 蒙版');
    return page.evaluate(async url=>{
      const image=await createImageBitmap(await (await fetch(url)).blob());
      const c=document.createElement('canvas');c.width=c.height=image.width;
      const g=c.getContext('2d');g.drawImage(image,0,0);image.close();
      const read=(u,v,w,h)=>g.getImageData(Math.round(u*c.width),Math.round(v*c.width),w,h).data;
      const hash=async u=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',read(u,.09,520,740))));
      return {size:c.width,original:await hash(.075),shifted:await hash(.075+1/64),untouched:await hash(.38),
        ink:[...read(.13,.16,1,1)],empty:[...read(.08,.16,1,1)]};
    },result.colorUrl);
  }
  const before=await pixels(old.revision);
  assert.equal(before.size,4096);
  assert.notDeepEqual(before.ink,before.empty);
  await preview(moved);
  await dialog.getByText('确认重投',{exact:true}).click();
  doc=await until(async()=>{const next=await read();return next.revision>old.revision&&next;},'确认重投');
  await ready();
  assert.equal(doc.paint.uvTransfers.length,1);
  assert.deepEqual(doc.paint.layers,old.paint.layers);
  const after=await pixels(doc.revision);
  assert.deepEqual(before.untouched,after.untouched);
  assert.deepEqual(before.original,after.shifted);
  assert.notDeepEqual(before.original,after.original);
  const undo=await api(paint+'/undo',{revision:doc.revision});
  assert.equal(undo.source.reviewSource,old.source.reviewSource);
  assert.deepEqual(undo.paint,old.paint);
  const redo=await api(paint+'/redo',{revision:undo.revision});
  assert.deepEqual(redo.paint.uvTransfers,doc.paint.uvTransfers);
  assert.equal((await read()).source.reviewSource,doc.source.reviewSource);
  await glb(url+'&apply='+report.token,moved,409);
  const repaired=await fetch(base+'/api/projects/model-check?copy=unwrap',{method:'POST',headers:{Origin:base,'Content-Type':mimeType},body:missing});
  assert.ok(repaired.ok);
  const repairDoc=await glb('/api/projects/model-import?workingColorSpace=srgb',Buffer.from(await repaired.arrayBuffer()),201);
  const repairRoute='/api/projects/'+repairDoc.id;
  const aligned=await api(repairRoute+'/paint/mesh-edit',{revision:repairDoc.revision,operation:{type:'uvAtlas',
    method:'density',mode:3,selection:[0,1],material:repairDoc.source.material}}).catch(async e=>{
    if(!/无需调整/.test(e.message))throw e;
    return api(repairRoute+'/paint/mesh-edit',{revision:repairDoc.revision,operation:{...operation,material:repairDoc.source.material}});
  });
  const undone=await api(repairRoute+'/paint/undo',{revision:aligned.revision});
  assert.equal(undone.source.uvSha256,repairDoc.source.uvSha256);
  const again=await api(repairRoute+'/paint/redo',{revision:undone.revision});
  assert.equal((await api(repairRoute)).source.uvSha256,again.source.uvSha256);
  await page.goto(base+'/paint.html?project='+repairDoc.id);await ready();
  await page.locator('[data-canvas=uv]').first().click();
  await page.getByLabel('UV 画布',{exact:true}).waitFor();
  await page.getByText('修整 UV',{exact:true}).click();
  const uvMenu=page.locator('.uv-toolbar button[title="UV"]').first();
  await uvMenu.click();
  await page.getByText('棋盘格 · 橙色标出拉伸',{exact:true}).click();
  await page.locator('.uv-notice').filter({hasText:'长短轴比'}).waitFor();
  await page.getByText('返回绘制',{exact:true}).click();
  await page.getByText('修整 UV',{exact:true}).waitFor();
  assert.equal((await api(repairRoute)).revision,again.revision);
  console.log('PASS 展开副本登记与保存重开、UV 菜单棋盘格只读预览');
  assert.deepEqual(errors,[]);
  console.log('PASS 浏览器取消、确认重投、4K 蒙版 64 px 位移及未选区像素、撤销重做与重读');

}finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}

