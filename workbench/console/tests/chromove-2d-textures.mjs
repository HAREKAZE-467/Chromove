import fs from 'node:fs/promises';
import {unzipSync} from 'three/addons/libs/fflate.module.js';
import sharp from 'sharp';
import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('chromove-2d-maps-');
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
  for(let i=0;i<900;i++){const result=await read();if(result)return result;await delay(100);}
  throw Error('等待超时：'+label);
}
async function api(route,body,status=200){
  const response=await fetch(base+route,body===undefined?{}:{method:'POST',headers,body:JSON.stringify(body)});
  const result=await response.json();
  assert.equal(response.status,status,JSON.stringify(result).slice(0,500));
  return result;
}
function panels(separate=false){
  const arrays=[new Float32Array([-.47,-.5,0,.47,-.5,0,.47,.5,0,-.47,.5,0]),
    new Float32Array([0,0,1,0,0,1,0,0,1,0,0,1]),new Float32Array([0,1,1,1,1,0,0,0]),new Uint16Array([0,1,2,0,2,3])];
  const left=arrays[0],right=left.slice();
  for(let i=0;i<left.length;i+=3){left[i]-=.5;right[i]+=.5;}
  arrays.push(right);
  const bytes=Buffer.concat(arrays.map(a=>Buffer.from(a.buffer)));let offset=0;
  const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],
    nodes:[{name:'Twin panels',mesh:0}],
    meshes:[{primitives:[0,1].map(material=>({attributes:{POSITION:material?4:0,NORMAL:1,TEXCOORD_0:2},indices:3,material}))}],
    materials:['Shell','Latch'].map(name=>({name,doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[.24,.24,.24,1],roughnessFactor:.65,metallicFactor:0}})),
    buffers:[{uri:'panels.bin',byteLength:bytes.length}],bufferViews:arrays.map(a=>{const view={buffer:0,byteOffset:offset,byteLength:a.byteLength};offset+=a.byteLength;return view;}),
    accessors:arrays.map((a,i)=>({bufferView:i,componentType:i===3?5123:5126,count:i===3?6:4,type:['VEC3','VEC3','VEC2','SCALAR','VEC3'][i],...([0,4].includes(i)?{min:[a[0],-.5,0],max:[a[3],.5,0]}:{})}))};
  const form=new FormData();form.append('model',new Blob([JSON.stringify(gltf)]),'panels.gltf');form.append('attachment',new Blob([bytes]),'panels.bin');
  return form;
}
try{
  await until(()=>fetch(base+'/api/health').then(res=>res.ok,()=>false),'本地服务');
  const imported=await fetch(base+'/api/projects/gltf-import?name=Panels',{method:'POST',headers:{Origin:base},body:panels()});
  let doc=await imported.json();assert.equal(imported.status,201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  doc=await api(paint+'/commands',{revision:doc.revision,operations:[
    {op:'textureSet',name:'Latch',edit:{op:'add',kind:'fill',patch:{name:'第二套',channels:{color:true,metallic:true,roughness:true},values:{color:'#ce7338',metallic:.8,roughness:.1}}}},
    {op:'add',kind:'fill',patch:{name:'测试底色',channels:{color:true,roughness:true,metallic:true},values:{color:'#386d87',metallic:.2,roughness:.6}}}
  ]});
  browser=await chromium.launch({executablePath:process.env.ARACHNE_BROWSER,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1580,height:1000}}),errors=[];
  page.on('pageerror',error=>{errors.push(error.message);console.error(error);});
  page.on('console',msg=>{if(msg.type()==='error')console.log(msg.text().slice(0,320));});
  await page.goto(base+'/paint.html?project='+doc.id);
  page.setDefaultTimeout(20000);
  if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
  await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:35000});
  await page.locator('#open-delivery').evaluate(b=>b.click());
  if(await page.locator('#export-more[aria-expanded=false]').isVisible())await page.locator('#export-more').click();
  const selectTask=task=>page.locator('[data-export="'+task+'"]').click();
  const panel=page.locator('#purpose-options');
  const pick=label=>panel.getByLabel(label,{exact:true});
  async function download(){
    const link=page.waitForEvent('download',{timeout:90000});
    link.catch(()=>{});
    await page.locator('#purpose-save').click();
    await until(async()=>{
      const [text,idle]=await panel.evaluate(p=>[p.querySelector('output').innerText,
        document.querySelector('#purpose-save').innerText.includes('导出所选内容')]);
      if(text.includes('回读通过'))return true;
      if(idle)throw Error(text);
    },'导出');
    return fs.readFile(await (await link).path());
  }
  await selectTask('maps');
  await pick('Shell').uncheck();await pick('Latch').check();
  const request=page.waitForResponse(r=>r.url().endsWith('/paint/preview')&&r.request().method()==='POST');
  await page.locator('#delivery-preview-button').click();
  const job=await (await request).json();
  assert.deepEqual(job.previewMaterials,['Latch']);
  await until(async()=>{
    const current=await api(route+'/jobs/'+job.id);
    if(current.status==='failed')throw Error(current.error);
    if(current.status!=='completed')return false;
    assert.equal(current.paintReport,undefined);
    assert.deepEqual(Object.keys(current.textureSetBakes),['Latch']);
    const report=current.textureSetBakes.Latch.report;
    assert.deepEqual(report.resolution,[4096,4096]);
    assert.equal(report.protectedTexelsWritten,0);
    return true;
  },'只生成附加组 4K');
  assert.ok(await page.locator('#export-textures').isDisabled());
  await until(async()=>await page.locator('#delivery-preview-button').isEnabled()&&
    (await page.locator('#delivery-preview-button').innerText()).includes('重新生成此组'),'单组预览可导出');
  const only=unzipSync(await download());
  assert.ok(Object.keys(only).some(name=>name.startsWith('Latch_')));
  assert.ok(!Object.keys(only).some(name=>name.startsWith('Shell_')));
  console.log('PASS only Latch baked and exported without a primary preview');
  await pick('Shell').check();
  await page.locator('#delivery-preview-button').click();
  await until(async()=>!(await page.locator('#export-textures').isDisabled()),'4K 双组预览');
  await page.locator('#close-delivery').click();
  await page.locator('#open-delivery').evaluate(b=>b.click());
  if(await page.locator('#export-more[aria-expanded=false]').isVisible())await page.locator('#export-more').click();
  assert.equal(await page.locator('#delivery-dialog').getAttribute('data-task'),'maps');
  await pick('贴图尺寸').selectOption('1024');
  await pick('Shell').uncheck();await pick('Latch').check();
  if(await page.locator('.map-options[aria-expanded=false]').isVisible())await page.locator('.map-options').click();
  await pick('高度 · 16 位').check();await pick('RGBA 组合').check();
  await pick('A').selectOption('black');
  const first=unzipSync(await download());
  console.log(Object.keys(first));
  assert.deepEqual(Object.keys(first),['Latch_color.png','Latch_height.png','Latch_rgba.png','manifest.json']);
  const meta=await sharp(first['Latch_height.png']).metadata();
  assert.equal(meta.depth,'ushort');assert.equal(meta.channels,1);assert.equal(meta.width,1024);
  const pixels=await sharp(first['Latch_rgba.png']).raw().toBuffer();
  let count=0;
  for(let i=0;i<pixels.length;i+=4)if(pixels[i]===255&&Math.abs(pixels[i+1]-26)<=1&&pixels[i+2]===204&&pixels[i+3]===0)count++;
  assert.ok(count>500,'RGBA 必须在透明处保留数据');
  console.log('PASS 单选部件、用途记忆、1K、16 位灰度与透明 RGBA',count);
  await selectTask('pbr');await pick('贴图尺寸').selectOption('2048');
  const second=unzipSync(await download());
  assert.equal(Object.keys(second).length,17);
  for(const [name,bytes] of Object.entries(second))if(name.endsWith('.png')){
    const meta=await sharp(bytes).metadata();assert.equal(meta.width,2048);assert.equal(meta.height,2048);
  }
  console.log('PASS PBR 双组 16 张 2K 贴图');
  await selectTask('maps');
  if(await page.locator('.map-options[aria-expanded=false]').isVisible())await page.locator('.map-options').click();
  await pick('高度 · 16 位').check();
  const third=unzipSync(await download());
  for(const [name,bytes] of Object.entries(third))if(name.endsWith('.png'))assert.equal((await sharp(bytes).metadata()).width,4096);
  assert.deepEqual(errors,[]);
  console.log('PASS 4K 原始颜色与高度 PNG');
}finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}




