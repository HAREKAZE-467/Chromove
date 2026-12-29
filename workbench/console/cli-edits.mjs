// SPDX-License-Identifier: GPL-3.0-only
import {describeAction} from './public/cli-actions.mjs';
import {surfaceDecal} from './cli-surface.mjs';

export function requireAction(ok,code,status=422,details){
  if(!ok)throw Object.assign(Error(code),{status,details});
}
export function validate(name,args){
  const def=describeAction(name);
  requireAction(def,'unknown_action',404,{name,help:'visual find KEYWORD'});
  requireAction(def.mode!=='handoff','human_required',403,{name,gui:def.gui,permission:def.permission});
  requireAction(args&&typeof args==='object'&&!Array.isArray(args),'expected_object');
  const missing=(def.required??[]).filter(k=>args[k]==null);
  const unknown=Object.keys(args).filter(k=>!Object.hasOwn(def.params,k));
  requireAction(!missing.length&&!unknown.length,'action_parameters',422,{name,missing,unknown,
    expected:Object.fromEntries(missing.map(k=>[k,def.params[k]])),help:'visual describe '+name});
  return def;
}
export function target(a,{doc,selected}){
  const id=a.id??selected?.id,slot=a.slot??(a.id==null?selected?.slot:null)??doc.source.material;
  requireAction(id&&!(a.id==null&&slot!==selected?.slot),'select_layer',422,{missing:['id']});
  const stack=slot===doc.source.material?doc.paint:doc.paint.textureSets?.[slot];
  const layer=stack?.layers?.find(l=>l.id===id);
  requireAction(layer,'layer_not_found',404,{slot,id});
  return {slot,id,layer};
}
const pick=(a,ks)=>Object.fromEntries(ks.filter(k=>a[k]!==undefined).map(k=>[k,a[k]]));
function material(a,creating=false){
  const values=pick(a,['color','metallic','roughness']);
  if(!Object.keys(values).length){
    requireAction(creating,'expected_material_channel');
    return {};
  }
  return {values:{...(creating?{color:'#ffffff',metallic:0,roughness:.5}:{}),...values},
    channels:{...(creating?{color:false,metallic:false,roughness:false}:{}),
      ...Object.fromEntries(Object.keys(values).map(k=>[k,true]))}};
}
function operation(name,a,ctx){
  const patch=pick(a,['name','opacity']);
  const image=(action,fields)=>({op:'image',action,...fields});
  if(name.startsWith('render.')){
    const field=name.slice(7);
    return {op:'render'+field[0].toUpperCase()+field.slice(1),[field]:a[field]};
  }
  switch(name){
    case 'canvas.clip':return image('setClipping',a);
    case 'canvas.stroke':return image('stroke',{target:'pixels',...a});
    case 'canvas.mask':
      requireAction(['createMask','invertMask'].includes(a.action),'mask_action');
      return {...a.options,op:'image',action:a.action,layerId:a.layerId,documentId:a.documentId};
    case 'layer.paint':return {op:'add',kind:'paint',parentId:a.parentId,patch:{...patch,...material(a,true)}};
    case 'layer.fill':
    case 'layer.rect':{
      const op={op:'add',kind:'fill',parentId:a.parentId,patch:{...patch,...material(a,true)}};
      if(name==='layer.rect'){
        requireAction(Array.isArray(a.rect)&&a.rect.length===4&&a.rect.every(Number.isFinite),'uv_rect');
        const [x,y,w,h]=a.rect;
        requireAction(x>=0&&y>=0&&w>0&&h>0&&x+w<=1&&y+h<=1,'uv_rect');
        op.op='addMasked';
        Object.assign(op.patch,{maskBase:0,maskEnabled:true});
        op.stroke={uv:true,rect:[x,y,x+w,y+h],value:1,opacity:1};
      }
      return op;
    }
    case 'layer.decal':
    case 'text.add':return {op:'add',kind:'decal',parentId:a.parentId,patch:{...patch,space:'uv',
      ...pick(a,['x','y','scale','rotation']),...(name==='text.add'?
        {text:{...a.style,content:a.text,...pick(a,['color'])}}:{image:a.image})}};
    case 'layer.group':return {op:'group',ids:a.ids,patch};
    case 'canvas.create':return image('create',{patch:{name:a.name??'Canvas',width:a.width??4096,height:a.height??4096,colorSpace:'srgb'}});
    case 'canvas.add':return image('addLayer',pick(a,['documentId','kind','patch','index','parentId']));
    case 'canvas.update':return image('updateLayer',pick(a,['documentId','layerId','patch']));
    case 'scene.visibility':return {op:'renderVisibility',visibility:a.visibility};
    case 'scene.rename':return {op:'renameObjects',names:a.names};
    case 'scene.shade':return {...a.options,op:'shadeObjects'};
  }
  const id=a.id??target(a,ctx).id;
  const update=patch=>({op:'update',id,patch});
  switch(name){
    case 'layer.opacity':
      requireAction(Number.isFinite(a.opacity)&&a.opacity>=0&&a.opacity<=1,'opacity_0_to_1');
      return update({opacity:a.opacity});
    case 'layer.update':return update(a.patch);
    case 'material.set':return {...update(material(a)),mergeChannels:true};
    case 'text.set':return update({text:a.text});
    case 'mask.save':
      requireAction(typeof a.asset==='string'&&Object.hasOwn(ctx.doc.paint.assets??{},a.asset),'expected_project_mask');
      return update({mask:a.asset,maskEnabled:true});
    case 'mask.set':return update({maskEnabled:a.enabled,...(a.base==null?{}:{maskBase:a.base})});
    case 'layer.move':return {op:'move',id,index:a.index};
    case 'layer.arrange':return {op:'arrange',id,...pick(a,['placement','anchorId','parentId'])};
    case 'layer.duplicate':return {op:'duplicate',id};
    case 'brush.stroke':return {op:'stroke',id,stroke:a.stroke,target:a.target??'material'};
    default:throw Error('unsupported_edit');
  }
}
export function compile(steps,ctx){
  requireAction(Array.isArray(steps)&&steps.length&&steps.length<=128,'expected_1_to_128_edits');
  return steps.map(({action,args={},as},i)=>{
    try{
      requireAction(validate(action,args).mode==='edit','non_atomic_action',422,{use:'edit.sequence'});
      let op;
      if(action.startsWith('surface.'))op=surfaceDecal(action,args,ctx.doc);
      else{
        const edit=operation(action,args,ctx);
        const slot=args.slot??(edit.id&&args.id==null?ctx.selected?.slot:null);
        op=slot!=null&&slot!==ctx.doc.source.material?{op:'textureSet',name:slot,edit}:edit;
      }
      if(as!==undefined||['canvas.create','canvas.add'].includes(action))op.as=as??'canvas'+i;
      return JSON.parse(JSON.stringify(op));
    }catch(e){e.details={...e.details,step:i,action};throw e}
  });
}
