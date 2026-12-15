// SPDX-License-Identifier: GPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BufferGeometry,Float32BufferAttribute,Mesh,Vector3} from 'three';
import {receiverEdges} from '../public/chromove-decal-outline.mjs';

function outline(split,depth=.1){
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute([
    -1,-1,0, 1,-1,0, 1,1,0, -1,-1,0, 1,1,0, -1,1,0],3));
  geometry.setAttribute('uv',new Float32BufferAttribute(split?
    [0,0,.4,0,.4,1,.6,0,1,1,.6,1]:[0,0,1,0,1,1,0,0,1,1,0,1],2));
  const mesh=new Mesh(geometry);
  const iter=receiverEdges([{mesh,start:0,end:6}],{origin:new Vector3(0,0,.05),
    right:new Vector3(1,0,0),up:new Vector3(0,1,0),normal:new Vector3(0,0,1),limits:[.5,.5,depth]});
  return iter.next().value;
}
test('continuous chart removes the diagonal and clips the outer border',()=>{
  const edges=outline(false);
  assert.equal(edges.length,4);
  assert.ok(edges.flat(2).every(x=>x===.25||x===.75));
});
test('split UV charts retain both seam edges without bridging the gap',()=>{
  const edges=outline(true);
  assert.equal(edges.length,6);
  assert.ok(edges.every(([a,b])=>(a[0]<.5)===(b[0]<.5)));
});
test('faces outside the projector depth produce no outline',()=>assert.deepEqual(outline(true,.02),[]));
