// SPDX-License-Identifier: GPL-3.0-only
import * as T from 'three';
import {brushHit} from './surface-pick.mjs';
import {axes,basis,direction,eye,look,neg} from './d4-axes.mjs';

export const viewSets=Object.freeze({
  air:['top','bottom','left','right','front-left','rear-right','player'],
  ground:['left','right','front-left','front-right','rear-left','rear-right','top','player'],
  sea:['left','right','front-left','rear-right','top','player'],
  generic:['front','right','top','player']
});
export function check(ok,error='visual_invalid_options'){
  if(!ok)throw Error(error);
}
export function range(n,min,max){
  check(Number.isFinite(n)&&n>=min&&n<=max);
  return n;
}
function vector(v){
  check(Array.isArray(v)&&v.length===3&&v.every(Number.isFinite));
  return new T.Vector3().fromArray(v);
}
const axis=v=>Array.isArray(v)&&axes.find((a,i)=>v[i>>1]===(i%2?-1:1)&&Math.hypot(...v)===1);

export function heading(doc,modelSha256,current,options){
  let saved;
  try{saved=axis(JSON.parse(localStorage.getItem('chromove.viewport.forward.v1.'+modelSha256)));}
  catch{/* The project and explicit axes remain usable with local storage disabled. */}
  const forward=options.forward||saved||axis(current?.forward)||(doc.paint.wtBinding?.id?'+x':'-z');
  const up=options.up||'+y';
  check(axes.includes(forward)&&axes.includes(up)&&forward[1]!==up[1]);
  return {forward,up};
}

// Measure after applying the rig. Subject framing must retain foreground
// occluders, so neither descendants nor other meshes are hidden.
export function measure(model){
  model.updateWorldMatrix(true,true);
  const world=new T.Box3(),subjects=new Map();
  model.traverseVisible(node=>{
    if(!node.isMesh)return;
    const source=node.isInstancedMesh||node.isSkinnedMesh?node:node.geometry;
    if(!source.boundingBox)source.computeBoundingBox();
    const box=source.boundingBox.clone().applyMatrix4(node.matrixWorld);
    if(box.isEmpty())return;
    world.union(box);
    for(let p=node;p&&p!==model;p=p.parent){
      if(!p.name||p.name.length>512)continue;
      if(!subjects.has(p.name))subjects.set(p.name,new T.Box3());
      subjects.get(p.name).union(box);
    }
  });
  const size=world.getSize(new T.Vector3()).length();
  check(!world.isEmpty()&&size>0&&Number.isFinite(size),'visual_no_surface');
  return {world,size,subjects,model};
}

function frameFor(view,{vehicle,forward:front,up},overrides){
  const {r,f,u}=basis({front,up});
  if(view==='player'){
    const [x,y]=({air:[0,.23],ground:[.54,.47],sea:[1.05,.54],generic:[.86,.55]})[vehicle];
    return look(f.map((v,i)=>-v+r[i]*x+u[i]*y),u);
  }
  if(view==='custom'){
    const yaw=T.MathUtils.degToRad(range(overrides.yaw,-360,360));
    const pitch=T.MathUtils.degToRad(range(overrides.pitch??0,-89.99,89.99));
    return look(f.map((v,i)=>v*Math.cos(yaw)+r[i]*Math.sin(yaw)+u[i]*Math.tan(pitch)),u);
  }
  if(/^(front|rear)-(left|right)$/.test(view)){
    const a=view.startsWith('front')?1:-1,b=view.endsWith('left')?-1:1;
    return look(f.map((v,i)=>a*v+b*r[i]+u[i]*(vehicle==='air'?.75:.45)),u);
  }
  check(['front','rear','top','bottom','under','left','right'].includes(view),'visual_unknown_view');
  return direction(view==='bottom'?'under':view,{front,up});
}

function autoCamera(view,box,options){
  const frame=frameFor(view,options,options);
  const normal=vector(eye(frame)),up=vector(neg(frame.down)),right=vector(frame.right);
  const center=box.getCenter(new T.Vector3()),half=box.getSize(new T.Vector3()).multiplyScalar(.5);
  const projection=options.projection??(view==='player'||view.includes('-')||view==='custom'?'perspective':'orthographic');
  const lens=range(options.lens??50,8,500),tan=18/lens;
  const fill=range(options.fill??.86,.05,1);
  const aspect=range(options.aspect??1,.05,20);
  let distance=0,extent=0;
  // Every projected corner must fit through both sides of the frustum.
  for(const x of [-half.x,half.x])for(const y of [-half.y,half.y])for(const z of [-half.z,half.z]){
    const d=new T.Vector3(x,y,z);
    const edge=Math.max(Math.abs(d.dot(right))/aspect,Math.abs(d.dot(up)))/fill;
    extent=Math.max(extent,edge);
    distance=Math.max(distance,d.dot(normal)+edge/tan);
  }
  check(extent>0,'visual_edge_on');
  if(projection==='orthographic')distance=half.length()*3;
  return {eye:center.clone().addScaledVector(normal,distance).toArray(),target:center.toArray(),
    up:up.toArray(),projection,fov:T.MathUtils.radToDeg(Math.atan(tan)*2),orthoHeight:extent*2,aspect};
}

export function frameScene(scene,options,current){
  const {view,subject,crop,size}=options;
  const bounds=subject?scene.subjects.get(subject):scene.world;
  check(bounds,'visual_unknown_subject');
  const params=options.camera??(view==='current'?current?.camera:autoCamera(view,bounds,options));
  check(params,'visual_viewport_unavailable');
  const {projection,aspect=1,fov=38,orthoHeight}=params;
  const position=vector(params.eye),target=vector(params.target),up=vector(params.up);
  const toward=target.clone().sub(position),distance=toward.length();
  check(distance>1e-10&&toward.clone().normalize().cross(up).length()>1e-8);
  check(['orthographic','perspective'].includes(projection));
  range(fov,.01,179.99);range(aspect,.05,20);
  const far=position.distanceTo(scene.world.getCenter(new T.Vector3()))+scene.size*1.2;
  const near=Math.min(distance*.001,scene.size*.00005);
  const h=orthoHeight??2*distance*Math.tan(T.MathUtils.degToRad(fov/2)),w=h*aspect;
  check(h>0&&Number.isFinite(w));
  const camera=projection==='orthographic'
    ?new T.OrthographicCamera(-w/2,w/2,h/2,-h/2,near,far)
    :new T.PerspectiveCamera(fov,aspect,near,far);
  camera.position.copy(position);camera.up.copy(up);camera.lookAt(target);
  const [x,y,cw,ch]=crop;
  camera.setViewOffset(aspect,1,x*aspect,y,cw*aspect,ch);
  camera.updateMatrixWorld();
  if(subject){
    const projection=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    check(new T.Frustum().setFromProjectionMatrix(projection).intersectsBox(bounds),'visual_subject_outside');
  }
  const ratio=aspect*cw/ch;
  const width=Math.max(1,Math.round(size*Math.min(1,ratio))),height=Math.max(1,Math.round(size/Math.max(1,ratio)));
  return {camera,width,height,record:{projection,eye:position.toArray(),target:target.toArray(),up:up.toArray(),
    fov,aspect,orthoHeight:h,distance,lens:18/Math.tan(T.MathUtils.degToRad(fov/2))}};
}

export async function probe(scene,camera,points,doc,signal){
  const ray=new T.Raycaster();
  check(Array.isArray(points)&&points.length<=64);
  const samples=[],normal=camera.getWorldDirection(new T.Vector3());
  let until=performance.now()+16;
  for(const xy of points){
    if(performance.now()>until){
      await new Promise(resolve=>setTimeout(resolve,0));
      signal.throwIfAborted();until=performance.now()+16;
    }
    check(Array.isArray(xy)&&xy.length===2&&xy.every(n=>Number.isFinite(n)&&n>=0&&n<=1));
    ray.setFromCamera(new T.Vector2(xy[0]*2-1,1-xy[1]*2),camera);
    const cos=ray.ray.direction.dot(normal);
    ray.near=camera.near/cos;ray.far=camera.far/cos;
    const hit=brushHit(scene.model,ray,()=>true);
    if(!hit){samples.push({xy,surface:null});continue;}
    const {object,face,faceIndex,uv,point}=hit;
    const material=Array.isArray(object.material)?object.material[face.materialIndex]:object.material;
    const slot=material.userData.sourceMaterial||material.name;
    const stack=slot===doc.source.material?doc.paint:doc.paint.textureSets?.[slot];
    const layerIds=stack?.layers.filter(l=>!l.reference&&l.visible!==false).map(l=>l.id)??[];
    // A ray proves the geometric slot, not per-texel layer attribution.
    const limit=Math.max(1,Math.floor(96/points.length));
    samples.push({xy,surface:object.name||object.parent?.name||slot,slot,face:faceIndex,uv:uv?.toArray()??null,
      point:point.toArray(),layerIds:layerIds.slice(-limit),layerCount:layerIds.length,layerScope:'slot'});
  }
  return samples;
}
