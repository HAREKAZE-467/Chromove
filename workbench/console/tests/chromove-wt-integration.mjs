import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('chromove-wt-dds-');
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
  let doc=await api('/api/projects',{workflowType:'pbr_paint',name:'DDS 通道检查',modelTemplate:'plane'},201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  doc=await api(paint+'/commands',{revision:doc.revision,operations:[
    {op:'add',kind:'fill',patch:{name:'测试底色',channels:{color:true,roughness:true,metallic:true},values:{color:'#386d87',metallic:.2,roughness:.6}}}
  ]});
  const job=await api(paint+'/preview',{revision:doc.revision,requestId:crypto.randomUUID()},202);
  await until(async()=>{
    const j=await api(route+'/jobs/'+job.id);
    if(j.status==='failed')throw Error(j.error);
    return j.status==='completed';
  },'4K 合成');
  browser=await chromium.launch({executablePath:process.env.ARACHNE_BROWSER,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1580,height:1000}}),errors=[];
  page.on('pageerror',error=>{errors.push(error.message);console.error(error);});
  page.on('console',msg=>{if(msg.type()==='error')console.log(msg.text().slice(0,320));});
  await page.goto(base+'/paint.html?project='+doc.id);
  page.setDefaultTimeout(20000);
  if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
  await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:35000});
  await page.locator('#open-delivery').evaluate(b=>b.click());
  await page.locator('[data-export=game]').click();
  const wt=key=>page.locator('[data-wt="'+key+'"]');
  try{
    await wt('name').fill('studio_sample');
    await wt('options').locator('summary').click();
    const heightField=await wt('height').boundingBox();assert.ok(heightField?.width>=36,'高度输入应可见');
    await wt('inspect').click();
    await until(async()=>{const s=await wt('status').innerText();if(/失败|无法|缺少|无效|错误/.test(s))throw Error(s);return s.includes('预览完成');},'材质预览');
    assert.equal(await wt('tiles').locator('canvas').count(),6);
    await page.screenshot({path:'test-data/chromove-dds.png'});
    const download=page.waitForEvent('download',{timeout:60000});await wt('save').click();
    const item=await download;
    assert.equal(item.suggestedFilename(),'studio_sample.zip');
    const {readFile}=await import('node:fs/promises');
    const archive=await readFile(await item.path());
    const {inflateRawSync,crc32}=await import('node:zlib');
    const files=new Map();
    for(let o=0;archive.readUInt32LE(o)===0x04034b50;){
      const size=archive.readUInt32LE(o+18),n=archive.readUInt16LE(o+26);
      const start=o+30+n;
      const file=archive.toString('utf8',o+30,start),bytes=inflateRawSync(archive.subarray(start,start+size));
      assert.equal(crc32(bytes),archive.readUInt32LE(o+14));files.set(file,bytes);
      o=start+size;
    }
    assert.deepEqual([...files.keys()],['studio_sample_c.dds','studio_sample_n.dds','studio_sample.blk']);
    const blk=files.get('studio_sample.blk').toString();
    for(const key of ['c','n']){
      const file='studio_sample_'+key+'.dds',bytes=files.get(file);
      assert.ok(blk.includes('to:t="'+file+'"'));
      assert.equal(bytes.toString('ascii',0,4),'DDS ');
      assert.equal(bytes.readUInt32LE(12),4096);assert.equal(bytes.readUInt32LE(16),4096);
      assert.equal(bytes.readUInt32LE(28),13);
      const pos=128+4*(4096*2048+2048);
      const bgra=Array.from(bytes.subarray(pos,pos+4));
      console.log(file,bgra);
      if(key==='c')assert.deepEqual(bgra,[135,109,56,255]);
      else assert.ok(bgra.every((v,i)=>Math.abs(v-[51,128,102,128][i])<=1));
    }
    // Replace only the roughness of a saved reference. Test the actual file
    // input and inspect a preview pixel for each packed component.
    await wt('metal').uncheck();await wt('normal').uncheck();
    await wt('inspect').click();
    await until(async()=>/请选择|先选择/.test(await wt('status').innerText()),'缺少参考图提示');
    const synthetic=files.get('studio_sample_n.dds');
    synthetic.writeUInt32LE(0x51122334,128+4*(4096*2048+2048));
    const {writeFile}=await import('node:fs/promises');
    const file=data+'/reference_n.dds';await writeFile(file,synthetic);
    await wt('base').setInputFiles(file);
    await wt('inspect').click();
    await until(async()=>/预览完成/.test(await wt('status').innerText()),'保留通道回读');
    const channels=await wt('tiles').locator('canvas').evaluateAll(nodes=>nodes.slice(2).map(c=>c.getContext('2d').getImageData(96,96,1,1).data[0]));
    assert.deepEqual(channels,[102,35,52,81]);
    await wt('material').uncheck();await wt('inspect').click();
    await until(async()=>/预览完成/.test(await wt('status').innerText()),'仅颜色预览');
    assert.equal(await wt('tiles').locator('canvas').count(),2);
    assert.equal((await api(route)).revision,doc.revision);
    assert.deepEqual(errors,[]);
    console.log('PASS 4K game DDS, six previews, mip count, BLK, ZIP, CRC and decoded colour/material values');
  }catch(error){
    console.log('status',await wt('status').textContent());
    await page.screenshot({path:'test-data/dds-fail.png'});throw error;
  }
}finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}


