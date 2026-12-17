import fs from 'node:fs/promises';
import {inspectModel,unwrapCopy} from './chromove-import-check.mjs';
import {reviewReplacement} from './chromove-model-review.mjs';
import readline from 'node:readline';
import {evaluateMesh,meshHistory} from './hard-surface.mjs';
import {previewGeometry} from './mesh-preview.mjs';
import {readUVLayout,analyzeUVLayout} from './mesh-uv.mjs';
import {unpack,rows} from './mesh-glb.mjs';

const fileCache=new Map();
async function readCachedFile(file){
  const stat=await fs.stat(file);
  const key=`${stat.size}:${stat.mtimeMs}`;
  const hit=fileCache.get(file);
  if(hit?.key===key)return hit.bytes;
  const bytes=await fs.readFile(file);
  if(fileCache.size>=4)fileCache.delete(fileCache.keys().next().value);
  fileCache.set(file,{key,bytes});
  return bytes;
}

async function handleJob({file,request,output,baked,geometry,inspection,review}){
  if(inspection){
    const bytes=await fs.readFile(file);
    if(inspection==='check')return inspectModel(unpack(bytes));
    await fs.writeFile(output,unwrapCopy(bytes));return {};
  }
  const bytes=await readCachedFile(file);
  if(review){
    const {report,bytes:revised,transfers}=await reviewReplacement(bytes,await fs.readFile(review.input),review);
    if(revised)await fs.writeFile(output,revised);
    return {report,transfers};
  }
  if(geometry){
    const {node,primitive,offset}=geometry;
    const source=unpack(baked?await fs.readFile(baked):bytes);
    if(geometry.pairs){
      const {surfaceGaps}=await import('./mesh-gap.mjs');
      return {gaps:surfaceGaps(source,geometry.pairs)};
    }
    const {doc}=source;
    const mesh=doc.meshes[doc.nodes[node]?.mesh],p=mesh?.primitives[primitive];
    if(!p)throw Error('网格图元不存在');
    const pos=rows(source,p.attributes.POSITION,'VEC3'),uv=rows(source,p.attributes.TEXCOORD_0,'VEC2');
    const ids=p.indices==null?null:rows(source,p.indices,'SCALAR');
    const total=(ids?.length??pos.length)/3;
    const triangles=[];
    for(let i=offset;i<Math.min(offset+16,total);i++){
      const face=[i];
      for(let j=0;j<3;j++){
        const k=i*3+j,idx=ids?ids[k][0]:k;
        face.push(idx,...pos[idx],...uv[idx]);
      }
      triangles.push(face);
    }
    return {total,primitives:mesh.primitives.length,triangles};
  }
  if(request.preview&&typeof request.uvMaterial==='string'){
    if(request.uvInspect===true)return analyzeUVLayout(unpack(baked?await fs.readFile(baked):bytes),request.uvMaterial);
    return readUVLayout(unpack(bytes),request.uvMaterial);
  }
  if(request.history)return meshHistory(bytes);
  const bakedBytes=baked?await fs.readFile(baked):null;
  const result=await evaluateMesh(bytes,request,bakedBytes);
  if(request.preview&&request.operation?.type==='uvAtlas')return result;
  if(request.preview){
    const parts=result.visibleParts.map(({node,primitive,mesh,materialName,replaceNode})=>({
      node,primitive,materialName,replaceNode,...previewGeometry(mesh,request.previewEncoding==='binary32'?'binary32':request.previewEncoding==='indexed32')
    }));
    return {parts,faceCount:result.faceCount,mergedCount:result.mergedCount};
  }
  if(result.bytes&&output)await fs.writeFile(output,result.bytes);
  return {selection:result.selection,copies:result.copies,materialCopies:result.materialCopies,transfer:result.transfer,mergedCount:result.mergedCount,index:result.steps ? result.steps.length-1 : undefined};
}

if(process.argv[2]==='--persistent'){
  const lines=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
  (async()=>{
    for await(const line of lines){
      if(!line.trim())continue;
      let id;
      try{
        const job=JSON.parse(line);
        id=job.id;
        const result=await handleJob(job);
        if(process.send&&job.request?.previewEncoding==='binary32'&&result.parts?.[0]?.encoding==='binary32'){
          await new Promise((resolve,reject)=>process.send({id,ok:true,result},err=>err?reject(err):resolve()));
        }else process.stdout.write(JSON.stringify({id,ok:true,result})+'\n');
      }catch(error){
        process.stdout.write(JSON.stringify({id,ok:false,error:error?.message||'网格求值失败'})+'\n');
      }
    }
  })().catch(error=>{console.error(error?.message||String(error));process.exitCode=1;});
}else{
  try{
    const [input,config,output,baked]=process.argv.slice(2);
    const request=JSON.parse(await fs.readFile(config,'utf8'));
    const result=await handleJob({file:input,request,output,baked});
    if(request.preview&&!request.history)await fs.writeFile(output,JSON.stringify(result));
    else console.log(JSON.stringify(result));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
