// SPDX-License-Identifier: GPL-3.0-only
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import {createTestRun} from './test-run-directory.mjs';
import {setTimeout as delay} from 'node:timers/promises';

await using runDirectory=await createTestRun('chromove-change-');
const data=runDirectory.path;
const socket=net.createServer().listen(0,'127.0.0.1');await once(socket,'listening');
const port=socket.address().port,base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
const server=spawn(process.execPath,['server.mjs','--port',String(port)],{cwd:new URL('..',import.meta.url),stdio:'inherit',
  env:{...process.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',PYTHONDONTWRITEBYTECODE:'1'}});
const headers={Origin:base,'Content-Type':'application/json'};
const request=(route,body)=>fetch(base+route,body===undefined?{}:{method:'POST',headers,body:JSON.stringify(body)});
async function api(route,body,status=200){
  const response=await request(route,body),value=await response.json();
  assert.equal(response.status,status,JSON.stringify(value).slice(0,400));return value;
}
async function until(read,label){
  for(let i=0;i<500;i++){const result=await read();if(result)return result;await delay(100);}
  throw Error('等待超时 '+label);
}
// Three front panels across two sets. The second set has a back-facing
// duplicate just behind the middle panel, with a separate UV island.
function shell(extra=0,png){
  const arrays=[],accessors=[],bufferViews=[],meshes=[];
  let offset=0;
  function add(array,type,bounds={}){
    const id=arrays.length;
    arrays.push(Buffer.from(array.buffer));
    bufferViews.push({buffer:0,byteOffset:offset,byteLength:array.byteLength});
    offset+=array.byteLength;
    accessors.push({bufferView:id,type,componentType:type==='SCALAR'?5123:5126,count:type==='SCALAR'?6:4,...bounds});
    return id;
  }
  function quad(x,material,start,reverse=false){
    const z=reverse?-.02:0,s=reverse?-1:1;
    const POSITION=add(new Float32Array([x,-.5,z,x+1,-.5,z,x+1,.5,z,x,.5,z]),'VEC3',{min:[x,-.5,z],max:[x+1,.5,z]});
    const NORMAL=add(new Float32Array([0,0,s,0,0,s,0,0,s,0,0,s]),'VEC3');
    const end=start+.375;
    const TEXCOORD_0=add(new Float32Array([start,1,end,1,end,0,start,0]),'VEC2');
    const indices=add(new Uint16Array(reverse?[0,2,1,0,3,2]:[0,1,2,0,2,3]),'SCALAR');
    meshes.push({primitives:[{material,indices,attributes:{POSITION,NORMAL,TEXCOORD_0}}]});
  }
  quad(-1,0,.0625);quad(0,1,.0625);quad(1,0,.5625);quad(0,1,.5625,true);
  const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0,1,2,3]}],
    nodes:meshes.map((_,mesh)=>({mesh,name:['A','B','C','Reverse'][mesh]})),meshes,
    materials:['Outer','Core'].map(name=>({name,doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[.24,.24,.24,1]}})),
    buffers:[{uri:'shell.bin',byteLength:offset}],accessors,bufferViews};
  if(extra){
    gltf.images=[{uri:'data:image/png;base64,'+png.toString('base64')}];gltf.textures=[{source:0}];
    for(let i=0;i<extra;i++){
      const material=gltf.materials.length;
      gltf.materials.push({name:'Wing'+i,pbrMetallicRoughness:{baseColorTexture:{index:0}}});
      meshes[0].primitives.push({...meshes[0].primitives[0],material});
    }
  }
  const form=new FormData();form.append('model',new Blob([JSON.stringify(gltf)]),'shell.gltf');
  form.append('attachment',new Blob([Buffer.concat(arrays)]),'shell.bin');
  return form;
}
try{
  await until(()=>fetch(base+'/api/health').then(r=>r.ok,()=>false),'临时服务');
  const {default:sharp}=await import('sharp');
  const {encodeDDS}=await import('../public/chromove-dds.mjs');
  const response=await fetch(base+'/api/projects/gltf-import?name=Shell',{method:'POST',headers:{Origin:base},body:shell()});
  let doc=await response.json();assert.equal(response.status,201,doc.error);
  const paint='/api/projects/'+doc.id+'/paint';
  const png=await sharp({create:{width:256,height:256,channels:4,background:'#ff0088'}}).png().toBuffer();
  const command=async(...operations)=>doc=await api(paint+'/commands',{revision:doc.revision,operations});
  assert.equal(doc.source.material,'Outer');
  const add={op:'add',kind:'fill',patch:{name:'Replacement'}};
  await command(add,{op:'textureSet',name:'Core',edit:add});
  const primary=()=>doc.paint.layers.at(-1),other=()=>doc.paint.textureSets.Core.layers.at(-1);
  const layer=primary().id,secondary=other().id;
  const replace=async(replaceSlot,replaceLayer,replaceChannel,revision=doc.revision,status=201)=>{
    const body=new FormData();body.append('image',new Blob([png],{type:'image/png'}),'colour.png');
    const url=base+paint+'/material-maps?'+new URLSearchParams({revision,replaceSlot,replaceLayer,replaceChannel});
    const response=await fetch(url,{method:'POST',headers:{Origin:base},body});
    const result=await response.json();assert.equal(response.status,status,JSON.stringify(result).slice(0,340));
    if(status===201){doc=result.document;assert.equal(doc.revision,revision+1);return result.uploaded[0].id;}
  };
  const prior=doc.revision,oldOther=other();
  const id=await replace('Outer',layer,'color');
  assert.equal(primary().maps.color,id);assert.deepEqual(other(),oldOther);
  await replace('Outer',layer,'roughness',prior,409);
  assert.equal(await replace('Core',secondary,'roughness'),id);
  assert.equal(other().maps.roughness,id);assert.equal(primary().maps.color,id);
  doc=await api(paint+'/undo',{revision:doc.revision});
  assert.deepEqual(other(),oldOther);assert.equal(primary().maps.color,id);
  doc=await api(paint+'/redo',{revision:doc.revision});
  assert.equal(other().maps.roughness,id);
  console.log('PASS atomic import, repeated file, slot isolation, stale rejection, undo and redo');
  const browser=await chromium.launch({executablePath:process.env.ARACHNE_BROWSER,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1520,height:970}});
    page.setDefaultTimeout(12000);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+'/paint.html?project='+doc.id);
    if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
    await page.locator('.editor-viewport[data-state=ready] > canvas').first().waitFor({timeout:45000});
    await page.locator('#layers .layer-row[data-layer-id="'+layer+'"] .layer-select').click();
    const button=page.locator('.editor-area[data-editor=properties]:visible [data-replace-map="color"]').first();
    await button.evaluate(b=>{for(let p=b.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;});
    const [file]=await Promise.all([page.waitForEvent('filechooser'),button.click({timeout:5000})]);
    const bytes=Buffer.alloc(256*256*4);for(let i=0;i<bytes.length;i+=4)bytes.set([12,72,200,110],i);
    const uploaded=page.waitForResponse(r=>r.url().includes('replaceChannel=color'));
    await file.setFiles({name:'blue_c.dds',mimeType:'application/octet-stream',buffer:Buffer.from(encodeDDS(bytes,256,256))});
    const response=await uploaded,value=await response.json();assert.equal(response.status(),201,value.error);
    doc=value.document;
    const next=primary().maps.color;
    assert.notEqual(next,id);assert.equal(other().maps.roughness,id);
    const checks=await page.evaluate(async()=>{
      const {updateScope}=await import('/texture-scope.mjs');
      const list=document.createElement('div'),caption=document.createElement('small');
      const items=Array.from({length:54},(_,i)=>{
        const el=document.createElement('input');el.type='checkbox';el.value=String(i);el.checked=true;list.append(el);return el;
      });
      const count=updateScope(list,caption).length,blocked=items[32].disabled;
      items[4].checked=false;updateScope(list,caption);
      const freed=!items[32].disabled;
      items[4].checked=true;
      return [count,blocked,freed,updateScope(list,caption).length];
    });
    assert.deepEqual(checks,[54,false,true,54]);assert.deepEqual(errors,[]);
    console.log('PASS real file chooser, DDS, 54-group selection, manual swaps');
    await command({op:'add',kind:'decal',patch:{image:next,space:'uv',rotation:27,x:.4,y:.3,scale:.15}});
    const old=primary();
    await replace('Outer',old.id,'color');assert.deepEqual(primary(),{...old,image:id});
    console.log('PASS decal transform retained');
    await page.reload();
    await page.locator('[data-area-mode=material]').click();
    await page.locator('.editor-viewport[data-state=ready]').first().waitFor({timeout:30000});
    const shelf=page.locator('.editor-area[data-editor=library]').first();
    if(!await shelf.isVisible())await page.keyboard.press('F6');
    await shelf.waitFor();
    await shelf.getByRole('tab',{name:'材质',exact:true}).click();
    await shelf.getByRole('button',{name:'从贴图创建材质预设',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'从贴图创建材质预设',exact:true});
    const files=await Promise.all(Array.from({length:39},async(_,i)=>({
      name:'bulk_'+i+'_BaseColor.png',mimeType:'image/png',
      buffer:await sharp({create:{width:32,height:32,channels:4,background:{r:i,g:106,b:149,alpha:1}}}).png().toBuffer()
    })));
    const responses=[];
    page.on('response',r=>{if(r.url().includes('/paint/material-maps?'))responses.push(r);});
    await dialog.getByLabel('导入材质贴图').setInputFiles(files);
    await until(()=>responses.length===3,'39 张手动导入');
    const parts=await Promise.all(responses.map(r=>r.json()));
    assert.deepEqual(parts.flatMap(p=>p.uploaded.map(u=>u.name)),files.map(f=>f.name));
    assert.equal(parts.at(-1).document.revision,doc.revision+3);
    assert.deepEqual(errors,[]);
    console.log('PASS 39 player images selected together, preserved file order across uploads');
  }finally{await browser.close();}
  const extra=135;
  const tile=await sharp({create:{width:16,height:16,channels:4,background:'#378bb1'}}).png().toBuffer();
  const large=await fetch(base+'/api/projects/gltf-import?name=Many',{method:'POST',headers:{Origin:base},body:shell(extra,tile)});
  let model=await large.json();assert.equal(large.status,201,model.error);
  const route='/api/projects/'+model.id+'/paint';
  const names=['Outer','Core',...Array.from({length:extra},(_,i)=>'Wing'+i)];
  const apply=(revision,names,status=200)=>api(route+'/commands',{revision,operations:[{op:'surface',names,edit:{op:'add',kind:'paint'}}]},status);
  const origin=model.revision;
  await apply(origin,[...names,'UnknownSlot'],400);
  model=await apply(origin,names);
  assert.equal(model.revision,origin+1);
  const shared=model.paint.layers.at(-1).id;
  for(const name of names.slice(1)){
    const stack=model.paint.textureSets[name];
    assert.equal(stack.layers.at(-1).id,shared);
    if(name.startsWith('Wing'))assert.ok(stack.layers.some(l=>l.maps?.color));
  }
  model=await api(route+'/undo',{revision:model.revision});
  assert.ok(!model.paint.layers.some(l=>l.id===shared));assert.equal(Object.keys(model.paint.textureSets??{}).length,0);
  model=await api(route+'/redo',{revision:model.revision});
  assert.equal(model.paint.textureSets.Wing134.layers.at(-1).id,shared);
  console.log('PASS 137 materials, 135 source maps, rejected unknown target, single shared id, one undo/redo');
}finally{
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
