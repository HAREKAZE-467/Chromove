// SPDX-License-Identifier: GPL-3.0-only
import {unfold} from './d5-uv.mjs';
self.onmessage=({data})=>{
  try{self.postMessage(unfold(data));}
  catch(error){self.postMessage({error:error.message});}
};
