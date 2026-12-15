// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';
import {DATA} from '../store.mjs';
import {createRegistry} from '../skill-registry.mjs';

const registry=createRegistry(path.join(DATA,'automation'));
const [action,arg,source,license]=process.argv.slice(2);
try{
  if(action==='add')registry.add({root:arg,source,license});
  else if(action!=='list')registry.change(arg,action);
  console.log(JSON.stringify(registry.catalog({capabilities:['decal.inspect','decal.transform']}),null,2));
}catch(e){
  console.error(e.taskCode??'registry_unavailable');
  process.exitCode=1;
}
