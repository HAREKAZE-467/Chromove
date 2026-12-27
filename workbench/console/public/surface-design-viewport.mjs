import {spatialBridge} from './spatial51-bridge.mjs';
import {anchorAt,fixedCamera} from './d41-view.mjs';
import {modelReference} from './d4-inspection.mjs';
import {wholeRanges} from './d321-point.mjs';
import {pointRows} from './d32-pick.mjs';
// Read-only viewport bridge for the Rust surface design operations. IDs are
// glTF node / primitive / triangle, never Three object IDs or a material slot.
import * as THREE from 'three';
import {installMove,preciseTexture} from './d32-live-gpu.mjs';
import {createCleanup} from './surface-cleanup.mjs';
import {brushHit} from './surface-pick.mjs';

const key=id=>id.join(':');

// Conservative broad phase only. Any corner crossing the camera plane keeps
// the candidate; Rust clips it to the frustum and resolves actual occlusion.
function outsideScreenBounds(corners,rect){
  if(!rect||!corners.every(p=>p[3]>1e-6&&p.every(Number.isFinite)))return false;
  return corners.every(p=>p[0]/p[3]<rect[0]-1e-8)||corners.every(p=>p[1]/p[3]<rect[1]-1e-8)||
    corners.every(p=>p[0]/p[3]>rect[2]+1e-8)||corners.every(p=>p[1]/p[3]>rect[3]+1e-8);
}
const identity=mesh=>{
  const source=mesh.userData.original??mesh;
  const part=source.userData.modelingPrimitive?.split(':');
  if(!part||!Number.isInteger(Number(part[1])))return null;
  let owner=source;
  while(owner&&owner.userData.modelingObject===undefined)owner=owner.parent;
  const node=owner?.userData.modelingObject;
  return Number.isSafeInteger(node)?[node,Number(part[1])]:null;
};
const cornerRows=(g,face)=>{
  const start=face*3;
  return g.index?[g.index.getX(start),g.index.getX(start+1),g.index.getX(start+2)]:[start,start+1,start+2];
};
const inView=(p,camera)=>{
  const v=p.clone().project(camera);
  return Number.isFinite(v.z)&&v.z>=-1&&v.z<=1;
};
const visibleToCamera=(mesh,view)=>mesh.isMesh&&mesh.layers.test(view.camera.layers)&&view.visible(mesh);

export function createSurfaceDesignViewport(read,request,{onLocate,onIsolate}={}){
  const cleanup=createCleanup({read,request,identity,visible:visibleToCamera});
  const ray=new THREE.Raycaster();
  const position=new THREE.Vector3(), ndc=new THREE.Vector2(), clip=new THREE.Vector4(), clipMatrix=new THREE.Matrix4();
  let overlay=null,source=null,selectedLayer=null,hoverLayer=null,artOverlay=null,artOwner=null;
  // Geometry may be edited in place (version) or replaced wholesale (identity).
  const attributes=new WeakMap();
  let serial=0;
  function stamp(a){
    if(!a)return null;
    if(!attributes.has(a))attributes.set(a,++serial);
    return [attributes.get(a),a.data?.version??a.version,a.count];
  }
  function viewAt(){
    const view=read();
    if(!view)return null;
    view.camera.updateMatrixWorld();
    view.root.updateMatrixWorld(true);
    return view;
  }
  function clear(){
    if(!overlay)return;
    for(const mesh of overlay.children){mesh.geometry.dispose();mesh.material.dispose();}
    overlay.removeFromParent();overlay=null;source=null;selectedLayer=null;hoverLayer=null;request();
  }
  function hit(clientX,clientY,detail=false){
    const v=viewAt();if(!v)return null;
    const rect=v.canvas.getBoundingClientRect();
    if(rect.width<1||rect.height<1)return null;
    ndc.set((clientX-rect.left)/rect.width*2-1,1-(clientY-rect.top)/rect.height*2);
    ray.layers.mask=v.camera.layers.mask;
    ray.setFromCamera(ndc,v.camera);
    // No identity filtering during hit testing: an unsupported mesh still
    // occludes the board behind it. Do not accidentally pick through a part.
    let h=brushHit(v.root,ray,m=>visibleToCamera(m,v));
    if(h&&!inView(h.point,v.camera))h=ray.intersectObject(v.root,true).find(h=>visibleToCamera(h.object,v)&&inView(h.point,v.camera));
    const id=h&&identity(h.object);
    if(!id||!Number.isSafeInteger(h.faceIndex))return null;
    const face=[...id,h.faceIndex];
    return detail?{id:face,bary:h.barycoord?.toArray()??null}:face;
  }
  // Presentation-only hit against persisted covered pieces; never use a
  // matching original triangle as proof that its unpainted area was selected.
  function draftsAt(clientX,clientY,drafts){
    const found=hit(clientX,clientY,true);if(!found?.bary)return [];
    const faceKey=key(found.id),v=read(),p=new THREE.Vector3(...found.bary);
    const corners=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()];
    return drafts.flatMap(draft=>{
      if(draft.modelSha256!==v.modelSha256)return [];
      const face=draft.faces.find(f=>key(f.id)===faceKey&&
        f.coverage.some(tri=>THREE.Triangle.containsPoint(p,...tri.map((a,i)=>corners[i].fromArray(a)))));
      if(!face)return [];
      const uv=[0,1].map(axis=>found.bary.reduce((sum,w,i)=>sum+w*face.designUv[i][axis],0));
      if(uv.some(u=>!Number.isFinite(u)||u< -1e-6||u>1+1e-6))return [];
      return [{draft,target:face.target,faceId:face.id,uv:uv.map(u=>Math.max(0,Math.min(1,u)))}];
    });
  }
  function materialInfo(mesh){
    const materials=mesh.userData.viewportOriginalMaterials??[mesh.material].flat();
    const names=materials.map(m=>m?.userData?.sourceMaterial||m?.name||null);
    const groups=materials.length>1?mesh.geometry.groups.map(({start,count,materialIndex})=>({start,count,material:names[materialIndex]})):null;
    return {material:names[0],groups};
  }
  function boardStamp(){
    const v=viewAt();if(!v)return '';
    const items=[];
    v.root.traverseVisible(m=>{if(visibleToCamera(m,v))items.push([materialInfo(m),stamp(m.geometry.getAttribute('uv'))]);});
    return moveStamp(v)+JSON.stringify(items);
  }
  function boardParts(seed){
    const v=viewAt();if(!v)throw Error('请先载入模型');
    let target;
    v.root.traverseVisible(m=>{
      if(!visibleToCamera(m,v))return;
      const id=identity(m);
      if(!id||id[0]!==seed[0]||id[1]!==seed[1])return;
      const info=materialInfo(m);
      target=info.groups?.length?info.groups.find(g=>g.start<=seed[2]*3&&g.start+g.count>seed[2]*3)?.material:info.material;
    });
    if(!target)throw Error('没有找到所点板件的材质');
    const parts=pointParts(null,true,target);
    if(!parts?.length)throw Error('请使用有原始材质和 UV 的登记网格');
    const keys=new Set(parts.map(p=>key(p.id)));
    if(keys.size!==parts.length)throw Error('视口中存在重复的原始部件，请先隐藏副本');
    return parts;
  }
  function pointParts(instance,copy,target){
    const v=viewAt();if(!v)throw Error('请等待三维模型载入');
    const parts=[];
    let faces=0,bytes=0,supported=true;
    v.root.traverseVisible(mesh=>{
      if(!supported||!visibleToCamera(mesh,v))return;
      const id=identity(mesh),g=mesh.geometry,p=g?.getAttribute('position');
      if(!p||instance!==null&&id?.[0]!==instance)return;
      const info=target?materialInfo(mesh):null;
      if(target&&(!g.getAttribute('uv')||info.material!==target&&!info.groups?.some(r=>r.material===target)))return;
      const ix=g.index;
      // Keep D3's attribute accessor path for nonstandard/edited geometries.
      if(!id||mesh.isSkinnedMesh||mesh.isInstancedMesh||g.morphAttributes?.position?.length||
         !p.isBufferAttribute||p.normalized||p.itemSize!==3||p.isFloat16BufferAttribute||
         !(p.array instanceof Float32Array||p.array instanceof Float64Array)||
         ix&&(!ix.isBufferAttribute||ix.normalized||ix.itemSize!==1||
           !(ix.array instanceof Uint16Array||ix.array instanceof Uint32Array||ix.array instanceof Uint8Array))){
        supported=false;return;
      }
      const start=Math.max(0,g.drawRange.start),end=Math.min(ix?.count??p.count,start+g.drawRange.count);
      if(start%3||end%3)throw Error('视口不是完整的三角形列表');
      if(end<=start)return;
      const mask=cleanup.count&&!target?cleanup.mask(id):null;
      faces+=(end-start)/3-(mask?mask.reduce((s,h)=>s+h,0):0);
      
      bytes+=p.array.byteLength+(ix?.array.byteLength??0);
      if(bytes>32*1024*1024){supported=false;return;}
      parts.push({...(info||{}),mask,id,start,count:end-start,matrix:mesh.matrixWorld.elements.slice(),
        positions:copy?p.array.slice():p.array,index:ix?(copy?ix.array.slice():ix.array):null});
    });
    return supported?parts:null;
  }

  function readTriangles(mode,instance=null,wanted=null,polygon=null){
    if(mode==='point'&&!wanted&&!polygon){
      const parts=pointParts(instance,false);
      if(parts)return pointRows(parts);
    }
    const v=viewAt();if(!v)throw Error('请等待三维模型载入');
    const result=[],vertices=new Map(),projected=[[],[],[]];
    const bounds=polygon?.length?[Math.min(...polygon.map(p=>p[0])),Math.min(...polygon.map(p=>p[1])),
      Math.max(...polygon.map(p=>p[0])),Math.max(...polygon.map(p=>p[1]))]:null;
    clipMatrix.multiplyMatrices(v.camera.projectionMatrix,v.camera.matrixWorldInverse);
    // Coincident seam corners of the same glTF node need a shared identity.
    // The instance prefix prevents welding a different node or copy.
    function vertexId(node,p){
      const uid=node+':'+p.toArray().join(':');
      if(!vertices.has(uid))vertices.set(uid,vertices.size);
      return vertices.get(uid);
    }
    v.root.traverseVisible(mesh=>{
      if(!visibleToCamera(mesh,v))return;
      const id=identity(mesh),g=mesh.geometry,p=g?.getAttribute('position');
      if(!p||instance!==null&&id?.[0]!==instance)return;
      if(bounds&&g.boundingBox&&!mesh.isSkinnedMesh&&!mesh.isInstancedMesh&&!g.morphAttributes?.position?.length){
        const {min,max}=g.boundingBox,prism=[];
        for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z]){
          position.set(x,y,z).applyMatrix4(mesh.matrixWorld);
          prism.push(clip.set(position.x,position.y,position.z,1).applyMatrix4(clipMatrix).toArray());
        }
        if(outsideScreenBounds(prism,bounds))return;
      }
      if(!id)throw Error('当前视口有无法对应原模型的遮挡表面，请退出预览网格模式后重试');
      if(mesh.isSkinnedMesh||mesh.isInstancedMesh||g.morphAttributes?.position?.length)
        throw Error('当前表面选择暂不支持骨骼、实例批绘或形变预览');
      const total=g.index?.count??p.count,start=Math.max(0,g.drawRange.start),
        end=Math.min(total,start+g.drawRange.count);
      if(start%3||end%3)throw Error('视口不是完整的三角形列表');
      const selected=wanted?.get(key(id));
      if(wanted&&!selected)return;
      const indices=selected??{*[Symbol.iterator](){for(let face=start/3;face<end/3;face++)yield face;}};
      const facesMaterial=mesh.userData.viewportOriginalMaterials??[mesh.material].flat();
      const reversed=mode==='polygon'&&mesh.matrixWorld.determinant()<0;
      const chart=mode==='chart',polygonMode=mode==='polygon';
      const uv=chart?g.getAttribute('uv'):null;
      const indexedIds=!polygonMode&&g.index?new Map():null;
      for(const face of indices){
        if(face<start/3||face>=end/3||cleanup.count&&cleanup.hidden([...id,face]))continue;
        
        if(polygonMode){
          // Reject before allocating any per-triangle output. A small lasso
          // frequently discards nearly all faces of a large visible mesh.
          for(let i=0;i<3;i++){
            const off=face*3+i;
            position.fromBufferAttribute(p,g.index?g.index.getX(off):off).applyMatrix4(mesh.matrixWorld);
            clip.set(position.x,position.y,position.z,1).applyMatrix4(clipMatrix).toArray(projected[i]);
          }
          if(outsideScreenBounds(projected,bounds))continue;
          
        }
        const triGroup=facesMaterial.length>1?g.groups.find(row=>face*3>=row.start&&face*3<row.start+row.count):null;
        const displaySide=facesMaterial[triGroup?.materialIndex??0]?.side;
        let side=displaySide===THREE.FrontSide?'front':displaySide===THREE.BackSide?'back':'double';
        if(side!=='double'&&reversed)side=side==='front'?'back':'front';
        if(polygonMode){
          result.push({id:[...id,face],clip:projected.map(p=>p.slice()),side});
          continue;
        }
        const material=chart?facesMaterial[triGroup?.materialIndex??0]:null;
        const target=material?.userData.sourceMaterial||material?.name;
        if(chart&&(!uv||!target))throw Error('选区包含没有游戏 UV 或材质槽的面');
        const ids=[],positions=[],gameUv=[];
        for(const row of cornerRows(g,face)){
          position.fromBufferAttribute(p,row).applyMatrix4(mesh.matrixWorld);
          let index=indexedIds?.get(row);
          if(index===undefined){index=vertexId(id[0],position);indexedIds?.set(row,index);}
          ids.push(index);
          positions.push(position.toArray());
          if(uv)gameUv.push([uv.getX(row),uv.getY(row)]);
        }
        result.push({id:[...id,face],positions,vertices:ids,...(uv?{gameUv,target}:{})});
      }
    });
    return result;
  }
  function chartInput(selected){
    const v=viewAt();if(!v)throw Error('请等模型准备完成');
    const ids=new Map(),rows=new Map();
    for(const row of selected){
      const k=key(row.id.slice(0,2));
      if(!ids.has(k))ids.set(k,new Set());
      ids.get(k).add(row.id[2]);rows.set(key(row.id),row.coverage);
    }
    const faces=readTriangles('chart',null,ids).map(face=>({...face,coverage:rows.get(key(face.id))}));
    if(faces.length!==selected.length)throw Error('选区有隐藏或已失效的面，请先显示选区');
    const frame={
      origin:faces[0].positions[0],
      right:new THREE.Vector3().setFromMatrixColumn(v.camera.matrixWorld,0).normalize().toArray(),
      down:new THREE.Vector3().setFromMatrixColumn(v.camera.matrixWorld,1).normalize().negate().toArray()
    };
    return {faces,frame};
  }
  function pointShapeToken(instance){
    const v=viewAt();if(!v)return '';
    const rows=[];
    v.root.traverseVisible(mesh=>{
      if(!visibleToCamera(mesh,v))return;
      const id=identity(mesh);
      if(id?.[0]===instance)rows.push([id,mesh.geometry?.uuid,mesh.geometry?.drawRange,mesh.matrixWorld.elements,stamp(mesh.geometry?.attributes.position),stamp(mesh.geometry?.index)]);
    });
    return JSON.stringify(rows);
  }
  function cameraFingerprint(fast=false){
    const v=read();if(!v)return '';
    v.camera.updateMatrixWorld();
    // In a captured drag the CSS rect is frozen. Reading layout on every
    // pointer sample serializes Chromium's compositor and renderer.
    if(fast)return [v.canvas.width,v.canvas.height,...v.camera.matrixWorld.elements,...v.camera.projectionMatrix.elements].join('|');
    const b=v.canvas.getBoundingClientRect();
    return JSON.stringify([b.width,b.height,...v.camera.matrixWorld.elements,...v.camera.projectionMatrix.elements]
      .map(x=>Number(x.toFixed(7))));
  }
  function regionOptions(front,up){
    const v=viewAt();if(!v)throw Error('请等待三维模型载入');
    const flatten=m=>Array.from({length:4},(_,c)=>m.elements.slice(c*4,c*4+4));
    const parts=[];const known=new Set();
    v.root.traverseVisible(mesh=>{
      if(!visibleToCamera(mesh,v)||!mesh.geometry?.getAttribute('position'))return;
      const id=identity(mesh);
      if(!id||mesh.isSkinnedMesh||mesh.isInstancedMesh||mesh.geometry.morphAttributes?.position?.length)
        throw Error('当前视口含不可对应的形变表面，请切回登记网格后分析');
      const k=key(id);if(known.has(k))throw Error('当前视口含重复原始网格，不能可靠分析');
      known.add(k);parts.push({id,matrix:flatten(mesh.matrixWorld)});
    });
    parts.sort((a,b)=>a.id[0]-b.id[0]||a.id[1]-b.id[1]);
    return {front,up,camera:flatten(new THREE.Matrix4().multiplyMatrices(v.camera.projectionMatrix,v.camera.matrixWorldInverse)),parts};
  }
  function featureAt(clientX,clientY,kind){
    const v=viewAt(),found=v&&hit(clientX,clientY);
    if(!v||!found)return null;
    let mesh=null;
    v.root.traverseVisible(m=>{if(!mesh&&visibleToCamera(m,v)&&key(identity(m)??[])===key(found.slice(0,2)))mesh=m;});
    if(!mesh)return null;
    const g=mesh.geometry,corners=cornerRows(g,found[2]),canvasBox=v.canvas.getBoundingClientRect();
    const ndc=corners.map(i=>new THREE.Vector3().fromBufferAttribute(g.getAttribute('position'),i).applyMatrix4(mesh.matrixWorld).project(v.camera));
    const pixel=ndc.map(p=>[canvasBox.left+(p.x+1)*canvasBox.width*0.5,canvasBox.top+(1-p.y)*canvasBox.height*0.5]);
    let best=null,min=12;
    for(let i=0;i<3;i++){
      const [x,y]=pixel[i],j=(i+1)%3,[a,b]=pixel[j],den=(a-x)**2+(b-y)**2;
      if(!pixel[i].every(Number.isFinite)||ndc[i].z<-1||ndc[i].z>1)continue;
      const t=kind==='edge'&&den>0?Math.max(0,Math.min(1,((clientX-x)*(a-x)+(clientY-y)*(b-y))/den)):0;
      if(kind==='edge'&&(!pixel[j].every(Number.isFinite)||ndc[j].z<-1||ndc[j].z>1))continue;
      const u=x+(a-x)*t,v=y+(b-y)*t,d=Math.hypot(clientX-u,clientY-v);
      if(d<min){min=d;best={id:found,index:i,point:[2*(u-canvasBox.left)/canvasBox.width-1,1-2*(v-canvasBox.top)/canvasBox.height]};}
    }
    return best;
  }
  function isolateRegion(rows){
    if(!rows){onIsolate?.(null);return;}
    const ids=new Set(rows.map(r=>key(r.id.slice(0,2))));
    onIsolate?.(m=>ids.has(key(identity(m)??[])));
  }
  function locateRegion(rows,direction=null,up=null){
    const view=viewAt();if(!view||!rows.length)return;
    const faces=new Map(),bounds=new THREE.Box3();
    for(const row of rows){
      const k=key(row.id.slice(0,2));if(!faces.has(k))faces.set(k,new Set());faces.get(k).add(row.id[2]);
    }
    view.root.traverseVisible(mesh=>{
      if(!visibleToCamera(mesh,view))return;
      const ordered=faces.get(key(identity(mesh)??[])),g=mesh.geometry,p=g?.getAttribute('position');
      if(!ordered||!p)return;
      for(const f of ordered)for(const i of cornerRows(g,f))bounds.expandByPoint(position.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld));
    });
    if(!bounds.isEmpty())onLocate?.(bounds,direction,up);
  }
  function frozenSnapshot({revision,selection}){
    const v=viewAt(), rect=v?.canvas.getBoundingClientRect();
    if(!v||!v.modelSha256||rect.width<16||rect.height<16||v.originalPose===false)
      throw Error('请在原模型的实时三维视口冻结当前画面');
    const primitives=[];
    v.root.traverseVisible(mesh=>{
      if(!visibleToCamera(mesh,v))return;
      const id=identity(mesh),g=mesh.geometry,position=g?.getAttribute('position');
      if(!id||!position||mesh.isSkinnedMesh||mesh.isInstancedMesh||g.morphAttributes?.position?.length)
        throw Error('请先关闭未登记网格、骨骼、形变预览或批绘实例');
      const total=g.index?.count??position.count;
      if((g.drawRange.start||0)!==0||g.drawRange.count<total||primitives.length>=4096)
        throw Error('当前视角裁掉了部分图元或超过 4096 个图元，请先隐藏无关部件');
      primitives.push([...id,mesh.matrixWorld.toArray()]);
    });
    return {revision,modelSha256:v.modelSha256,width:Math.round(rect.width),height:Math.round(rect.height),
      projection:v.camera.isOrthographicCamera?'orthographic':'perspective',
      cameraWorld:v.camera.matrixWorld.toArray(),projectionMatrix:v.camera.projectionMatrix.toArray(),
      near:v.camera.near,far:v.camera.far,primitives,selection};
  }
  function identityToken(){
    const v=read();
    return v?{root:v.root,modelSha256:v.modelSha256}:null;
  }
  function show(faces,hover=null,pending=false){
    const v=viewAt();if(!v||(!faces.length&&!hover?.length)){clear();return;}
    if(source!==v.root||overlay?.parent!==v.scene)clear();
    const meshes=[],signature=[v.camera.layers.mask];
    v.root.traverseVisible(mesh=>{
      if(!visibleToCamera(mesh,v))return;
      const id=identity(mesh),g=mesh.geometry;
      if(!id||!g)return;
      const p=g.getAttribute('position');
      meshes.push({key:key(id),mesh,g,p});
      signature.push([id,stamp(p),stamp(g.index),mesh.matrixWorld.elements]);
    });
    const shape=JSON.stringify(signature);
    if(!overlay){overlay=new THREE.Group();v.scene.add(overlay);source=v.root;}
    const coords=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()];
    let changed=false;
    // Treat the committed selection and temporary candidate as independent
    // layers. A hover change must not rebuild or re-upload the committed mesh.
    function refresh(layer,rows,color,opacity){
      if(layer&&layer.rows===rows&&layer.shape===shape&&layer.color===color)return layer;
      if(!rows?.length&&!layer)return null;
      let positions;
      const full=wholeRanges(rows);
      if(full){
        // Complete part, already checked against a native receipt. Stream
        // original vertices in draw order without constructing a per-face map.
        const ranges=new Map(full.ranges.map(([part,start,count])=>[key([full.node,part]),[start,count]]));
        let written=0;
        const array=new Float32Array(rows.length*9);
        for(const {key:k,mesh,g,p} of meshes){
          const range=ranges.get(k);if(!range)continue;
          const end=(range[0]+range[1])*3;
          if(end>(g.index?.count??p.count))continue;
          for(let i=range[0]*3;i<end;i++){
            position.fromBufferAttribute(p,g.index?g.index.getX(i):i).applyMatrix4(mesh.matrixWorld);
            array[written++]=position.x;array[written++]=position.y;array[written++]=position.z;
          }
        }
        positions=array.subarray(0,written);
      }else{
        const wanted=new Map();positions=[];
        for(const f of rows??[]){
          const k=key(f.id.slice(0,2));
          if(!wanted.has(k))wanted.set(k,[]);
          wanted.get(k).push(f);
        }
        for(const {key:k,mesh,g,p} of meshes){
          const count=(g.index?.count??p.count)/3;
          for(const face of wanted.get(k)??[]){
            const n=face.id[2];if(n<0||n>=count)continue;
            for(let i=0;i<3;i++)coords[i].fromBufferAttribute(p,g.index?g.index.getX(n*3+i):n*3+i);
            for(const sub of face.triangles)for(const weights of sub){
              position.set(0,0,0);
              for(let j=0;j<3;j++)position.addScaledVector(coords[j],weights[j]);
              position.applyMatrix4(mesh.matrixWorld);positions.push(position.x,position.y,position.z);
            }
          }
        }
      }
      changed=true;
      if(layer?.mesh){
        layer.mesh.removeFromParent();layer.mesh.geometry.dispose();layer.mesh.material.dispose();
      }
      if(!rows?.length)return null;
      if(!positions.length)return {rows,shape,color,mesh:null};
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',full?new THREE.BufferAttribute(positions,3):new THREE.Float32BufferAttribute(positions,3));
      const m=new THREE.MeshBasicMaterial({color,opacity,transparent:true,depthTest:true,depthWrite:false,
        polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,side:THREE.DoubleSide,toneMapped:false});
      const mesh=new THREE.Mesh(g,m);
      mesh.layers.mask=v.camera.layers.mask;
      mesh.renderOrder=30;mesh.raycast=()=>{};
      overlay.add(mesh);
      return {rows,shape,color,mesh};
    }
    selectedLayer=refresh(selectedLayer,faces,0x35c6ff,.44);
    hoverLayer=refresh(hoverLayer,hover,pending?0xef9a58:0xffd65a,pending ? .24 : .42);
    if(changed)request();
  }
  let liveArt=null;
  function moveStamp(view){
    const parts=[];
    view.root.traverseVisible(m=>{
      if(!visibleToCamera(m,view))return;
      const g=m.geometry;
      parts.push([identity(m),g.uuid,g.drawRange,m.matrixWorld.elements,
        stamp(g.attributes.position),stamp(g.index),view.camera.layers.mask]);
    });
    return JSON.stringify(parts);
  }
  function clearArt(owner){
    if(!artOverlay||owner!==undefined&&artOwner!==owner)return;
    liveArt?.controller.dispose();liveArt=null;
    artOverlay.removeFromParent();
    for(const mesh of artOverlay.children){
      mesh.geometry.dispose();mesh.material.map?.dispose();mesh.material.dispose();
    }
    artOverlay.material.map.dispose();artOverlay.material.dispose();artOverlay.geometry.dispose();
    artOverlay=null;artOwner=null;request();
  }
  async function showArt(draft,blob,signal,owner,move,warm=false,trim=null){
    if(owner!==undefined&&artOverlay&&artOwner!==owner)
      throw Error('请先结束现有试贴，再预览助理候选');
    const v=viewAt();if(!v||v.modelSha256!==draft.modelSha256)throw Error('当前模型不能显示此设计稿预览');
    let image=blob;
    if(blob instanceof Blob){
      image=new Image();const url=URL.createObjectURL(blob);
      try{image.src=url;await image.decode();}finally{URL.revokeObjectURL(url);}
    }
    signal?.throwIfAborted();
    if(owner!==undefined&&artOverlay&&artOwner!==owner)
      throw Error('现有试贴已变化，未覆盖其预览');
    const now=read();
    if(now?.root!==v.root||now?.modelSha256!==v.modelSha256)throw Error('模型已变化，取消预览');
    const tag=move||warm?moveStamp(v)+(trim?.color??''):null;
    if((move||warm)&&liveArt&&artOverlay?.parent===v.scene&&liveArt.root===v.root&&liveArt.draft===draft&&
      liveArt.tag===tag&&artOwner==null){
      if(move){liveArt.controller.refresh(move);request();return;}
      if(liveArt.controller.restore(image,v.renderer)){request();return;}
    }
    const {faces}=chartInput(draft.faces);
    const sourceByFace=new Map(faces.map(f=>[key(f.id),f]));
    const points=[],uv=[],receivers=[];
    for(const face of draft.faces){
      const source=sourceByFace.get(key(face.id));
      for(const piece of face.coverage)receivers.push(face.id);
      for(const piece of face.coverage)for(const bary of piece){
        for(let i=0;i<3;i++)points.push(bary.reduce((sum,a,j)=>sum+a*source.positions[j][i],0));
        for(let i=0;i<2;i++)uv.push(bary.reduce((sum,a,j)=>sum+a*face.designUv[j][i],0));
      }
    }
    const solid=[[],[]],trimUv=[];
    if(trim?.faces.length){
      const ids=new Map(),rows=new Map();
      for(const f of trim.faces){
        const k=key(f.id.slice(0,2));
        if(!ids.has(k))ids.set(k,new Set());
        ids.get(k).add(f.id[2]);rows.set(key(f.id),f);
      }
      for(const f of readTriangles('chart',null,ids)){
        const row=rows.get(key(f.id));
        for(const pt of f.positions)solid[row.image].push(...pt);
        if(row.image)for(const p of row.designUv)trimUv.push(...p);
      }
    }
    const texture=image?.precise?preciseTexture(image):new THREE.Texture(image);
    // Both the authored design UV and a non-flipped image start at top-left.
    texture.flipY=false;texture.colorSpace=THREE.SRGBColorSpace;texture.needsUpdate=true;
    const geom=new THREE.BufferGeometry();
    geom.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    geom.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    const mat=new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,depthTest:true,
      alphaTest:1/255,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-3,toneMapped:false});
    const candidate=new THREE.Mesh(geom,mat);
    candidate.userData.receivers=receivers;
    candidate.layers.mask=v.camera.layers.mask;candidate.renderOrder=29;candidate.raycast=()=>{};
    for(const [i,points] of solid.entries()){
      if(!points.length)continue;
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
      const material=new THREE.MeshBasicMaterial({color:i?0xffffff:trim.color,depthWrite:false,depthTest:true,
        alphaTest:1/255,transparent:true,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-3,toneMapped:false});
      if(i){
        geometry.setAttribute('uv',new THREE.Float32BufferAttribute(trimUv,2));
        const map=material.map=new THREE.Texture(trim.ink);map.flipY=false;map.colorSpace=THREE.SRGBColorSpace;
        map.generateMipmaps=false;map.minFilter=THREE.LinearFilter;map.needsUpdate=true;
      }
      const part=new THREE.Mesh(geometry,material);
      part.layers.mask=v.camera.layers.mask;part.renderOrder=30;part.raycast=()=>{};part.name='小件统一底色';
      candidate.add(part);
    }
    clearArt();
    if(move||warm)liveArt={controller:installMove(mat,move),draft,root:v.root,tag};
    artOverlay=candidate;artOwner=owner??null;v.scene.add(artOverlay);request();
  }
  const spatial=spatialBridge({readLens:read,viewAt,request,identity,visibleToCamera,cleanup,moveStamp,ray,hit});
  return {spatial,cleanup,hit,pointWire:true,boardStamp,boardParts,pointParts,pointShapeToken,draftsAt,readTriangles,chartInput,show,clear,showArt,clearArt,identityToken,anchors:(x,y)=>anchorAt(viewAt(),artOverlay,x,y),fixView:c=>fixedCamera(viewAt(),c),reference:(frame,rect,canvas)=>modelReference(viewAt(),frame,rect,canvas),cameraFingerprint,regionOptions,featureAt,isolateRegion,locateRegion,frozenSnapshot,
    current:token=>{const v=read();return !!v&&v.root===token?.root&&v.modelSha256===token?.modelSha256;},
    ownsArt:owner=>Boolean(artOverlay&&artOwner===owner),
    isDisplayed:()=>!!overlay&&source===read()?.root};
}
