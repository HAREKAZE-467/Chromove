// SPDX-License-Identifier: GPL-3.0-only
import {unpack,writer,worldMatrix,rows} from './mesh-glb.mjs';
import {planUVAtlas,writeUVLayout} from './mesh-uv.mjs';
import {signedArea} from './public/chromove-uv-tools.mjs';
import {Vector3} from 'three';

export function surfaces(file){
  const {doc}=file,seen=new Set(),queue=[...doc.scenes[doc.scene??0].nodes],parts=[];
  let corners=0;
  while(queue.length){
    const node=queue.pop(),object=doc.nodes[node];
    if(!object||seen.has(node))throw Error('模型节点层级无效');
    seen.add(node);
    for(const child of object.children??[])queue.push(child);
    if(object.mesh==null)continue;
    const mesh=doc.meshes[object.mesh],matrix=worldMatrix(doc,node);
    mesh.primitives.forEach((part,primitive)=>{
      const attr=part.attributes,name=object.name||mesh.name||'节点 '+node;
      if((part.mode??4)!==4||part.extensions?.KHR_draco_mesh_compression)throw Error(name+' · 请提供未压缩三角网格');
      const read=(id,type)=>id==null?null:rows(file,id,type);
      const pos=read(attr.POSITION,'VEC3'),uv=read(attr.TEXCOORD_0,'VEC2'),normal=read(attr.NORMAL,'VEC3');
      const indices=read(part.indices,'SCALAR')?.flat()??pos.map((_,i)=>i);
      if((corners+=indices.length)>1500000)throw Error('模型超过精检上限 50 万三角面');
      if(indices.length%3||indices.some(i=>!Number.isInteger(i)||!pos[i]||uv&&!uv[i])||
        pos.some(p=>!p.every(Number.isFinite))||uv?.some(p=>!p.every(Number.isFinite)))throw Error(name+' · 顶点数据异常');
      const world=pos.map(p=>new Vector3(...p).applyMatrix4(matrix).toArray());
      const material=doc.materials?.[part.material]?.name||'材质 '+(part.material??'默认');
      parts.push({node,primitive,name,material,mesh:object.mesh,part,world,indices,uv,normal});
    });
  }
  return parts;
}

// Strict separating-axis test. Merely sharing a vertex or edge is allowed.
export function overlaps(a,b){
  for(const t of [a,b])for(let i=0;i<3;i++){
    const p=t[i],q=t[(i+1)%3],dx=q[0]-p[0],dy=q[1]-p[1];
    const project=([x,y])=>dx*y-dy*x,l=a.map(project),r=b.map(project);
    if(Math.min(Math.max(...l),Math.max(...r))-Math.max(Math.min(...l),Math.min(...r))<=1e-11)return false;
  }
  return true;
}

export function inspectModel(file,parts=surfaces(file)){
  const {doc}=file,issues=[],grids=new Map(),found=new Map(),missing=new Set();
  let largest=0,checks=0,partial=false,faces=0;
  function flag(type,part,triangle,detail){
    const {name,node,primitive,material}=part;
    const key=[node,primitive,type].join('/');
    if(!found.has(key)){
      const issue={type,name,node,primitive,material,triangle,detail,count:0};
      issues.push(issue);found.set(key,issue);
    }
    found.get(key).count++;
  }
  for(const p of parts){
    const {indices,world,uv,normal,material}=p;
    if(!uv){flag('无 UV',p,0,'缺少 TEXCOORD_0');missing.add(material);}
    if(!normal)flag('法线',p,0,'没有顶点法线');
    const min=[Infinity,Infinity,Infinity],max=min.map(()=>-Infinity);
    for(const v of world)for(let k=0;k<3;k++){min[k]=Math.min(min[k],v[k]);max[k]=Math.max(max[k],v[k]);}
    const size=Math.max(...max.map((v,i)=>v-min[i]));
    largest=Math.max(size,largest);
    if(size<.001||size>100)flag('单位',p,0,'最长边 '+Number(size.toPrecision(5))+' m，核对毫米与米');
    if(!grids.has(material))grids.set(material,new Map());
    const grid=grids.get(material);
    for(let k=0;k<indices.length;k+=3){
      const tri=k/3,ids=indices.slice(k,k+3);faces++;
      if(normal&&ids.some(i=>!normal[i]||!(Math.abs(Math.hypot(...normal[i])-1)<.05)))flag('法线',p,tri,'长度异常或缺失');
      if(!uv)continue;
      const t=ids.map(i=>uv[i]);
      if(t.some(row=>row.some(v=>v<0||v>1))){flag('越界',p,tri,'超出 0–1，请核对重复平铺');continue;}
      if(Math.abs(signedArea(t))<1e-12){flag('退化',p,tri,'UV 面积为零');continue;}
      if(partial)continue;
      const cells=t.map(row=>row.map(v=>Math.min(31,Math.floor(v*32))));
      const xs=cells.map(v=>v[0]),ys=cells.map(v=>v[1]),record={t,tri,p},seen=new Set();
      outer:for(let y=Math.min(...ys);y<=Math.max(...ys);y++)for(let x=Math.min(...xs);x<=Math.max(...xs);x++){
        if(++checks>3000000){partial=true;break outer;}
        const key=x+y*32;
        if(!grid.has(key))grid.set(key,[]);
        const bucket=grid.get(key);
        for(const item of bucket){
          if(++checks>3000000){partial=true;break outer;}
          if(seen.has(item))continue;
          seen.add(item);
          if(overlaps(t,item.t)){
            flag('重叠',p,tri,'与 '+item.p.name+' · 网格 '+(item.p.primitive+1)+' · 面 '+(item.tri+1)+' 相交');
            break outer;
          }
        }
        bucket.push(record);
      }
    }
  }
  for(const [i,image] of (doc.images??[]).entries()){
    const view=doc.bufferViews[image.bufferView];
    if(!/^data:image\//.test(image.uri??'')&&(!view||!view.byteLength||(view.byteOffset??0)+view.byteLength>file.bin.length))
      flag('缺图',{name:'图片 '+(i+1)},null,String(image.uri||image.name||'无内嵌图片').slice(0,130));
  }
  for(const [i,texture] of (doc.textures??[]).entries()){
    if(!doc.images?.[texture.source]&&!texture.extensions)flag('缺图',{name:'纹理 '+(i+1)},null,'图像索引失效');
  }
  if(partial)flag('未查完',{name:'重叠检查'},null,'已到计算上限，请分件核对');
  const repairable=missing.size>0&&!parts.some(p=>p.uv&&missing.has(p.material))&&!doc.asset?.extras?.arachneHardSurface;
  return {issues,faces,largest,repairable};
}

export function unwrapCopy(bytes){
  let file=unpack(bytes);
  const parts=surfaces(file);
  if(!inspectModel(file,parts).repairable)throw Error('只支持整组缺少 UV 的网格，保留已有 UV 和操作栈');
  const {doc,bin}=file,out=writer(doc,bin),targets=new Set();
  doc.materials??=[];
  let fallback;
  for(const {part,world,uv} of parts)if(!uv){
    part.material??=(fallback??=doc.materials.push({name:'默认表面'})-1);
    const slot=doc.materials[part.material];slot.name||='材质 '+part.material;
    if(doc.materials.filter(m=>m.name===slot.name).length!==1)throw Error('请先区分同名材质');
    targets.add(slot.name);
    part.attributes.TEXCOORD_0=out.attribute(new Float32Array(world.length*2),'VEC2',5126);
  }
  let result=out.finish();
  for(const material of targets){
    file=unpack(result);
    const edits=planUVAtlas(file,{material,method:'unwrap',rotate:true,angle:55,margin:12});
    result=writeUVLayout(file,edits);
  }
  return result;
}
