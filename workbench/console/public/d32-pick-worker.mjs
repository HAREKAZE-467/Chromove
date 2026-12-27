// SPDX-License-Identifier: GPL-3.0-only
import {pointRows} from './d32-pick.mjs';

import {pointPacket} from './d321-point.mjs';
self.onmessage=({data})=>{
  try{
    if(data.parts){
      const packet=pointPacket(data.parts);
      if(packet){self.postMessage({packet});return;}
      data=data.parts;
    }
    const rows=pointRows(data),limit=24*1024*1024,parts=['['];
    // Each batch is an ASCII array of IDs, numeric positions and vertex IDs.
    // Avoid retaining the complete intermediate JSON string alongside its Blob.
    let size=2;
    for(let i=0;i<rows.length;i+=4096){
      const body=JSON.stringify(rows.slice(i,i+4096)).slice(1,-1);
      size+=body.length+(i?1:0);
      if(size>limit)throw Error('当前候选面数据过大，请隐藏不需要的零件或分批选择');
      if(i)parts.push(',');
      parts.push(body);
    }
    parts.push(']');
    self.postMessage({json:new Blob(parts,{type:'application/json'})});
  }catch(e){self.postMessage({error:e.message});}
};
