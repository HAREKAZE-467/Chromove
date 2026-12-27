// SPDX-License-Identifier: GPL-3.0-only
import * as T from 'three'
import {surface,makeBox} from './spatial51-geometry.mjs'
export function spatialBridge({viewAt,request,identity,visibleToCamera,cleanup,moveStamp,ray,hit,readLens=viewAt}){
 let frame,wire
 function dispose(o){
  if(!o)return
  o.removeFromParent();o.geometry.dispose();o.material.dispose();request()
 }
 function clear(){dispose(frame);dispose(wire);frame=wire=null}
 function lines(scene,geometry,color,front){
  const m=new T.LineBasicMaterial({color,depthTest:!front,depthWrite:false,transparent:true,opacity:.94,toneMapped:false})
  const obj=new T.LineSegments(geometry,m)
  obj.renderOrder=1100;obj.layers.enableAll();scene.add(obj);request();return obj
 }
 function show(anchor,options){
  const v=viewAt(),box=makeBox(anchor,options)
  if(!frame){
   const cube=new T.BoxGeometry(2,2,2)
   frame=lines(v.scene,new T.EdgesGeometry(cube),0x47dfef,true);cube.dispose()
  }
  dispose(wire);wire=null
  frame.position.fromArray(box.center);frame.scale.fromArray(box.half)
  frame.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(...box.basis.map(a=>new T.Vector3(...a))))
  frame.updateMatrixWorld(true);request()
 }
 function showWire(arr,color=0xffaf56){
  dispose(wire);wire=null
  if(!arr.length)return
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(arr,3))
  wire=lines(viewAt().scene,g,color,true)
 }
 function capture(x,y){
  const found=hit(x,y,true),v=viewAt()
  if(!v||!found||cleanup.hidden(found.id))return
  const parts=[]
  let anchor,original,scale,skipped=0,canEdit=false
  v.root.traverseVisible(mesh=>{
   if(!visibleToCamera(mesh,v))return
   const id=identity(mesh),g=mesh.geometry,p=g?.attributes.position
   if(!id||!p||!g.attributes.uv||mesh.isSkinnedMesh||mesh.isInstancedMesh||g.morphAttributes?.position?.length){skipped++;return}
   const ix=g.index,start=Math.max(0,g.drawRange.start),end=Math.min(ix?.count??p.count,start+g.drawRange.count)
   if(end<=start||start%3||end%3)return
   const matrix=mesh.matrixWorld.elements.slice(),sign=Math.sign(mesh.matrixWorld.determinant())
   const seed=id[0]===found.id[0]&&id[1]===found.id[1]
   if(seed){
    const off=3*found.id[2],corners=[0,1,2].map(i=>new T.Vector3().fromBufferAttribute(p,ix?ix.getX(off+i):off+i).applyMatrix4(mesh.matrixWorld))
    const tri=new T.Triangle(...corners),point=ray.ray.intersectTriangle(...corners,false,new T.Vector3())
    if(!point||!sign)return
    const weights=tri.getBarycoord(point,new T.Vector3()).toArray()
    anchor=surface({points:corners.map(p=>p.toArray())},{t:[0,1,2],weights})
    if(new T.Vector3(...anchor.basis[2]).dot(ray.ray.direction)>0){
     anchor.basis[0]=anchor.basis[0].map(v=>-v);anchor.basis[2]=anchor.basis[2].map(v=>-v)
    }
    const depth=-point.clone().applyMatrix4(v.camera.matrixWorldInverse).z
    scale=2*(v.camera.isOrthographicCamera?1:depth)/Math.abs(v.camera.projectionMatrix.elements[5])
    original=mesh.userData.original??mesh
    canEdit=!cleanup.count&&p.array instanceof Float32Array&&!p.normalized&&!p.isInterleavedBufferAttribute
   }
   let positions
   if(!p.isInterleavedBufferAttribute&&!p.normalized&&!p.isFloat16BufferAttribute&&p.itemSize===3)positions=p.array.slice()
   else{
    positions=new Float64Array(3*p.count)
    for(let i=0;i<p.count;i++)new T.Vector3().fromBufferAttribute(p,i).toArray(positions,i*3)
   }
   parts.push({positions,index:ix?ix.array.slice():null,start,count:end-start,mask:cleanup.mask(id)?.slice(),matrix,sign,id,seed,seedFace:seed?found.id[2]:-1})
  })
  if(!anchor)return
  const stamp=moveStamp(v),root=v.root
  return {parts,original,canEdit,anchor,scale,skipped,extent(px,py){
   const r=v.canvas.getBoundingClientRect()
   const mouse=new T.Vector2((px-r.left)/r.width*2-1,1-(py-r.top)/r.height*2)
   const pointer=new T.Raycaster()
   pointer.setFromCamera(mouse,v.camera)
   const center=new T.Vector3(...anchor.center),normal=new T.Vector3(...anchor.basis[2])
   const pt=pointer.ray.intersectPlane(new T.Plane().setFromNormalAndCoplanarPoint(normal,center),new T.Vector3())
   if(!pt||pt.distanceTo(center)>scale*2)return null
   pt.sub(center)
   return anchor.basis.slice(0,2).map(axis=>Math.max(scale*8/r.height,Math.abs(pt.dot(new T.Vector3(...axis))))*2000)
  },valid(){
   const now=viewAt()
   return now?.root===root&&moveStamp(now)===stamp
  }}
 }
 return {clear,capture,show,showWire,lens:readLens}
}