// SPDX-License-Identifier: GPL-3.0-only
import {surfaceWalk} from './d5-walk.mjs';
import * as THREE from 'three';

// Freeze a tangent plane on pointer-down. A drag over a gap, another shell,
// or the back of a panel must not suddenly pick a different design island.
export function anchorAt(v,mesh,clientX,clientY){
  if(!mesh||!v||mesh.parent!==v.scene)return [];
  const rc=v.canvas.getBoundingClientRect(),ray=new THREE.Raycaster(),cam=v.camera;
  cam.updateMatrixWorld();mesh.updateMatrixWorld();
  const cast=(x,y)=>ray.setFromCamera(new THREE.Vector2((x-rc.left)*2/rc.width-1,1-(y-rc.top)*2/rc.height),cam);
  cast(clientX,clientY);
  const hits=[];
  THREE.Mesh.prototype.raycast.call(mesh,ray,hits);
  hits.sort((a,b)=>a.distance-b.distance);
  const ids=mesh.userData.receivers,seen=new Set(),anchors=[];
  for(const h of hits){
    const id=ids?.[h.faceIndex],key=id?.join('/');
    if(!id||seen.has(key))continue;
    seen.add(key);
    const {a,b,c}=h.face,g=mesh.geometry;
    const tri=new THREE.Triangle(...[a,b,c].map(i=>new THREE.Vector3().fromBufferAttribute(g.attributes.position,i).applyMatrix4(mesh.matrixWorld)));
    const coords=[a,b,c].map(i=>new THREE.Vector2().fromBufferAttribute(g.attributes.uv,i));
    const plane=tri.getPlane(new THREE.Plane());
    if(Math.abs(plane.normal.dot(ray.ray.direction))<.015)continue;
    let walk;
    anchors.push({id,uv:h.uv.toArray(),project(x,y,follow=false){
      cast(x,y);
      if(follow){
        walk??=surfaceWalk(mesh,h.faceIndex);
        const live=walk?.(ray.ray);if(live)return live;
      }
      const p=ray.ray.intersectPlane(plane,new THREE.Vector3());if(!p)return null;
      const t=tri.getBarycoord(p,new THREE.Vector3());if(!t)return null;
      return ['x','y'].map(k=>coords[0][k]*t.x+coords[1][k]*t.y+coords[2][k]*t.z);
    }});
  }
  return anchors;
}

// A small independent view of the real scene. Reuse the live drawing material
// and renderer. Bound readback to one in-flight frame, and coalesce edits.
export function fixedCamera(v,canvas){
  if(!v)throw Error('请等待模型就绪');
  const {camera,renderer,scene}=v;
  camera.updateMatrixWorld();
  const cam=camera.clone(),w=canvas.width=448,h=canvas.height=300;
  cam.position.setFromMatrixPosition(camera.matrixWorld);cam.quaternion.setFromRotationMatrix(camera.matrixWorld);
  if(cam.isPerspectiveCamera){
    const a=w/h;
    if(camera.aspect>a)cam.zoom*=a/camera.aspect;
    cam.aspect=a;
  }else{
    const x=(cam.left+cam.right)/2,y=(cam.top+cam.bottom)/2;
    const half=Math.max(cam.top-cam.bottom,(cam.right-cam.left)*h/w)/2;
    Object.assign(cam,{left:x-half*w/h,right:x+half*w/h,top:y+half,bottom:y-half});
  }
  cam.updateProjectionMatrix();
  const target=new THREE.WebGLRenderTarget(w,h,{colorSpace:THREE.SRGBColorSpace});
  const pixels=new Uint8Array(4*w*h),ctx=canvas.getContext('2d'),frame=ctx.createImageData(w,h);
  let done=false,waiting=false,more=false,handle=0,last=0;
  let latestTransient=false,slow=false;
  function request(transient=false){
    if(done)return;
    latestTransient=transient;
    if(transient&&slow){more=false;return;}
    more=true;
    if(!transient&&handle){clearTimeout(handle);handle=0;}
    if(waiting||handle)return;
    const minDelay=transient?300:0;
    handle=setTimeout(render,Math.max(0,minDelay-(performance.now()-last)));
  }
  async function render(){
    handle=0;if(done)return;
    waiting=true;more=false;last=performance.now();
    const old=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel(),auto=renderer.autoClear;
    try{
      let result;
      try{
        renderer.setRenderTarget(target);renderer.autoClear=true;renderer.render(scene,cam);
        // Three rebinds its pack buffer when the GPU fence resolves. Release
        // the pending binding now so synchronous pixel readers keep working.
        const gl=renderer.getContext(),buffer=gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
        try{result=renderer.readRenderTargetPixelsAsync(target,0,0,w,h,pixels);}
        finally{gl.bindBuffer(gl.PIXEL_PACK_BUFFER,buffer);}
      }finally{renderer.setRenderTarget(old,face,level);renderer.autoClear=auto;}
      await result;if(done)return;
      // With slow GPU readback keep a stable comparison during the gesture.
      // Final frames bypass this throttle even when the camera is unchanged.
      const elapsed=performance.now()-last;
      if(elapsed>120)slow=true;
      else if(elapsed<45)slow=false;
      canvas.title=slow?'副视在操作结束时更新':'副视跟随预览';
      for(let i=0;i<h;i++)frame.data.set(pixels.subarray(i*w*4,(i+1)*w*4),(h-1-i)*w*4);
      ctx.putImageData(frame,0,0);
      canvas.dataset.frame=String(1+Number(canvas.dataset.frame||0));
    }catch{if(!done)canvas.dispatchEvent(new Event('pinerror'));}
    finally{waiting=false;if(done)target.dispose();else if(more)request(latestTransient);}
  }
  request();return {request,dispose(){done=true;clearTimeout(handle);if(!waiting)target.dispose();}};
}