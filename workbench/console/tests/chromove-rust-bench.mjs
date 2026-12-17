// Run from workbench/console with Node 24 --expose-gc. No user data or network.
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const load=name=>import(pathToFileURL(path.resolve(name+'.mjs')));
const {meshChunks}=await load('public/mesh-wire'); const {loftMesh}=await load('mesh-loft'), {previewGeometry}=await load('mesh-preview');
const {raster,colorMask,repair}=await load('public/chromove-design-pixels');
const {encodeDDS,checkDDS}=await load('public/chromove-dds');
const {packMaterial}=await load('public/chromove-wt-maps');
const cli=path.resolve('arachne-paint-tools.exe');
const run=(args,input)=>{const r=spawnSync(cli,args,{input,encoding:'utf8',windowsHide:true,timeout:30000});
 if(r.error)throw r.error;assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout)};
const num=x=>+x.toFixed(3);
function time(name,n,fn,verify){
  verify(fn());
  const ms=[];
  for(let i=0;i<n;i++){
    global.gc();const t=performance.now();const result=fn();ms.push(num(performance.now()-t));verify(result);
  }
  const sorted=ms.toSorted((a,b)=>a-b);
  console.log(JSON.stringify({name,n,median:sorted[n>>1],ms}));
}
console.log(JSON.stringify({node:process.version,arch:process.arch,version:run(['workbench-version',path.resolve('arachne_paint.dll')])}));
for(const segments of [32,128]){
 const rows=13,count=segments/4,steps=(rows-1)*count;
 const args={sections:Array.from({length:rows},(_,i)=>[10*Math.sin(i/4),i*20,4*Math.cos(i/3),12+i,10+i]),
   segments,count,position:[0,0,0],twist:45,cap:true};
 time('loft-'+segments,7,()=>loftMesh(args),o=>assert.equal(o.faces.size,steps*segments+2));
 const m=loftMesh(args);
 time('indexed-preview-'+segments,7,()=>meshChunks({parts:[previewGeometry(m,'binary32')]}),s=>assert.ok(s.length>1));
 const o=previewGeometry(m,true);
 console.log(JSON.stringify({segments,steps,vertices:m.nextVertex,faces:m.faces.size,wireBytes:meshChunks({parts:[previewGeometry(m,"binary32")]}).reduce((t,b)=>t+b.byteLength,0),previewBytes:Buffer.byteLength(JSON.stringify(o)),
   binaryBytes:['positions','normals','uvs','indices','affected'].reduce((n,k)=>n+Buffer.byteLength(o[k],'base64'),0)}));
}
for(const s of [1024,4096]){
 const n=s*s,p=raster(s,s),h=new Uint8Array(n);
 for(let i=0;i<n;i++){
   h[i]=(i+(i>>8))%251;
   p.data.set([128,128,127,255],4*i);
 }
 const holes=new Uint8Array(n);
 for(let y=s/4;y<s*.75;y++)holes.fill(1,y*s+s/4,y*s+3*s/4);
 const dims=m=>assert.equal(m.length,4*n);
 time('wand-'+s,5,()=>colorMask(p,0,1,true),m=>assert.equal(m[n-1],1));
 time('repair-'+s,5,()=>repair(p,holes),m=>dims(m.data));
 const mat={roughness:h,metallic:h,height:h,normal:p.data};
 time('pack-'+s,5,()=>packMaterial(s,s,mat),dims);
 time('height-'+s,5,()=>packMaterial(s,s,{...mat,strength:1}),dims);
 time('dds-'+s,5,()=>encodeDDS(p.data,s,s),o=>assert.ok(o.length>4*n));
 const dds=encodeDDS(p.data,s,s);
 time('check-'+s,5,()=>checkDDS(dds,p.data,s,s),v=>assert.equal(v,Math.log2(s)+1));
}
