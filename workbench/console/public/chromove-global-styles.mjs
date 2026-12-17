// SPDX-License-Identifier: GPL-3.0-only
import {globalStyle} from './uv-selection-geometry.mjs';

export const paletteDefaults={primary:'#524fc0',accent:'#efaa43',width:4,angle:45,font:'sourceHan',weight:500,tracking:0};
const name={primary:'主色',accent:'辅色',overlay:'主色叠加',gradient:'双色渐变',outline:'外描边',stroke:'路径描边',text:'文字样式'};
export const styleKey=({documentId,id})=>JSON.stringify([documentId??null,id]);
export function styleRows(paint){
  const rows=[];
  function add(layer,modes,documentId,title){
    if(!modes.length)return;
    rows.push({id:layer.id,documentId,layer,modes,title:(title?title+' / ':'')+layer.name});
  }
  for(const l of paint.layers){
    if(l.text)add(l,['text']);
    else if(l.kind==='fill'&&!l.materialId&&!l.instanceId&&!l.id.startsWith('surface-'))add(l,['primary','accent']);
  }
  for(const [id,doc] of Object.entries(paint.imageDocuments??{}))for(const l of doc.layers){
    if(l.text)add(l,['text'],id,doc.name);
    else if(l.kind==='image'||l.kind==='shape'){
      const modes=['overlay','gradient','outline'];
      if(l.shape?.stroke)modes.unshift('stroke');
      add(l,modes,id,doc.name);
    }
  }
  return rows;
}
export function resolveStyles(paint,palette,bindings){
  if(!Array.isArray(bindings)||bindings.length>128)throw Error('请绑定至多 128 个图层');
  const previous=new Map((paint.designSystem?.styles?.bindings??[]).map(b=>[styleKey(b),b]));
  const rows=new Map(styleRows(paint).map(row=>[styleKey(row),row]));
  const targets=bindings.map(b=>{
    const key=styleKey(b),row=rows.get(key),mode=b.mode;
    if(!row?.modes.includes(mode))throw Error('样式目标已失效，请重新选择图层');
    const l=row.layer,prior=previous.get(key);
    const current=mode==='text'?l.text:mode==='stroke'?l.shape:
      row.documentId?l.styles?.[mode]:l.values;
    return {key,mode,current:current??{},previous:prior?.mode===mode?prior.applied:null,reset:b.reset===true};
  });
  const {edits}=globalStyle({palette,targets});
  const operations=[],labels=[];
  const saved=targets.map(({key,mode},i)=>{
    const {id,documentId,layer}=rows.get(key),{patch,applied,overrides}=edits[i];
    if(Object.keys(patch).length){
      if(mode==='text')labels.push({id,documentId,text:{...layer.text,...patch}});
      else if(!documentId)operations.push({op:'update',id,patch:{values:{...layer.values,...patch}}});
      else operations.push({op:'image',documentId,layerId:id,action:'updateLayer',patch:
        mode==='stroke'?{shape:{...layer.shape,...patch}}:
          {styles:{...layer.styles,[mode]:{...layer.styles?.[mode],...patch}}}});
    }
    return {id,documentId,mode,applied,overrides};
  });
  return {operations,labels,styles:{palette,bindings:saved}};
}

export function styleDialog({doc,field,element,dialog,apply,fonts}){
  const p=doc.paint,d=dialog('全局样式'),stored=p.designSystem?.styles;
  const palette=stored?.palette??paletteDefaults;
  const prior=new Map((stored?.bindings??[]).map(b=>[styleKey(b),b]));
  const primary=field(d.body,'主色','color',palette.primary),accent=field(d.body,'辅色','color',palette.accent);
  const width=field(d.body,'描边宽度','number',palette.width,{min:1,max:64});
  const angle=field(d.body,'渐变角度','number',palette.angle,{min:-180,max:180});
  const font=field(d.body,'文字字体',Object.entries({...fonts,...p.textFonts}).map(([id,v])=>[id,v.label||v.name||id]),palette.font);
  const weight=field(d.body,'字重','number',palette.weight,{min:100,max:900,step:100});
  const tracking=field(d.body,'字距','number',palette.tracking,{min:-100,max:200});
  if(p.designSystem?.importedPalette)d.button(d.body,'载入主题配色',()=>{
    const saved=p.designSystem.importedPalette;
    for(const [key,field] of Object.entries({primary,accent,width,angle,font,weight,tracking}))field.value=saved[key];
  });
  element('p','只改动已绑定的属性。位图可选叠加效果，始终保留原图。解除绑定时保留当前外观。',d.body);
  const list=element('div',null,d.body);
  const controls=styleRows(p).map(row=>{
    const prev=prior.get(styleKey(row)),line=element('div',null,list);line.className='instance-row';
    const mode=field(line,row.title,[['','不绑定'],...row.modes.map(k=>[k,name[k]])],prev?.mode??'');
    const reset=prev&&field(line,'重置局部覆盖','checkbox',false);
    if(prev?.overrides?.length)element('small',prev.overrides.length+' 项覆盖',line);
    return ()=>mode.value?[{id:row.id,documentId:row.documentId,mode:mode.value,reset:!!reset?.checked}]:[];
  });
  if(!controls.length)element('p','请添加填充、可编辑文字或画布中的形状与图片。',list);
  d.button(d.footer,'应用样式',apply(d,doc,()=>[{op:'globalStyle',bindings:controls.flatMap(get=>get()),
    palette:{primary:primary.value,accent:accent.value,width:+width.value,angle:+angle.value,font:font.value,
      weight:+weight.value,tracking:+tracking.value}}]),true);
  d.box.showModal();
}
