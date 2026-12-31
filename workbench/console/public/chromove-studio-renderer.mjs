// SPDX-License-Identifier: GPL-3.0-only
import * as T from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {createViewportModelLoader} from './viewport-model-loader.mjs';
import {applySurfaceMarks,applySourceFactors,fillLivePaintTextures,updateLivePaintTextures,livePaintTextureSpaces} from './viewport-materials.mjs';
import {pbrBands,openPbr} from './visual-capture-stream.mjs';
import {packLiveTextures} from './uv-selection-geometry.mjs';
import {activePaintChannels} from './paint-channels.mjs';

const radians=T.MathUtils.degToRad;
async function fetchBytes(doc,path,body,signal){
  const response=await fetch('/api/projects/'+doc.id+'/paint/'+path,{method:'POST',signal,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:doc.revision,...body})});
  if(response.status===204)throw Error('工程已变化，请关闭摄影棚重新打开');
  if(!response.ok)throw Error((await response.json()).error||'读取模型失败');
  if(response.headers.get('X-Paint-Revision')!==String(doc.revision))throw Error('studio_revision_changed');
  return response.arrayBuffer();
}
function texture(space,size,previous){
  const map=new T.DataTexture(previous??new Uint8Array(size*size*4),size,size);
  map.colorSpace=space;map.generateMipmaps=true;map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;map.anisotropy=4;
  return map;
}
async function applyPaint(model,doc,size,signal,resources,candidate,observe,skin,settings){
  // The previous renderer has already disposed its GL objects. Retain only
  // CPU bytes for one bounded studio and only in the authorized session.
  const reuse=observe&&!skin&&size===4096?settings.reuse:null;
  const prior=!settings.bypass&&reuse?.packed?.project===doc.id?reuse.packed.slots:null;
  if(settings.reuse)settings.reuse.packed=null;
  const slots=new Map();
  const {paint}=doc,byName=new Map();
  model.traverse(node=>{
    if(!node.isMesh)return;
    for(const m of [node.material].flat()){
      const name=m.userData.sourceMaterial||m.name;
      if(!byName.has(name))byName.set(name,new Set());
      byName.get(name).add(m);
      applySourceFactors(m,paint.sourceMaterials?.[name]);
    }
  });
  if(!skin)await applySurfaceMarks(model,paint.sourceMaterials,id=>'/api/projects/'+doc.id+'/paint/assets/'+encodeURIComponent(id));
  const stacks=[[doc.source.material,paint],...Object.entries(paint.textureSets??{})];
  skin?.validate(stacks.map(([name])=>name));
  // Never mix layouts. Reuse only arrays for the exact channel set.
  for(const [name,stack] of stacks){
    const saved=prior?.get(name);
    if(saved&&Object.keys(saved.data).join()!==Object.keys(livePaintTextureSpaces(activePaintChannels(stack))).join())prior.delete(name);
  }
  const controller=new AbortController();
  const taskSignal=AbortSignal.any([signal,controller.signal]);
  const prepare=name=>{
    const body={textureSet:name,resolution:size,studio:true,bypass:settings.bypass===true,
      packedPreview:!!reuse,priorContent:prior?.get(name)?.tag};
    const result=openPbr(doc,body,taskSignal).then(response=>({response}),error=>({error}));
    return {body,result};
  };
  let pending;
  try{
    for(const [index,[name,stack]] of stacks.entries()){
      const materials=byName.get(name);
      if(!materials?.size)throw Error('模型材质无法对应 · '+name);
      const channels=skin?['color','normal']:activePaintChannels(stack);
      const preview=candidate&&stack.layers.some(l=>l.id===candidate.id&&l.image===candidate.image);
      const data=prior?.get(name)?.data;
      const keys=Object.keys(livePaintTextureSpaces(channels));
      const {maps}=updateLivePaintTextures(null,size,channels,space=>texture(space,skin?1:size,data?.[keys.shift()]));
      for(const t of Object.values(maps)){resources.add(t);t.needsUpdate=true;}
      let sampled;
      if(skin){
        sampled=await skin.paint(name,maps);
      }else if(observe){
        const {body,result}=pending??prepare(name);
        const {error,response}=await result;
        if(error)throw error;
        taskSignal.throwIfAborted();
        // Only one subsequent compressed frame can be in flight. The native
        // queue still runs one detail compositor at a time.
        pending=size===4096&&index+1<stacks.length?prepare(stacks[index+1][0]):null;
        const tag=response.headers.get('X-Paint-Content');
        if(response.headers.get('X-Paint-Reuse')==='1'){
          const saved=prior?.get(name);
          if(!tag||tag!==saved?.tag)throw Error('visual_invalid_reuse');
          if(settings.timing)settings.timing.reusedSlots=(settings.timing.reusedSlots??0)+1;
        }else{
          // The packer preserves unused detail bytes. Clear them before
          // replacing an older texture to match a newly allocated frame.
          data?.detail?.fill(0);
          await pbrBands(doc,body,taskSignal,(pixels,row,height)=>{
            const slice=name=>maps[name]?.image.data.subarray(row*size*4,(row+height)*size*4);
            packLiveTextures(pixels,15,slice('color'),slice('scalar'),slice('detail'),slice('normal'),slice('emission'));
          },response);
        }
        prior?.delete(name);
        if(reuse&&tag)slots.set(name,{tag,data:Object.fromEntries(Object.entries(maps).map(([k,m])=>[k,m.image.data]))});
      }else{
        const pixels=new Uint8Array(await fetchBytes(doc,'live',{textureSet:name,resolution:size,format:'pbr8',studio:true,
          ...(preview?{candidate}:{} )},signal));
        fillLivePaintTextures(pixels,size,maps);
      }
      for(const m of materials){
        m.color.set(0xffffff);m.map=maps.color;
        // A color-only replacement must keep the original model's PBR parameters.
        if(m.isMeshStandardMaterial&&(!skin||sampled.material)){
          m.metalnessMap=m.roughnessMap=maps.scalar;m.metalness=m.roughness=1;
          if(channels.includes('ao'))m.aoMap=maps.scalar;
          if(maps.normal){m.normalMap=maps.normal;m.normalScale.set(1,1);}
          if(channels.includes('height')){m.bumpMap=maps.detail;m.bumpScale=.04;}
          if(maps.emission){m.emissiveMap=maps.emission;m.emissive.set(0xffffff);}
        }
        if(sampled?.transparent){
          m.alphaMap=null;m.alphaTest=0;m.transparent=true;m.opacity=1;m.depthWrite=false;
        }else if(channels.includes('alpha')){m.alphaMap=maps.detail;m.transparent=true;m.opacity=1;}
        m.needsUpdate=true;
      }
    }
    if(reuse)reuse.packed={project:doc.id,slots};
  }finally{controller.abort()}
}

export async function createStudio(doc,settings,signal,candidate){
  const loader=createViewportModelLoader();
  loader.manager=new T.LoadingManager();
  loader.manager.setURLModifier(url=>{
    if(!/^(blob:|data:)/.test(url))throw Error('摄影棚需要已内嵌资源的 GLB');
    return url;
  });
  const bytes=await fetchBytes(doc,'model-glb',{},signal);
  // Hash exactly the posed source handed to GLTFLoader, including saved mesh edits.
  const modelSha256=settings.observe?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join(''):undefined;
  const {scene:model}=await loader.parseAsync(bytes,'');
  const resources=new Set(),scene=new T.Scene(),perspective=new T.PerspectiveCamera();
  let renderer,environment;
  function dispose(){
    for(const entry of resources)entry.dispose?.();
    environment?.dispose();
    renderer?.dispose();renderer?.forceContextLoss();
  }
  try{
    signal.throwIfAborted();
    const rig=poseRig(T,model);
    const meshes=[];
    model.traverse(node=>{
      if(node.isLight)node.visible=false;
      if(doc.paint.renderVisibility?.[node.name]===false)node.visible=false;
      if(!node.isMesh)return;
      meshes.push(node);node.castShadow=true;
      resources.add(node.geometry);
      for(const m of [node.material].flat()){
        resources.add(m);
        for(const t of Object.values(m))if(t?.isTexture)resources.add(t);
      }
    });
    if(settings.finish==='paint'){
      const started=performance.now();
      await applyPaint(model,doc,settings.size,signal,resources,candidate,settings.observe,settings.skin,settings);
      if(settings.timing)settings.timing.texture=Math.round(performance.now()-started);
    }
    if(settings.finish==='clay'){
      const clay=new T.MeshStandardMaterial({color:0xdad6cd,roughness:.64,side:T.DoubleSide});
      resources.add(clay);for(const node of meshes)node.material=clay;
    }
    signal.throwIfAborted();
    model.updateMatrixWorld(true);
    const sceneBox=new T.Box3(),bounds=new Map(),subjects=new Map();
    // Bound individual objects in world space. Framing an object never removes its surroundings.
    model.traverseVisible(n=>{if(n.isMesh){
      if(!n.geometry.boundingBox)n.geometry.computeBoundingBox();
      const world=n.geometry.boundingBox.clone().applyMatrix4(n.matrixWorld);
      if(world.isEmpty())return;
      sceneBox.union(world);
      const name=n.parent!==model&&n.parent?.name&&n.parent.isGroup?n.parent.name:n.name;
      if(name&&name.length<=512){
        if(!bounds.has(name))bounds.set(name,new T.Box3());
        bounds.get(name).union(world);subjects.set(name,name);
      }
      for(const m of [n.material].flat())if(m.map)resources.add(m.map);
    }});
    const pivot=new T.Group();pivot.add(model);scene.add(pivot);
    const seaFrame=[sceneBox.min.y,sceneBox.max.y-sceneBox.min.y,
      (sceneBox.min.x+sceneBox.max.x)/2,(sceneBox.min.z+sceneBox.max.z)/2,sceneBox.getSize(new T.Vector3()).length()/2];
    let ocean,amplitude,updateFoam;
    function water(v,box,radius){
      if(!v.sea){if(ocean)ocean.visible=false;return;}
      if(!ocean){
        const grid=new T.PlaneGeometry(2,2,192,192);
        grid.rotateX(-Math.PI/2);
        const p=grid.attributes.position;
        // Dense wave geometry near the subject, with a coarser horizon.
        const spread=t=>t*(3+38*t**4);
        for(let i=0;i<p.count;i++)p.setXYZ(i,spread(p.getX(i)),0,spread(p.getZ(i)));
        const mat=new T.MeshStandardMaterial({color:0x125064,roughness:.23,metalness:.28,side:T.DoubleSide});
        updateFoam=foamMaterial(T,mat,sceneBox);resources.add(grid);resources.add(mat);ocean=new T.Mesh(grid,mat);scene.add(ocean);
      }
      if(amplitude!==v.wave){
        amplitude=v.wave;
        const p=ocean.geometry.attributes.position;
        for(let i=0;i<p.count;i++){
          const x=p.getX(i),z=p.getZ(i);
          p.setY(i,amplitude*.00036*(Math.sin(7*x+3*z)+.55*Math.sin(13*z-4*x)+.29*Math.cos(23*x+17*z)+.16*Math.sin(47*z-19*x)));
        }
        p.needsUpdate=true;ocean.geometry.computeVertexNormals();ocean.geometry.computeBoundingSphere();
      }
      if(v.seaFrame){
        const [low,height,x,z,scale]=v.seaFrame,center=box.getCenter(new T.Vector3());
        ocean.position.set(x-center.x,low+height*v.tide/100-center.y,z-center.z).divideScalar(radius);
        ocean.scale.setScalar(scale/radius);
      }else{
        ocean.scale.setScalar(1);
        ocean.position.set(0,(box.max.y-box.min.y)*(v.tide/100-.5)/radius,0);
      }
      updateFoam(v,v.seaFrame?.[4]||radius);ocean.receiveShadow=v.shadow;ocean.visible=true;
    }
    renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
    renderer.setPixelRatio(1);
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
    renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
    const pmrem=new T.PMREMGenerator(renderer),room=new RoomEnvironment();
    try{environment=pmrem.fromScene(room,.04);}finally{room.dispose();pmrem.dispose();}
    scene.environment=environment.texture;
    const sun=new T.DirectionalLight(),fill=new T.HemisphereLight(0xfff7ef,0x878ea4,.6);
    sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
    Object.assign(sun.shadow.camera,{left:-2,right:2,top:2,bottom:-2,near:.1,far:15});
    sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.0004;sun.shadow.normalBias=.008;resources.add(sun.shadow);
    const plane=new T.Mesh(new T.PlaneGeometry(12,12),new T.ShadowMaterial({opacity:.48,color:0x15121a}));
    resources.add(plane.geometry);resources.add(plane.material);
    plane.rotateX(-Math.PI/2);plane.receiveShadow=true;
    scene.add(sun,fill,plane);
    const gl=renderer.getContext();
    // Review only. Use the same world scale on all axes and keep the studio
    // perspective lens untouched for ordinary photographs and export.
    const half=Math.max(...sceneBox.getSize(new T.Vector3()).toArray())*1.08/sceneBox.getSize(new T.Vector3()).length();
    const orthographic=new T.OrthographicCamera(-half,half,half,-half,.01,40);
    function light(v){
      const a=radians(v.light);
      sun.position.set(Math.sin(a)*4,v.rig==='edge'?1.6:4,Math.cos(a)*4);
      sun.intensity=v.intensity;sun.color.set(v.rig==='daylight'?0xffe4c1:v.rig==='edge'?0xc3ddff:0xfff9f1);
      scene.environmentIntensity=v.rig==='soft'?.84:.38;
      fill.intensity=v.rig==='edge'?.2:.62;
    }
    function draw(v,size,pass='preview',camera=perspective){
      if(signal.aborted||gl.isContextLost())throw Error('绘制中断，请重试');
      rig.apply(v.poses);
      const box=v.subject?bounds.get(v.subject):sceneBox;
      if(!box)throw Error('原取景物体已移除，请重新选择');
      const radius=box.getSize(new T.Vector3()).length()/2;
      if(!(radius>0&&Number.isFinite(radius)))throw Error('没有可见模型');
      const center=box.getCenter(new T.Vector3());
      pivot.scale.setScalar(1/radius);pivot.position.copy(center).multiplyScalar(-1/radius);
      plane.position.y=(box.min.y-center.y)/radius-.002;
      water(v,box,radius);
      const pitch=radians(v.pitch),yaw=radians(v.yaw);
      camera.fov=T.MathUtils.radToDeg(2*Math.atan(18/v.lens));camera.near=.01;camera.far=Math.max(80,v.distance+sceneBox.getSize(new T.Vector3()).length()/radius);
      camera.position.setFromSphericalCoords(v.distance,Math.PI/2-pitch,yaw);
      camera.lookAt(0,0,0);camera.rotateZ(radians(v.roll));
      if(camera.isPerspectiveCamera){
        if(v.shiftX||v.shiftY)camera.setViewOffset(size,size,-size*(v.shiftX||0)/100,size*(v.shiftY||0)/100,size,size)
        else camera.clearViewOffset()
      }
      camera.updateProjectionMatrix();
      light(v);
      // Background belongs below both transparent passes. Shadows are never
      // composited into the subject, even when they overlap its silhouette.
      const shadow=pass==='shadow';
      scene.background=pass==='preview'&&!v.transparent?new T.Color(v.background):null;
      renderer.setClearColor(0x000000,0);
      plane.visible=!v.sea&&(shadow||pass==='preview'&&v.shadow);
      // A water set replaces the floor. Use the existing underlay pass to
      // keep water and cast shadows editable underneath the clipped subject.
      if(ocean){
        ocean.visible=!!v.sea;
        const mask=pass==='subject'&&v.shadow;
        ocean.renderOrder=mask?-1000:0;
        ocean.material.colorWrite=!mask;
      }
      renderer.setSize(size,size,false);
      if(gl.drawingBufferWidth!==size||gl.drawingBufferHeight!==size)throw Error('显卡无法输出所选尺寸，请降低分辨率重试');
      // ShadowMap uses the camera layer mask too. Keep casters on layer 0
      // and suppress their color writes only for the dedicated shadow pass.
      camera.layers.set(0);
      const hidden=new Map();
      if(shadow)for(const n of meshes)for(const m of [n.material].flat()){
        if(!hidden.has(m))hidden.set(m,[m.colorWrite,m.depthWrite]);
        m.colorWrite=false;m.depthWrite=false;
      }
      try{renderer.render(scene,camera);}
      finally{for(const [m,[color,depth]] of hidden){m.colorWrite=color;m.depthWrite=depth;}}
      if(gl.isContextLost())throw Error('显卡连接中断，请重试');
      return renderer.domElement;
    }
    function freeze(v){
      const canvas=draw(v,v.size,'subject');
      const png=()=>{const data=canvas.toDataURL('image/png');if(!data.includes(','))throw Error('出图失败，请重试');return data.split(',')[1];};
      const image=png();
      let shadow;
      if(v.shadow){draw(v,v.size,'shadow');shadow=png();}
      let background;
      if(!v.transparent){
        const bg=document.createElement('canvas');bg.width=bg.height=v.size;
        const g=bg.getContext('2d');g.fillStyle=v.background;g.fillRect(0,0,v.size,v.size);
        background=bg.toDataURL('image/png').split(',')[1];
      }
      return {image,shadow,background};
    }
    function turnaround(v){
      const sheet=document.createElement('canvas');
      sheet.width=3*384;sheet.height=384;
      const ctx=sheet.getContext('2d');
      for(const [i,yaw] of [0,90,180].entries()){
        const tile=draw({...v,yaw,pitch:0,roll:0,distance:5},512,'preview',orthographic);
        ctx.drawImage(tile,i*384,0,384,384);
      }
      for(const quality of [.89,.76,.6]){
        const image=sheet.toDataURL('image/jpeg',quality);
        if(image.length<600000)return image;
      }
      throw Error('三视图超出单次预览大小，请使用单个镜头');
    }
    // Dedicated inspection sessions keep the GLB in the registered world frame.
    // Reuse the studio textures, pose rig, PMREM and renderer for every view.
    if(settings.observe){
      sun.castShadow=false;renderer.shadowMap.enabled=false;
      plane.visible=false;renderer.setClearColor(0,0);
      return {model,modelSha256,dispose,rig,render(camera,lighting,width,height){
        signal.throwIfAborted();
        light(lighting);renderer.toneMappingExposure=lighting.exposure;
        if(renderer.domElement.width!==width||renderer.domElement.height!==height)renderer.setSize(width,height,false);
        if(gl.isContextLost()||gl.drawingBufferWidth!==width||gl.drawingBufferHeight!==height)throw Error('visual_buffer_unavailable');
        renderer.render(scene,camera);
        if(gl.isContextLost())throw Error('visual_context_lost');
        return renderer.domElement;
      }};
    }
    return {draw,freeze,dispose,turnaround,subjects,seaFrame,poseChoices:rig.choices};
  }catch(error){dispose();throw error;}
}

import {foamMaterial} from './studio-foam.mjs';
import {poseRig} from './studio-poses.mjs';
