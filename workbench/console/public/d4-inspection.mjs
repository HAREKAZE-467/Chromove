// SPDX-License-Identifier: GPL-3.0-only
// Orthographic inspection of the actual visible meshes, in chart coordinates.
// Borrow geometry and renderer. Never change the working camera or materials.
import * as THREE from 'three';
export function modelReference(v,frame,rect,canvas){
  if(!v?.renderer||v.renderer.getContext().isContextLost())throw Error('三维视图暂不可用');
  const {renderer,root}=v,scene=new THREE.Scene(),{width:w,height:h}=canvas;
  const origin=new THREE.Vector3(...frame.origin),right=new THREE.Vector3(...frame.right),
    up=new THREE.Vector3(...frame.down).negate(),normal=right.clone().cross(up).normalize();
  const clay=new THREE.MeshStandardMaterial({color:0x91a6b4,roughness:.85,metalness:.08,side:THREE.DoubleSide,flatShading:true});
  const target=new THREE.WebGLRenderTarget(w,h,{colorSpace:THREE.SRGBColorSpace,samples:2});
  const prior=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
  const auto=renderer.autoClear;
  try{
    let range=1;
    root.traverseVisible(m=>{
      if(!m.isMesh||m.isInstancedMesh||m.isSkinnedMesh||!m.layers.test(v.camera.layers)||!v.visible(m))return;
      const item=new THREE.Mesh(m.geometry,clay);
      item.matrixAutoUpdate=false;item.matrix.copy(m.matrixWorld);scene.add(item);
      const g=m.geometry;if(!g.boundingSphere)g.computeBoundingSphere();
      const s=g.boundingSphere.clone().applyMatrix4(item.matrix);
      range=Math.max(range,s.center.distanceTo(origin)+s.radius);
    });
    if(!scene.children.length)throw Error('没有可见模型');
    const [x0,y0,x1,y1]=rect,cam=new THREE.OrthographicCamera(x0,x1,-y0,-y1,.001,4*range);
    cam.position.copy(origin).addScaledVector(normal,2*range);cam.up.copy(up);cam.lookAt(origin);
    scene.background=new THREE.Color(0x101923);
    scene.add(new THREE.HemisphereLight(0xf5faff,0x7486a1,.72));
    for(const [x,y,z,power] of [[-.8,1,.42,2.75],[1,-.25,.15,.47]]){
      const light=new THREE.DirectionalLight(0xffffff,power);
      light.position.copy(normal).multiplyScalar(z).addScaledVector(right,x).addScaledVector(up,y);
      scene.add(light);
    }
    renderer.setRenderTarget(target);renderer.autoClear=true;renderer.render(scene,cam);
    const pixels=new Uint8Array(w*h*4);
    renderer.readRenderTargetPixels(target,0,0,w,h,pixels);
    const c=canvas.getContext('2d'),out=c.createImageData(w,h);
    for(let j=0;j<h;j++)out.data.set(pixels.subarray(j*w*4,(j+1)*w*4),(h-1-j)*w*4);
    c.putImageData(out,0,0);
  }finally{
    renderer.setRenderTarget(prior,face,mip);renderer.autoClear=auto;
    target.dispose();clay.dispose();
  }
}