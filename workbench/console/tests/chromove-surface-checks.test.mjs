import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Mesh,MeshBasicMaterial,BufferGeometry,Float32BufferAttribute} from 'three';
import {surfaceIssues} from '../public/chromove-surface-checks.mjs';
test('UV seams compare only matching physical edges and visible slots',()=>{
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute([0,0,0,1,0,0,0,1,0,1,0,0,1,1,0,0,1,0],3));
  g.setAttribute('uv',new Float32BufferAttribute([0,0,.4,0,0,.4,.6,.6,1,1,.6,1],2));
  const m=new Mesh(g,new MeshBasicMaterial());m.material.name='A';
  const data=new Uint8Array(256*256*15);
  for(let i=0;i<65536;i++){data[i*15+5]=3;if(i%256>128){data[i*15]=200;data[i*15+4]=100;}}
  const issues=[];
  const check=(slot='A',vis=true)=>surfaceIssues(m,slot,()=>vis,[],data,(u,v,label)=>issues.push(label));
  check('B');check('A',false);assert.deepEqual(issues,[]);
  check();assert.deepEqual(issues,['接缝色差风险','接缝金属度或粗糙度差异']);
  issues.length=0;data.fill(3);check();assert.deepEqual(issues,[]);
  // Both island interiors are identical. Only the edge filter touches white.
  const seam=(51*256+51)*15;
  data.fill(255,seam,seam+3);data[seam+5]=0;
  check();assert.match(issues[0],/漏色/);
  issues.length=0;data.fill(3);
  surfaceIssues(m,'A',()=>true,[{visible:true,projector:{center:[.5,0,.5],normal:[0,1,0],depth:1,size:2}}],data,(u,v,label)=>issues.push(label));
  assert.match(issues[0],/背面/);
});