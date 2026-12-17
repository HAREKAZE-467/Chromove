// SPDX-License-Identifier: GPL-3.0-only
import {stripeWidths} from './uv-selection-geometry.mjs';
import {stripeControls} from './chromove-stripes.mjs';
export function pathEffects(element,button,refresh){
  const bar=element('div');bar.className='surface-pen-effects';bar.hidden=true;
  const toggle=button('线型与对称',()=>{bar.hidden=!bar.hidden;refresh();});
  function field(title,type,min,max){
    const label=element('label'),input=element('input');
    input.type=type;input.setAttribute('aria-label',title);input.oninput=refresh;
    if(type==='number'){
      input.min=min;input.max=max;
      input.onchange=()=>{input.value=value(input);refresh();};
    }
    label.append(input,title);bar.append(label);return input;
  }
  const value=input=>Math.max(+input.min,Math.min(+input.max,Math.round(+input.value||0)));
  const taper=field('变宽','checkbox'),end=field('末端宽度','number',0,512);
  const endLabel=end.parentNode.lastChild;
  const grad=field('描边渐变','checkbox'),strokeEnd=field('描边终色','color');
  const base=field('填色','color'),shade=field('填色渐变','checkbox');
  const fillEnd=field('填色终色','color'),angle=field('角度','number',-180,180);
  const radial=field('径向填色','checkbox');
  const x=field('左右镜像','checkbox'),y=field('上下镜像','checkbox');
  const stripes=stripeControls(bar,refresh);
  return {bar,toggle,reset(s){
    stripes.reset(s);radial.checked=!!s.radialFill;
    bar.hidden=true;taper.checked=s.endWidth!=null;end.value=s.endWidth??0;
    grad.checked=!!s.strokeEnd;strokeEnd.value=s.strokeEnd||'#5b75ef';
    base.value=s.fill||s.stroke;shade.checked=!!s.fillEnd;
    fillEnd.value=s.fillEnd||'#ffffff';angle.value=s.fillAngle||0;
    x.checked=!!s.mirror?.includes('x');y.checked=!!s.mirror?.includes('y');
  },ink(stroke,strokeWidth,filled,across,busy,closed){
    stripes.sync(busy||across);
    const label=closed?'半程宽度':'末端宽度';
    if(endLabel.textContent!==label){endLabel.textContent=label;end.setAttribute('aria-label',label);}
    toggle.setAttribute('aria-pressed',String(!bar.hidden));toggle.disabled=busy;
    for(const field of [x,y,taper,grad])field.disabled=busy||across;
    end.disabled=taper.disabled||!taper.checked;strokeEnd.disabled=grad.disabled||!grad.checked;
    base.disabled=busy||!filled;shade.disabled=base.disabled||across;
    fillEnd.disabled=radial.disabled=shade.disabled||!shade.checked;
    angle.disabled=radial.disabled||radial.checked;
    return {stroke,strokeWidth,closed,fill:filled?base.value:null,
      ...(!across&&{...stripes.read(),mirror:(x.checked?'x':'')+(y.checked?'y':''),
        ...(taper.checked&&{endWidth:value(end)}),...(grad.checked&&{strokeEnd:strokeEnd.value}),
        ...(filled&&shade.checked&&{fillEnd:fillEnd.value,fillAngle:value(angle),radialFill:radial.checked})})};
  },base};
}
export function copies(curve,mirror,layer){
  const paths=[curve];
  for(const [i,key] of ['x','y'].entries()){
    if(!mirror?.includes(key))continue;
    const pivot=layer?.shape.mirror?.includes(key)?[layer.x,layer.y][i]:.5;
    for(const path of paths.slice()){
      const copy=structuredClone(path);
      for(const h of copy.anchors){
        h.point[i]=2*pivot-h.point[i];
        for(const side of ['incoming','outgoing'])if(h[side])h[side][i]*=-1;
      }
      paths.push(copy);
    }
  }
  return paths;
}

export function paintPreview(add,ink,segments,scale){
  const rgb=hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16));
  const a=rgb(ink.stroke),b=rgb(ink.strokeEnd||ink.stroke);
  const length=segments.reduce((sum,s)=>sum+s.length,0)||1;
  const [on,off,phase]=ink.dash??[1,1,0];
  const fit=ink.closed?length*4096/(on+off)/Math.max(1,Math.round(length*4096/(on+off))):1;
  const borders=ink.outlineWidth?[[ink.outlineWidth,ink.outlineColor],...(ink.bands??[])]:[];
  const strokes=Array.from({length:1+borders.length},()=>[]);
  // Refine the transient SVG guide only. Native paint samples the profile per pixel.
  let multipliers,part=0;
  if(ink.motif){
    const samples=[],refined=[];
    let cursor=0;
    const step=Math.max(ink.motif[1]/(ink.motif[0]?.samples?32:12),length*4096/960);
    for(const s of segments){
      const n=s.from&&s.to?Math.max(1,Math.ceil(s.length*4096/step)):1;
      const point=t=>s.from.map((v,i)=>v+(s.to[i]-v)*t);
      for(let j=0;j<n;j++){
        samples.push(Math.min(1,(cursor+s.length*(j+.5)/n)/length));
        refined.push(n===1?s:{from:point(j/n),to:point((j+1)/n),length:s.length/n});
      }
      cursor+=s.length;
    }
    segments=refined;
    multipliers=stripeWidths(ink.motif,ink.closed,length*4096,samples);
  }
  const connected=!ink.motif&&(ink.lineCap||ink.lineJoin)&&!ink.strokeEnd&&ink.endWidth==null&&
    segments.length&&segments.every((s,i)=>s.from&&s.to&&(!i||s.from.every((v,j)=>v===segments[i-1].to[j])));
  if(connected){
    const d='M'+segments[0].from.join(' ')+segments.map(s=>'L'+s.to.join(' ')).join('')+(ink.closed?'Z':'');
    const path={d,fill:'none','stroke-linecap':ink.lineCap||'round','stroke-linejoin':ink.lineJoin||'round','stroke-miterlimit':4};
    if(ink.dash){
      const unit=segments.reduce((sum,s)=>sum+Math.hypot(s.to[0]-s.from[0],s.to[1]-s.from[1]),0)/(4096*length);
      path['stroke-dasharray']=[on*fit*unit,off*fit*unit].join(' ');
      path['stroke-dashoffset']=phase*fit*unit;
    }
    let width=ink.strokeWidth;
    const layers=[[0,ink.stroke],...borders].map(([w,stroke])=>{
      width+=2*w;return {...path,stroke,'stroke-width':Math.max(.45,width*scale)};
    });
    for(const layer of layers.reverse())add('path',layer);
    return;
  }
  let at=0;
  for(const s of segments){
    const start=at,factor=multipliers?multipliers[part++]:1;
    const progress=(at+s.length*.5)/length;at+=s.length;
    if(!s.from||!s.to||s.length<=0)continue;
    const t=ink.closed?1-Math.abs(2*progress-1):progress;
    const width=factor*(ink.strokeWidth*(1-t)+(ink.endWidth??ink.strokeWidth)*t);
    const stroke='rgb('+a.map((v,i)=>Math.round(v*(1-t)+b[i]*t)).join(',')+')';
    const line={x1:s.from[0],y1:s.from[1],x2:s.to[0],y2:s.to[1],'stroke-linecap':ink.lineCap||(ink.motif?'butt':'round')};
    if(ink.dash){
      // The material-space phase continues even across hidden viewport spans.
      const unit=Math.hypot(s.to[0]-s.from[0],s.to[1]-s.from[1])/(4096*s.length);
      if(!unit)continue;
      line['stroke-dasharray']=[on*fit*unit,off*fit*unit].join(' ');
      line['stroke-dashoffset']=(start*4096+phase*fit)*unit;
    }
    let thickness=width;
    strokes[0].push({...line,stroke,'stroke-width':Math.max(.45,width*scale)});
    borders.forEach(([w,color],i)=>{
      thickness+=2*w;
      strokes[i+1].push({...line,stroke:color,'stroke-width':Math.max(.45,thickness*scale)});
    });
  }
  for(const group of strokes.reverse())for(const line of group)add('line',line);
}
