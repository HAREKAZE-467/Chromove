// SPDX-License-Identifier: GPL-3.0-only
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import {createTestRun} from './test-run-directory.mjs';
import {setTimeout as delay} from 'node:timers/promises';

if(process.argv.length<3)throw Error('请指定本机测试载具 ID');
await using runDirectory=await createTestRun('chromove-bound-');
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
try{
  await until(()=>fetch(base+'/api/health').then(r=>r.ok,()=>false),'临时服务');
  const execute=promisify(execFile);
  const run=async(exe,...args)=>JSON.parse((await execute(path.resolve(exe),args,{windowsHide:true,maxBuffer:16<<20,encoding:'utf8'})).stdout);
  const game=(await run('arachne-paint-tools.exe','wt-local')).installations.find(hit=>hit.status==='installed');
  assert.ok(game);
  const items=(await run('chromove-wt.exe','catalog',game.root)).items;
  const cache=path.join(data,'dxp.json');
  for(const [index,id] of process.argv.slice(2).entries()){
    const item=items.find(row=>row.units?.includes(id))??items.find(row=>row.model===id);
    assert.ok(item,'No match for '+id);
    const dir=path.join(data,String(index));
    const report=await run('chromove-wt.exe','build',game.root,item.group+'/'+item.pack+'.grp',item.model,item.token,dir,cache);
    const bytes=fs.readFileSync(path.join(dir,'surface.glb'));
    const header=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
    const bindings=header.extras.chromoveWtBindings;
    assert.equal(bindings.length,report.slots.length);
    const all=[...report.slots,...report.display];
    assert.equal(header.materials.length,all.length);
    for(const slot of all){
      const mat=header.materials.find(m=>m.name===slot.slot);
      assert.ok(mat);
      assert.equal(!!mat.pbrMetallicRoughness.baseColorTexture,slot.colorLoaded);
      assert.equal(!!mat.normalTexture,slot.normalLoaded);
    }
    const params=new URLSearchParams({name:id.slice(0,60),template:'game',material:'0',projectTemplate:'texture',wt:JSON.stringify({id,embedded:true})});
    const response=await fetch(base+'/api/projects/model-import?'+params,{method:'POST',headers:{Origin:base,'Content-Type':'model/gltf-binary',Connection:'close'},body:bytes});
    let doc=await response.json();assert.equal(response.status,201,doc.error);
    assert.deepEqual(doc.paint.wtBinding.slots,bindings);
    const route='/api/projects/'+doc.id+'/paint',names=bindings.map(([s])=>s);
    assert.equal(names.length,all.filter(row=>row.color).length);
    const view=await api(route+'/render-objects');
    for(const part of all)assert.ok(Object.hasOwn(view.textureSlots,part.slot));
    const start=doc.revision;
    doc=await api(route+'/commands',{revision:start,operations:[{op:'surface',names,edit:{op:'add',kind:'paint'}}]});
    assert.equal(doc.revision,start+1);
    const key=doc.paint.layers.at(-1).id;
    for(const row of report.slots){
      const stack=row.slot===doc.source.material?doc.paint:doc.paint.textureSets[row.slot];
      assert.equal(stack.layers.at(-1).id,key);
      if(!row.valid){
        const {default:sharp}=await import('sharp');
        const file=await sharp({create:{width:64,height:64,channels:4,background:'#df3527'}}).png().toBuffer();
        const form=new FormData();form.append('image',new Blob([file],{type:'image/png'}),'tile.png');
        const layer=stack.layers.find(l=>l.maps?.color);
        const params=new URLSearchParams({revision:doc.revision,replaceSlot:row.slot,replaceLayer:layer.id,replaceChannel:'color'});
        const response=await fetch(base+route+'/material-maps?'+params,{method:'POST',headers:{Origin:base},body:form});
        const result=await response.json();assert.equal(response.status,201,result.error);
        const shown=await api(route+'/commands',{revision:result.document.revision,operations:[{op:'textureSet',name:row.slot,
          edit:{op:'update',id:layer.id,patch:{visible:true}}}]});
        const live=await request(route+'/live',{revision:shown.revision,textureSet:row.slot,resolution:256,format:'pbr8'});
        if(!live.ok)throw Error(row.slot+' '+await live.text());
        const bytes=new Uint8Array(await live.arrayBuffer());
        assert.equal(bytes.length,256*256*15);
        assert.deepEqual([...bytes.subarray(0,3)],[223,53,39]);
        const hidden=await api(route+'/undo',{revision:shown.revision});
        doc=await api(route+'/undo',{revision:hidden.revision});
        console.log('PASS tiled 2D replacement RGB and undo',row.slot);
      }
      if(row.colorLoaded)assert.ok(stack.layers.some(l=>l.maps?.color),'missing t0 '+row.slot);
      if(row.normalLoaded)assert.ok(stack.layers.some(l=>l.maps?.normal),'missing t2 '+row.slot);
    }
    doc=await api(route+'/undo',{revision:doc.revision});assert.equal(Object.keys(doc.paint.textureSets??{}).length,0);
    console.log('PASS',id,'materials',all.length,'t0',all.filter(s=>s.colorLoaded).length,'t2',all.filter(s=>s.normalLoaded).length,'linked',names.length,'wrapped',report.wrapped,'one undo');
  }
}finally{
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
