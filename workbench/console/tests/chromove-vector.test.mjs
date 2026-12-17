// SPDX-License-Identifier: GPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {combineSurfacePaths,offsetSurfacePath} from '../public/chromove-surface-pen.mjs';
import {nearestPenSegment,surfacePenShape} from '../public/uv-selection-geometry.mjs';
import {editAnchor,pathPatch,readPath} from '../public/chromove-vector.mjs';

const curve={closed:false,anchors:[
  {point:[.23,.28],outgoing:[.15,.24]},
  {point:[.73,.53],incoming:[-.19,-.18]},
  {point:[.44,.69]}
]};
const ink={stroke:'#f6a133',fill:'#318982',strokeWidth:26};
function sample(a,b,t){
  const u=1-t;
  return a.point.map((v,i)=>u**3*v+3*u*u*t*(v+(a.outgoing?.[i]||0))+
    3*u*t*t*(b.point[i]+(b.incoming?.[i]||0))+t**3*b.point[i]);
}
function near(p,q){assert.ok(p.every((v,i)=>Math.abs(v-q[i])<1e-9));}
test('splitting a cubic preserves the whole original segment',()=>{
  const {geometry:{anchors},selected}=editAnchor(curve,0,'split');
  assert.equal(selected,1);assert.equal(anchors.length,4);
  for(let i=0;i<=40;i++){
    const k=i<20?0:1;
    near(sample(anchors[k],anchors[k+1],i/20-k),sample(curve.anchors[0],curve.anchors[1],i/40));
  }
  assert.equal(curve.anchors.length,3);
});
test('non-midpoint subdivision preserves the curve at the original parameters',()=>{
  for(const t of [.01,.25,.35,.67,.99]){
    const {geometry:{anchors}}=editAnchor(curve,0,'split',t);
    for(let i=0;i<=100;i++){
      const s=i/100;
      const actual=s<t?sample(anchors[0],anchors[1],s/t):sample(anchors[1],anchors[2],(s-t)/(1-t));
      near(actual,sample(curve.anchors[0],curve.anchors[1],s));
    }
  }
  for(const t of [NaN,0,1,Infinity,-.02])assert.throws(()=>editAnchor(curve,0,'split',t));
});
test('closed seam insertion, smooth and corner handles',()=>{
  const {geometry}=editAnchor({...curve,closed:true},2,'split');
  near(geometry.anchors[3].point,[.335,.485]);
  const smooth=editAnchor(geometry,2,'smooth');
  const {incoming:a,outgoing:b}=smooth.geometry.anchors[2];
  assert.ok(Math.abs(a[0]*b[1]-a[1]*b[0])<1e-9);
  assert.ok(a[0]*b[0]+a[1]*b[1]<0);
  assert.deepEqual(editAnchor(smooth.geometry,2,'corner').geometry.anchors[2],curve.anchors[2]);
});
test('surface primitives reuse normalized drag bounds and remain editable after reload',()=>{
  const r=surfacePenShape('rectangle',[.8,.7],[.2,.3]);
  assert.equal(r.closed,true);assert.equal(r.anchors.length,4);
  near(r.anchors[0].point,[.2,.3]);near(r.anchors[2].point,[.8,.7]);
  assert.equal(surfacePenShape('rectangle',[.2,.2],[.2,.5]),null);
  assert.equal(surfacePenShape('ellipse',[.2,.2],[2,.5]),null);
  const e=surfacePenShape('ellipse',[.2,.2],[.6,.3],true);
  near(e.anchors[0].point,[.4,.2]);near(e.anchors[1].point,[.6,.4]);
  const q=.2/Math.sqrt(2);
  near(sample(e.anchors[0],e.anchors[1],.5),[.4+q,.4-q]);
  const restored=readPath(pathPatch(e,ink));
  assert.equal(restored.closed,true);
  for(const [i,a] of restored.anchors.entries())for(const key of ['point','incoming','outgoing'])near(a[key],e.anchors[i][key]);
  assert.equal(editAnchor(restored,2,'split').geometry.anchors.length,5);
});
test('surface booleans preserve contours and never discard holes or islands',()=>{
  const rect=(a,b)=>surfacePenShape('rectangle',a,b);
  const first=rect([.1,.1],[.8,.8]),other=rect([.6,.4],[.9,.6]);
  const initial=structuredClone(first);
  for(const [op,expected] of [['add',.51],['subtract',.45],['intersect',.04]]){
    const {path}=combineSurfacePaths(first,other,op);
    const points=path.anchors.map(a=>a.point);
    const area=points.reduce((s,[x,y],i)=>{
      const [u,v]=points[(i+1)%points.length];return s+x*v-y*u;
    },0)/2;
    assert.ok(Math.abs(Math.abs(area)-expected)<1e-8);
  }
  const inner=surfacePenShape('ellipse',[.25,.25],[.5,.5]);
  const hole=combineSurfacePaths(first,inner,'subtract');
  assert.equal(hole.path,undefined);assert.equal(hole.region.regions[0].length,2);
  const island=rect([.86,.2],[.95,.3]);
  assert.equal(combineSurfacePaths(first,island,'add').region.regions.length,2);
  assert.throws(()=>combineSurfacePaths(first,island,'intersect'),/结果为空/);
  assert.deepEqual(first,initial);
});
test('surface offsets use 4K units and do not overwrite collapsed shapes',()=>{
  const first=surfacePenShape('rectangle',[.25,.25],[.75,.75]);
  const initial=structuredClone(first);
  for(const distance of [-256,256]){
    const {path}=offsetSurfacePath(first,distance);
    const xs=path.anchors.map(a=>a.point[0]);
    assert.ok(Math.abs(Math.min(...xs)-(.25-distance/4096))<1e-6);
    assert.ok(Math.abs(Math.max(...xs)-(.75+distance/4096))<1e-6);
  }
  assert.deepEqual(first,initial);
  const tiny=surfacePenShape('rectangle',[.45,.45],[.55,.55]);
  assert.throws(()=>offsetSurfacePath(tiny,-512),/为空/);
  assert.throws(()=>offsetSurfacePath(first,513),/偏移量/);
  assert.throws(()=>offsetSurfacePath({...first,closed:false},20),/闭合/);
});
test('node positions survive layer rotation, reflection, stretch and a second edit',()=>{
  const layer={...pathPatch(curve,ink),rotation:21,stretch:[-1.04,.86]};
  const path=readPath(layer);
  const next=readPath({...layer,...pathPatch(path,ink,layer)});
  for(const [i,a] of path.anchors.entries())for(const key of Object.keys(a))near(a[key],next.anchors[i][key]);
});
test('open paths reject fill alone, closed shapes support fill without stroke',()=>{
  assert.equal(pathPatch(curve,ink).shape.fill,null);
  assert.throws(()=>pathPatch(curve,{...ink,stroke:null}));
  const patch=pathPatch({...curve,closed:true},{...ink,stroke:null});
  assert.equal(patch.shape.fill,ink.fill);assert.equal(patch.shape.stroke,null);
  assert.throws(()=>readPath({...patch,warp:{}}));
});
test('mirrored paths retain their axes after transform and preserve primary handles',()=>{
  const effects={...ink,endWidth:0,strokeEnd:'#1c274d',mirror:'xy',fillEnd:'#120045',fillAngle:70};
  const patch=pathPatch(curve,effects,null,[.48,.52]);
  near([patch.x,patch.y],[.48,.52]);
  assert.equal(patch.shape.endWidth,0);assert.equal(patch.shape.strokeEnd,effects.strokeEnd);
  assert.ok(!('fillEnd' in patch.shape));
  const moved={...patch,x:.54,y:.43,rotation:22,stretch:[.93,-1.15]};
  const before=readPath(moved);
  before.anchors[0].point[0]+=.035;
  const updated={...moved,...pathPatch(before,effects,moved)};
  near([updated.x,updated.y],[moved.x,moved.y]);
  const after=readPath(updated);
  for(const [i,a] of before.anchors.entries())for(const key of Object.keys(a))near(a[key],after.anchors[i][key]);
});
test('effects respect enabled channels and the larger end of a stroke',()=>{
  const path={closed:false,anchors:[{point:[.22,.4]},{point:[.36,.4]}]};
  const effects={...ink,endWidth:114,strokeEnd:'#445586',mirror:'x'};
  const {shape,x,y}=pathPatch(path,effects);
  near([x,y],[.5,.4]);assert.equal(shape.height,116);
  const fill=pathPatch({...curve,closed:true},{...effects,stroke:null,fillEnd:'#112233',fillAngle:-90}).shape;
  assert.equal(fill.fillAngle,-90);assert.equal(fill.fillEnd,'#112233');
  assert.ok(!('strokeEnd' in fill)&&!('endWidth' in fill));
  assert.ok(!('mirror' in pathPatch(path,ink).shape));
});

test('stripe style stays local to the path and is removed with its channel',()=>{
  const style={...ink,dash:[260,120,-34],outlineWidth:17,outlineColor:'#010203',
    fillEnd:'#556677',radialFill:true,endWidth:38};
  const closed={...curve,closed:true};
  const layer=pathPatch(closed,style);
  assert.equal(layer.shape.radialFill,true);
  assert.deepEqual(layer.shape.dash,style.dash);
  const changed=editAnchor(readPath(layer),1,'split').geometry;
  const revised=pathPatch(changed,style,layer).shape;
  assert.deepEqual(revised.dash,style.dash);
  assert.equal(revised.outlineWidth,17);
  assert.equal(revised.outlineColor,style.outlineColor);
  assert.equal(revised.radialFill,true);
  const fillOnly=pathPatch(closed,{...style,stroke:null}).shape;
  for(const k of ['dash','outlineColor','outlineWidth'])assert.ok(!(k in fillOnly));
  assert.ok(!('radialFill' in pathPatch(curve,style).shape));
});
test('dash preview keeps phase across hidden spans and puts the casing below the stroke',async()=>{
  const {paintPreview}=await import('../public/chromove-surface-effects.mjs');
  const lines=[];
  const ink={stroke:'#112233',strokeWidth:20,outlineColor:'#ffffff',outlineWidth:5,dash:[16,24,-3]};
  paintPreview((tag,attrs)=>lines.push(attrs),ink,[
    {from:[0,0],to:[10,0],length:10/4096},
    {from:null,to:null,length:5/4096},
    {from:[15,0],to:[25,0],length:10/4096}
  ],1);
  assert.deepEqual(lines.map(l=>l['stroke-width']),[30,30,20,20]);
  assert.deepEqual(lines.map(l=>l['stroke-dashoffset']),[-3,12,-3,12]);
  assert.equal(lines[0]['stroke-dasharray'],'16 24');
});

test('pointer insertion uses the cubic parameter and includes the closing edge',()=>{
  for(const t of [.05,.26,.56,.93]){
    const q=sample(curve.anchors[0],curve.anchors[1],t);
    const hit=nearestPenSegment(curve,q,.002);
    assert.equal(hit.index,0);
    assert.ok(Math.abs(hit.t-t)<1e-6);
    const result=editAnchor(curve,hit.index,'split',hit.t);
    const p=result.geometry.anchors[result.selected].point;
    assert.ok(Math.hypot(p[0]-q[0],p[1]-q[1])<1e-6);
  }
  assert.equal(nearestPenSegment(curve,[.01,.01],.01),null);
  assert.equal(nearestPenSegment({...curve,closed:true},[.335,.485],.002).index,2);
});

test('stacked bands, end caps and joins survive node edits, removed without a stroke',async()=>{
  const {paintPreview}=await import('../public/chromove-surface-effects.mjs');
  const style={...ink,strokeWidth:6,outlineWidth:4,outlineColor:'#113355',
    bands:[[3,'#ff0000'],[2,'#00ff00'],[1,'#0000ff']],lineCap:'butt',lineJoin:'bevel'};
  const shape=pathPatch(curve,style).shape;
  for(const key of ['bands','lineCap','lineJoin']){
    assert.deepEqual(shape[key],style[key]);
    assert.ok(!(key in pathPatch({...curve,closed:true},{...style,stroke:null}).shape));
  }
  const lines=[];
  paintPreview((tag,line)=>lines.push({tag,...line}),style,[
    {from:[0,0],to:[20,0],length:20/4096},{from:[20,0],to:[20,20],length:20/4096}
  ],1);
  assert.deepEqual(lines.map(l=>l['stroke-width']),[26,24,20,14,6]);
  assert.ok(lines.every(l=>l.tag==='path'&&l['stroke-linecap']==='butt'&&l['stroke-linejoin']==='bevel'));
});

test('repeating stripe widths use continuous arc length, closed fitting and local units',async()=>{
  const {stripeWidths}=await import('../public/uv-selection-geometry.mjs');
  for(const kind of ['diamond','bead','wave']){
    const motif=[kind,80,-20,25];
    const w=stripeWidths(motif,true,310,[0,1/16,3/16,5/16,1]);
    assert.deepEqual(w.slice(1,4),[.25,1,.25]);assert.equal(w[0],w[4]);
    assert.deepEqual(pathPatch(curve,{...ink,motif}).shape.motif,motif);
    assert.ok(!('motif' in pathPatch({...curve,closed:true},{...ink,stroke:null,motif}).shape));
  }
  assert.throws(()=>stripeWidths(['wave',1,0,100],false,1,[.5]));
});

test('custom stripe profile stores alpha widths, wraps and rejects empty columns',async()=>{
  const {stripeWidths,stripeSilhouette}=await import('../public/uv-selection-geometry.mjs');
  const alpha=Uint8Array.from({length:4096},(_,i)=>i%32===16?255:i%32===8?128:0);
  const samples=stripeSilhouette(alpha);
  assert.equal(samples.length,32);assert.equal(samples[16],255);assert.equal(samples[8],128);
  const points=stripeWidths([{samples},128,0,0],true,256,[0,.125,.25,.5,.75,1]);
  assert.deepEqual(points,[0,128/255,1,0,1,0]);
  assert.equal(stripeSilhouette(new Uint8Array(4096)),null);
  assert.equal(stripeSilhouette(new Uint8Array(4096).fill(255)),null);
  assert.throws(()=>stripeWidths([{samples:[1,2]},128,0,0],false,64,[0]));
});
