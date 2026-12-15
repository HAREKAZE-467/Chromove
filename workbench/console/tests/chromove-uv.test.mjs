// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {primitiveGlb} from '../primitive-model.mjs';
import {unpack,writer,rows} from '../mesh-glb.mjs';
import {readUVLayout} from '../mesh-uv.mjs';
import {evaluateMesh,meshHistory} from '../hard-surface.mjs';
import {uvTopology} from '../public/uv-topology.mjs';
import {distortion,adjustLayout,signedArea} from '../public/chromove-uv-tools.mjs';
import {inspectModel,overlaps,unwrapCopy} from '../chromove-import-check.mjs';
import {reviewReplacement} from '../chromove-model-review.mjs';

const cube=await primitiveGlb('cube'),material=unpack(cube).doc.materials[0].name;
function plane(){
  const {doc,bin}=unpack(cube),out=writer(doc,bin);
  const positions=[0,0,0, 1,0,0, 1,1,0, 0,1,0];
  doc.meshes[0].primitives=[{material:0,indices:out.attribute([0,1,2,0,2,3],'SCALAR',5125),attributes:{
    POSITION:out.attribute(positions,'VEC3',5126,{arachneVertexGroups:[0,1,2,3]}),
    NORMAL:out.attribute([0,0,1,0,0,1,0,0,1,0,0,1],'VEC3',5126),
    TEXCOORD_0:out.attribute([.1,.1,.9,.1,.9,.9,.1,.9],'VEC2',5126)}}];
  return out.finish();
}
const layout=bytes=>readUVLayout(unpack(bytes),material).layout;
const mesh=bytes=>uvTopology(layout(bytes));
const apply=(bytes,method,mode,selection)=>evaluateMesh(bytes,{operation:{type:'uvAtlas',method,mode,selection,material}});

test('导入分辨共边和重叠，含超界、缺图、法线、单位及位置',()=>{
  const file=unpack(plane()),{doc,bin}=file,out=writer(doc,bin);
  assert.deepEqual(inspectModel(file).issues,[]);
  doc.images=[{uri:'missing.png'}];
  const p=doc.meshes[0].primitives[0];
  delete p.attributes.NORMAL;
  doc.nodes[0].scale=[500,500,500];
  p.attributes.TEXCOORD_0=out.attribute([0,0,1,0,1,1,.8,.2],'VEC2',5126);
  const issues=inspectModel(unpack(out.finish())).issues;
  assert.deepEqual(issues.map(i=>i.type).sort(),['法线','单位','重叠','缺图'].sort());
  assert.equal(issues.find(i=>i.type==='重叠').triangle,1);
  assert.equal(overlaps([[0,0],[0,1],[1,0]],[[1,0],[1,1],[0,1]]),false);
  p.attributes.TEXCOORD_0=out.attribute([0,0,1,0,1,1,1.1,.2],'VEC2',5126);
  assert.equal(inspectModel(unpack(out.finish())).issues.find(i=>i.type==='越界').triangle,1);
});
test('无 UV 副本展开，不动源文件和已存在的 UV',()=>{
  const {doc,bin}=unpack(cube);
  delete doc.meshes[0].primitives[0].attributes.TEXCOORD_0;
  const model=writer(doc,bin).finish(),saved=Buffer.from(model);
  const copy=unwrapCopy(model);assert.deepEqual(saved,model);
  assert.deepEqual(inspectModel(unpack(copy)).issues,[]);
  assert.throws(()=>unwrapCopy(cube),/已有 UV/);
});
test('选面切缝和对应边缝合，原位还原且重投记录覆盖全部面',async()=>{
  const bytes=plane(),result=await apply(bytes,'cut',2,[0]),split=mesh(result.bytes);
  assert.equal(split.groups[3].length,2);
  assert.ok(result.transfer.from&&result.transfer.to);
  const edge=split.edges.findIndex(e=>e.face===0&&e.ids.every(i=>[0,2].includes(split.layout[0].physical[i])));
  const sewn=await apply(result.bytes,'sew',1,[edge]);
  assert.equal(mesh(sewn.bytes).groups[3].length,1);
  assert.deepEqual(mesh(sewn.bytes).points,mesh(bytes).points);
  await assert.rejects(apply(bytes,'sew',1,[0]),/唯一对应/);
});
test('拉伸比、密度与对齐，非选区保持，拒绝翻面压扁',()=>{
  const m=mesh(plane());
  assert.ok(Math.abs(distortion([[0,0],[1,0],[0,2]],[1,1,2,1])-2)<1e-6);
  const part=m.layout[0];part.vertices[1][1]=.2;
  const [c]=adjustLayout([part],{method:'alignV',mode:0,selection:[0,1]});
  assert.equal(c[0][1],c[1][1]);assert.deepEqual(c[2],part.vertices[2]);
  assert.throws(()=>adjustLayout([part],{method:'alignU',mode:0,selection:[0,1,2]}),/翻转/);
  const d=layout(cube);d[0].vertices.slice(0,4).forEach(p=>p[0]*=.4);
  const [coords]=adjustLayout(d,{method:'density',mode:3,selection:[0,1]});
  assert.ok(Math.abs(Math.abs(signedArea(coords.slice(0,3)))-Math.abs(signedArea(coords.slice(6,9))))<1e-7);
  assert.deepEqual(coords.slice(12),d[0].corners.slice(12).map(i=>d[0].vertices[i]));
});
test('外部 UV 导入保留参数栈，后续仍能修改盖板',async()=>{
  const inset={node:0,primitive:0,type:'inset',mm:50,triangles:[0]};
  const {bytes}=await evaluateMesh(cube,{operation:inset});
  const f=unpack(bytes),attr=f.doc.meshes[0].primitives[0].attributes,out=writer(f.doc,f.bin);
  attr.TEXCOORD_0=out.attribute(rows(f,attr.TEXCOORD_0,'VEC2').map(([u,v])=>[u*.9,v*.9]).flat(),'VEC2',5126);
  const incoming=out.finish(),review=await reviewReplacement(bytes,incoming,{revision:1});
  assert.ok(review.report.canApply,review.report.reasons.join(' '));
  const result=await reviewReplacement(bytes,incoming,{revision:1,apply:review.report.token});
  assert.deepEqual(meshHistory(result.bytes),meshHistory(bytes));
  assert.deepEqual(mesh(result.bytes).points,mesh(incoming).points);
  const updated=await evaluateMesh(result.bytes,{operation:{...inset,mm:60},index:0});
  assert.equal(meshHistory(updated.bytes)[0].mm,60);
});
