// SPDX-License-Identifier: GPL-3.0-only
export const keys=['color','metallic','roughness','normal','height','emission','alpha','ao'];
export const scalar=['ao','roughness','metallic','alpha','height','white','black'];
export function safeStem(value){
  let s=Array.from(String(value).normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g,'_').trim()).slice(0,80).join('').replace(/[. ]+$/,'');
  if(!s)s='Chromove';
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)?'_'+s:s;
}
export function planFiles({task,sources,size,channels,rgba,prefix}){
  const maps=task==='maps'||task==='pbr';
  if(!sources.length)throw Error(maps?'请勾选贴图组':'请勾选画布');
  if(maps&&(![1024,2048,4096].includes(size)||!channels.length||
    channels.some(k=>k!=='rgba'&&!keys.includes(k))))throw Error('请检查尺寸和贴图选择');
  if(maps&&channels.includes('rgba')&&(rgba.length!==4||rgba.some(k=>!scalar.includes(k))))throw Error('请检查 RGBA 组合');
  const names=new Set();
  return sources.flatMap(source=>(maps?channels:[null]).map(key=>{
    const stem=safeStem([prefix,source.name].filter(Boolean).join('_'))+(key?'_'+key:'');
    let n=1,name=stem+'.png';
    while(names.has(name.toLowerCase()))name=stem+'_'+(++n)+'.png';
    names.add(name.toLowerCase());return {name,key,source};
  }));
}