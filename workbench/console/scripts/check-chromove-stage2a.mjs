// SPDX-License-Identifier: GPL-3.0-only
// Run from a Windows development host with native paint tools, Chromium,
// a hardware WebGL2 adapter and the Python pixel reference available.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cwd=fileURLToPath(new URL('..',import.meta.url));
const tasks=[
  ['--test','tests/chromove-surface-checks.test.mjs','tests/chromove-decal-chart.test.mjs',
    'tests/chromove-decal-geometry.test.mjs','tests/chromove-decal-group.test.mjs','tests/chromove-decal-outline.test.mjs'],
  ['tests/chromove-2a-projection.mjs'],
  ['tests/chromove-2a-integration.mjs','--bake'],
  ['tests/chromove-studio-integration.mjs']
];
if(process.argv.includes('--full'))tasks.push(
  ['scripts/check-chromove-stage4.mjs'],
  ['tests/mesh-maps-integration.mjs'],
  ['tests/texture-sets-integration.mjs'],
  ['tests/chromove-wt-multi-integration.mjs']
);
for(const args of tasks){
  console.log('2A',args.join(' '));
  const result=spawnSync(process.execPath,args,{cwd,windowsHide:true,stdio:'inherit'});
  if(result.error)throw result.error;
  if(result.status!==0)process.exit(result.status??1);
}
