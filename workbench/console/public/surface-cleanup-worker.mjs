// SPDX-License-Identifier: GPL-3.0-only
import {classify} from './surface-cleanup-kernel.mjs';
self.onmessage=({data})=>{
  try{
    const parts=classify(data);
    self.postMessage({parts},parts.flatMap(p=>[p.labels.buffer,p.auto.buffer]));
  }catch(e){self.postMessage({error:e.message});}
};
