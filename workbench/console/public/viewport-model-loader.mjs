import {Float32BufferAttribute,TextureLoader,RepeatWrapping} from 'three';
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
    // Legacy GLBs can lack per-slot tile metadata. Measure only the corners
    // drawn by this primitive. Shared attributes also contain unrelated UVs.
    const domains=new Map();
    for(const scene of scenes)scene.traverse(({material:m,geometry:g})=>{
      const uv=g?.getAttribute('uv'),name=m?.userData?.sourceMaterial;
      if(!name||!uv||m.userData.chromoveRepeatUvTile)return;
      let d=domains.get(name);
      if(!d){d={min:[Infinity,Infinity],max:[-Infinity,-Infinity],materials:new Set()};domains.set(name,d);}
      d.materials.add(m);
      const index=g.index;
      for(let i=0,count=index?.count??uv.count;i<count;i++){
        const id=index?index.getX(i):i,x=uv.getX(id),y=uv.getY(id);
        d.min[0]=Math.min(d.min[0],x);d.max[0]=Math.max(d.max[0],x);
        d.min[1]=Math.min(d.min[1],y);d.max[1]=Math.max(d.max[1],y);
      }
    });
    for(const d of domains.values()){
      const tile=d.min.map(Math.floor);
      if(!tile.some(Boolean)||!tile.every((v,i)=>Math.abs(v)<=2147483647&&d.max[i]<=v+1))continue;
      const repeats=m=>{
        const spec=parser.json.materials?.[parser.associations.get(m)?.materials];
        if(!spec||spec.extensions)return false;
        const pbr=spec.pbrMetallicRoughness;
        if([pbr?.baseColorTexture,pbr?.metallicRoughnessTexture,spec.normalTexture,
            spec.occlusionTexture,spec.emissiveTexture].some(t=>t?.extensions))return false;
        return [m.map,m.metalnessMap,m.normalMap,m.aoMap,m.emissiveMap].every(t=>!t||t.channel||
          ((!tile[0]||t.wrapS===RepeatWrapping)&&(!tile[1]||t.wrapT===RepeatWrapping)));
      };
      if([...d.materials].every(repeats))for(const m of d.materials)m.userData.chromoveRepeatUvTile=tile;
    }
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
