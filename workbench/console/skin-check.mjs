// SPDX-License-Identifier: GPL-3.0-only
import {openAsBlob} from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {inspectSkin} from './public/skin-readback.mjs';
import {pathToFileURL} from 'node:url';

export async function filesAt(location){
  if(!location)return [];
  const paths=(await fs.stat(location)).isDirectory()?
    (await fs.readdir(location,{withFileTypes:true})).filter(e=>e.isFile()&&/\.(blk|dds)$/i.test(e.name)).map(e=>path.join(location,e.name)):[location];
  return Promise.all(paths.map(async f=>Object.assign(await openAsBlob(f),{name:path.basename(f)})));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [input,manifest,baseline]=process.argv.slice(2);
  const binding=manifest&&JSON.parse(await fs.readFile(manifest,'utf8'));
  const {report}=await inspectSkin(await filesAt(input),{binding,reference:await filesAt(baseline)});
  console.log(JSON.stringify(report,null,2));
  if(report.rows.some(row=>row.issues.length))process.exitCode=1;
}
