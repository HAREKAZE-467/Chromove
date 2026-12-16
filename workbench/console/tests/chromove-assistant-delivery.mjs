// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import sharp from 'sharp';
import {unzipSync} from 'three/addons/libs/fflate.module.js';
import {unpack} from '../mesh-glb.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
export async function checkResult(kind,page,route,base,api,revision){
  const step=page.locator('#chromove-assistant .work-step').last();
  await step.locator('a').waitFor({timeout:3500});
  const link=await step.locator('a').getAttribute('href');
  const keys={render:'renderUrl',glb:'glbUrl',textures:'packageUrl'};
  const job=(await api(route+'/jobs')).find(j=>j[keys[kind]]===link);
  assert.ok(job&&job.status==='completed'&&job.revision===revision,'missing finished job or mismatched revision');
  const response=await fetch(base+link);
  assert.equal(response.status,200);
  const bytes=Buffer.from(await response.arrayBuffer());
  const ext={render:'png',glb:'glb',textures:'zip'}[kind];
  await writeFile('test-data/assistant-delivery.'+ext,bytes);
  console.log('ARTIFACT',kind,bytes.length,'bytes',sha(bytes),job.id);
  if(kind==='render'){
    const {data,info}=await sharp(bytes).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    assert.deepEqual([info.width,info.height],[256,256]);
    let visible=0;
    for(let i=3;i<data.length;i+=4)if(data[i]>16)visible++;
    assert.ok(visible>200&&visible<256*256);
    console.log('PNG',info.width,info.height,'visible pixels',visible);
  }else if(kind==='glb'){
    assert.equal(bytes.toString('ascii',0,4),'glTF');
    assert.equal(bytes.readUInt32LE(4),2);assert.equal(bytes.readUInt32LE(8),bytes.length);
    const {doc,bin}=unpack(bytes);
    const prim=doc.meshes.flatMap(m=>m.primitives);
    assert.ok(prim.length&&prim.every(p=>Number.isInteger(p.attributes.TEXCOORD_0)&&doc.materials[p.material]));
    assert.ok(doc.images?.length);
    for(const img of doc.images){
      const v=doc.bufferViews[img.bufferView],start=v.byteOffset??0;
      const meta=await sharp(bin.subarray(start,start+v.byteLength)).metadata();
      assert.ok(meta.width&&meta.height);
    }
    if(job.glbSha256)assert.equal(sha(bytes),job.glbSha256);
    console.log('GLB meshes',doc.meshes.length,'materials',doc.materials.length,'images',doc.images.length);
  }else{
    const zip=unzipSync(bytes),report=JSON.parse(Buffer.from(zip['project-report.json']));
    const pngs=Object.keys(zip).filter(n=>n.endsWith('.png'));
    console.log('ZIP',Object.keys(zip).join(' ').slice(0,550));
    assert.ok(pngs.length>0);
    for(const [file,digest] of Object.entries(report.fileSha256)){
      assert.equal(sha(zip[file]),digest,file);
    }
    const sizes=await Promise.all(pngs.map(async n=>(await sharp(zip[n]).metadata()).width));
    assert.ok(sizes.includes(4096));
    console.log('ZIP verified hashes',Object.keys(report.fileSha256).length,'PNG widths',sizes);
  }
}
