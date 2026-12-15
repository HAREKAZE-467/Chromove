// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {uiChannel,replayActive} from '../ui-channel.mjs';

test('a project has one opted-in writer, with read access and explicit cancellation',async()=>{
  const id='replay-test';
  let busy=true;
  const messages=[];
  async function send(operation,data={}){
    const res=new EventEmitter();
    const req={method:operation==='connect'?'GET':'POST',headers:{'x-arachne-client':'arachne-cli'},url:'/ui?ticket='+data.ticket};
    res.writeHead=status=>res.status=status;
    res.write=text=>messages.push(JSON.parse(text.slice(6)));
    await uiChannel({req,res,id,operation,body:async()=>data,reserved:()=>busy,
      send:(response,status,value)=>Object.assign(response,{status,value})});
    return res;
  }
  const invite=(await send('invite')).value;
  const page=await send('connect',invite);
  try{
    const {token}=messages.shift();
    assert.equal((await send('run',{action:'run'})).status,409);
    assert.equal((await send('run',{action:'resume'})).status,409);
    const query=await send('run',{action:'query'});
    assert.equal(replayActive(id),false);
    const reply=key=>send('result',{key,token,result:{passed:true}});
    await reply(messages.shift().key);
    assert.equal(query.value.passed,true);
    busy=false;
    const pending=await send('run',{action:'run'});
    const {key}=messages.shift();
    assert.equal(replayActive(id),true);
    assert.equal(replayActive('another-project'),false);
    assert.equal((await send('run',{action:'run'})).status,409);
    assert.equal((await reply('expired')).status,409);
    assert.equal((await send('run',{action:'cancel'})).status,200);
    assert.deepEqual(messages.shift(),{cancel:key});
    assert.equal(replayActive(id),true);
    await send('result',{key,token,result:{passed:false}});
    assert.equal(pending.value.passed,false);
    assert.equal(replayActive(id),false);
    const resumed=await send('run',{action:'resume'});
    page.emit('close');
    assert.equal(resumed.value.passed,false);
    assert.equal((await send('connect',invite)).status,403);
  }finally{page.emit('close');}
  assert.equal(replayActive(id),false);
});
