// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {inspectSkin} from '../public/skin-readback.mjs';
import {checkedArchive} from '../public/chromove-wt-archive.mjs';

const blk='replace_tex { from:t="Hull_c*" to:t="Hull_c.dds" }';
const binding={side:4,textureSets:[{slot:'Hull',expected:{color:'Hull_c.dds'}}]};
function bc3(change){
  const bytes=new Uint8Array(128+3*16),v=new DataView(bytes.buffer);
  for(const [offset,n] of [[0,0x20534444],[4,124],[8,0xa1007],[12,4],[16,4],[20,16],[28,3],[76,32],[80,4],[84,0x35545844],[108,0x401008]])v.setUint32(offset,n,true);
  for(let level=0;level<3;level++){
    const at=128+16*level;
    bytes[at]=level===change?100:255;
    v.setUint16(at+8,0xf800,true);
  }
  return bytes;
}
const pack=async change=>{
  const zip=checkedArchive(['Hull.blk','Hull_c.dds']);
  await zip.add('Hull.blk',new TextEncoder().encode(blk));await zip.add('Hull_c.dds',bc3(change));
  return [new File([await zip.finish()],'Hull.zip')];
};
test('BC3 reports one altered block in the exact mip including 1×1 alpha',async()=>{
  const reference=await pack();
  assert((await inspectSkin(reference,{binding,reference})).report.verified);
  const {report}=await inspectSkin(await pack(2),{binding,reference});
  const [row]=report.rows;
  assert.deepEqual(row.diff.map(d=>d.blocks),[0,0,1]);
  assert.deepEqual(row.diff[2].channels,[0,0,0,1]);
  assert.equal(report.verified,false);
});
test('reference is required for semantic assurance and duplicate names fail closed',async()=>{
  const files=[new File([blk],'a.blk'),new File([bc3()],'Hull_c.dds')];
  assert.equal((await inspectSkin(files,{binding})).report.verified,false);
  await assert.rejects(inspectSkin([...files,new File([],'Hull_C.dds')]),/duplicate_file/);
});
