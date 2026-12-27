// SPDX-License-Identifier: GPL-3.0-only
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {APP_VERSION, DISPLAY_VERSION, PACKAGE_VERSION, RELEASE_TAG} from '../public/app-version.mjs';
import {releaseCopy, releaseVersion} from '../public/release-notes.mjs';

const root=path.resolve(import.meta.dirname,'../../..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8').replaceAll('\r','');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true}).trim();
const files=['README.md','README.en.md','CHANGELOG.md','docs/windows.md','docs/build.md'];
export function checkRelease({remote=false}={}){
  const v=APP_VERSION;
  assert.match(v,/^\d+\.\d+\.\d+$/);
  assert.equal(RELEASE_TAG,'v'+v);
  for(const version of [DISPLAY_VERSION, PACKAGE_VERSION,releaseVersion])assert.equal(version,v);
  for(const name of ['package.json','workbench/console/package.json','workbench/console/package-lock.json','workbench/console/release-support/windows/app.json']){
    const metadata=JSON.parse(read(name));
    assert.equal(metadata.version,v,name);
    if(metadata.packages)assert.equal(metadata.packages[''].version,v,name);
  }
  const copy=releaseCopy(v);
  assert.equal(read('workbench/console/notices/'+v+'.md').trim(),copy.markdown.trim(),'Regenerate the version notice');
  for(const file of files){
    const content=read(file);
    if(file.startsWith('README')){
      assert(content.split('\n').slice(0,10).join('\n').includes('/releases/tag/'+RELEASE_TAG+')'),file+' release link');
    }
    if(file==='CHANGELOG.md')assert(content.match(/^## .+$/m)?.[0].includes(' '+v+']'),file+' latest entry');
    if(file==='docs/windows.md')assert(content.split('\n')[0].includes(v),'Windows guide version');
    for(const [,link] of content.matchAll(/\]\(([^\s)]+)\)/g)){
      if(/^(https?:|#|mailto:)/.test(link))continue;
      const local=path.resolve(root,path.dirname(file),link.split('#')[0]);
      assert(fs.existsSync(local),file+' missing '+link);
    }
  }
  if(remote){
    assert(!git('status','--porcelain'),'Commit the release tree first');
    const head=git('rev-parse','HEAD');
    const tag='refs/tags/'+RELEASE_TAG;
    const refs=new Map(git('ls-remote','https://github.com/HAREKAZE-467/Chromove.git','refs/heads/main',tag,tag+'^{}')
      .split('\n').map(line=>line.trim().split(/\s+/).reverse()));
    assert.equal(refs.get('refs/heads/main'),head,'Push main before releasing');
    assert.equal(refs.get(tag+'^{}')||refs.get(tag),head,'Release tag must point to the same commit as main');
  }
  return copy;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  if(process.argv.includes('--write-notice')){
    const dir=path.join(root,'workbench/console/notices');
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,APP_VERSION+'.md'),releaseCopy(APP_VERSION).markdown);
  }
  checkRelease({remote:process.argv.includes('--remote')});
  console.log('Release checks passed:',RELEASE_TAG);
}
