// SPDX-License-Identifier: GPL-3.0-only
import {randomUUID} from 'node:crypto';
import {objectEffectiveFlags,collectionSubtreeIds,normalizeSceneCollections} from './public/scene-collections.mjs';
import {requireAction as check} from './cli-edits.mjs';
import {modelTemplates} from './public/model-templates.mjs';

// Only registered actions reach this adapter. Use the same edit and history services as the UI.
export async function geometryAction(name,a,{doc,call,revision}){
  const {paint,source}=doc;
  const commit=async(op,id)=>{
    const r=await call('/paint/commands?receipt=1',{revision,operations:[op]});
    check(r.revision===revision+1,'verify_scene_revision',409);
    return {revision:r.revision,id,undo:{revision:r.revision,steps:1}};
  };
  if(name==='render.bookmark'){
    const id=a.id??randomUUID();
    return commit({op:'renderBookmark',action:a.id==null?'add':'update',id,patch:a.patch},id);
  }
  const {objectSlots}=await call('/paint/render-objects');
  const state=normalizeSceneCollections(paint.sceneCollections);
  const writable=item=>{
    const flags=objectEffectiveFlags(state,item.name);
    return flags.selectable&&!flags.excluded&&paint.renderVisibility?.[item.name]!==false;
  };
  if(name.startsWith('collection.')){
    const action=name.slice(11);
    const id=action==='add'?randomUUID():a.id;
    if(action==='visibility'){
      check(typeof a.visible==='boolean'&&state.collections.some(c=>c.id===id),'collection_visibility');
      const ids=collectionSubtreeIds(state.collections,id);
      const members=objectSlots.filter(o=>ids.has(state.members[o.name]));
      check(members.length,'empty_collection');
      return commit({op:'renderVisibility',visibility:Object.fromEntries(members.map(o=>[o.name,a.visible]))},id);
    }
    if(a.objects!==undefined){
      check(Array.isArray(a.objects)&&a.objects.length,'expected_object_names');
      for(const value of a.objects){
        const matches=objectSlots.filter(item=>item.name===value);
        check(matches.length===1&&writable(matches[0]),'object_locked_or_ambiguous',423);
      }
    }
    if(action==='move'){
      const ids=collectionSubtreeIds(state.collections,id);
      check(!objectSlots.some(o=>ids.has(state.members[o.name])&&!writable(o)),'collection_protected',423);
    }
    return commit({...a,...(id===undefined?{}:{id}),op:'sceneCollections',action},id??a.collectionId);
  }
  // A topology change may affect neighbouring faces. Do not infer permission to migrate protected artwork.
  check(source.format==='glb'&&!source.preservedSurface&&!paint.gameTemplate&&
    !paint.surfaceSelections?.length&&!paint.surfaceDesigns?.length&&!paint.designSystem?.layerLocks?.length&&
    !paint.protectedRegions?.length&&[paint,...Object.values(paint.textureSets??{})].every(t=>!t.layers?.length)&&
    !Object.values(paint.sourceMaterials??{}).some(m=>m.mark)&&!Object.keys(paint.sceneCollections?.transformLocks??{}).length&&
    objectSlots.every(writable),'mesh_protected',423);
  const type=name.slice(5),{options,...args}=a;
  const operation={...options,...args,type};
  if(type==='addPrimitive'){
    check(Object.hasOwn(modelTemplates,a.shape),'unknown_primitive');
    operation.position??=[0,0,0];operation.node??=null;
  }else operation.nodes??=[a.node];
  for(const node of operation.nodes??(operation.node==null?[]:[operation.node]))
    check(Number.isSafeInteger(node)&&objectSlots.some(o=>o.nodeIndex===node),'mesh_node');
  const result=await call('/paint/mesh-edit',{revision,operation});
  check(result.revision===revision+1,'verify_mesh_revision',409);
  return {revision:result.revision,selection:result.meshSelection,undo:{revision:result.revision,steps:1}};
}
