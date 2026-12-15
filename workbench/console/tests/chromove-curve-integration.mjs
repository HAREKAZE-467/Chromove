import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('chromove-curve-');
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
// A cylindrical sheet with continuous UVs and a known half angle.
function panels(){
  const positions=[],uv=[],indices=[];
  for(let j=0;j<=32;j++){
    const u=j/32,a=(2*u-1)*Math.PI/3;
    for(const v of [0,1]){
      positions.push(Math.sin(a),Math.cos(a)-1,v-.5);
      uv.push(u,v);
    }
    if(j){const i=2*j-2;indices.push(i,i+3,i+2,i,i+1,i+3);}
  }
  const arrays=[new Float32Array(positions),new Float32Array(uv),new Uint16Array(indices)];
  const bytes=Buffer.concat(arrays.map(a=>Buffer.from(a.buffer)));let offset=0;
  const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'Panels',mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},indices:2,material:0}]}],
    materials:[{name:'Paper',doubleSided:true}],
    buffers:[{uri:'panels.bin',byteLength:bytes.length}],
    bufferViews:arrays.map(a=>{const v={buffer:0,byteOffset:offset,byteLength:a.byteLength};offset+=a.byteLength;return v;}),
    accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:66,min:[-.866026,-.5,-.5],max:[.866026,0,.5]},
      {bufferView:1,componentType:5126,type:'VEC2',count:66},{bufferView:2,componentType:5123,type:'SCALAR',count:192}]};
  const form=new FormData();form.append('model',new Blob([JSON.stringify(gltf)]),'panels.gltf');
  form.append('attachment',new Blob([bytes]),'panels.bin');return form;
}
try{
  await until(()=>fetch(base+'/api/health').then(res=>res.ok,()=>false),'本地服务');
  const imported=await fetch(base+'/api/projects/gltf-import?name=seams',{method:'POST',headers:{Origin:base},body:panels()});
  let doc=await imported.json();assert.equal(imported.status,201,JSON.stringify(doc).slice(0,500));
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  doc=await api(paint+'/commands',{revision:doc.revision,operations:[
    {op:'add',kind:'fill',patch:{name:'测试底色',values:{color:'#386d87',metallic:.2,roughness:.6}}}
  ]});
  async function saved(label){
    const before=doc.revision;
    doc=await until(async()=>{const next=await api(route);return next.revision===before+1&&next;},label);
  }
  browser=await chromium.launch({executablePath:process.env.ARACHNE_BROWSER,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1640,height:980}}),errors=[];
  page.on('pageerror',error=>{errors.push(error.message);console.error(error);});
  const png=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
    const g=canvas.getContext('2d');g.fillStyle='#ff163a';g.fillRect(0,0,256,256);
    g.fillStyle='#21ff55';g.fillRect(64,0,128,256);
    return canvas.toDataURL().split(',')[1];
  });
  const importedImage=await api(paint+'/assets',{revision:doc.revision,name:'弧面样板.png',data:png},201);
  const projector={center:[0,0,0],up:[0,1,0],normal:[0,0,1],rotation:0,size:Math.sqrt(3),depth:1.2};
  doc=await api(paint+'/commands',{revision:importedImage.document.revision,operations:[
    {op:'add',kind:'decal',patch:{name:'弧面校正',image:importedImage.asset.id,projector}}
  ]});
  const layer=()=>doc.paint.layers.at(-1);
  const original=layer(),asset=doc.paint.assets[original.image];
  await page.goto(base+'/paint.html?project='+doc.id);
  page.setDefaultTimeout(11000);
  if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
  const btn=text=>page.getByRole('button',{name:text,exact:true}).first();
  const model=page.locator('.editor-viewport[data-state=ready] > canvas').first(),uv=page.getByLabel('UV 画布',{exact:true});
  const panel=page.locator('.surface-pen-tools'),nodes=page.locator('.editor-image-stage .surface-pen-overlay circle');
  const markers=page.locator('.editor-viewport .surface-pen-overlay circle');
  const click=async(el,x,y)=>{
    const b=await el.boundingBox();
    await page.mouse.click(b.x+b.width*x,b.y+b.height*y);await delay(200);
  };
  const drag=async(el,x,y)=>{
    const a=await el.boundingBox(),b=await uv.boundingBox();
    await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();
    await page.mouse.move(b.x+b.width*x,b.y+b.height*y,{steps:6});await page.mouse.up();await delay(300);
  };
  const sample=(x,y)=>page.getByLabel('UV 画布',{exact:true}).evaluate((c,[x,y])=>Array.from(c.getContext('2d').getImageData(Math.floor(c.width*x),Math.floor(c.height*y),1,1).data),[x,y]);
  try{
    await btn('双视图').click();await uv.waitFor();await model.waitFor({timeout:35000});
    const bar=page.locator('.chromove-transform-actions').filter({hasText:'自由变换'}).first();
    const tree=page.locator('.editor-area[data-editor=layers]').first();
    async function edit(){
      await tree.getByText('弧面校正',{exact:true}).first().click();
      await model.focus();await page.keyboard.press('Control+t');await bar.waitFor();await delay(500);
    }
    const green=async x=>{const [r,g]=await sample(x,.5);return g>175&&r<90;};
    await until(()=>green(.5),'初始投射');
    assert.ok(!await green(.27));
    await edit();
    async function number(title,value){
      const more=bar.locator('.transform-more[aria-expanded=false]');
      if(await more.isVisible())await more.click();
      const input=bar.getByLabel(title,{exact:true});await input.fill(String(value));await input.press('Tab');
    }
    const action=name=>bar.getByRole('button',{name,exact:true});
    await number('横向弧度',60);
    await until(()=>green(.27),'弧度预览');
    assert.equal((await api(route)).revision,doc.revision);
    await action('取消').click();await until(async()=>!await green(.27),'取消弧度');
    await edit();await number('横向弧度',60);await number('纵向弧度',-20);
    await action('确认').click();await saved('应用贴合');await bar.waitFor({state:'hidden'});
    assert.deepEqual(layer().projector.bend,[60,-20]);assert.equal(layer().image,original.image);
    assert.deepEqual(doc.paint.assets[original.image],asset);await until(()=>green(.27),'保存弧度');
    await uv.focus();await page.keyboard.press('Control+z');await saved('撤销弧度');assert.deepEqual(layer(),original);
    await page.keyboard.press('Control+Shift+z');await saved('恢复弧度');
    assert.deepEqual(layer().projector.bend,[60,-20]);
    const blue=async()=>{const [r,g,b]=await sample(.5,.5);return r<95&&b>g&&g>r;};
    await edit();await action('保护区').click();await number('保护半径百分比',9);
    await click(uv,.5,.5);await until(blue,'保护区预览');
    const mask=page.locator('.uv-decal-frame path[fill="#ff4e5699"]');
    await until(async()=>!!await mask.getAttribute('d'),'UV 红区');
    const modelMask=page.locator('.editor-viewport .decal-transform-frame path[fill="#ff4e5699"]');
    await until(async()=>!!await modelMask.getAttribute('d'),'模型红区');
    const red=await until(()=>modelMask.boundingBox(),'模型保护区可见');
    await page.screenshot({path:'test-data/curve-zones.png'});
    await page.mouse.click(red.x+red.width/2,red.y+red.height/2);
    await until(()=>green(.5),'模型取消保护');
    await click(uv,.5,.5);await until(blue,'重新保护');
    await action('确认').click();await saved('保存保护区');await bar.waitFor({state:'hidden'});
    assert.equal(layer().projector.guards.length,1);assert.ok(await green(.32));
    await edit();await action('保护区').click();await action('清空保护').click();
    await until(()=>green(.5),'清空保护');await action('取消').click();await until(blue,'取消清空');
    await uv.focus();await page.keyboard.press('Control+z');await saved('撤销保护区');
    await until(()=>green(.5),'撤销后恢复贴花');
    await page.keyboard.press('Control+Shift+z');await saved('恢复保护区');await until(blue,'恢复保护区像素');
    await page.reload();if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
    await model.waitFor({timeout:35000});if(!await uv.isVisible())await btn('双视图').click();
    await tree.getByText('弧面校正',{exact:true}).first().click();await until(blue,'重开后保护区');
    const actions=page.locator('.chromove-design-actions:visible').first();
    async function extra(label){
      if(!await actions.getByText(label).isVisible())await actions.locator('.design-more').click();
      await actions.getByText(label).click();
    }
    await extra('显示原图');
    await page.locator('#assets [data-asset-id="'+original.image+'"]').waitFor();
    await actions.getByText('变形与贴合').click();await bar.waitFor();
    assert.equal(await bar.getByLabel('横向弧度').inputValue(),'60');
    await action('取消').click();
    await extra('再次放置');await page.keyboard.press('Escape');
    assert.equal((await api(route)).revision,doc.revision);
    const target=layer();
    await actions.getByText('编辑内容').click();await saved('新建分层副本');
    const documentId=Object.keys(doc.paint.imageDocuments).at(-1);
    const originalLayer=doc.paint.imageDocuments[documentId].layers[0];
    await btn('原位回贴').waitFor();
    doc=await api(paint+'/commands',{revision:doc.revision,operations:[
      {op:'image',action:'updateLayer',documentId,layerId:originalLayer.id,patch:{opacity:.62}}
    ]});
    await page.reload();if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
    await btn('原位回贴').click();await saved('回贴分层修改');await model.waitFor({timeout:35000});
    assert.equal(layer().id,target.id);assert.notEqual(layer().image,target.image);
    assert.deepEqual(layer().projector,target.projector);
    assert.deepEqual(doc.paint.assets[original.image],asset);
    assert.equal(doc.paint.imageDocuments[documentId].layers[0].opacity,.62);
    if(!await uv.isVisible())await btn('双视图').click();
    await until(blue,'回贴后保留保护区');
    await extra('再次放置');await click(uv,.32,.47);
    await saved('复用素材');
    assert.equal(doc.paint.layers.length,3);
    assert.equal(layer().image,doc.paint.layers[1].image);assert.notEqual(layer().id,target.id);
    assert.deepEqual(doc.paint.layers[1].projector,target.projector);
    assert.deepEqual(errors,[]);console.log('PASS curved surface, preview, assets, history, dual-view guards, artwork round trip and reuse');
  }catch(error){
    console.log(await page.evaluate(()=>document.body.innerText.slice(-750)));
    await page.screenshot({path:'test-data/curve-check.png'});throw error;
  }
}finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}


