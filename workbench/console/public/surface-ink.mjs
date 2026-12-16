// Temporary, depth-tested feedback. Only the native compositor writes pixels.
// Each block shares the original geometry, without copying or changing its UVs.
import * as THREE from 'three';

const capacity=48;
export function createSurfaceInk(redraw){
  const scene=new THREE.Scene(),pending=new Set();
  function begin(name,stroke,opacity=1){
    if(!stroke.channels?.color||stroke.erase||!stroke.values?.color||!stroke.opacity||!opacity)return;
    const blocks=[];
    let timer,revision=Infinity;
    function block(){
      const uniforms={
        ink:{value:new THREE.Color(stroke.values.color)},alpha:{value:opacity*stroke.opacity},
        hardness:{value:stroke.hardness},count:{value:0},points:{value:new Float32Array(capacity*4)},
        lower:{value:new THREE.Vector3(Infinity,Infinity,Infinity)},upper:{value:new THREE.Vector3(-Infinity,-Infinity,-Infinity)}
      };
      const material=new THREE.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:THREE.DoubleSide,
        forceSinglePass:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
        vertexShader:`varying vec3 world;
          void main(){world=(modelMatrix*vec4(position,1.)).xyz;
            gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`varying vec3 world;
          uniform vec3 lower,upper,ink;
          uniform float hardness,alpha;
          uniform int count;
          uniform vec4 points[48];
          void main(){
            if(any(lessThan(world,lower))||any(greaterThan(world,upper)))discard;
            float dist=1.;
            for(int i=0;i<48;i++){
              if(i>=count)break;
              vec3 delta=world-points[i].xyz;
              dist=min(dist,dot(delta,delta)*points[i].w);
            }
            if(dist>=1.)discard;
            gl_FragColor=vec4(ink,alpha*(1.-smoothstep(min(.9999,hardness),1.,sqrt(dist))));
            #include <colorspace_fragment>
          }`});
      const part={material,uniforms,meshes:new Map()};blocks.push(part);return part;
    }
    function remove(){
      if(!pending.delete(entry))return;
      clearTimeout(timer);
      for(const part of blocks){
        for(const mesh of part.meshes.values())scene.remove(mesh);
        part.material.dispose();
      }
      redraw();
    }
    const entry={name,remove,confirmed:r=>r>=revision,
      saved(r){revision=r;timer=setTimeout(remove,30000);},
      add(source,[x,y,z],radius){
        if(!source||!pending.has(entry))return;
        const part=blocks.length&&blocks.at(-1).uniforms.count.value<capacity?blocks.at(-1):block();
        if(!part.meshes.has(source)){
          const mesh=new THREE.Mesh(source.geometry,part.material);
          mesh.matrixAutoUpdate=false;mesh.matrix.copy(source.matrixWorld);mesh.layers.mask=source.layers.mask;
          scene.add(mesh);part.meshes.set(source,mesh);
        }
        const u=part.uniforms;
        u.points.value.set([x,z,-y,1/(radius*radius)],4*u.count.value++);
        u.lower.value.min(new THREE.Vector3(x-radius,z-radius,-y-radius));
        u.upper.value.max(new THREE.Vector3(x+radius,z+radius,-y+radius));
        redraw();
      }};
    pending.add(entry);return entry;
  }
  // One continuous gesture can touch multiple slots. Retire each overlay
  // only once the corresponding material's saved frame is on screen.
  function gesture(stroke,opacity){
    if(!stroke.channels?.color||stroke.erase||!stroke.values?.color||!stroke.opacity||!opacity)return;
    const slots=new Map();
    return {
      stamp(hit,radius){
        if(!slots.has(hit.slot))slots.set(hit.slot,begin(hit.slot,stroke,opacity));
        slots.get(hit.slot)?.add(hit.mesh,hit.point,radius);
      },
      saved(revision){for(const part of slots.values())part?.saved(revision);},
      remove(){for(const part of slots.values())part?.remove();}
    };
  }
  return {begin,gesture,
    pending(name){for(const ink of pending)if(ink.name===name)return true;return false;},
    confirm(name,r){for(const ink of pending)if(ink.name===name&&ink.confirmed(r))ink.remove();},
    clear(){for(const ink of pending)ink.remove();},
    draw(renderer,camera){
      if(!scene.children.length)return;
      const clear=renderer.autoClear;renderer.autoClear=false;
      try{renderer.render(scene,camera);}finally{renderer.autoClear=clear;}
    }};
}
