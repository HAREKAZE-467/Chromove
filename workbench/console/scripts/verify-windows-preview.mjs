// SPDX-License-Identifier: GPL-3.0-only
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

export const previewMember='workbench/console/chromove-hd-preview.exe';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

// The HD compositor is a separate Rust executable. Updating the CLI or the
// paint library does not update it. Compare against this build, never the host.
export async function verifyWindowsPreview(artifact,workspace,files){
  const expected=await readFile(artifact);
  const pe=expected.length>=64?expected.readUInt32LE(60):0;
  assert(expected.toString('ascii',0,2)==='MZ'&&pe>=64&&pe+6<=expected.length&&
    expected.readUInt32LE(pe)===0x4550&&expected.readUInt16LE(pe+4)===0x8664,
    'Expected a Windows x64 HD preview executable');
  const hash=digest(expected);
  assert.equal(digest(await readFile(path.join(workspace,previewMember))),hash,
    'Staged HD preview differs from the Rust build');
  if(files){
    const matches=files.filter(row=>row[0]===previewMember);
    assert.equal(matches.length,1,'Missing or duplicate HD preview in update');
    const [,size,sha,,executable]=matches[0];
    assert(size===expected.length&&sha===hash&&executable,'HD preview update identity mismatch');
  }
  return {name:previewMember,sha256:hash,size:expected.length};
}
