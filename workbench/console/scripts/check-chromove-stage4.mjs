// SPDX-License-Identifier: GPL-3.0-only
// Run with the development kernels and Playwright browser installed.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cwd=fileURLToPath(new URL('..',import.meta.url));
const suites=[
  'tests/chromove-*.test.mjs',
  'tests/paint-live-view.test.mjs',
  'tests/paint-surface-bindings.test.mjs',
  'tests/paint-brush-binding.test.mjs',
  'tests/uv-editor.test.mjs',
  'tests/image-documents.test.mjs',
  'tests/image-editor-selection.test.mjs',
  'tests/image-layer-batch.test.mjs',
  'tests/project-transaction.test.mjs',
  'tests/project-history-store.test.mjs',
  'tests/workspace-state.test.mjs',
  'tests/desktop-workspace-save.test.mjs',
  'tests/paint-canvas-navigation.test.mjs',
  'tests/paint-channels.test.mjs',
  'tests/paint-colors.test.mjs',
  'tests/paint-detail-cache.test.mjs',
  'tests/paint-library.test.mjs',
  'tests/paint-live-queue.test.mjs',
  'tests/paint-mask-generators.test.mjs',
  'tests/paint-modeling.test.mjs',
  'tests/paint-object-selection.test.mjs',
  'tests/paint-preferences.test.mjs',
  'tests/brush-library-preview.test.mjs',
  'tests/personal-library.test.mjs',
  'tests/project-legacy-validation.test.mjs',
  'tests/project-model.test.mjs',
  'tests/uv-selection-geometry.test.mjs',
  'tests/fill-projection.test.mjs'
];
function check(args){
  const result=spawnSync(process.execPath,args,{cwd,env:process.env,windowsHide:true,stdio:'inherit'});
  if(result.error)throw result.error;
  if(result.status!==0)process.exit(result.status??1);
}
check(['--test','--test-concurrency=3',...suites]);
for(const name of ['surface-pen','seam-pen','curve'])check(['tests/chromove-'+name+'-integration.mjs']);
