import test from 'node:test';
import assert from 'node:assert/strict';
import {loftMesh} from '../mesh-loft.mjs';
import {previewGeometry} from '../mesh-preview.mjs';
import {meshChunks,readMesh} from '../public/mesh-wire.mjs';
test('binary preview matches legacy arrays, cap normals, affected triangles and multiple materials',()=>{
  const m=loftMesh({sections:[[0,0,0,60,40],[10,5,40,50,32],[20,0,80,10,12]],segments:24,count:8,position:[0,0,0],twist:30,cap:true});
  m.affected=new Set([m.faces.get(0),m.faces.get(m.faces.size-1)]);
  const old=previewGeometry(m,true),part=previewGeometry(m,'binary32');
  const wire=Buffer.concat(meshChunks({parts:[{...part,materialName:'蒙版'},{...part,node:1}],paintLayers:['A']}));
  const frame=Uint8Array.from(wire).buffer,result=readMesh(frame);
  assert.deepEqual(result.paintLayers,['A']);
  assert.equal(result.parts[0].materialName,'蒙版');
  for(const p of result.parts)for(const k of ['positions','uvs','normals','indices','affected']){
    assert.equal(p[k].buffer,frame);
    assert.deepEqual(Buffer.from(p[k].buffer,p[k].byteOffset,p[k].byteLength),Buffer.from(old[k],'base64'));
  }
  assert.throws(()=>readMesh(frame.slice(0,-4)));
  assert.throws(()=>readMesh(frame.slice(0,2)));
  result.parts[1].indices[0]=0xffffffff;
  assert.throws(()=>readMesh(frame));
});