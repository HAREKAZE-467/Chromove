// SPDX-License-Identifier: GPL-3.0-only
// Create a CLI-only crate from a verified local checkout. No build.rs, GUI or Python launch at build time.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const rev='51f5e761fd23b7f44ea7a81d75cac533b93725ba';
const [, , src, stage]=process.argv;
if(!src||!stage||fs.existsSync(stage))throw Error('需要原仓库和全新的构建目录');
const git=(...args)=>execFileSync('git',['-C',src,...args],{maxBuffer:32<<20});
const files=git('ls-tree','-r','--name-only',rev).toString().trim().split('\n');
for(const file of files){
  if(!/^(?:src\/(?!desktop\/).*\.rs|assets\/color-adjustment\/[\w-]+\.png|adapters\/(?:cinema4d|render_blender)\.py|Cargo\.lock|LICENSE)$/.test(file))continue;
  const dest=path.join(stage,file);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,git('show',rev+':'+file),{flag:'wx'});
}
const manifest=git('show',rev+':Cargo.toml').toString().split('[build-dependencies]')[0].replace('default-run = "camo-translator"','autobins = false');
fs.writeFileSync(path.join(stage,'Cargo.toml'),manifest+'\n[workspace]\n\n[[bin]]\nname = "chromove-camo"\npath = "src/bin/camo-translator-cli.rs"\n');

fs.copyFileSync(path.join(import.meta.dirname,'camo-entry.rs'),path.join(stage,'src/bin/camo-translator-cli.rs'));

fs.copyFileSync(path.join(import.meta.dirname,'camo-parts.rs'),path.join(stage,'src/chromove.rs'));
fs.appendFileSync(path.join(stage,'src/lib.rs'),'\npub mod chromove;\n');
const extract=path.join(stage,'src/extract.rs');
const srcText=fs.readFileSync(extract,'utf8');
if(!srcText.includes('\nfn write_obj('))throw Error('上游 OBJ 接口已变化');
fs.writeFileSync(extract,srcText.replace('\nfn write_obj(','\npub(crate) fn write_obj('));
fs.copyFileSync(path.join(import.meta.dirname,'camo.lock'),path.join(stage,'Cargo.lock'));
