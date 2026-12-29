// SPDX-License-Identifier: GPL-3.0-only
import {randomUUID} from 'node:crypto';
import {captureSmartMaterial,applySmartMaterial} from './smart-material.mjs';
import {planMaterialLayers} from './public/material-layer-plan.mjs';
import {applyMaterialLayers} from './public/uv-selection-geometry.mjs';

// Original image blobs, fonts, model data and view state are shared by all plans.
// A checkpoint holds just the authoring state and never another checkpoint.
const keys=['layers','base','baseChannels','imageDocuments','materials','brushes','materialGraph',
  'surfaceBindings','uvTransfers','textureSets','sourceMaterials','textureLayout',
  'surfaceSelections','surfaceDesigns'];
function snapshot({paint,source}){
  const {groups,styles,tileLinks,boards,surfaceRanges}=paint.designSystem??{};
  return structuredClone({groups,styles,tileLinks,boards,surfaceRanges,uv:source.uvSha256,material:source.material,
    ...Object.fromEntries(keys.filter(k=>Object.hasOwn(paint,k)).map(k=>[k,paint[k]]))});
}
const validName=value=>{
  if(typeof value!=='string'||!value.trim()||value.length>80||/[\x00-\x1f]/.test(value))throw Error('请输入有效的方案或快照名称');
  return value.trim();
};
function compatible(doc,state){
  if(!state||!Array.isArray(state.layers)||state.uv!==doc.source.uvSha256||state.material!==doc.source.material)
    throw Error('原模型或 UV 已改变，请在匹配的工程版本中打开');
}
export function changeVersion(doc,op,created){
  const p=doc.paint,system=p.designSystem??={};
  const {action,id,layerId}=op;
  const book=system.versions??={active:'original',items:[{id:'original',name:'初始方案',kind:'plan'}]};
  const current=book.items.find(i=>i.id===book.active);
  if(!current||current.state||current.kind!=='plan')throw Error('当前方案无效');
  const target=book.items.find(i=>i.id===id);
  function create(kind,state){
    const name=validName(op.name);
    if(book.items.some(i=>i.name===name))throw Error('名称已使用');
    if(book.items.length>=32)throw Error('方案和快照合计最多 32 项');
    const item={id:randomUUID(),kind,name,state,revision:doc.revision};
    book.items.push(item);
    return item;
  }
  function activate(item){
    compatible(doc,item.state);
    current.state=snapshot(doc);current.revision=doc.revision;
    const {state}=item;
    for(const k of keys){
      if(Object.hasOwn(state,k))p[k]=state[k];else delete p[k];
    }
    for(const k of ['groups','styles','tileLinks','boards','surfaceRanges']){
      if(state[k])system[k]=state[k];else delete system[k];
    }
    delete item.state;
    book.active=item.id;
  }
  if(action==='snapshot')create('snapshot',snapshot(doc));
  else if(action==='branch')activate(create('plan',snapshot(doc)));
  else if(!target||current===target)throw Error('请选择其他方案或快照');
  else if(action==='delete')book.items=book.items.filter(i=>i!==target);
  else if(action==='open'&&target.kind==='plan')activate(target);
  else if(action==='fork')activate(create('plan',structuredClone(target.state)));
  else if(action==='copy'){
    compatible(doc,target.state);
    const from=target.state.layers.find(l=>l.id===layerId);
    if(!from||from.id.startsWith('surface-')||from.instanceId)throw Error('请选择独立图层或组');
    if(from.kind==='group'){
      const source={...p,...target.state,assets:p.assets};
      const {preset}=captureSmartMaterial(source,from.id);
      const result=applySmartMaterial(p,preset,from.name);
      created?.push(p.layers.find(l=>l.id===result));
    }else{
      if(from.documentMaps&&Object.keys(from.documentMaps).length||from.materialId||from.maskEffects?.length)
        throw Error('含文档、材质或锚点的图层请按组复制');
      const {copies:[{anchors,parent}],name}=planMaterialLayers('materialCopy',target.state.layers,{targetId:from.id});
      const [copy]=applyMaterialLayers({duplicate:{name,copies:[{layer:from,id:randomUUID(),parent,anchors}]}});
      copy.parentId=null;p.layers.push(copy);created?.push(copy);
    }
  }else throw Error('不支持的方案操作');
  if(Buffer.byteLength(JSON.stringify(book))>32*1024*1024)throw Error('方案数据超过 32 MiB，请先清理快照或另存工程');
}
