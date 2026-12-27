// SPDX-License-Identifier: GPL-3.0-only
// Static, scene-space effects for studio photography. No geometry or texture writes.
export function foamMaterial(T,material,box){
 const span=box.getSize(new T.Vector3())
 const direction=span.z>=span.x?1:0
 const size=Math.max(span.z,span.x)/2
 const beam=Math.min(span.z,span.x)/2
 const shape={value:new T.Vector4()},gain={value:new T.Vector3()}
 material.onBeforeCompile=shader=>{
  shader.uniforms.cmHull=shape;shader.uniforms.cmGain=gain
  shader.vertexShader='varying vec2 cmSea;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncmSea=position.xz;')
  shader.fragmentShader='varying vec2 cmSea;uniform vec4 cmHull;uniform vec3 cmGain;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   if(dot(cmGain,cmGain)>0.0){
    vec2 cmP=mix(cmSea.yx,cmSea.xy,cmHull.z)/max(cmHull.x,0.00001);
    float cmX=abs(cmP.x),cmZ=cmP.y*cmHull.w,cmW=cmHull.y;
    float cmRip=.64+.15*sin(cmP.x*312.+sin(cmP.y*112.))+.18*sin(cmP.y*265.+sin(cmP.x*170.)*3.);
    float cmB=1.0-cmZ;
    float cmS=max(0.,-1.-cmZ);
    float cmSide=cmW*sqrt(max(0.,1.-pow(min(1.,abs(cmZ)),4.)));
    float cmF=cmGain.x*exp(-abs(cmX-.38*cmB)*100.-abs(cmB)*5.);
    cmF+=cmGain.y*exp(-abs(cmX-cmSide)*150.)*(1.-smoothstep(.82,1.,abs(cmZ)));
    cmF+=cmGain.z*smoothstep(.0,.06,cmS)*exp(-cmS*1.24)*(exp(-abs(cmX-cmW*.55-cmS*.18)*42.)+.4*exp(-cmX*8.));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.91,.95),clamp(cmF*cmRip,0.,1.));
   }`)
 }
 return (v,scale)=>{
  shape.value.set(size/scale,beam/Math.max(.0001,size),direction,v.reverseWake?-1:1)
  gain.value.set(v.bow||0,v.foam||0,v.wake||0).multiplyScalar(.01)
 }
}
