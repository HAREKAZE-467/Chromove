// SPDX-License-Identifier: GPL-3.0-only
// Only loaded into the offline, staged acceptance server.
import {registerHooks} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const base=process.cwd();
registerHooks({
  resolve(spec,context,next){
    const answer=next(spec,context);
    if(answer.url.startsWith('file:')){
      const rel=path.relative(base,fileURLToPath(answer.url));
      assert.ok(!rel.startsWith('..')&&!path.isAbsolute(rel),'dependency outside staged workbench: '+spec);
    }
    return answer;
  }
});
process.on('exit',()=>console.log('Staged server peak RSS MiB',Math.round(process.resourceUsage().maxRSS/1024)));
