// SPDX-License-Identifier: GPL-3.0-only
// Recover only from an actual text layer with identical image content, never a filename.
export function textSource(paint,item){
 if(item?.text)return item.text
 if(!paint||item?.kind!=='decal'||!item.image||item.instanceId||(!item.projector&&item.space!=='uv'))return
 const matches=[]
 for(const l of paint.layers??[])if(l.text&&l.image===item.image)matches.push(l.text)
 for(const doc of Object.values(paint.imageDocuments??{})){
  for(const l of doc.layers)if(l.text&&l.asset===item.image)matches.push(l.text)
 }
 if(matches.length&&matches.every(t=>JSON.stringify(t)===JSON.stringify(matches[0])))return matches[0]
}

