// SPDX-License-Identifier: GPL-3.0-only
import {startSurfaceScan} from './uv-selection-geometry.mjs';
let scan;
self.onmessage=({data})=>{
  try{
    if(!data){self.postMessage(scan.report());scan.dispose();return;}
    if(scan)scan.push(data);
    else scan=startSurfaceScan(data);
    self.postMessage(null);
  }catch(error){self.postMessage({error:error.message||'接缝检查未完成'});}
};
self.postMessage(null);
