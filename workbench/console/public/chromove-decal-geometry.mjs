// SPDX-License-Identifier: GPL-3.0-only
import {Quaternion,Vector3} from 'three';

const full=[0,0,1,1];
const unit=[1,1];
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));

// The projector center and dimensions refer to the visible crop. Crop bounds
// stay in source-image coordinates even when either local axis is reversed.
export function footprint(p,aspect){
  const {crop=full,stretch=unit}=p;
  return aspect.map((length,i)=>length*Math.abs(stretch[i])*(crop[i+2]-crop[i]));
}

// Half angle of the covered arc. Keep both edges fixed, including when
// the user switches crop or reverses a single local axis.
export function bendCoordinate(t,degrees=0){
  if(!degrees)return t;
  const a=Math.abs(degrees)*Math.PI/180,x=2*t-1;
  return .5+.5*(degrees>0?Math.asin(clamp(x*Math.sin(a),-1,1))/a:Math.sin(x*a)/Math.sin(a));
}

export function sourceUV(p,point){
  const {crop=full,stretch=unit}=p;
  return point.map((t,i)=>{
    const x=bendCoordinate(t,p.bend?.[i]);
    return crop[i]+(stretch[i]<0?1-x:x)*(crop[i+2]-crop[i]);
  });
}

export function mirror(p,axis){
  const stretch=[...(p.stretch||unit)];
  stretch[axis]*=-1;
  return {stretch};
}

// distance is positive outward. Keep the opposite edge stationary.
export function adjustEdge(p,aspect,axis,side,distance,vector,cropping){
  const stretch=[...(p.stretch||unit)],crop=[...(p.crop||full)];
  const original=p.size*aspect[axis],span=crop[axis+2]-crop[axis];
  const scale=Math.abs(stretch[axis]),length=original*span*scale;
  let shift;
  if(cropping){
    const end=side*Math.sign(stretch[axis])>0;
    const index=axis+(end?2:0),fixed=crop[axis+(end?0:2)];
    const next=crop[index]+(end?1:-1)*distance/(original*scale);
    crop[index]=end?clamp(next,fixed+.01,1):clamp(next,0,fixed-.01);
    shift=original*scale*(crop[axis+2]-crop[axis]-span);
  }else{
    const next=clamp((length+distance)/(original*span),.05,8);
    stretch[axis]=Math.sign(stretch[axis])*next;
    shift=original*span*(next-scale);
  }
  const center=new Vector3(...p.center).addScaledVector(vector,shift*side/2).toArray();
  return cropping?{center,crop}:{center,stretch};
}

export function followSurface(p,hit){
  // Dragging a view-projected decal translates its origin only.
  if(p.mapping==='view')return {center:hit.point,normal:p.normal,up:p.up};
  const from=new Vector3(...p.normal).normalize(),normal=new Vector3(...hit.normal).normalize();
  if(from.dot(normal)<-.5)return null;
  // Transport the previous up vector by the shortest rotation. Camera changes
  // should not spin the image when moving across adjacent triangles.
  const up=new Vector3(...p.up).projectOnPlane(from).normalize()
    .applyQuaternion(new Quaternion().setFromUnitVectors(from,normal));
  return {center:hit.point,normal:normal.toArray(),up:up.toArray()};
}
