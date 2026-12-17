// SPDX-License-Identifier: GPL-3.0-only
// Original procedural mockups. One shared 0..1 design surface across part seams.
import {BoxGeometry,SphereGeometry,CylinderGeometry,TorusGeometry,BufferGeometry,Float32BufferAttribute} from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

export function mockup(kind){
  const parts=[];
  function part(name,g,at,swatch){
    g.translate(...at);g.computeVertexNormals();
    parts.push({name,g,swatch});
  }
  const block=(name,size,at,r,ink)=>part(name,r?new RoundedBoxGeometry(...size,3,r):new BoxGeometry(...size),at,ink);
  const oval=(name,size,at,ink)=>part(name,new SphereGeometry(1,48,24).scale(...size),at,ink);
  function wheel(x,z){
    const direction=Math.sign(z);
    const cylinder=(radius,depth,y,ink)=>part('Rim',new CylinderGeometry(radius,radius,depth,48).rotateX(Math.PI/2),[x,.38,z+y*direction],ink);
    part('Tyre',new TorusGeometry(.295,.103,16,48),[x,.38,z],0);
    cylinder(.243,.185,0,2);
    cylinder(.21,.19,.004,0);
    for(let i=0;i<6;i++)part('Spoke',new BoxGeometry(.4,.024,.025).rotateZ(i*Math.PI/6),[x,.38,z+direction*.1],1);
    cylinder(.061,.238,0,3);
  }
  function loft(name,sections,exp=1){
    const points=[],indices=[],p=x=>Math.sign(x)*Math.abs(x)**exp;
    for(const [x,y,h,w] of sections)for(let j=0;j<48;j++){
      const a=j*Math.PI/24;
      points.push(x,y+p(Math.cos(a))*h,p(Math.sin(a))*w);
    }
    for(let i=0;i<sections.length-1;i++)for(let j=0;j<48;j++){
      const a=i*48+j,b=i*48+(j+1)%48;
      indices.push(a,b,a+48,b,b+48,a+48);
    }
    const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(points,3));g.setIndex(indices);
    part(name,g,[0,0,0]);
  }
  if(kind==='racer'){
    const a=[-1.03,.61,.344,.89],b=[.87,.55,.299,.84];
    loft('Tail',[[-2.3,.59,.03,.61],[-2.24,.6,.25,.82],[-1.6,.63,.34,.94],a],.52);
    loft('Doors',[a,[0,.56,.31,.83],b],.52);
    loft('Nose',[b,[1.45,.54,.305,.92],[2.14,.46,.195,.83],[2.31,.404,.063,.78]],.52);
    oval('Canopy',[1.12,.465,.63],[-.28,.87,0],0);
    oval('Roof',[.75,.115,.6],[-.41,1.252,0]);
    for(const z of [-.8,.8]){
      for(const x of [-1.43,1.46])wheel(x,z*1.12);
      block('Mirror',[.19,.07,.18],[.41,.943,z],.032,3);
      block('Support',[.06,.36,.055],[-2.04,1,z*.62],0,0);
      block('Lamp',[.38,.065,.16],[1.95,.688,z*.85],.025,1);
    }
    block('Spoiler',[.4,.055,1.95],[-2.08,1.17,0],.026,2);
    block('Splitter',[.59,.065,1.81],[2.03,.246,0],.03,0);
  }else if(kind==='helmet'){
    oval('Shell',[1.35,1.28,1.17],[0,.16,0]);
    block('Chin',[1.35,.44,1.8],[.64,-.54,0],.21);
    oval('Visor',[.98,.314,1.07],[.54,.29,0],0);
    for(const z of [-1,1]){
      part('Pivot',new CylinderGeometry(.13,.13,.085,48).rotateX(Math.PI/2),[.21,.21,z*1.117],2);
      part('Stud',new CylinderGeometry(.07,.07,.097,48).rotateX(Math.PI/2),[.21,.21,z*1.122],0);
    }
    block('Trim',[2,.108,1.93],[.05,-.754,0],.052,0);
    for(let i=-2;i<=2;i++)block('Intake',[.04,.16,.07],[1.312,-.511,i*.14],.017,0);
  }else if(kind==='glider'){
    loft('Fuselage',[[-2.24,0,.01,.02],[-1.89,0,.089,.075],[-.32,0,.166,.226],[.82,.025,.257,.277],[1.64,.015,.186,.194],[2,0,.018,.025]]);
    oval('Cockpit',[.576,.182,.211],[.91,.205,0],0);
    for(const s of [-1,1]){
      const wing=new SphereGeometry(1,56,24).scale(.566,.076,1.988),p=wing.attributes.position;
      for(let i=0;i<p.count;i++){const span=s*p.getZ(i);p.setX(i,p.getX(i)*(.84-.115*span)-.116*span);p.setY(i,p.getY(i)+.041*span);}
      part('Wing',wing,[.1,.043,1.926*s]);
      oval('Stabilizer',[.292,.047,.765],[-1.811,.033,.683*s]);
    }
    part('Fin',new SphereGeometry(1,36,20).scale(.224,.516,.04).rotateZ(.47),[-1.923,.32,0]);
  }else{
    block('Housing',[3.25,2.1,.674],[0,0,0],.3);
    block('Bezel',[3.28,2.13,.16],[0,0,-.05],.068,0);
    block('Display',[1.17,.37,.07],[-.755,.635,.34],.035,0);
    for(let i=0;i<11;i++)block('Meter',[.052,.09+.014*i,.012],[-1.2+.086*i,.637,.38],.005,i<8?2:3);
    for(let i=0;i<3;i++)part('Button',new CylinderGeometry(.092,.092,.07,40).rotateX(Math.PI/2),[.624+i*.246,.63,.366],i===2?3:0);
    for(let i=0;i<18;i++)block('Grille',[.026,.179,.02],[-1.18+.054*i,-.708,.339],.009,0);
  }
  const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],
    materials:[{name:'Shell',doubleSided:true}],bufferViews:[],accessors:[]};
  const buffers=[];let offset=0;
  function add(a,type,bounds={}){
    const bytes=Buffer.from(a.buffer,a.byteOffset,a.byteLength);
    gltf.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length});buffers.push(bytes);offset+=bytes.length;
    return gltf.accessors.push({bufferView:gltf.bufferViews.length-1,componentType:type==='SCALAR'?5125:5126,
      type,count:a.length/(type==='SCALAR'?1:type==='VEC3'?3:2),...bounds})-1;
  }
  for(const [i,{name,g:original,swatch}] of parts.entries()){
    const g=original.index?original.toNonIndexed():original;
    const p=g.attributes.position,uv=new Float32Array(p.count*2);
    for(let j=0;j<p.count;j++){
      const x=p.getX(j),y=p.getY(j),z=p.getZ(j);
      const [u,v]=kind==='glider'?[.5+z/8.2,.5-x/5.2]:kind==='racer'?[.5+x/4.88,.5-(y-.594)/2.65]:
        kind==='helmet'?[.5+x/3.45,.5-(y-.17)/3.72]:[.5+x/3.72,.5-y/2.62];
      const f=j-j%3;
      const delta=(a,b)=>p.getComponent(f+a,b)-p.getComponent(f,b);
      const front=kind==='glider'?delta(1,2)*delta(2,0)-delta(1,0)*delta(2,2)>0:
        delta(1,0)*delta(2,1)-delta(1,1)*delta(2,0)>0;
      // The reverse face must have its own UV island. Shared texels are collision-protected.
      uv.set(swatch==null?(front?[u,v]:[1-u,.91+.06*v]):[.06+swatch*.06+.001*x,.035+.002*y+.0004*z],j*2);
    }
    g.computeBoundingBox();
    const {min,max}=g.boundingBox;
    const attributes={POSITION:add(p.array,'VEC3',{min:min.toArray(),max:max.toArray()}),
      NORMAL:add(g.attributes.normal.array,'VEC3'),TEXCOORD_0:add(uv,'VEC2')};
    const primitive={attributes,material:0};
    if(g.index)primitive.indices=add(new Uint32Array(g.index.array),'SCALAR');
    gltf.meshes.push({primitives:[primitive]});gltf.nodes.push({name:name+' '+i,mesh:i});gltf.scenes[0].nodes.push(i);
  }
  gltf.buffers=[{uri:'design.bin',byteLength:offset}];
  const form=new FormData();
  form.append('model',new Blob([JSON.stringify(gltf)]),kind+'.gltf');
  form.append('attachment',new Blob([Buffer.concat(buffers)]),'design.bin');return form;
}
