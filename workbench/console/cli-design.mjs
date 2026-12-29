// SPDX-License-Identifier: GPL-3.0-only
import {requireAction as check,target} from './cli-edits.mjs';
import {surfacePattern,textPathOperation} from './public/chromove-design-ops.mjs';
import {readPath} from './public/chromove-vector.mjs';
import {layoutItems} from './public/chromove-theme-layout.mjs';
import {styleRows,paletteDefaults} from './public/chromove-global-styles.mjs';

export function designAction(name,a,ctx){
  const {doc,work,revision,requestId}=ctx,{paint,source}=doc;
  const submit=operations=>work({revision,requestId,operations});
  const wrap=o=>a.slot==null||a.slot===source.material?o:{op:'textureSet',name:a.slot,edit:o};
  const asset=id=>typeof id==='string'&&Object.hasOwn(paint.assets??{},id)&&paint.assets[id].purpose!=='selection';
  if(name==='design.styles'){
    const saved=paint.designSystem?.styles;
    const bindings=a.bindings??saved?.bindings?.map(({id,documentId,mode})=>({id,documentId,mode}));
    check(bindings?.length,'choose_style_targets');
    return submit([{op:'globalStyle',palette:{...paletteDefaults,...saved?.palette,...a.palette},bindings}]);
  }
  if(name==='design.targets')return {saved:paint.designSystem?.styles,
    targets:styleRows(paint).map(({layer,...row})=>row)};
  if(name==='design.tile'){
    const {color,...other}=a.maps??{};
    check(asset(color)&&Object.keys(other).every(k=>['normal','height','roughness','metallic','ao'].includes(k)&&asset(other[k])),'expected_project_maps');
    const channels={metallic:false,roughness:false,...Object.fromEntries(Object.keys(a.maps).map(k=>[k,true]))};
    const {repeat=1,repeatY,rotation=0,offsetX=0,offsetY=0}=a;
    return submit([wrap({op:'add',kind:'fill',patch:{name:a.name??'Tile',maps:a.maps,channels,
      tiling:{repeat,...(repeatY===undefined?{}:{repeatY}),rotation,offsetX,offsetY}}})]);
  }
  if(name==='design.theme'){
    check(Array.isArray(a.ids)&&a.ids.length>0&&a.ids.length<=64&&new Set(a.ids).size===a.ids.length,'select_distinct_decals');
    const layers=a.ids.map(id=>{
      check(typeof id==='string','expected_decal_id');
      const {layer}=target({id,slot:a.slot},ctx);
      check(layer.kind==='decal'&&layer.space==='uv'&&asset(layer.image),'expected_uv_decal');
      return layer;
    });
    const rows=layoutItems({origin:a.origin,assets:paint.assets,components:[{preset:{layers}}]},a);
    return submit(rows.map(({layer,box})=>{
      check(!box.invalid,'invalid_theme_bounds');
      const {x,y,rotation}=box;
      return wrap({op:'update',id:layer.id,patch:{x,y,rotation,scale:layer.scale*(a.scale??1)}});
    }));
  }
  check(name==='design.repeat','unsupported_design_action');
  let path=a.path,canvas;
  if(!path){
    canvas=paint.imageDocuments?.[a.documentId];
    const layer=canvas?.layers?.find(l=>l.id===a.layerId);
    check(canvas?.width===4096&&canvas?.height===4096&&layer?.shape?.kind==='path','expected_path_or_4k_guide');
    path=readPath(layer);
  }
  check(Array.isArray(path?.anchors)&&path.anchors.length<=512,'expected_path_anchors');
  if(a.textId){
    check(!a.slot&&!a.image,'choose_canvas_text_or_decal');
    const layer=(canvas??paint.imageDocuments?.[a.documentId])?.layers?.find(l=>l.id===a.textId);
    return submit([textPathOperation(a.documentId,layer,paint.assets?.[layer?.asset],path,a.range)]);
  }
  check(asset(a.image),'expected_project_image');
  return submit(surfacePattern(path,a.image,a.count??8,a.scale??.05,a.rotate??true).map(wrap));
}
