// SPDX-License-Identifier: GPL-3.0-only
import {analyze} from './d40-plates.mjs';
self.onmessage=({data:{parts,seed}})=>{
  try{self.postMessage({result:analyze(parts,seed)});}
  catch(e){self.postMessage({error:e.message});}
};