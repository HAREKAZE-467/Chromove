// SPDX-License-Identifier: GPL-3.0-only
import {deflateSync,crc32} from 'node:zlib';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createTestRun} from './test-run-directory.mjs';
import {camoAction,activeSlots} from '../release-support/windows/native-camo.mjs';
const [root,id]=process.argv.slice(2);
if(!root||!id)throw Error('Expected game and test unit ID');
await using run=await createTestRun('chromove-camo-');
const ctx={root,abort:new AbortController()};
const inputs=[];
const dialog={async showOpenDialog(){const next=inputs.shift();return next?{filePaths:[next]}:{canceled:true};}};
const invoke=(op,p={})=>camoAction({ctx,temporary:fn=>fn(run.path),request:{op,id,scale:200,...p},dialog,ok:()=>true,
  tools:path.resolve('arachne-paint-tools.exe')});
assert.equal((await invoke('extract')).status,'cancelled');
assert.equal((await invoke('prepare',{scale:111})).status,'invalid');
const scanned=await invoke('parts');
assert.equal(scanned.status,'ok');
const found=scanned.parts.find(p=>p.eligible>0),unavailable=scanned.parts.find(p=>!p.eligible);
assert.ok(found&&unavailable);
assert.equal((await invoke('auto',{indices:[unavailable.index]})).status,'invalid');
inputs.push(run.path);
const setup=await invoke('auto',{indices:[found.index]});
assert.equal(setup.status,'ok');
assert.ok(setup.dir.startsWith(run.path));
let slots=activeSlots(setup.report);
assert.ok(slots.length);
assert.ok(setup.report.slots.some(slot=>!slot.matched&&!slots.includes(slot)));
console.log('PASS original UV, mixed capabilities, review and UDIM preparation',slots.length);
const next=await invoke('check',{scale:100});
assert.equal(next.report.scale,100);
assert.equal((await invoke('export')).status,'stale');
inputs.push(setup.dir);
const opened=await invoke('open');
assert.equal(opened.status,'ok');
assert.equal(opened.report.scale,200);
slots=activeSlots(opened.report);
const png=path.join(run.path,'PNG');await fs.mkdir(png);
const int=n=>{const buf=Buffer.alloc(4);buf.writeUInt32BE(n);return buf;};
const chunk=(name,data)=>{const contents=Buffer.concat([Buffer.from(name),data]);return Buffer.concat([int(data.length),contents,int(crc32(contents))]);};
const image=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
  chunk('IHDR',Buffer.concat([int(8),int(8),Buffer.from([8,6,0,0,0])])),
  chunk('IDAT',deflateSync(Buffer.concat(Array.from({length:8},()=>Buffer.from([0,...Array(8).fill([56,109,135,255]).flat()]))))),
  chunk('IEND',Buffer.alloc(0))]);
for(const slot of slots)for(const tile of slot.tiles){
  assert.ok(!/[\\/:]/.test(slot.name));
  await fs.writeFile(path.join(png,slot.name+'_BaseColor.'+tile+'.png'),image);
}
const options={size:512,material:false,slots:slots.map(s=>s.name)};
assert.equal((await invoke('export',{...options,slots:['../outside']})).status,'invalid');
inputs.push(png,run.path);
const output=await invoke('export',options);
assert.equal(output.status,'ok');
const files=await fs.readdir(output.dir);
assert.ok(files.some(f=>f.endsWith('.blk')));
assert.ok(files.some(f=>f.endsWith('.dds')));
assert.ok(output.pixels>0);
assert.ok(output.archive&&output.archive.startsWith(run.path));
const isolated=path.join(run.path,'client');
await fs.mkdir(path.join(isolated,'content/base/res'),{recursive:true});
const {execFileSync}=await import('node:child_process');
const installed=JSON.parse(execFileSync(path.resolve('chromove-wt.exe'),['install',isolated,id,output.archive],{encoding:'utf8'}));
assert.equal(installed.count,files.filter(f=>f.endsWith('.dds')).length);
assert.deepEqual((await fs.readdir(path.join(isolated,'UserSkins',id))).sort(),files.filter(f=>/\.(?:dds|blk)$/.test(f)).sort());
console.log('PASS independent Camo ZIP and UserSkins staging');
console.log('PASS scale review, reopen, selected slots, DDS + BLK, camo pixels',output.pixels);
