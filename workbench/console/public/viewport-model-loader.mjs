import {Float32BufferAttribute,TextureLoader} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

export function createViewportModelLoader(){
  const loader=new GLTFLoader();
  loader.register(parser=>({name:'ArachneProjectScene',beforeRoot(){
    const json=parser.json;
    if(json.scenes?.length>1){
      // Registration uses the default scene. Loading other scenes prunes
      // GLTFLoader's node/primitive associations for the objects we edit.
      json.scenes=[json.scenes[json.scene??0]];
      json.scene=0;
    }
  },afterRoot({scenes}){
    const shifted=new WeakMap();
    for(const scene of scenes)scene.traverse(mesh=>{
      const tile=mesh.material?.userData.chromoveRepeatUvTile;
      const geometry=mesh.geometry,uv=geometry?.getAttribute('uv');
      if(!uv||!Array.isArray(tile)||tile.length!==2||!tile.every(Number.isInteger))return;
      let variants=shifted.get(geometry);
      if(!variants){variants=new Map();shifted.set(geometry,variants);}
      const key=tile.join(',');
      if(!variants.has(key)){
        const values=new Float32Array(2*uv.count);
        for(let index=0;index<uv.count;index++){
          values[index*2]=uv.getX(index)-tile[0];
          values[index*2+1]=uv.getY(index)-tile[1];
        }
        const mapped=geometry.clone();
        mapped.setAttribute('uv',new Float32BufferAttribute(values,2));
        variants.set(key,mapped);
      }
      mesh.geometry=variants.get(key);
    });
  }}));
  // WebKit ImageBitmap drops RGB at alpha zero, even with premultiplyAlpha:none.
  // Embedded PNGs need their straight color when inspecting a cutout material.
  if(navigator.vendor==='Apple Computer, Inc.')loader.register(parser=>{
    const png=new TextureLoader(parser.options.manager);
    return {name:'ArachneEmbeddedPNG',loadTexture(index){
      const source=parser.json.textures[index].source,image=parser.json.images?.[source];
      if(image?.mimeType==='image/png'&&image.bufferView!==undefined)
        return parser.loadTextureImage(index,source,png);
      return null;
    }};
  });
  return loader;
}
