// SPDX-License-Identifier: GPL-3.0-only
// Live 2D -> 3D bridge. Snapshot only transient display pixels. No project
// references, writes or alterations of the 4096 editing grid.
import * as THREE from 'three';
import {replaceData} from './d41-dirty.mjs';
export function preciseTexture(image){
  const tex=new THREE.DataTexture(image.pixels,image.width,image.height,THREE.RGBAFormat);
  tex.colorSpace=THREE.SRGBColorSpace;tex.flipY=false;
  tex.generateMipmaps=true;tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;
  tex.userData.frameTag=image.frameTag;tex.userData.displaySpace=image.displaySpace;
  tex.userData.uploadBytes=image.pixels.length;tex.onUpdate=()=>{tex.userData.uploaded=true;};
  tex.needsUpdate=true;return tex;
}
function downsample(image,limit,pool){
  const scale=Math.min(1,limit/Math.max(image.width,image.height));
  const w=Math.max(1,Math.round(scale*image.width)),h=Math.max(1,Math.round(scale*image.height));
  const c=pool??document.createElement('canvas');
  if(c.width!==w)c.width=w;
  if(c.height!==h)c.height=h;
  const ctx=c.getContext('2d',{alpha:true});
  if(!ctx||ctx.isContextLost?.())throw Error('无法获取试贴快照');
  if(pool)ctx.clearRect(0,0,w,h);
  ctx.drawImage(image,0,0,c.width,c.height);
  return c;
}
export function captureMove(previous,canvas,regions){
  if(regions.length!==1)return;
  const r=regions[0],layer=r.plane;
  if(!r.floating||r.pair||!layer||!canvas.width||!canvas.height)return;
  const {x,y,patchWidth:w,patchHeight:h}=r;
  if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0)return;
  // 'continuing' means the move compositor left the uncovered backdrop intact.
  const reuse=r.continuing&&previous?.source===canvas&&previous?.layer===layer;
  const base=reuse?previous.base:downsample(canvas,1024);
  // WebGL's default framebuffer is transient. Copy before this task ends.
  const fixed=reuse&&r.immutable;
  const sprite=fixed?previous.sprite:downsample(layer,768,reuse?previous.spare:null);
  const spare=reuse?(fixed?previous.spare:previous.sprite):null;
  return {source:canvas,layer,base,sprite,spare,rect:[x/canvas.width,y/canvas.height,w/canvas.width,h/canvas.height],
    replace:r.gpu&&!r.empty};
}
function texture(image){
  const tex=new THREE.Texture(image);
  tex.flipY=false;tex.colorSpace=THREE.SRGBColorSpace;
  tex.generateMipmaps=false;tex.minFilter=THREE.LinearFilter;tex.needsUpdate=true;
  return tex;
}
function update(tex,image){
  if(tex.image===image)return tex;
  if(tex.image.width!==image.width||tex.image.height!==image.height){
    tex.dispose();return texture(image);
  }
  tex.image=image;tex.needsUpdate=true;return tex;
}
export function installMove(mat,frame){
  const standby=!frame;
  if(standby){
    // Compile the same shader while the refined preview is already being
    // drawn. The rectangle is outside [0,1]; keep the native mip chain.
    const sprite=document.createElement('canvas');sprite.width=sprite.height=1;
    frame={sprite,rect:[-2,-2,1,1],replace:false};
  }
  const patch={value:texture(frame.sprite)},box={value:new THREE.Vector4(...frame.rect)},mode={value:frame.replace?1:0};
  mat.customProgramCacheKey=()=>'chromove-d32-overlay-v1';
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{cmPatch:patch,cmRect:box,cmReplace:mode});
    s.fragmentShader='uniform sampler2D cmPatch; uniform vec4 cmRect; uniform float cmReplace;\n'+
      s.fragmentShader.replace('#include <map_fragment>',`
        vec4 bg=texture2D(map,vMapUv);
        vec2 patchUv=(vMapUv-cmRect.xy)/cmRect.zw;
        vec4 sampleColor=bg;
        if(all(greaterThanEqual(patchUv,vec2(0.0)))&&all(lessThan(patchUv,vec2(1.0)))){
          vec4 fg=texture2D(cmPatch,patchUv);
          float a=fg.a+bg.a*(1.0-fg.a);
          sampleColor=cmReplace>0.5?fg:vec4((fg.rgb*fg.a+bg.rgb*bg.a*(1.0-fg.a))/max(a,0.000001),a);
        }
        diffuseColor*=sampleColor;`);
  };
  if(!standby){mat.map.generateMipmaps=false;mat.map.minFilter=THREE.LinearFilter;}
  // The last saved map keeps its mip chain on the GPU during a gesture.
  // Never upload transient pixels into that map, even on a size match.
  let saved=standby?mat.map:null,backdrop=standby?null:mat.map,lastSprite=frame.sprite;
  return {
    dispose(){
      if(saved&&saved!==mat.map)saved.dispose();
      if(backdrop&&backdrop!==mat.map)backdrop.dispose();
      patch.value.dispose();
    },
    restore(image,renderer){
      if(image?.precise){
        if(!saved?.isDataTexture||saved.image.width!==image.width||saved.image.height!==image.height)return false;
        if(saved.image.data!==image.pixels)replaceData(saved,image.pixels,([x,y,r,b])=>{
          const src=new THREE.DataTexture(image.pixels,image.width,image.height,THREE.RGBAFormat);
          const start=new THREE.Vector2(x,y),box=new THREE.Box2(start,new THREE.Vector2(r,b));
          try{renderer.copyTextureToTexture(src,saved,box,start);}finally{src.dispose();}
        },image);
        mat.map=saved;
      }else if(saved?.isDataTexture){
        backdrop=backdrop?update(backdrop,image):texture(image);
        mat.map=backdrop;
      }else{
        if(!saved||saved.image!==image)return false;
        mat.map=saved;
      }
      box.value.set(-2,-2,1,1);mode.value=0;
      return true;
    },
    refresh(f){
      backdrop=backdrop?update(backdrop,f.base):texture(f.base);
      mat.map=backdrop;
      patch.value=update(patch.value,f.sprite);
      // Multiple pointer events can be coalesced into a single animation
      // frame, returning to the same scratch canvas with fresh content.
      if(lastSprite===f.sprite&&f.spare)patch.value.needsUpdate=true;
      lastSprite=f.sprite;
      box.value.set(...f.rect);mode.value=f.replace?1:0;
    }
  };
}