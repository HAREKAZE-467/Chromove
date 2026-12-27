// SPDX-License-Identifier: GPL-3.0-only
// Disposable previews of selected receivers only. Pixel centres, no UV writes.
import {workerData,parentPort} from 'node:worker_threads';
import {readFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {crc32,deflateSync} from 'node:zlib';
import {Vector3} from 'three';
import {unpack,worldMatrix,rows} from './mesh-glb.mjs';
import {dot,eye} from './public/d4-axes.mjs';

function chunk(tag,bytes){
  const b=Buffer.allocUnsafe(bytes.length+12);
  b.writeUInt32BE(bytes.length);b.write(tag,4,4,'ascii');b.set(bytes,8);
  b.writeUInt32BE(crc32(b.subarray(4,-4)),b.length-4);
  return b;
}
function png(width,height,bytes,depth){
  const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);
  header[8]=8;header[9]=depth===4?6:0;
  const stride=width*depth,rows=Buffer.alloc(height*(stride+1));
  for(let j=0;j<height;j++)rows.set(bytes.subarray(j*stride,(j+1)*stride),j*(stride+1)+1);
  const data=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(rows,{level:3})),chunk('IEND',Buffer.alloc(0))]);
  if(data.length>5*1024*1024)throw Error('观察 PNG 超出 5 MiB，未截断');
  return {width,height,pngBase64:data.toString('base64'),sha256:createHash('sha256').update(data).digest('hex')};
}
const mix=(p,w)=>p[0].map((_,k)=>w[0]*p[0][k]+w[1]*p[1][k]+w[2]*p[2][k]);
function raster(pts,width,height,put,budget){
  const [[x,y],[u,v],[p,q]]=pts;
  const det=(u-x)*(q-y)-(v-y)*(p-x);
  if(!Number.isFinite(det)||Math.abs(det)<1e-10)return;
  const l=Math.max(0,Math.ceil(Math.min(x,u,p)-.5)),r=Math.min(width-1,Math.floor(Math.max(x,u,p)-.5));
  const t=Math.max(0,Math.ceil(Math.min(y,v,q)-.5)),b=Math.min(height-1,Math.floor(Math.max(y,v,q)-.5));
  if(r<l||b<t)return;
  if((budget.left-=(r-l+1)*(b-t+1))<0)throw Error('选区重叠超出观察预算，未截断');
  for(let j=t;j<=b;j++)for(let i=l;i<=r;i++){
    const a=((i+.5-x)*(q-y)-(j+.5-y)*(p-x))/det,c=((j+.5-y)*(u-x)-(i+.5-x)*(v-y))/det,d=1-a-c;
    if(Math.min(a,c,d)>=-1e-8)put(j*width+i,d,a,c);
  }
}
function mask({width,height,faces,pixels,kind}){
  const field=new Uint8Array(width*height),budget={left:256e6};
  const fill=n=>{field[n]=255;};
  for(const f of faces)for(const piece of f.coverage){
    const pts=piece.map(weights=>mix(f.designUv,weights)).map(([u,v])=>[u*width,v*height]);
    raster(pts,width,height,fill,budget);
  }
  let count=0,nonzero=0;
  for(let i=0;i<field.length;i++){
    if(field[i]){
      count++;
      if(kind==='transparent')field[i]=255-pixels[i*4+3];
    }
    if(kind==='alpha')field[i]=pixels[i*4+3];
    if(field[i])nonzero++;
  }
  return {...png(width,height,field,1),validPixels:count,nonzeroPixels:nonzero};
}
function mesh({modelPath,modelSha256,faces}){
  if(statSync(modelPath).size>128*1024*1024)throw Error('预览模型超过 128 MiB');
  const raw=readFileSync(modelPath);
  if(createHash('sha256').update(raw).digest('hex')!==modelSha256)throw Error('模型已改变');
  const file=unpack(raw),{doc}=file,cache=new Map(),matrices=new Map();
  
  function data(id,type){
    const key=type+id;
    if(!cache.has(key)){
      
      cache.set(key,rows(file,id,type));
    }
    return cache.get(key);
  }
  const pieces=[];
  for(const f of faces){
    const [node,part,index]=f.id,item=doc.nodes[node],p=doc.meshes[item.mesh].primitives[part];
    if(item.skin!=null||item.extensions?.EXT_mesh_gpu_instancing||p.targets?.length||(p.mode??4)!==4)
      throw Error('预览仅支持原始静态三角网格');
    if(!matrices.has(node))matrices.set(node,worldMatrix(doc,node));
    const positions=data(p.attributes.POSITION,'VEC3'),indices=p.indices==null?null:data(p.indices,'SCALAR');
    const xyz=[0,1,2].map(j=>{
      const at=index*3+j,k=indices?indices[at][0]:at;
      return new Vector3(...positions[k]).applyMatrix4(matrices.get(node)).toArray();
    });
    for(const piece of f.coverage)pieces.push({points:piece.map(w=>mix(xyz,w)),uv:piece.map(w=>mix(f.designUv,w))});
  }
  return pieces;
}
function project({width,height,pixels},pieces,camera){
  const W=768,H=448,frame=camera.frame,forward=eye(frame);
  let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
  const geometry=pieces.map(({points,uv})=>{
    const pts=points.map(pt=>{
      const x=dot(pt,frame.right),y=dot(pt,frame.down);
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
      return [x,y,dot(pt,forward)];
    });
    return {pts,uv};
  });
  const s=Math.min((W-24)/(r-l),(H-24)/(b-t)),ox=(W-(l+r)*s)*.5,oy=(H-(t+b)*s)*.5;
  const output=new Uint8Array(W*H*4),depth=new Float64Array(W*H).fill(-Infinity),budget={left:25e6};
  let count=0;
  for(const {pts,uv} of geometry){
    const coords=pts.map(([x,y])=>[x*s+ox,y*s+oy]);
    raster(coords,W,H,(n,a,c,d)=>{
      const z=a*pts[0][2]+c*pts[1][2]+d*pts[2][2];
      if(z<=depth[n])return;
      if(depth[n]===-Infinity)count++;
      depth[n]=z;
      const x=Math.floor((a*uv[0][0]+c*uv[1][0]+d*uv[2][0])*width);
      const y=Math.floor((a*uv[0][1]+c*uv[1][1]+d*uv[2][1])*height);
      if(x<0||y<0||x>=width||y>=height){output.fill(0,n*4,n*4+4);return;}
      const at=(x+y*width)*4;
      for(let j=0;j<4;j++)output[n*4+j]=pixels[at+j];
    },budget);
  }
  return {...camera,...png(W,H,output,4),receiverPixels:count};
}
export function render(input){
  const {width,height,views,sourceSize,pixels,kind}=input;
  if(kind!=='valid'&&(pixels.length!==width*height*4||sourceSize[0]!==width||sourceSize[1]!==height))
    throw Error('合成尺寸不匹配 '+JSON.stringify(sourceSize)+' '+pixels.length);
  if(!views)return mask(input);
  const pieces=mesh(input);
  return {scope:'registered-receivers-only',views:views.map(view=>project(input,pieces,view))};
}
if(parentPort&&workerData?.faces){
  try{parentPort.postMessage(render(workerData));}
  catch(e){parentPort.postMessage({error:e.code?'无法读取已登记模型':e.message});}
}
