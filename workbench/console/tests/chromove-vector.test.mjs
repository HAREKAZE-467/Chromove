// SPDX-License-Identifier: GPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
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
test('closed seam insertion, smooth and corner handles',()=>{
  const {geometry}=editAnchor({...curve,closed:true},2,'split');
  near(geometry.anchors[3].point,[.335,.485]);
  const smooth=editAnchor(geometry,2,'smooth');
  const {incoming:a,outgoing:b}=smooth.geometry.anchors[2];
  assert.ok(Math.abs(a[0]*b[1]-a[1]*b[0])<1e-9);
  assert.ok(a[0]*b[0]+a[1]*b[1]<0);
  assert.deepEqual(editAnchor(smooth.geometry,2,'corner').geometry.anchors[2],curve.anchors[2]);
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
