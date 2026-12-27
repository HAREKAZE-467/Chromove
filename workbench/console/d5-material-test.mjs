// SPDX-License-Identifier: GPL-3.0-only
// Run with Node 24. Isolate the synthetic model and compositor from all
// project state; exercise the shipped native baker and real DDS encoder.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createHash} from 'node:crypto';
import {surfaceMaterialRequest} from './d2-surface-material-input.mjs';
import {linkedLayers} from './public/d5-material-layers.mjs';
import {decodeRows,encodeRows} from './public/d5-material-rows.mjs';
import {encodeDDS,checkDDS,referenceDDS} from './public/chromove-dds.mjs';
const side=256,body='body',rgba=Buffer.alloc(4*side*side,128);
const hash=b=>createHash('sha256').update(b).digest('hex');
const coverage=[[[1,0,0],[0,1,0],[0,0,1]]];
const faces=[[[0,0],[1,0],[0,1]],[[1,0],[1,1],[0,1]]].map((uv,i)=>({
  id:[0,0,i],target:body,gameUv:uv,designUv:uv,coverage,material:body,materialIndex:0,selected:true
}));
const draft={id:'synthetic',imageDocumentId:'im',version:1,modelSha256:'a'.repeat(64),uvSha256:'b'.repeat(64),width:side,height:side,faces};
const layers=[{id:'group',visible:true,kind:'group'},{id:'base',parentId:'group',visible:true,kind:'fill'},
  {id:'clip',parentId:'group',visible:true,kind:'fill',clipped:true},{id:'other',visible:true,kind:'fill'}];
const doc={revision:1,source:{format:'glb'},paint:{surfaceDesigns:[draft],wtBinding:{slots:[[body,'body_n']]},
  textureLayout:{body:{size:side}},imageDocuments:{im:{width:side,height:side,layers}}}};
const groove={width:32,bevel:8,depth:.004,strength:1,direction:'raised',points:[[.25,.5],[.75,.5]]};
const input={designId:draft.id,draftVersion:1,revision:1,target:body,layout:'wtImported',sourceConfirmed:true,
  sourceHash:hash(rgba),opacity:1,pathOnly:false,normal:true,groove,transport:'rows-v1'};
assert.throws(()=>surfaceMaterialRequest(doc,{...input,normal:false}));
assert.throws(()=>surfaceMaterialRequest(doc,{...input,groove:undefined}));
assert.throws(()=>surfaceMaterialRequest(doc,{...input,normalProfile:{strength:2,direction:'raised'}}));
assert.throws(()=>surfaceMaterialRequest(doc,{...input,layout:'chromoveLegacy'}));
assert.equal(linkedLayers(layers,'layer/group').layers.length,3);
assert.equal(linkedLayers(layers,'layer/clip').clip.parentId,undefined);
assert.equal(linkedLayers(layers,'layer/clip').layers[1].clipped,false);
assert.equal(layers[2].clipped,true);
assert.equal(linkedLayers(layers.map(l=>l.id==='group'?{...l,visible:false}:l),'layer/clip'),null);
const folder=await fs.mkdtemp(path.join(os.tmpdir(),'d5-check-'));
try{
  const base=path.join(folder,'source.bin');
  await fs.writeFile(base,rgba);
  const stubs={
    './project-model.mjs':'export const preparePaintGeometry=()=>({source:{cacheRun:'+JSON.stringify(folder)+'}})',
    './surface-design-service.mjs':'export const surfaceDesignBinding=()=>globalThis.testBinding',
    './viewport.mjs':'export const registeredViewportModel=()=>({...globalThis.testBinding,sha256:globalThis.testBinding.modelSha256})',
    './native-compute.mjs':'export const computeSurfaceDesign=async()=>({verified:true})',
    './surface-design-uv-target.mjs':'export const registeredTargetUv=row=>row.gameUv',
    './paint.mjs':'export const textureSetDocument=x=>x,imageDocumentInput=x=>({imageViewSize:[256,256],id:x.paint.imageDocuments.im.layers.at(-1).id})',
    './paint-live.mjs':'export const livePaint=x=>globalThis.testAlpha(x.id)',
    'node:child_process':'export const spawn=globalThis.testSpawn'
  };
  globalThis.testBinding=draft;
  globalThis.testAlpha=id=>{
    const alpha=Buffer.alloc(rgba.length);
    for(let y=80;y<(id==='base'?130:170);y++)for(let x=30;x<220;x++)alpha[4*(x+side*y)+3]=255;
    return alpha;
  };
  const {spawn}=await import('node:child_process');
  let protectedFlag=false;
  globalThis.testSpawn=(exe,args,options)=>args[0]==='surface-design-protection'?
    spawn(process.execPath,['-e','process.stdout.write(Buffer.alloc(8192,'+(protectedFlag?255:0)+'))'],options):spawn(exe,args,options);
  const hooks=registerHooks({resolve(specifier,ctx,next){
    if(ctx.parentURL?.endsWith('/d2-surface-material.mjs')&&Object.hasOwn(stubs,specifier))
      return {url:'data:text/javascript,'+encodeURIComponent(stubs[specifier]),shortCircuit:true};
    return next(specifier,ctx);
  }});
  const {buildSurfaceMaterialCandidate}=await import('./d2-surface-material.mjs');
  hooks.deregister();
  async function bake(overrides={},source=doc){
    const checked=surfaceMaterialRequest(source,{...input,...overrides});
    const sub=await fs.mkdtemp(path.join(folder,'pass-'));
    const {bytes,stats}=await buildSurfaceMaterialCandidate(source,checked,{base,folder:sub,checkRevision(){}});
    const raw=stats.transport?decodeRows(rgba,bytes,side):bytes;
    assert.equal(stats.resultHash,hash(raw));
    const changes=[0,0,0,0];
    for(let i=0;i<raw.length;i++)changes[i%4]+=+(raw[i]!==rgba[i]);
    assert.deepEqual(changes,stats.rgbaChanges);
    const dds=encodeDDS(raw,side,side);
    assert.equal(checkDDS(dds,raw,side,side,'_n'),9);
    assert.equal(hash(referenceDDS(dds,side,side)),hash(raw));
    console.log(checked.recipe.layout,checked.alphaKey??'path',changes,'sent',bytes.length);
    return raw;
  }
  const raised=await bake(),lowered=await bake({groove:{...groove,direction:'recessed'}});
  const legacy=await bake({layout:'chromoveLegacy'},{...doc,paint:{...doc.paint,wtBinding:undefined}});
  const top=4*(128+115*side),edge=4*(51+128*side);
  assert.ok(raised[top+1]>128&&raised[edge+3]<128&&lowered[top+1]<128&&lowered[edge+3]>128);
  for(let i=0;i<rgba.length;i+=4){
    assert.equal(raised[i],128);assert.equal(raised[i+2],128);
    assert.equal(raised[i+1],legacy[i+3]);assert.equal(raised[i+3],legacy[i+1]);
  }
  const clipped=await bake({groove:undefined,alphaKey:'layer/clip',metalness:.9});
  assert.equal(clipped[4*(128+135*side)+2],128);
  assert.equal(clipped[4*(128+110*side)+2],230);
  assert.ok(clipped[4*(128+129*side)+1]<128);
  assert.equal(hash(await bake({opacity:0})),hash(rgba));
  const patch=await encodeRows(rgba,raised,side,async()=>{});
  assert.throws(()=>decodeRows(rgba,patch.subarray(1),side));
  assert.equal(await encodeRows(rgba,Buffer.alloc(rgba.length),side,async()=>{}),null);
  protectedFlag=true;
  await assert.rejects(bake(),/保护/);
  assert.equal(hash(await fs.readFile(base)),hash(rgba));
  console.log('PASS native guard, signs, packing, masks, sparse data, DDS levels and source preservation');
}finally{await fs.rm(folder,{recursive:true,force:true});}
