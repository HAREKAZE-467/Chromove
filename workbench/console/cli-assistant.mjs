// SPDX-License-Identifier: GPL-3.0-only
// Dispatcher for the same bounded tool schemas and planners used by the GUI.
// ctx belongs to the local service. No route, project ID or grant comes from a model.
import {assistantActions} from './public/cli-assistant.mjs';
import {validAction} from './public/chromove-workbench-tools.mjs';
import {planWork,sceneSummary,surfaceRequest,surfaceSummary} from './public/chromove-workbench.mjs';
import {prepare,needsReview} from './public/chromove-workbench-actions.mjs';

const native=new Set(['edit_mesh','brush','stack','component','save_plan','copy_layer','poster']);
const local=new Set(['canvas_create','element_batch','element_info','element_preview','element_place','elements','index']);
const editable=new Set(['loft','build','mesh','transform','edit_mesh']);
const routes=new Set(['batch','commands','elements','mesh-edit','model','artboards']);
function fail(code,status=422,extra={}){
  throw Object.assign(Error(code),{status,...extra});
}

export async function assistantAction(id,args,ctx){
  const entry=assistantActions.find(a=>a.id===(id==='layer.adjust'?'assistant.adjust':id));
  if(!entry)fail('unknown_action');
  const {doc,project,revision,requestId,selected,call}=ctx;
  const check=()=>{
    ctx.signal?.throwIfAborted();
    if(ctx.allowed?.()===false)fail('permission_denied',403);
    if(!doc||doc.id!==project||doc.revision!==revision)fail('revision_conflict',409);
  };
  check();
  const name=entry.tool,key=entry.id.slice('assistant.'.length);
  if(entry.external==='handoff')fail('human_review_required',403);
  const missing=entry.required.filter(k=>!Object.hasOwn(args??{},k));
  if(missing.length)fail('missing_parameters',422,{missing});
  if(!validAction(name,args))fail('invalid_arguments');
  // Personal and destructive variants remain in the individually reviewed channel.
  const work={name,args};
  if(needsReview(work)||args.query?.replace(/#([0-9]+)$/,'').trim().startsWith('personal:')||
     args.element>=1000||args.items?.some(i=>i.element>=1000))fail('human_review_required',403);
  if(editable.has(key)&&(doc.source.format!=='glb'||doc.source.preservedSurface||doc.paint.gameTemplate))
    fail('mesh_not_editable');
  if(key==='surface_query'||key==='surface_plan'){
    const r=await call('/surface-design/agent',surfaceRequest(name,args,revision));
    if(r.revision!==revision)fail('revision_conflict',409);
    return surfaceSummary(name,args,r,revision);
  }
  if(key==='selected'&&!selected?.id)fail('selection_required',422,{missing:['selected.id']});
  let plan;
  if(native.has(key)){
    const {agentPlan}=await import('./agent-plan.mjs');
    plan=await agentPlan(doc,{revision,name,args});
    if(plan.revision!==revision)fail('revision_conflict',409);
  }else if(local.has(key)&&key!=='index'){
    plan=await prepare(doc,null,work);
  }else{
    const {objectSlots:objects,textureSlots:slots}=await call('/paint/render-objects');
    const names=[...new Set([doc.source.material,...Object.keys(slots)])];
    const scene={names,objects,slots,selected:selected?.id,selectedSlot:selected?.slot??doc.source.material};
    if(key==='scene')return sceneSummary(doc,scene,'other');
    if(key==='transform')scene.binding=await call('/viewport');
    plan=key==='index'?await prepare(doc,scene,work):planWork(doc,scene,work);
  }
  check();
  if(entry.mode==='read'&&Array.isArray(plan.data))return {revision,page:plan.data};
  if(entry.mode!=='write'||!routes.has(plan.route)||!plan.body)fail('unsupported_plan');
  const body={...plan.body,revision};
  if(plan.route==='batch')return ctx.work({...body,requestId});
  if(plan.route==='elements')body.requestId=requestId;
  const route=plan.route==='commands'?'/paint/commands?receipt=1':'/paint/'+plan.route;
  const receipt=await call(route,body);
  const head=receipt.document??receipt;
  if(head.revision!==revision+1||head.id&&head.id!==project)fail('unconfirmed_write',409);
  return {revision:head.revision,...(receipt.layerIds?{layerIds:receipt.layerIds}:{}),...(receipt.replayed?{replayed:true}:{})};
}
