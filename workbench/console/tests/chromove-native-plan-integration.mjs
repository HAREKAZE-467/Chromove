// SPDX-License-Identifier: GPL-3.0-only
// Offline parity: no project, model provider, server or credentials.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {Euler,Matrix4,Vector3} from 'three';
import {workbenchAction} from '../public/uv-selection-geometry.mjs';
import {planWork} from '../public/chromove-workbench.mjs';
const cli=process.env.CHROMOVE_CLI||fileURLToPath(new URL(process.platform==='win32'?'../arachne.exe':'../arachne',import.meta.url));
function native(name,args,bindings=[],asset=null,valid=true){
  const q={revision:17,name,args,bindings,asset};
  const r=spawnSync(cli,['--json','agent-plan'],{input:JSON.stringify(q),encoding:'utf8',windowsHide:true});
  if(r.error)throw r.error;
  if(!valid){
    assert.notEqual(r.status,0);
    assert.throws(()=>workbenchAction(name,args,bindings,asset));
    return;
  }
  assert.equal(r.status,0,r.stderr);
  const {revision,...plan}=JSON.parse(r.stdout);
  assert.equal(revision,17);
  const wasm=workbenchAction(name,args,bindings,asset);
  if(name==='chromove_transform'){
    const m=plan.body.matrix;
    assert.equal(plan.route,'model-step');
    assert.deepEqual(plan.body.targets,[{id:args.node}]);
    const ref=new Matrix4().makeRotationFromEuler(new Euler(...args.rotation.map(x=>x*Math.PI/180),'XYZ'))
      .scale(new Vector3(...args.scale)).multiply(new Matrix4().makeTranslation(...args.pivot.map(x=>-x)))
      .premultiply(new Matrix4().makeTranslation(...args.pivot.map((x,i)=>x+args.offset[i]))).toArray();
    assert.equal(m.length,16);
    for(let i=0;i<16;i++){
      assert.ok(Math.abs(m[i]-ref[i])<1e-9);
      assert.ok(Math.abs(m[i]-wasm.body.matrix[i])<1e-9);
    }
  }else assert.deepEqual(plan,wasm);
  return plan;
}
const transform={node:32,rotation:[-17,103,267],pivot:[.3,-12,32],offset:[6,-7,5],scale:[.11,22,3.2]};
for(const rotation of [transform.rotation,[0,0,0],[90,-90,180],[360,360,-360]])native('chromove_transform',{...transform,rotation});
const bindings=[[1,'金属'],[0,'body']],doc={paint:{assets:{skip:{purpose:'selection'},img:{}}}};
const scene={names:['body','金属'],slots:{body:{},金属:{}}};
const fill={slot:1,color:'#ffAB04',metallic:.1,roughness:.9};
const args={fills:[fill,{...fill,slot:0}]},pic={asset:0,slots:[1,0],x:.4,y:.2,scale:.3};
for(const [name,a,image] of [['chromove_paint',args,null],['chromove_decal',pic,[0,'img']]]){
  const plan=native(name,a,bindings,image);
  assert.deepEqual(planWork(doc,scene,{name,args:a}),plan);
  assert.deepEqual(plan.body.operations.map(o=>o.name),['金属','body']);
}
native('chromove_transform',{...transform,scale:[1,0,1]},[],null,false);
native('chromove_paint',{fills:[fill,fill]},bindings,null,false);
native('chromove_paint',args,[[0,'same'],[1,'same']],null,false);
native('chromove_paint',{fills:[{...fill,roughness:2}]},bindings.slice(0,1),null,false);
native('chromove_decal',pic,bindings,[1,'img'],false);
console.log('PASS native and WASM planning, XYZ/pivot, PBR, UV decals, binding and range guards');
