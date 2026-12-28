// SPDX-License-Identifier: GPL-3.0-only
// The built-in artwork catalog is shared with the element editor. Its paths
// become independent masks. No personal-library resolver is called here.
import {resolveElement,layout} from './public/element-catalog.mjs';

function check(value){
  if(!value)throw Object.assign(Error('round_element'),{status:422,code:'round_element'});
}
function bounds(points){
  const x=points.map(p=>p[0]),y=points.map(p=>p[1]);
  const l=Math.min(...x),t=Math.min(...y);
  return [l,t,Math.max(...x)-l,Math.max(...y)-t];
}
function polygon(node){
  if(node.points){
    check(!node.handles);
    return node.points;
  }
  const [x,y,w,h]=node.box;
  const rad=(node.angle??0)*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad);
  const map=([a,b])=>[x+w/2+c*w*a/2-s*h*b/2,y+h/2+s*w*a/2+c*h*b/2];
  if(node.kind==='ellipse'&&node.angle)
    return Array.from({length:64},(_,i)=>map([Math.cos(i*Math.PI/32),Math.sin(i*Math.PI/32)]));
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(map);
}
export function expandElement({element,values,rect:[x,y,w,h],name,position}){
  const def=resolveElement(element);
  const nodes=layout(def,values);
  check(nodes.length&&nodes.length<=64);
  const paths=nodes.map(polygon);
  // Fit actual geometry including protruding rotated corners.
  const [l,t,width,height]=bounds([...paths.flat(),[0,0],def.viewBox]);
  const k=Math.min(w/width,h/height);
  const map=([a,b])=>[x+w/2+(a-l-width/2)*k,y+h/2+(b-t-height/2)*k];
  return nodes.map((node,i)=>{
    const points=paths[i].map(map);
    const base={rect:bounds(points),color:node.fill,name:(name??def.name.en)+' · '+node.key,position};
    let item;
    if(node.kind==='text')
      item={...base,type:'text',font:node.font,text:node.content,rotation:node.angle??0};
    else if(!node.angle&&['rect','ellipse'].includes(node.kind))item={...base,type:'shape',shape:node.kind};
    else item={...base,type:'shape',shape:'polygon'};
    return {item,polygon:item.shape==='polygon'?points:null,opacity:node.opacity,tracking:node.tracking};
  });
}
export function movePolygon(layer,[x,y,w,h]){
  const {polygon,rect:[l,t,r,b]}=layer.maskStrokes[0];
  check(polygon?.length>=3&&!layer.maskStrokes[0].regions);
  return polygon.map(([u,v])=>[x+w*(u-l)/(r-l),y+h*(v-t)/(b-t)]);
}
