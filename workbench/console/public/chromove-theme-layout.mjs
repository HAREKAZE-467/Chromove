// SPDX-License-Identifier: GPL-3.0-only
import {themeLayout} from './uv-selection-geometry.mjs';
export function layoutItems(theme,layout={},guide){
  const rows=[];
  for(const {preset} of theme.components)for(const layer of preset.layers){
    if(layer.kind!=='decal'||layer.space!=='uv')continue;
    const asset=theme.assets[layer.image];
    if(!asset)throw Error('缺少贴花图片');
    const length=Math.max(asset.width,asset.height),[sx,sy]=layer.uvScale??[1,1];
    const {x,y,scale,rotation}=layer;
    rows.push({layer,asset,input:{x,y,scale,rotation:rotation??0,
      aspect:[sx*asset.width/length,sy*asset.height/length],shift:layout.shifts?.[rows.length]??[0,0]}});
  }
  const origin=theme.origin??[.5,.5];
  const {items}=themeLayout({origin,anchor:layout.anchor??origin,scale:layout.scale??1,
    rotation:layout.rotation??0,items:rows.map(r=>r.input)},guide);
  return items.map((box,i)=>({...rows[i],box}));
}
