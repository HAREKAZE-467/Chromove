// SPDX-License-Identifier: GPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {instances} from '../public/chromove-instances.mjs';
import {normalBytes,wrap,appendPoint} from '../public/chromove-tile.mjs';
import {surfacePattern,finishOps} from '../public/chromove-design-ops.mjs';

test('multi-slot references count once and honor the most restrictive recipient',()=>{
  const a={id:'surface-a',kind:'decal',image:'badge',projector:{}};
  const b={id:'b',kind:'decal',space:'uv',image:'badge'};
  const doc={source:{material:'main'},paint:{layers:[a,b],textureSets:{aux:{layers:[{...a,locked:true}]}}}};
  const rows=instances(doc,'badge',l=>!l.locked);
  assert.equal(rows.length,2);assert.deepEqual(rows[0].names,['main','aux']);
  assert.equal(rows[0].enabled,false);assert.equal(rows[1].enabled,true);
});
test('independent duplicate ids stay locatable without unsafe bulk replacement',()=>{
  const decal={id:'same',kind:'decal',image:'a',space:'uv'};
  const rows=instances({source:{material:'left'},paint:{layers:[decal],textureSets:{right:{layers:[{...decal}]}}}},'a');
  assert.deepEqual(rows.map(r=>r.names),[['left'],['right']]);
  assert.ok(rows.every(row=>row.ambiguous&&!row.enabled));
});
test('periodic normals are translation invariant including all four corners',()=>{
  const n=16,normal=(dx,dy)=>{
    const src=new Uint8ClampedArray(n*n*4),out=src.slice();
    for(let y=0;y<n;y++)for(let x=0;x<n;x++)src[(y*n+x)*4]=((x+dx)%n*17+(y+dy)%n*35)%256;
    normalBytes(src,out,n);return out;
  };
  const base=normal(0,0);
  for(const [dx,dy] of [[1,0],[0,1],[8,8]]){
    const shifted=normal(dx,dy);
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const a=(y*n+x)*4,b=(((y+dy)%n)*n+(x+dx)%n)*4;
      assert.deepEqual(shifted.slice(a,a+4),base.slice(b,b+4));
      assert.equal(shifted[a+3],255);assert.ok(shifted[a+2]>127);
    }
  }
});
test('a stroke crossing both axes stays local in the unwrapped plane',()=>{
  const l={radius:.03,points:[]};
  appendPoint(l,[.99,1.01]);appendPoint(l,[1.02,.98]);
  assert.ok(l.points.length>2&&l.points.length<8);
  assert.ok(Math.abs(wrap(-.01)-.99)<1e-6);
  assert.equal(wrap(1),0);
});
test('closed paths omit the repeated end and preserve spacing',()=>{
  const path={closed:true,anchors:[[.1,.1],[.9,.1],[.9,.9],[.1,.9]].map(point=>({point}))};
  const points=surfacePattern(path,'badge',8,.2).map(o=>o.patch);
  for(const [i,a] of points.entries()){
    const b=points[(i+1)%points.length];
    assert.ok(Math.abs(Math.hypot(a.x-b.x,a.y-b.y)-.4)<1e-6);
  }
  assert.throws(()=>surfacePattern({anchors:[path.anchors[0],path.anchors[0]]},'badge',5,.2));
});
test('a scalar finish preserves unrequested channels and rejects mapped targets',()=>{
  const l={id:'a',kind:'decal',channels:{color:true,roughness:false,metallic:true},values:{color:'#111111',roughness:.3,metallic:.7}};
  const [command]=finishOps(l,'height',.91,'aux');
  assert.equal(command.name,'aux');assert.deepEqual(command.edit.patch.channels,{...l.channels,height:true});
  assert.deepEqual(command.edit.patch.values,{...l.values,height:.91});
  assert.throws(()=>finishOps({...l,maps:{height:'data'}},'height',.3));
});

test('4I mirrored layout keeps positive letter order, editability and locks',async()=>{
  const {textPathOperation}=await import('../public/chromove-design-ops.mjs');
  const {warpPoint,imagePlacement,validImageWarp}=await import('../public/image-warp.mjs');
  const layer={id:'word',asset:'label',kind:'image',text:{content:'HELLO',tracking:5}};
  const asset={width:800,height:120},path={anchors:[{point:[.1,.5],outgoing:[.2,-.1]},{point:[.7,.5],incoming:[-.2,-.1]}]};
  for(const mirror of [false,true]){
    const op=textPathOperation('design',layer,asset,path,{mirror});
    const {warp}=op.patch;
    assert.equal(op.layerId,'word');assert.equal(op.patch.text,undefined);
    assert.ok(validImageWarp(warp));
    const placement=imagePlacement({...layer,...op.patch},{label:asset});
    const at=u=>placement.toCanvas(warpPoint(warp,[u,.5]));
    assert.ok(at(0)[0]<at(1)[0]);
    assert.ok(Math.abs(at(0)[0]-(mirror?.3:.1))<1e-6);
    assert.ok(at(.5)[1]<at(0)[1]);
    assert.throws(()=>textPathOperation('design',{...layer,warp:{...warp,pins:[0]}},asset,path),/解锁/);
  }
  assert.throws(()=>textPathOperation('design',layer,asset,path,{start:95,end:90}));
  assert.throws(()=>textPathOperation('design',layer,asset,path,{offset:4096}));
});
