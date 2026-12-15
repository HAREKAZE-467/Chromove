// SPDX-License-Identifier: GPL-3.0-only
import {basis,imageAspect} from './chromove-decal-group.mjs';
import {footprint} from './chromove-decal-geometry.mjs';
import {selectionImageBounds} from './uv-selection-geometry.mjs';
import {canvasCoordinates} from './image-canvas-coordinates.mjs';

const signs=[[-1,-1],[1,-1],[1,1],[-1,1]];
const marks=new WeakMap();
function outline(host,points){
  if(!host?.isConnected)return;
  marks.get(host)?.remove();
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('class','assistant-frame');
  svg.setAttribute('aria-hidden','true');
  const box=document.createElementNS(svg.namespaceURI,'polygon');
  svg.append(box);
  host.append(svg);
  marks.set(host,svg);
  const end=performance.now()+1900;
  function paint(){
    if(!svg.isConnected||performance.now()>=end||!host.clientWidth){svg.remove();return;}
    const path=points();
    if(path.some(p=>!p||!p.every(Number.isFinite))){svg.remove();return;}
    box.setAttribute('points',path.map(p=>p.join(',')).join(' '));
    requestAnimationFrame(paint);
  }
  paint();
}

export function markTransform(editors,doc,layer){
  const asset=doc.paint.assets[layer?.image];
  if(!asset||layer.kind!=='decal'||layer.text)return;
  const p=layer.projector;
  if(p){
    const {right,up}=basis(p),[w,h]=footprint(p,imageAspect(asset));
    const vertices=signs.map(([x,y])=>p.center.map((v,i)=>v+p.size*(right.getComponent(i)*x*w+up.getComponent(i)*y*h)/2));
    for(const e of editors)if(e.kind==='viewport'&&e.isReady?.()&&!e.artworkPreview)
      outline(e.surfacePenHost,()=>vertices.map(pt=>e.viewport.screenPoint(pt,false,true)));
  }else if(layer.space==='uv'){
    const [l,t,r,b]=selectionImageBounds({...layer,size:[asset.width,asset.height],stretch:layer.stretch??[1,1]});
    const angle=(layer.rotation||0)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
    const vertices=signs.map(([dx,dy])=>{
      const x=dx*(r-l)/2,y=dy*(b-t)/2;
      return [(l+r)/2+c*x-s*y,(t+b)/2+s*x+c*y];
    });
    for(const e of editors){
      const pane=e.assistantPane?.();
      if(pane)outline(pane.stage,()=>vertices.map(canvasCoordinates(pane.canvas).toLocal(pane.stage.getBoundingClientRect())));
    }
  }
}
