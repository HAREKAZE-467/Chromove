// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {unzipSync} from 'three/addons/libs/fflate.module.js';

export async function exportGame(p,scan=unzipSync){
  const wt=k=>p.locator('[data-wt="'+k+'"]');
  await p.locator('#open-delivery').evaluate(b=>b.click());
  await p.locator('[data-export=game]').click();
  await wt('name').fill('offline_demo');
  let downloads=0;p.on('download',()=>downloads++);
  await wt('inspect').click();
  await wt('status').filter({hasText:/预览完成|失败|无法|缺少|无效|错误/}).waitFor({timeout:90000});
  assert.match(await wt('status').innerText(),/预览完成/);
  assert.equal(await wt('tiles').locator('canvas').count(),6);
  assert.equal(downloads,0,'preview cannot authorize an export');
  const download=p.waitForEvent('download',{timeout:90000});await wt('save').click();
  const files=scan(await fs.readFile(await (await download).path()),'game');
  for(const name of ['offline_demo_c.dds','offline_demo_n.dds']){
    const b=Buffer.from(files[name]);
    assert.equal(b.toString('ascii',0,4),'DDS ');
    assert.equal(b.readUInt32LE(12),4096);assert.equal(b.readUInt32LE(16),4096);
    assert.equal(b.readUInt32LE(28),13);
    assert.ok(Buffer.from(files['offline_demo.blk']).includes(name));
  }
  await p.locator('#close-delivery').click();
}
