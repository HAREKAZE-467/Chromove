// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {compute,stopCompute,computeAgentPlan} from '../native-compute.mjs';
import {createNativeChannel} from '../project-storage-worker.mjs';

const checks={project:'p',revision:0,expected:0,transform:true,changes:[{
  slot:'s',id:'u',before:{x:.4,y:.1,scale:1},after:{x:.4,y:.1,scale:1},
  movement:{delta:[.1,0,0],scaleBy:2}}]};
const fixtures=[['design-check',checks],['design-index',{id:'p',revision:3,paint:{layers:Array.from({length:48},(_,i)=>({kind:'fill',id:'L'+i})),assets:{}}}]];
const direct=createNativeChannel('compute-worker');
try{
  const request=(cmd,obj)=>direct.call(cmd,JSON.stringify(obj),5000);
  assert.equal(request('project-storage',{})[0],1);
  assert.equal(request('design-check',{...checks,expected:8})[0],1);
  assert.equal(request('design-check',checks)[0],0);
  assert.throws(()=>compute('project-storage',{}));
  for(const [cmd,obj] of fixtures){
    process.env.CHROMOVE_DISABLE_COMPUTE_WORKER='1';
    const expected=compute(cmd,obj);
    delete process.env.CHROMOVE_DISABLE_COMPUTE_WORKER;
    assert.deepEqual(compute(cmd,obj),expected);
    const times=[];
    for(let i=0;i<15;i++){
      global.gc?.();
      const t=performance.now(),actual=compute(cmd,obj);
      times.push(performance.now()-t);
      assert.deepEqual(actual,expected);
    }
    console.log(cmd,'warm median ms',times.toSorted((a,b)=>a-b)[7].toFixed(3));
    stopCompute();
    assert.deepEqual(compute(cmd,obj),expected);
  }
  const plans=await Promise.all(Array.from({length:12},(_,revision)=>computeAgentPlan({revision,name:'chromove_project',args:{operation:'undo'}})));
  plans.forEach((p,i)=>{assert.equal(p.revision,i);assert.equal(p.route,'undo');});
  await assert.rejects(computeAgentPlan({revision:0,name:'bad',args:{}}));
  assert.equal((await computeAgentPlan({revision:2,name:'chromove_project',args:{operation:'redo'}})).route,'redo');
  console.log('PASS bounded pure compute, failure isolation, restart, one-shot parity');
}finally{direct.stop();stopCompute();}
