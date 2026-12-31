// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {previewMember,verifyWindowsPreview} from '../scripts/verify-windows-preview.mjs';

test('Windows release must carry the freshly built HD worker in its workspace and signed index',async t=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'chromove-hd-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const artifact=path.join(root,'built.exe'),dest=path.join(root,previewMember);
  await mkdir(path.dirname(dest),{recursive:true});
  const bin=Buffer.alloc(128);
  bin.write('MZ');bin.writeUInt32LE(64,60);bin.writeUInt32LE(0x4550,64);bin.writeUInt16LE(0x8664,68);
  await writeFile(artifact,bin);
  await assert.rejects(verifyWindowsPreview(artifact,root),{code:'ENOENT'});
  await writeFile(dest,bin);
  const {size,sha256}=await verifyWindowsPreview(artifact,root);
  const row=[previewMember,size,sha256,80,true];
  await verifyWindowsPreview(artifact,root,[row]);
  for(const files of [[],[row,row],[[previewMember,size,'old',80,true]],[[previewMember,size,sha256,80,false]]])
    await assert.rejects(verifyWindowsPreview(artifact,root,files),/HD preview/);
  bin[100]=1;await writeFile(dest,bin);
  await assert.rejects(verifyWindowsPreview(artifact,root),/differs/);
  bin.writeUInt16LE(0x14c,68);await writeFile(artifact,bin);
  await assert.rejects(verifyWindowsPreview(artifact,root),/x64/);
});
