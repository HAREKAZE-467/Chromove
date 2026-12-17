// SPDX-License-Identifier: GPL-3.0-only
import {setImmediate as yieldToServer} from 'node:timers/promises';

export async function imageReferences(image,projects,read){
  const matches=[],unreadable=[];
  for(const {id,name} of projects){
    await yieldToServer();
    try{
      const {paint,source,revision}=read(id);
      if(!paint?.assets||!Object.hasOwn(paint.assets,image))continue;
      const layers=[];
      for(const [slot,stack] of [[source?.material,paint],...Object.entries(paint.textureSets??{})]){
        for(const layer of stack.layers){
          if(layer.image===image||Object.values(layer.maps??{}).includes(image))
            layers.push({slot,id:layer.id,name:layer.name});
        }
      }
      matches.push({id,name,revision,layers});
    }catch{unreadable.push({id,name});}
  }
  return {matches,unreadable};
}
