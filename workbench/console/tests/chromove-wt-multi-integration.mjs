import assert from 'node:assert/strict';
import {createTestRun} from './test-run-directory.mjs';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
await using runDirectory=await createTestRun('chromove-wt-multi-');
const data=runDirectory.path;
const socket=net.createServer().listen(0,'127.0.0.1');
await once(socket,'listening');
const port=socket.address().port,base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
const server=spawn(process.execPath,[...(process.env.CHROMOVE_ACCEPT_STAGE?[
  '--import',new URL('./chromove-offline-host.mjs',import.meta.url).href,
  '--import',new URL('./chromove-stage-guard.mjs',import.meta.url).href]:[]),'server.mjs','--port',String(port)],{cwd:process.env.CHROMOVE_ACCEPT_STAGE||new URL('..',import.meta.url),stdio:'inherit',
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
  await page.locator('[data-export=game]').click();
  const wt=key=>page.locator('[data-wt="'+key+'"]');
  try{
    await wt('all').check();await wt('name').fill('panelA');
    const select=id=>page.locator('[data-wt=list] button[data-slot="'+id+'"]').click();
    await select('Latch');assert.equal(await page.locator('#delivery-preview-slot').inputValue(),'Latch');
    assert.equal(await wt('name').inputValue(),'');
    await wt('name').fill('PANELA');
    assert.match(await wt('summary').innerText(),/重复|重名/);
    await wt('name').fill('panelB');await wt('material').uncheck();
    await wt('advanced').locator('summary').click();
    await wt('damage').check();
    await select('Shell');assert.equal(await wt('name').inputValue(),'panelA');
    assert.equal(await wt('material').isChecked(),true);assert.equal(await wt('damage').isChecked(),false);
    await wt('fixed').check();
    assert.match(await wt('manifest').textContent(),/panelB_c_dmg.*dds/);
    assert.match(await wt('save').innerText(),/生成 4K/);
    // Lose the HTTP response after the server has created the preview. A retry
    // must keep its request id so that the server can return the same job.
    await page.evaluate(()=>{
      const original=window.fetch;
      window.previewAttempts=[];
      window.fetch=async(url,options)=>{
        const response=await original(url,options);
        if(new URL(url,location.href).pathname.endsWith('/paint/preview')&&options?.method==='POST'){
          window.previewAttempts.push(JSON.parse(options.body).requestId);
          if(window.previewAttempts.length===1&&response.ok){
            await response.arrayBuffer();
            throw new TypeError('Failed to fetch');
          }
        }
        return response;
      };
    });
    await wt('save').click();
    await page.waitForFunction(()=>window.previewAttempts.length===2);
    const attempts=await page.evaluate(()=>window.previewAttempts);
    assert.ok(attempts[0]);assert.equal(attempts[0],attempts[1]);
    await wt('cancel').click();assert.match(await wt('status').innerText(),/取消/);
    await until(async()=>!(await wt('inspect').isDisabled()),'4K 合成');
    const template='name:t="user"\nset_tex { from:t="panelA_c*" to:t="design.tga" param:t="camo_skin_tex" }\n'+
      'replace_tex{from:t="panelA_n*" to:t="surface.dds"}\n'+
      'replace_tex{from:t="panelB_c_dmg*" to:t="detail.dds"}\n'+
      'replace_tex{from:t="trim*" to:t="trim.dds"}';
    await wt('template').fill(template+'\nreplace_tex{from:t="panelA_c*" to:t="wrong.dds"}');
    await until(async()=>/不同映射/.test(await wt('summary').innerText()),'模板冲突阻止导出');
    await wt('conflicts').getByText(/design.tga/).click();
    await until(async()=>/trim.dds/.test(await wt('summary').innerText()),'冲突已解决');
    await wt('import').setInputFiles({name:'two_sets.blk',mimeType:'text/plain',buffer:Buffer.from(template)});
    await until(async()=>(await wt('summary').innerText()).includes('trim.dds'),'缺失条目检查');
    const {encodeDDS}=await import('../public/chromove-dds.mjs');
    const extra=encodeDDS(new Uint8Array([88,99,111,255]),1,1);
    await wt('extras').setInputFiles({name:'trim.dds',mimeType:'application/octet-stream',buffer:Buffer.alloc(0)});
    await until(async()=>(await wt('summary').innerText()).includes('空文件'),'拒绝空贴图');
    await wt('extras').setInputFiles({name:'trim.dds',mimeType:'application/octet-stream',buffer:Buffer.from(extra)});
    await until(async()=>(await wt('summary').innerText()).includes('4 张 DDS'),'四张 DDS');
    await wt('advanced').locator('summary').click();await wt('summary').click();
    await page.screenshot({path:'test-data/chromove-wt-multi.png'});
    const download=page.waitForEvent('download',{timeout:60000});await wt('save').click();
    const item=await download;
    assert.equal(item.suggestedFilename(),'two_sets.zip');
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
    assert.deepEqual([...files.keys()],['design.dds','surface.dds','detail.dds','trim.dds','two_sets.blk']);
    const blk=files.get('two_sets.blk').toString();
    assert.ok(blk.includes('set_tex{')&&blk.includes('param:t="camo_skin_tex"')&&!blk.includes('.tga'));
    assert.ok(blk.includes('panelB_c_dmg*'));assert.deepEqual([...files.get('trim.dds')],[...extra]);
    const pos=128+4*(4096*2048+2048);
    const pixel=file=>Array.from(files.get(file).subarray(pos,pos+4));
    assert.deepEqual(pixel('design.dds'),[135,109,56,255]);
    assert.deepEqual(pixel('detail.dds'),[56,115,206,255]);
    assert.ok(pixel('surface.dds').every((v,i)=>Math.abs(v-[51,128,102,128][i])<=1));
    assert.equal((await api(route)).revision,doc.revision);assert.deepEqual(errors,[]);
    let droppedFile=false;
    await page.route('**/jobs/*/files/paint/**',async route=>{
      if(!droppedFile){droppedFile=true;await route.abort('failed');}
      else await route.continue();
    });
    const templateDownload=page.waitForEvent('download',{timeout:90000});
    await wt('templateZip').click();
    const wtItem=await templateDownload;
    assert.equal(wtItem.suggestedFilename(),'two_sets-UserSkins.zip');
    assert(droppedFile);
    const nested=await readFile(await wtItem.path());
    const folderFiles=[];
    for(let o=0;nested.readUInt32LE(o)===0x04034b50;){
      const size=nested.readUInt32LE(o+18),n=nested.readUInt16LE(o+26);
      const start=o+30+n,file=nested.toString('utf8',o+30,start);
      folderFiles.push(file);
      const bytes=inflateRawSync(nested.subarray(start,start+size));
      assert.equal(crc32(bytes),nested.readUInt32LE(o+14));
      assert(bytes.equals(files.get(file.slice('two_sets/'.length))));
      o=start+size;
    }
    assert.deepEqual(folderFiles,[...files.keys()].map(f=>'two_sets/'+f));
    await page.unroute('**/jobs/*/files/paint/**');
    console.log('PASS WT template folder, lost job response and interrupted file transfer');
    // Use files on disk: the browser driver only accepts buffers up to 50 MiB.
    const {writeFile}=await import('node:fs/promises');
    const {join}=await import('node:path');
    await wt('advanced').locator('summary').click();
    const load=async file=>{
      const path=join(data,file);
      await writeFile(path,files.get(file));
      await wt('readback').setInputFiles(path);
    };
    await select('Shell');
    await load('detail.dds');
    await until(async()=>/映射不符/.test(await wt('status').innerText()),'拒绝错误贴图组');
    assert.equal((await api(route)).revision,doc.revision);
    for(const [target,file] of [['Shell','design.dds'],['Latch','detail.dds']]){
      await select(target);
      const before=await api(route);
      await load(file);
      await until(async()=>/已回贴到/.test(await wt('status').innerText()),'回贴 '+file);
      const after=await api(route);
      assert.equal(after.revision,before.revision+1);
      const stack=target===after.source.material?after.paint:after.paint.textureSets[target];
      const layer=stack.layers.find(l=>l.name.startsWith('DDS 回贴'));
      assert.ok(layer.maps.color&&layer.maps.alpha);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS DDS import, mapping check, atomic color and alpha layers');
    console.log('PASS independent slot settings, cancel, template merge, supplemental DDS, two 4K sets, BLK references and verified ZIP');
    if(process.env.CHROMOVE_ACCEPT_STAGE){
      let current=await api(route);
      const slots=[current.source.material,'Latch'];
      const layers=(doc,i)=>i?doc.paint.textureSets.Latch.layers:doc.paint.layers;
      const count=slots.map((_,i)=>layers(current,i).length);
      const inSlot=(i,edit)=>i?{op:'textureSet',name:'Latch',edit}:edit;
      const commit=async operations=>{
        const revision=current.revision;
        current=await api(paint+'/commands',{revision,operations});
        assert.equal(current.revision,revision+1);
      };
      const names=Array.from({length:16},(_,n)=>'连续测试 '+n);
      await commit(names.map((name,n)=>inSlot(n%2,{op:'add',kind:'fill',patch:{
        name,opacity:.1,channels:{color:true,metallic:false,roughness:false},values:{color:n%2?'#ec7b48':'#4185b8',metallic:0,roughness:.5}
      }})));
      const ids=names.map((name,n)=>layers(current,n%2).find(l=>l.name===name).id);
      for(let round=0;round<5;round++){
        const opacity=round%2 ? .25 : .75;
        for(const [n,id] of ids.entries())await commit([inSlot(n%2,{op:'update',id,patch:{opacity}})]);
        const saved=await api(route);
        assert.equal(saved.revision,current.revision);
        for(const [i,textureSet] of slots.entries()){
          const stack=layers(saved,i);
          assert.equal(stack.length,count[i]+8);
          for(const [n,id] of ids.entries())if(n%2===i)assert.equal(stack.find(l=>l.id===id).opacity,opacity);
          const response=await fetch(base+paint+'/live',{method:'POST',headers,
            body:JSON.stringify({revision:saved.revision,textureSet,resolution:512,format:'pbr8'})});
          assert.equal(response.status,200);
          assert.ok((await response.arrayBuffer()).byteLength>=512*512*4);
        }
      }
      assert.deepEqual(errors,[]);
      console.log('PASS 16 layers across two sets, 80 consecutive edits, 5 persisted readbacks and 10 live previews');
    }
  }catch(error){
    console.log('status',await wt('status').textContent());
    await page.screenshot({path:'test-data/multi-fail.png'});throw error;
  }
}finally{
  try{await browser?.close();}finally{
    if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
  }
}



