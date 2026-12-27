// SPDX-License-Identifier: GPL-3.0-only
// Temporary material clones are swapped only during the shaded view's draw.
// No model, project document or shared texture is modified.
import * as T from 'three'
import {basis,imageAspect} from './chromove-decal-group.mjs'
import {footprint} from './chromove-decal-geometry.mjs'
import {fillLivePaintTextures} from './viewport-materials.mjs'

const sceneVec=v=>new T.Vector3(v.x,v.z,-v.y)
const projectCode=`
  vec3 cmOffset=cmWorld-cmCenter;
  vec2 cmLocal=vec2(dot(cmOffset,cmRight),dot(cmOffset,cmDown))+0.5;
  vec2 cmUv=cmRegion.xy+cmLocal*cmRegion.zw;
  vec4 cmInk=texture2D(cmSprite,cmUv);
  vec3 cmFace=normalize(cross(dFdx(cmWorld),dFdy(cmWorld)));
  if(all(greaterThanEqual(cmLocal,vec2(0.)))&&all(lessThanEqual(cmLocal,vec2(1.)))&&
     abs(dot(cmOffset,cmNormal))<=cmDepth&&dot(cmFace,cmNormal)>0.15){
    diffuseColor.rgb=mix(diffuseColor.rgb,cmInk.rgb,cmInk.a*cmOpacity);
  }
`
function materialFor(source,pass){
 const m=source.clone()
 m.map=pass.bg
 m.color.set(0xffffff)
 m.customProgramCacheKey=()=>'cm-fast-projector-v1'
 m.onBeforeCompile=s=>{
  Object.assign(s.uniforms,pass.uniforms)
  s.vertexShader='varying vec3 cmWorld;\n'+s.vertexShader.replace('#include <project_vertex>',
    '#include <project_vertex>\ncmWorld=(modelMatrix*vec4(transformed,1.)).xyz;')
  s.fragmentShader=`varying vec3 cmWorld;
    uniform sampler2D cmSprite;
    uniform vec3 cmRight,cmDown,cmCenter,cmNormal;
    uniform vec4 cmRegion;
    uniform float cmDepth,cmOpacity;
    `+s.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n'+projectCode)
 }
 return m
}
function supported(p){
 return p&&!p.guards?.length&&!p.bend?.some(Boolean)&&p.size>0&&p.depth>0
}
export function createDragProjection(host,context,request,texture){
 let pass=null
 function hide(){
  if(!pass?.active)return
  pass.active=false;pass.waiting=null;clearTimeout(pass.timer)
  delete host.dataset.decalPreview
  request()
 }
 function clear(){
  if(!pass)return
  hide()
  pass.controller.abort()
  for(const m of pass.clones.values())m.dispose()
  pass.bg?.dispose()
  pass.sprite?.dispose()
  pass.sprite?.image?.close?.()
  pass=null
 }
 async function prepare(origin){
  clear()
  const ctx=context()
  if(!ctx)return
  const {doc,targets}=ctx,layer=doc.paint.layers.find(l=>l.id===origin.layerId)
  if(!layer||layer.kind!=='decal'||!layer.image||!supported(layer.projector)||layer.mask||
    layer.maskEnabled&&(layer.maskStrokes?.length||layer.maskEffects?.length||layer.maskBase===0||layer.maskGradient)||
    layer.blend!=='normal'||!layer.channels?.color||layer.parentId||!targets?.size||
    Object.entries(layer.channels).some(([k,v])=>k!=='color'&&v)||
    doc.paint.layers.slice(doc.paint.layers.indexOf(layer)+1).some(l=>l.visible!==false&&l.opacity!==0)||
    Object.values(doc.paint.textureSets||{}).some(s=>s.layers?.some(l=>l.id===layer.id)))return
  const asset=doc.paint.assets[layer.image]
  if(!asset)return
  const p=pass={id:doc.id,revision:doc.revision,name:doc.source.material,layer:layer.id,
   controller:new AbortController(),clones:new Map(),aspect:imageAspect(asset)}
  const signal=p.controller.signal,url='/api/projects/'+doc.id+'/paint/'
  try{
   const side=doc.paint.textureLayout?.[doc.source.material]?.size<=512?512:1024
   const [base,source]=await Promise.all([
    fetch(url+'live',{method:'POST',signal,headers:{'Content-Type':'application/json'},
     body:JSON.stringify({revision:doc.revision,textureSet:doc.textureSetName,tileBase:doc.pendingTextureSet||undefined,
      operation:{op:'update',id:layer.id,patch:{opacity:0}},uvGuide:true,resolution:side,format:'pbr8'})}),
    fetch(url+'assets/'+layer.image,{signal})
   ])
   if(!base.ok||!source.ok)throw Error('draft unavailable')
   const [raw,blob]=await Promise.all([base.arrayBuffer(),source.blob()])
   if(pass!==p)return
   const limit=Math.min(4096,ctx.renderer.capabilities.maxTextureSize)
   const scale=Math.min(1,limit/Math.max(asset.width,asset.height))
   const bmp=await createImageBitmap(blob,{resizeWidth:Math.max(1,Math.round(asset.width*scale)),resizeHeight:Math.max(1,Math.round(asset.height*scale)),resizeQuality:'high'})
   if(pass!==p){bmp.close();return}
   // Keep the bitmap alive for GL context restoration and close it with the pass.
   p.sprite=new T.Texture(bmp)
   p.sprite.flipY=false;p.sprite.colorSpace=T.SRGBColorSpace
   p.sprite.anisotropy=Math.min(4,ctx.renderer.capabilities.getMaxAnisotropy())
   p.sprite.needsUpdate=true
   p.bg=texture(T.SRGBColorSpace,side)
   fillLivePaintTextures(new Uint8Array(raw),side,{color:p.bg,scalar:{image:{data:new Uint8Array(side*side*4)}}})
   p.bg.needsUpdate=true
   p.uniforms={cmSprite:{value:p.sprite},cmOpacity:{value:layer.opacity??1},cmDepth:{value:0},
    cmCenter:{value:new T.Vector3()},cmRight:{value:new T.Vector3()},cmDown:{value:new T.Vector3()},
    cmNormal:{value:new T.Vector3()},cmRegion:{value:new T.Vector4()}}
   // Warm the exact shader variants without displaying an intermediate image.
   const now=context()
   if(now?.doc.id===p.id&&now.renderer.compileAsync){
    // Upload immutable maps before the first pointer movement.
    now.renderer.initTexture(p.bg)
    now.renderer.initTexture(p.sprite)
    const warm=new T.Group()
    now.model.traverseVisible(o=>{
     if(!o.isMesh||o.isInstancedMesh)return
     for(const m of [o.material].flat()){
      if(!now.targets.has(m)||p.clones.has(m))continue
      const clone=materialFor(m,p)
      p.clones.set(m,clone)
      warm.add(new T.Mesh(o.geometry,clone))
     }
    })
    void now.renderer.compileAsync(warm,now.camera,now.scene).catch(()=>{})
   }
  }catch{if(pass===p)clear()}
 }
 function update(v){
  const p=pass,ctx=context()
  if(!p?.uniforms||!ctx||p.id!==ctx.doc.id||p.revision!==ctx.doc.revision||
     p.name!==ctx.doc.source.material||!supported(v)){hide();return false}
  const u=p.uniforms,{right,up,normal}=basis(v),[w,h]=footprint(v,p.aspect)
  const [x,y,r,b]=v.crop||[0,0,1,1],[sx,sy]=v.stretch||[1,1]
  u.cmRegion.value.set(sx<0?r:x,sy<0?b:y,sx<0?x-r:r-x,sy<0?y-b:b-y)
  u.cmCenter.value.set(v.center[0],v.center[2],-v.center[1])
  u.cmNormal.value.copy(sceneVec(normal))
  u.cmRight.value.copy(sceneVec(right)).multiplyScalar(1/(w*v.size))
  u.cmDown.value.copy(sceneVec(up)).multiplyScalar(-1/(h*v.size))
  u.cmDepth.value=v.depth
  clearTimeout(p.timer);p.waiting=null;p.active=true
  request()
  return true
 }
 function draw(render){
  const p=pass,ctx=p?.active&&context()
  if(!ctx||p.id!==ctx.doc.id||p.revision!==ctx.doc.revision||p.name!==ctx.doc.source.material)return render()
  const swapped=[]
  function substitute(m){
   if(!ctx.targets?.has(m))return m
   if(!p.clones.has(m))p.clones.set(m,materialFor(m,p))
   return p.clones.get(m)
  }
  try{
   ctx.model.traverseVisible(o=>{
    if(!o.isMesh||o.isInstancedMesh)return
    const src=o.material
    if(Array.isArray(src)?!src.some(m=>ctx.targets.has(m)):!ctx.targets.has(src))return
    swapped.push([o,src])
    o.material=Array.isArray(src)?src.map(substitute):substitute(src)
   })
   render()
   if(swapped.length&&host.dataset.decalPreview!=='gpu')host.dataset.decalPreview='gpu'
  }finally{for(const [o,m] of swapped)o.material=m}
 }
 return {active:()=>!!pass?.active,clear,hide,draw,prepare,update,
  settle(v){
   if(!pass?.active)return false
   pass.waiting=v
   pass.timer=setTimeout(hide,12000)
   return true
  },
  sync(op){
   if(pass?.waiting&&op?.patch?.projector!==pass.waiting)hide()
  },
  received(op,size){
   if(pass?.waiting&&op?.id===pass.layer&&op.patch?.projector===pass.waiting&&
     (size>=2048||context()?.doc.paint.textureLayout?.[pass.name]?.size<=1024))hide()
  }}
}
