// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import {createTestRun} from './test-run-directory.mjs';
import {setTimeout as delay} from 'node:timers/promises';

await using runDirectory=await createTestRun('chromove-4p-');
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
import {chromium} from 'playwright-core';
try{
  await until(()=>fetch(base+'/api/health').then(r=>r.ok,()=>false),'临时服务');
  let doc=await api('/api/projects',{workflowType:'pbr_paint',name:'统一命令',modelTemplate:'plane'},201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  const commands=async(...operations)=>{doc=await api(paint+'/commands',{revision:doc.revision,operations});};
  const png='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVR4nO3OMQ0AIBAEsFeCKQwxnQjMQnDAQMLSoXsryXqpzX5rHCUgICAgICAgICAgICAgIPA7sAHTJVpIv2mwBwAAAABJRU5ErkJggg==';
  const asset=await api(paint+'/assets',{revision:doc.revision,name:'图标.png',data:png},201);doc=asset.document;
  const image=asset.asset.id;
  await commands(...Array.from({length:5},(_,i)=>({op:'add',kind:'decal',patch:{
    name:'标识 '+(i+1),space:'uv',image,x:.1+.2*i,y:.5,scale:.11+i*.006,rotation:10*i,
    maskEnabled:true,maskBase:.55+i*.1,opacity:1-i*.05,values:{color:'#efb643',roughness:.15*i,metallic:.9}}})));
  const {prepare}=await import('../public/chromove-workbench-actions.mjs');
  const {validAction}=await import('../public/chromove-workbench-tools.mjs');
  const plan=(name,args)=>api(paint+'/agent-plan',{revision:doc.revision,name,args});
  const execute=(p,client='chromove-assistant')=>fetch(base+paint+'/commands',{method:'POST',
    headers:{...headers,'x-arachne-client':client},body:JSON.stringify({revision:p.revision,...p.body})});
  async function run(p){
    const r=await execute(p),v=await r.json();assert.ok(r.ok,v.error);doc=v;
  }
  await commands({op:'group',ids:doc.paint.layers.slice(0,2).map(l=>l.id)});
  const group=doc.paint.layers.find(l=>l.kind==='group');
  const args={operation:'create',layer:doc.paint.layers.indexOf(group)};
  assert.ok(!validAction('chromove_component',{...args,commands:[]}));
  const create=await plan('chromove_component',args);
  assert.deepEqual(create.body.operations,[{op:'component',action:'create',id:group.id}]);
  await run(create);
  const byAgent=structuredClone(doc.paint.designSystem);
  doc=await api(paint+'/undo',{revision:doc.revision});
  await commands({op:'component',action:'create',id:group.id});
  assert.deepEqual(doc.paint.designSystem,byAgent);
  await run(await plan('chromove_component',{...args,operation:'copy'}));
  const inspect=async kind=>(await prepare(doc,{names:[]},{name:'chromove_index',args:{kind,offset:0,slot:0}})).data;
  assert.equal((await inspect('components'))[0],2);
  await run(await plan('chromove_save_plan',{operation:'branch',label:'样式二'}));
  assert.equal((await inspect('plans'))[0],2);
  await run(await plan('chromove_copy_layer',{plan:0,layer:0}));
  const stale=await plan('chromove_plan',{operation:'open',plan:0});
  const hold=hold=>api(route+'/tasks',{revision:doc.revision,action:'external-hold',hold});
  await hold(true);
  for(const client of ['chromove-assistant','arachne-cli'])assert.equal((await execute(stale,client)).status,409);
  await commands({op:'update',id:group.id,patch:{opacity:.61}});
  await hold(false);
  assert.equal((await execute(stale)).status,409);
  const res=await request(paint+'/material-events');
  const stream=res.body.getReader();
  let events='';
  for(let i=0;i<3&&!events.includes('event: journal');i++)events+=new TextDecoder().decode((await stream.read()).value);
  await stream.cancel();
  assert.match(events,/工作台助手/);assert.match(events,/关联复制/);assert.match(events,/暂停外部写入/);
  assert.ok(!events.includes('样式二'));
  console.log('PASS 4P Rust agent planner, identical manual graph, anonymous indices, takeover, stale rejection, local receipt');
}finally{
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
