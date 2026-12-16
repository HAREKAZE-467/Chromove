// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {planWork} from '../public/chromove-workbench.mjs';
import {validAction} from '../public/chromove-workbench-tools.mjs';
import {primitiveGlb} from '../primitive-model.mjs';
import {evaluateMesh,meshHistory} from '../hard-surface.mjs';
import {rows,unpack} from '../mesh-glb.mjs';
import {surfaceGaps} from '../mesh-gap.mjs';

const strand={name:'发束',color:'#546aba',position:[.2,-.45,.5],twist:20,
  sections:[{center:[0,0,0],radii:[.09,.06]},{center:[.05,0,-.3],radii:[.12,.05]},
    {center:[-.07,.03,-.65],radii:[.009,.006]}]};
const args={replaceStarter:false,parts:[strand]};
const cube=(position)=>({name:'body',shape:'cube',color:'#ffffff',position,size:[1,1,1],rotation:[0,0,0]});
test('loft validates radii, control points and starter protection before a write',()=>{
  assert.ok(validAction('chromove_loft',args));
  for(const change of [{radii:[-1,.3]},{center:[0,0,0]},{center:[0,Infinity,0]}]){
    const bad=structuredClone(args);
    Object.assign(bad.parts[0].sections[1],change);
    assert.ok(!validAction('chromove_loft',bad));
  }
  assert.throws(()=>planWork({revision:1},{},{name:'chromove_loft',args:{...args,replaceStarter:true}}));
  assert.ok(!validAction('chromove_gap',{pairs:[[1,1]]}));
});
test('lofts keep their own geometry, UV, material, placement and shape when replayed',async()=>{
  const alt=structuredClone(strand);alt.sections[1].center[0]=-.15;alt.color='#442266';
  const {body:{operation}}=planWork({},{},{name:'chromove_loft',args:{...args,parts:[strand,alt]}});
  const {bytes}=await evaluateMesh(await primitiveGlb('cube'),{operation});
  const again=await evaluateMesh(bytes,{operation:{type:'buildParts',replaceStarter:false,parts:[cube([1,0,0])]}});
  assert.deepEqual(meshHistory(again.bytes)[0].design,strand);
  const f=unpack(again.bytes),d=f.doc;
  const primitive=i=>d.meshes[d.nodes[i].mesh].primitives[0];
  assert.deepEqual(d.nodes[1].translation,[.2,.5,.45]);
  assert.notEqual(primitive(1).material,primitive(2).material);
  const get=(i,k,type='VEC3')=>rows(f,primitive(i).attributes[k],type);
  assert.notDeepEqual(get(1,'POSITION'),get(2,'POSITION'));
  assert.ok(get(1,'NORMAL').every(v=>Math.abs(Math.hypot(...v)-1)<.0001));
  assert.ok(get(1,'TEXCOORD_0','VEC2').flat().every(v=>v>0&&v<1));
  assert.equal(rows(f,primitive(1).indices,'SCALAR').length/3,2*24*12+2*22);
});
test('read-only world space surface distances distinguish gaps, overlap and reversed pairs',async()=>{
  const {bytes}=await evaluateMesh(await primitiveGlb('cube'),{operation:{type:'buildParts',replaceStarter:true,
    parts:[cube([0,0,0]),cube([0,1.25,0]),cube([0,0,.4])]}});
  const f=unpack(bytes),before=Buffer.from(bytes);
  const [forward,reverse,overlap]=surfaceGaps(f,[[0,1],[1,0],[0,2]]);
  assert.equal(forward[2],.25);assert.equal(forward[4],.25);assert.equal(reverse[4],-.25);
  assert.equal(overlap[2],0);
  assert.deepEqual(before,bytes);
  assert.throws(()=>surfaceGaps(f,[[0,999]]));
});
