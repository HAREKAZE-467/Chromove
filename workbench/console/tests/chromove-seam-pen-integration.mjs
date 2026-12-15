import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('chromove-seam-pen-');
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
// Two adjacent quads are split in UV. The island in the gap belongs to a separate panel.
function panels(){
  const positions=[],uv=[],indices=[];
  function quad(x,z,left,right){
    const i=positions.length/3;
    positions.push(x,0,z,x+1,0,z,x+1,0,z+1,x,0,z+1);
    uv.push(left,.08,right,.08,right,.92,left,.92);
    indices.push(i,i+2,i+1,i,i+3,i+2);
  }
  quad(-1,-.5,.06,.34);quad(0,-.5,.66,.94);quad(-.5,.75,.44,.56);
  const arrays=[new Float32Array(positions),new Float32Array(uv),new Uint16Array(indices)];
  const bytes=Buffer.concat(arrays.map(a=>Buffer.from(a.buffer)));let offset=0;
  const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'Panels',mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},indices:2,material:0}]}],
    materials:[{name:'Paper',doubleSided:true}],
    buffers:[{uri:'panels.bin',byteLength:bytes.length}],
    bufferViews:arrays.map(a=>{const v={buffer:0,byteOffset:offset,byteLength:a.byteLength};offset+=a.byteLength;return v;}),
    accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:12,min:[-1,0,-.5],max:[1,0,1.75]},
      {bufferView:1,componentType:5126,type:'VEC2',count:12},{bufferView:2,componentType:5123,type:'SCALAR',count:18}]};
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
  const background=doc.paint.layers.at(-1);
  async function saved(label){
    const before=doc.revision;
    doc=await until(async()=>{const next=await api(route);return next.revision===before+1&&next;},label);
  }
  browser=await chromium.launch({executablePath:process.env.ARACHNE_BROWSER,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1640,height:980}}),errors=[];
  page.on('pageerror',error=>{errors.push(error.message);console.error(error);});
  await page.goto(base+'/paint.html?project='+doc.id);
  page.setDefaultTimeout(11000);
  if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
  const btn=text=>page.getByRole('button',{name:text,exact:true}).first();
  const model=page.locator('.editor-viewport[data-state=ready] > canvas').first(),uv=page.getByLabel('UV 画布',{exact:true});
  const panel=page.locator('.surface-pen-tools'),nodes=page.locator('.editor-image-stage .surface-pen-overlay circle');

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
    await until(async()=>{const [r,g,b]=await sample(.2,.7);return r<90&&b>g&&g>r;},'底色');
    const old=await sample(.5,.49);
    await btn('钢笔').click();await panel.waitFor();await delay(600);
    await panel.getByLabel('UV 路径颜色').fill('#ff1133');await panel.getByLabel('UV 路径线宽').fill('86');
    await panel.getByText('跨缝描边',{exact:true}).click();
    // Use the UV location ring to reproduce a real model click on both sides.
    const marker=page.locator('.editor-viewport .linked-paint-marker').first();
    for(const x of [.18,.82]){
      const rect=await uv.boundingBox();
      await page.mouse.move(rect.x+x*rect.width,rect.y+.49*rect.height);
      await marker.waitFor();
      const b=await marker.boundingBox();
      await page.mouse.click(b.x+b.width/2,b.y+b.height/2);
      await until(async()=>await nodes.count()===(x<.5?1:2),'模型落点');
    }
    const status=panel.locator('output');
    await until(async()=>{const s=await status.textContent();if(s.includes('请'))throw Error(s);return s.includes('2 段');},'跨缝预览');

    await btn('生成路径').click();await saved('跨缝路径');await panel.waitFor({state:'hidden'});
    const layer=doc.paint.layers.at(-1),id=layer.documentMaps.color;
    const image=()=>doc.paint.imageDocuments[id];
    assert.equal(image().layers.length,2);assert.equal(image().paths[0].geometry.anchors.length,2);
    const before=image();
    assert.equal(before.paths[0].id,'uvSeamPath');
    const red=async u=>{const [r,g]=await sample(u,.49);return r>206&&g<85;};
    await until(async()=>await red(.33)&&await red(.67),'接缝两侧');
    assert.deepEqual(await sample(.33,.49),await sample(.67,.49));
    assert.deepEqual(await sample(.5,.49),old);

    await btn('改路径').click();await panel.waitFor();await delay(540);
    await until(async()=>await nodes.count()===2,'恢复控制点');
    await drag(nodes.last(),.79,.64);
    await panel.getByText('平滑',{exact:true}).click();await delay(250);
    await btn('更新路径').click();await saved('跨缝修改');await panel.waitFor({state:'hidden'});
    const after=image();assert.notDeepEqual(after,before);
    assert.deepEqual(after.layers.map(l=>l.id),before.layers.map(l=>l.id));assert.equal(doc.paint.layers.at(-1).id,layer.id);
    await uv.focus();await page.keyboard.press('Control+z');await saved('撤销修改');assert.deepEqual(image(),before);
    await page.keyboard.press('Control+Shift+z');await saved('重做修改');assert.deepEqual(image(),after);
    await delay(550);
    await page.reload();if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
    await model.waitFor({timeout:35000});if(!await uv.isVisible())await btn('双视图').click();
    await uv.waitFor();
    if(!await btn('改路径').isVisible()){
      await page.locator('.editor-area[data-editor=layers]').first().getByText(layer.name,{exact:true}).first().click();
    }
    await btn('改路径').click();await panel.waitFor();
    await until(async()=>await nodes.count()===2,'重开节点');
    await drag(nodes.last(),.27,.63);
    await panel.getByText('尖角',{exact:true}).click();
    await until(async()=>(await status.textContent()).includes('1 段'),'缩回单岛');
    await btn('更新路径').click();await saved('缩回单段');await panel.waitFor({state:'hidden'});
    assert.equal(image().layers.length,1);assert.equal(image().layers[0].id,before.layers[0].id);
    await btn('改路径').click();await panel.waitFor();
    await until(async()=>await nodes.count()===2,'单段重开');
    await drag(nodes.last(),.81,.32);
    await until(async()=>(await status.textContent()).includes('2 段'),'再次跨缝');
    await btn('更新路径').click();await saved('重新分段');await panel.waitFor({state:'hidden'});
    assert.equal(image().layers.length,2);assert.equal(image().layers[0].id,before.layers[0].id);
    assert.equal(doc.paint.layers.at(-1).id,layer.id);
    await until(async()=>{const [r,g]=await sample(.8,.32);return r>206&&g<85;},'重分段颜色');
    assert.deepEqual(await sample(.5,.49),old);
    await btn('钢笔').click();await panel.waitFor();await delay(490);
    await panel.getByText('跨缝描边',{exact:true}).click();
    await panel.getByLabel('UV 路径颜色').fill('#ff1133');
    for(const [x,y] of [[.18,.31],[.82,.31],[.82,.68],[.18,.68]])await click(uv,x,y);
    await panel.getByText('闭合',{exact:true}).click();await panel.getByLabel('填充').check();
    await panel.getByText('线型与对称',{exact:true}).click();
    await panel.getByLabel('填色',{exact:true}).fill('#13ff38');
    await btn('生成路径').click();await saved('跨缝填色');await panel.waitFor({state:'hidden'});
    const filledId=doc.paint.layers.at(-1).documentMaps.color,filled=()=>doc.paint.imageDocuments[filledId];
    assert.equal(filled().layers.length,4);
    for(const x of [.338,.662])await until(async()=>{const [r,g]=await sample(x,.45);return r<85&&g>200;},'接缝填色');
    assert.deepEqual(await sample(.5,.49),old);
    await btn('改路径').click();await panel.waitFor();assert.ok(await panel.getByLabel('填充').isChecked());
    await drag(nodes.first(),.16,.34);await btn('更新路径').click();await saved('更新填色');await panel.waitFor({state:'hidden'});
    assert.equal(filled().layers[0].shape.fill,'#13ff38');
    await btn('钢笔').click();await panel.waitFor();await delay(490);
    await panel.getByText('跨缝描边',{exact:true}).click();
    await click(uv,.22,.43);await click(uv,.5,.43);
    await until(async()=>(await status.textContent()).includes('共边'),'不相邻的零件');
    assert.ok(await btn('生成路径').isDisabled());await page.keyboard.press('Enter');await delay(380);
    assert.equal((await api(route)).revision,doc.revision);
    assert.deepEqual(errors,[]);console.log('PASS seam split, unrelated island untouched, reopen, edit, history, disconnected panel rejection');
  }catch(error){
    console.log(await page.evaluate(()=>[document.querySelector('.surface-pen-tools')?.innerText,document.body.innerText.slice(-350)]));
    throw error;
  }
}finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}


