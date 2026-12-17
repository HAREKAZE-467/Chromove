// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {captureSmartMaterial,applySmartMaterial} from './smart-material.mjs';
import {layoutItems} from './public/chromove-theme-layout.mjs';
import {globalStyle} from './public/uv-selection-geometry.mjs';
import {textFonts,checkedText} from './public/image-text-style.mjs';
import {projectDir} from './store.mjs';
const format='chromove-theme/1',limit=64*1024*1024;
const layersOf=preset=>[...preset.layers,...Object.values(preset.documents).flatMap(d=>d.layers)];
export async function extractTheme(doc,request){
  const {ids,palette,fonts,layout}=request,p=doc.paint;
  if(!Array.isArray(ids)||!ids.length||ids.length>16||new Set(ids).size!==ids.length)throw Error('请选择 1 到 16 个不重复的组件或组');
  const dependencies=new Set(),refs=new Set();
  const components=ids.map(id=>{
    const {preset,dependencies:deps}=captureSmartMaterial(p,id);
    for(const asset of deps)dependencies.add(asset);
    for(const l of layersOf(preset))if(l.text)refs.add(l.text.font);
    return {preset,name:p.layers.find(l=>l.id===id).name,linked:!!p.designSystem?.groups?.some(g=>g.id===id)};
  });
  const assets={};let size=0;
  for(const id of dependencies){
    const a=p.assets[id];
    if(!/^[0-9a-f]{64}$/.test(id)||a?.file!=='paint-'+id+'.png'||a.sha256!==id)throw Error('主题图片未登记');
    const file=path.join(projectDir(doc.id),'assets',a.file);
    size+=(await fs.stat(file)).size;if(size>limit)throw Error('主题图片总计不得超过 64 MiB');
    const bytes=await fs.readFile(file);
    if(createHash('sha256').update(bytes).digest('hex')!==id)throw Error('主题图片已改变');
    assets[id]={width:a.width,height:a.height,purpose:a.purpose,data:bytes.toString('base64')};
  }
  const colors=palette?p.designSystem?.styles?.palette:undefined;
  if(colors)refs.add(colors.font);
  const theme={format,components,assets,palette:colors,dependencies:{images:[...dependencies],
    fonts:fonts?[...refs].map(id=>({id,name:textFonts[id]?.label||p.textFonts?.[id]?.name||id})):[]}};
  if(layout){
    const rows=layoutItems(theme);
    if(rows.length)theme.origin=['x','y'].map(k=>rows.reduce((sum,r)=>sum+r.layer[k],0)/rows.length);
  }
  if(Buffer.byteLength(JSON.stringify(theme))>100*1024*1024)throw Error('主题文件过大，请减少所选组件');
  return theme;
}

export async function prepareTheme(doc,{theme,layout,font='sourceHan'},intake,render){
  if(theme?.format!==format||!Array.isArray(theme.components)||!theme.components.length||theme.components.length>16||
    !theme.assets||Object.keys(theme.assets).length>256)throw Error('无法读取主题');
  const files=new Map(),needed=new Set(),fonts=doc.paint.textFonts??{};
  const known=id=>Object.hasOwn(textFonts,id)||Object.hasOwn(fonts,id);
  if(!known(font))throw Error('替换字体不可用');
  for(const {preset} of theme.components){
    const checked=captureSmartMaterial({layers:preset.layers,imageDocuments:preset.documents,materials:preset.materials,assets:theme.assets},preset.layers[0].id);
    if(checked.preset.layers.length!==preset.layers.length||Object.keys(checked.preset.documents).length!==Object.keys(preset.documents).length||
       Object.keys(checked.preset.materials).length!==Object.keys(preset.materials).length)throw Error('主题含未引用内容');
    for(const k of checked.dependencies)needed.add(k);
  }
  if(needed.size!==Object.keys(theme.assets).length)throw Error('主题图片依赖不匹配');
  let size=0;
  for(const id of needed){
    const asset=theme.assets[id];
    if(!/^[0-9a-f]{64}$/.test(id)||typeof asset?.data!=='string'||(size+=asset.data.length)>Math.ceil(limit*4/3)+1024)throw Error('主题图片无效');
    const entry=await intake(asset.data);
    if(entry.id!==id||entry.width!==asset.width||entry.height!==asset.height)throw Error('主题图片校验失败');
    if(asset.purpose==='selection')entry.purpose='selection';
    files.set(id,entry);
  }
  const rows=layoutItems(theme,layout);
  for(const {box,layer} of rows){
    if(box.invalid)throw Error('存在中心越界或尺寸不适合的贴花，请调整位置与比例');
    const {x,y,rotation,scale}=box;
    Object.assign(layer,{x,y,rotation,scale});
  }
  let converted=0;
  for(const {preset} of theme.components)for(const layer of layersOf(preset)){
    if(!layer.text||known(layer.text.font))continue;
    if(++converted>32)throw Error('单次最多替换 32 个文字图层');
    const style=checkedText({...layer.text,font,weight:font==='plexMono'?400:layer.text.weight},fonts);
    const png=await render(layer,style,files);
    files.set(png.id,png);
  }
  const palette=theme.palette;
  if(palette){
    if(!known(palette.font))palette.font=font;
    globalStyle({palette,targets:[]});
  }
  return {files,install(paint,primary,register){
    for(const {name,preset,linked} of theme.components){
      const id=applySmartMaterial(paint,preset,name);
      if(primary&&linked)register(paint,id);
    }
    if(primary&&palette){
      const sys=paint.designSystem??={};
      if(!sys.styles?.bindings?.length)sys.styles={palette,bindings:[]};
      else sys.importedPalette=palette;
    }
  }};
}
