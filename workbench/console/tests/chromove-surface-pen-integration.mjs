import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('chromove-linked-pen-');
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
  await until(()=>fetch(base+'/api/health').then(res=>res.ok,()=>false),'本地服务');
  let doc=await api('/api/projects',{workflowType:'pbr_paint',name:'UV 路径绘制',modelTemplate:'plane'},201);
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
    await until(async()=>{const [r,g,b]=await sample(.2,.7);return r<90&&b>g&&g>r;},'底色');
    const old=await sample(.2,.7);
    await btn('钢笔').click();await panel.waitFor();await delay(600);
    const file=panel.locator('input[type=file][accept*="svg"]');
    const svg=async body=>file.setInputFiles({name:'curve.svg',mimeType:'image/svg+xml',
      buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'+body+'</svg>')});
    await svg('<path d="M10 10 L30 30"/><path d="M20 50 L70 65"/>');
    await panel.locator('output').filter({hasText:'一次导入一条'}).first().waitFor();
    assert.equal(await nodes.count(),0);
    for(const [body,count] of [
      ['<circle cx="50" cy="50" r="25"/>',8],
      ['<ellipse transform="rotate(25 50 50)" cx="50" cy="50" rx="25" ry="15"/>',8],
      ['<path d="M25 50 A25 25 0 0 1 75 50"/>',5]
    ]){
      await svg(body);
      await until(async()=>await nodes.count()===count,'SVG arc anchors '+count);
      assert.equal(await panel.getByLabel('填充').isEnabled(),count===8);
      await uv.focus();await page.keyboard.press('Control+z');
      await until(async()=>await nodes.count()===0,'undo arc');
    }
    console.log('PASS SVG circle, rotated ellipse and open arc');
    await svg('<g transform="translate(10 0)"><path d="M15 30 Q30 10 50 30 C60 35 65 60 55 65 L20 65 Z"/></g>');
    await until(async()=>await nodes.count()===4&&await markers.count()===4,'SVG anchors');
    assert.equal(await panel.getByLabel('填充').isEnabled(),true);
    await panel.getByText('加中点',{exact:true}).click();
    await until(async()=>await nodes.count()===5,'SVG subdivision');
    await uv.focus();await page.keyboard.press('Control+z');await delay(120);await page.keyboard.press('Control+z');
    await until(async()=>await nodes.count()===0,'undo SVG draft');
    console.log('PASS editable SVG import, reject compound, split and undo');
    const shape=panel.locator('select[aria-label=起始形状]');
    for(const kind of ['rectangle','ellipse']){
      await shape.selectOption(kind,{force:true});
      const box=await uv.boundingBox();
      await page.mouse.move(box.x+box.width*.3,box.y+box.height*.35);await page.mouse.down();
      await page.mouse.move(box.x+box.width*.65,box.y+box.height*.6,{steps:6});await page.mouse.up();
      await until(async()=>await nodes.count()===4&&await markers.count()===4,'shape '+kind);
      assert.ok(await panel.getByLabel('填充').isEnabled());
      if(kind==='rectangle'){
        await page.keyboard.down('Control');
        await click(uv,.42,.35);await page.keyboard.up('Control');
        await until(async()=>await nodes.count()===5,'insert at cursor');
        await uv.focus();await page.keyboard.press('Control+z');
        await until(async()=>await nodes.count()===4,'undo cursor insertion');
        const a=await markers.nth(0).boundingBox(),b=await markers.nth(1).boundingBox();
        await page.keyboard.down('Control');
        await page.mouse.click((a.x+b.x+a.width)/2,(a.y+b.y+a.height)/2);
        await page.keyboard.up('Control');
        await until(async()=>await markers.count()===5&&await nodes.count()===5,'insert from model');
        await uv.focus();await page.keyboard.press('Control+z');
        await until(async()=>await nodes.count()===4,'undo model insertion');
        console.log('PASS 4E direct insertion in UV and model');
        await panel.getByText('线型与对称',{exact:true}).click();
        await panel.getByLabel('轮廓偏移像素').fill('64');
        await panel.getByText('偏移轮廓',{exact:true}).click();
        await until(async()=>await nodes.count()>4,'rounded offset');
        await uv.focus();await page.keyboard.press('Control+z');
        await until(async()=>await nodes.count()===4,'undo offset');
        await panel.getByText('线型与对称',{exact:true}).click();
        console.log('PASS surface offset and undo');
        const operation=panel.locator('select[aria-label=路径布尔运算]');
        const combine=async(op,x,y,u,v)=>{
          await operation.selectOption(op,{force:true});
          await page.mouse.move(box.x+box.width*x,box.y+box.height*y);await page.mouse.down();
          await page.mouse.move(box.x+box.width*u,box.y+box.height*v,{steps:5});await page.mouse.up();
        };
        await combine('add-rectangle',.5,.45,.74,.53);
        await until(async()=>await nodes.count()===8,'union preview');
        await uv.focus();await page.keyboard.press('Control+z');
        await until(async()=>await nodes.count()===4,'undo union');
        await combine('subtract-ellipse',.38,.4,.56,.55);
        await panel.getByText('转为复合选区',{exact:true}).waitFor();
        assert.equal(await nodes.count(),4);
        console.log('PASS surface boolean union, undo, non-destructive compound result');
      }
      await uv.focus();await page.keyboard.press('Control+z');
      await until(async()=>await nodes.count()===0,'undo '+kind);
    }
    assert.equal((await api(route)).revision,doc.revision);
    console.log('PASS surface rectangle and ellipse in paired editors, cancel without revision');
    await panel.getByLabel('UV 路径颜色').fill('#ff1133');await panel.getByLabel('UV 路径线宽').fill('86');
    await click(model,.4,.52);await nodes.first().waitFor();await markers.first().waitFor();
    const m=await markers.first().boundingBox(),b=await model.boundingBox();
    assert.ok(Math.hypot(m.x+m.width/2-b.x-.4*b.width,m.y+m.height/2-b.y-.52*b.height)<4);
    await click(uv,.45,.26);await click(uv,.78,.28);
    await until(async()=>await nodes.count()===3,'nodes 3');await until(async()=>await markers.count()===3,'markers 3');
    await drag(nodes.nth(1),.38,.28);
    await panel.getByText('平滑',{exact:true}).click();
    const fraction=panel.getByLabel('曲线分段位置');
    await fraction.fill('100');assert.ok(await panel.getByText('加点',{exact:true}).isDisabled());
    await fraction.fill('35');await panel.getByText('加点',{exact:true}).click();
    await until(async()=>await nodes.count()===4&&await markers.count()===4,'35% split in both views');
    await uv.focus();await page.keyboard.press('Control+z');
    await until(async()=>await nodes.count()===3,'undo 35% split');
    await fraction.fill('50');
    await panel.getByText('加中点',{exact:true}).click();await delay(200);
    await until(async()=>await nodes.count()===4,'nodes 4');
    await uv.focus();await page.keyboard.press('Control+z');await delay(150);await until(async()=>await nodes.count()===3,'nodes 3');
    await page.keyboard.press('Control+Shift+z');await delay(200);await until(async()=>await nodes.count()===4,'nodes 4');

    await btn('生成路径').click();await saved('生成路径');await panel.waitFor({state:'hidden'});
    const layer=doc.paint.layers.at(-1),id=layer.documentMaps.color;
    assert.equal(doc.paint.layers.length,2);
    const source=()=>doc.paint.imageDocuments[id].layers[0];
    assert.deepEqual(layer.channels,{color:true,metallic:false,roughness:false});
    const first=source();assert.equal(first.shape.kind,'path');

    assert.equal(first.shape.geometry.anchors.length,4);
    await until(async()=>{const [r,g]=await sample(.78,.28);return r>205&&g<90;},'UV 颜色');

    assert.deepEqual(await sample(.2,.7),old);
    assert.deepEqual(doc.paint.layers[0],background);

    await uv.focus();await page.keyboard.press('Control+z');await saved('撤销新路径');
    assert.deepEqual(doc.paint.layers,[background]);assert.ok(!doc.paint.imageDocuments?.[id]);
    await page.keyboard.press('Control+Shift+z');await saved('恢复新路径');
    assert.deepEqual(source(),first);
    if(!await btn('改路径').isVisible()){
      const tree=page.locator('.editor-area[data-editor=layers]').first();
      await tree.getByText(layer.name,{exact:true}).first().click();
    }
    await btn('改路径').click();await panel.waitFor();await delay(550);
    await until(async()=>await nodes.count()===4,'nodes 4');
    const lastMarker=page.locator('.editor-viewport .surface-pen-overlay circle[data-index="3"]');
    const uvAnchors=()=>nodes.evaluateAll(items=>items.map(el=>[el.getAttribute('cx'),el.getAttribute('cy')]));
    const flatBefore=await uvAnchors(),cameraBefore=await until(()=>lastMarker.boundingBox(),'转动前末节点');
    const viewBounds=await model.boundingBox();
    const orbitX=viewBounds.x+viewBounds.width*.54,orbitY=viewBounds.y+viewBounds.height*.44;
    await page.mouse.move(orbitX,orbitY);await page.mouse.down({button:'middle'});
    await page.mouse.move(orbitX+55,orbitY+8,{steps:9});await page.mouse.up({button:'middle'});
    await until(async()=>{const m=await lastMarker.boundingBox();return m&&Math.hypot(m.x-cameraBefore.x,m.y-cameraBefore.y)>3;},'相机转动后投影变化');
    assert.deepEqual(await uvAnchors(),flatBefore);
    assert.equal((await api(route)).revision,doc.revision);
    console.log('PASS 4E camera orbit updates model handles without changing UV anchors or revision');
    const last=await until(()=>lastMarker.boundingBox(),'实模末节点');
    await page.mouse.move(last.x+last.width/2,last.y+last.height/2);await page.mouse.down();
    await page.mouse.move(b.x+.65*b.width,b.y+.59*b.height,{steps:5});await page.mouse.up();
    await until(async()=>{const p=await lastMarker.boundingBox();return p&&Math.abs(p.y+p.height/2-b.y-.59*b.height)<5;},'实模改点');
    await panel.getByText('闭合',{exact:true}).click();await panel.getByLabel('填充').check();
    await btn('更新路径').click();await saved('更新路径');await panel.waitFor({state:'hidden'});
    assert.equal(source().id,first.id);assert.notDeepEqual(source().shape.geometry,first.shape.geometry);
    assert.deepEqual(doc.paint.layers.at(-1),layer);
    const changed=source();assert.equal(changed.shape.fill,'#ff1133');assert.ok(changed.shape.geometry.closed);
    await uv.focus();await page.keyboard.press('Control+z');await saved('撤销修改');assert.deepEqual(source(),first);
    await page.keyboard.press('Control+Shift+z');await saved('重做修改');assert.deepEqual(source(),changed);
    await delay(500);await btn('钢笔').click();await panel.waitFor();await click(uv,.4,.2);
    await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});
    assert.equal((await api(route)).revision,doc.revision);assert.deepEqual(errors,[]);
    await btn('钢笔').click();await panel.waitFor();
    await click(uv,.35,.32);await click(uv,.63,.31);await click(uv,.45,.61);await click(uv,.35,.32);
    await panel.getByText('断开',{exact:true}).waitFor();
    await uv.click({button:'right'});
    await page.getByText('建立选区',{exact:true}).filter({visible:true}).first().click();
    await page.locator('.editor-image-stage .selection-dismiss:visible').first().click();
    await btn('精修路径').click();
    const editor=page.locator('.editor-area[data-editor=image]').first();
    const bar=editor.locator('.chromove-path-paint');await bar.waitFor();
    assert.equal(await editor.locator('.document-pen-anchor').count(),4);
    await bar.getByText('线型与对称',{exact:true}).click();
    await bar.getByLabel('路径描边渐变',{exact:true}).check();await bar.getByLabel('描边终色').fill('#596efd');
    await bar.getByLabel('虚线',{exact:true}).check();
    await bar.getByLabel('线段长度').fill('263');await bar.getByLabel('间隔长度').fill('157');
    await bar.getByLabel('虚线相位').fill('-18');
    await bar.getByLabel('外描边',{exact:true}).check();
    await bar.locator('select[aria-label="描边层数"]').selectOption('3',{force:true});
    await bar.locator('select[aria-label="重复纹样"]').selectOption('wave',{force:true});
    await bar.getByLabel('纹样周期').fill('512');
    await bar.getByLabel('纹样相位').fill('-72');
    await bar.getByLabel('最窄比例 %').fill('30');
    await bar.getByLabel('第二层宽度').fill('7');
    await bar.getByLabel('第三层颜色').fill('#991223');
    await bar.locator('select[aria-label="线端"]').selectOption('butt',{force:true});
    await bar.locator('select[aria-label="转角"]').selectOption('bevel',{force:true});
    await bar.getByLabel('外描边宽度').fill('11');await bar.getByLabel('外描边颜色').fill('#174355');
    await btn('更新路径层').click();await saved('精修描边');
    assert.deepEqual(source().shape.dash,[263,157,-18]);
    assert.equal(source().shape.outlineWidth,11);assert.equal(source().shape.outlineColor,'#174355');
    assert.equal(source().shape.strokeEnd,'#596efd');assert.equal(source().id,first.id);
    assert.deepEqual(doc.paint.layers.at(-1),layer);
    await page.locator('[data-area-mode=material]').click();await uv.waitFor();
    await btn('改路径').click();await panel.waitFor();
    await panel.getByText('线型与对称',{exact:true}).click();
    assert.equal(await panel.getByLabel('描边终色').inputValue(),'#596efd');
    assert.deepEqual(source().shape.bands,[[7,'#ffffff'],[8,'#991223']]);
    assert.equal(await panel.locator('select[aria-label="线端"]').inputValue(),'butt');
    assert.equal(await panel.locator('select[aria-label="转角"]').inputValue(),'bevel');
    assert.equal(await panel.locator('select[aria-label="重复纹样"]').inputValue(),'wave');
    assert.equal(await panel.getByLabel('纹样相位').inputValue(),'-72');
    assert.equal(await panel.getByLabel('第三层颜色').inputValue(),'#991223');
    assert.equal(await panel.getByLabel('虚线相位').inputValue(),'-18');
    assert.equal(await panel.getByLabel('外描边颜色').inputValue(),'#174355');
    await panel.getByLabel('变宽').check();await panel.getByLabel('半程宽度').fill('5');
    await panel.getByLabel('填色渐变').check();await panel.getByLabel('角度').fill('40');
    await panel.getByLabel('径向填色').check();
    assert.ok(await panel.getByLabel('角度').isDisabled());
    await page.locator('.editor-image-stage .surface-pen-overlay radialGradient').first().waitFor({state:'attached'});
    await panel.getByLabel('左右镜像').check();
    await panel.getByText('平滑',{exact:true}).click();
    await drag(page.locator('.editor-image-stage .surface-pen-overlay rect').first(),.41,.37);
    const handle=page.locator('.editor-viewport .surface-pen-overlay rect').first();
    const beforeHandle=await until(()=>handle.boundingBox(),'实模方向柄');
    const hx=beforeHandle.x+beforeHandle.width/2,hy=beforeHandle.y+beforeHandle.height/2;
    await page.keyboard.down('Shift');await page.mouse.move(hx,hy);await page.mouse.down();
    await page.mouse.move(hx+18,hy+14,{steps:6});await page.mouse.up();await page.keyboard.up('Shift');
    await until(async()=>{const pt=await handle.boundingBox();return pt&&Math.abs(pt.x-beforeHandle.x-18)<4;},'实模拖柄');
    assert.equal(await nodes.count(),4);
    assert.equal(await panel.getByLabel('半程宽度').inputValue(),'5');
    assert.equal(await panel.getByText('末端宽度',{exact:true}).count(),0);
    assert.ok((await panel.getByLabel('UV 路径线宽').boundingBox()).width>=40);
    await page.screenshot({path:'test-data/linked-path-check.png'});
    await btn('更新路径').click();await saved('方向柄和渐变');await panel.waitFor({state:'hidden'});
    assert.deepEqual(source().shape.dash,[263,157,-18]);
    assert.equal(source().shape.outlineWidth,11);assert.equal(source().shape.outlineColor,'#174355');
    assert.deepEqual(source().shape.motif,['wave',512,-72,30]);
    assert.equal(source().shape.radialFill,true);
    console.log('PASS 4F dual stroke and signed dash phase survive document to surface and node edits');
    assert.equal(source().shape.endWidth,5);assert.equal(source().shape.fillAngle,40);
    assert.equal(source().shape.mirror,'x');assert.ok(source().shape.geometry.anchors[0].outgoing);
    await btn('改路径').click();await panel.waitFor();await panel.getByText('线型与对称',{exact:true}).click();
    assert.ok(await panel.getByLabel('左右镜像').isChecked());await btn('取消').click();
    const actions=page.locator('.chromove-design-actions:visible').first();
    const previous=source();
    await actions.getByText('存为素材').click();await saved('路径另存为素材');
    assert.deepEqual(source(),previous);assert.equal(doc.paint.layers.at(-1).id,layer.id);
    assert.ok(Object.values(doc.paint.assets).some(asset=>asset.width===4096&&asset.height===4096));
    await btn('3D 模型').click();await uv.waitFor({state:'hidden'});
    await actions.getByText('双视图改点').click();await panel.waitFor();
    assert.ok(await panel.getByLabel('左右镜像').isChecked());await btn('取消').click();
    assert.deepEqual(errors,[]);
    console.log('PASS linked surface pen, UV edit, material pixels, undo redo, cancel and detailed gradient editing');
  }catch(error){
    console.log(await page.evaluate(()=>[document.querySelector('.surface-pen-tools')?.innerText,document.body.innerText.slice(-350)]));
    throw error;
  }
}finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}

