// SPDX-License-Identifier: GPL-3.0-only
import {computeAgentPlan} from './native-compute.mjs';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {paintToolsExecutable} from './paint-tools.mjs';
import {validAction} from './public/chromove-workbench-tools.mjs';
import {objectEffectiveFlags} from './public/scene-collections.mjs';
import {renderSceneObjects} from './render-scene-objects.mjs';
import {inspectAgentMesh} from './mesh-edit.mjs';

function requireTarget(v){
  if(!v)throw Error('请重新检查工程中的目标或锁定状态');
  return v;
}
export async function agentPlan(doc,{revision,name,args}){
  if(revision!==doc.revision)throw Object.assign(Error('工程已变化'),{status:409});
  if(!validAction(name,args))throw Error('工作台参数无效');
  const q={revision,name,args};
  if(name==='chromove_gap'||name==='chromove_geometry'||name==='chromove_edit_mesh'||name==='chromove_uv'){
    requireTarget(doc.source.format==='glb'&&!doc.paint.gameTemplate&&!doc.source.preservedSurface);
  }
  if(name==='chromove_gap'||args.node!=null||args.slot!=null){
    const {objectSlots,textureSlots}=await renderSceneObjects(doc);
    const checkNode=node=>{
      const obj=requireTarget(objectSlots.find(o=>o.nodeIndex===node));
      const c=doc.paint.sceneCollections;
      const flags=objectEffectiveFlags(c,obj.name);
      requireTarget(flags.selectable&&!flags.excluded&&doc.paint.renderVisibility?.[obj.name]!==false&&
        !c?.transformLocks?.[doc.source.files[doc.source.reviewSource]+':'+node]);
    };
    if(name==='chromove_gap'){
      for(const node of new Set(args.pairs.flat()))checkNode(node);
      return inspectAgentMesh(doc,args);
    }
    if(args.node!=null){
      checkNode(args.node);
      if(name==='chromove_geometry')return inspectAgentMesh(doc,args);
    }
    if(args.slot!=null){
      const primary=doc.source.material;
      const slots=[...new Set([primary,...Object.keys(textureSlots)])];
      q.slot=requireTarget(slots[args.slot]);
      requireTarget(Object.hasOwn(textureSlots,q.slot));
      const layers=(q.slot===primary?doc.paint:doc.paint.textureSets?.[q.slot])?.layers??[];
      const target=i=>{
        const item=requireTarget(layers[i]);
        let parent=item;
        for(let n=0;parent;n++){
          requireTarget(!parent.locked&&n<=layers.length);
          parent=parent.parentId?requireTarget(layers.find(l=>l.id===parent.parentId)):null;
        }
        return item;
      };
      if(args.layer!=null&&!['paint','group'].includes(args.operation)){
        const item=target(args.layer);
        q.layer=item.id;
        if(name==='chromove_brush'){
          if(['paint','erase'].includes(args.mode))requireTarget(item.kind==='paint');
          q.mask=!!item.maskEnabled;
        }
        if(['inside','above','below'].includes(args.operation)){
          const anchor=target(args.anchor);
          requireTarget(anchor!==item&&(args.operation!=='inside'||anchor.kind==='group'));
          q.anchor=anchor.id;q.parent=anchor.parentId??null;
        }
      }
    }
  }
  if(name==='chromove_component'){
    const layer=requireTarget(doc.paint.layers[args.layer]);
    requireTarget(!layer.locked);q.layer=layer.id;
  }
  if(name==='chromove_plan'||name==='chromove_copy_layer'){
    const book=doc.paint.designSystem?.versions;
    const entry=requireTarget(book?.items[args.plan]);
    requireTarget(entry.id!==book.active&&entry.state);
    q.source=entry.id;
    if(name==='chromove_copy_layer')q.layer=requireTarget(entry.state.layers[args.layer]).id;
    else if(args.operation==='open')requireTarget(entry.kind==='plan');
  }
  if(name==='chromove_poster'){
    const ids=Object.keys(doc.paint.imageDocuments??{});
    q.source=requireTarget(ids[args.source]);q.second=requireTarget(ids[args.second]);
  }
  const bundled=path.join(path.dirname(paintToolsExecutable()),process.platform==='win32'?'arachne.exe':'arachne');
  if(!process.env.CHROMOVE_CLI||path.resolve(process.env.CHROMOVE_CLI)===bundled){
    const plan=await computeAgentPlan(q);
    if(plan){
      if(plan.revision!==revision||!plan.body||typeof plan.route!=='string')throw Error('操作版本不符');
      return plan;
    }
  }
  const cli=process.env.CHROMOVE_CLI||bundled;
  return new Promise((resolve,reject)=>{
    const child=execFile(cli,['--json','agent-plan'],{timeout:15000,windowsHide:true,maxBuffer:16*1024*1024},(e,out)=>{
      if(e)return reject(Error('Rust CLI 未生成操作，请核对版本、参数和笔触长度'));
      try{
        const plan=JSON.parse(out);
        if(plan.revision!==revision||!plan.body||typeof plan.route!=='string')throw Error('操作版本不符');
        resolve(plan);
      }catch(err){reject(err);}
    });
    child.stdin.on('error',reject);child.stdin.end(JSON.stringify(q));
  });
}
