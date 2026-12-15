// SPDX-License-Identifier: GPL-3.0-only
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
  const x=field('左右镜像','checkbox'),y=field('上下镜像','checkbox');
  return {bar,toggle,reset(s){
    bar.hidden=true;taper.checked=s.endWidth!=null;end.value=s.endWidth??0;
    grad.checked=!!s.strokeEnd;strokeEnd.value=s.strokeEnd||'#5b75ef';
    base.value=s.fill||s.stroke;shade.checked=!!s.fillEnd;
    fillEnd.value=s.fillEnd||'#ffffff';angle.value=s.fillAngle||0;
    x.checked=!!s.mirror?.includes('x');y.checked=!!s.mirror?.includes('y');
  },ink(stroke,strokeWidth,filled,across,busy,closed){
    const label=closed?'半程宽度':'末端宽度';
    if(endLabel.textContent!==label){endLabel.textContent=label;end.setAttribute('aria-label',label);}
    toggle.setAttribute('aria-pressed',String(!bar.hidden));toggle.disabled=busy;
    for(const field of [x,y,taper,grad])field.disabled=busy||across;
    end.disabled=taper.disabled||!taper.checked;strokeEnd.disabled=grad.disabled||!grad.checked;
    base.disabled=busy||!filled;shade.disabled=base.disabled||across;
    fillEnd.disabled=angle.disabled=shade.disabled||!shade.checked;
    return {stroke,strokeWidth,closed,fill:filled?base.value:null,
      ...(!across&&{mirror:(x.checked?'x':'')+(y.checked?'y':''),
        ...(taper.checked&&{endWidth:value(end)}),...(grad.checked&&{strokeEnd:strokeEnd.value}),
        ...(filled&&shade.checked&&{fillEnd:fillEnd.value,fillAngle:value(angle)})})};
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
  let at=0;
  for(const s of segments){
    const progress=(at+s.length*.5)/length;at+=s.length;
    const t=ink.closed?1-Math.abs(2*progress-1):progress;
    const width=ink.strokeWidth*(1-t)+(ink.endWidth??ink.strokeWidth)*t;
    const stroke='rgb('+a.map((v,i)=>Math.round(v*(1-t)+b[i]*t)).join(',')+')';
    if(s.from&&s.to)add('line',{x1:s.from[0],y1:s.from[1],x2:s.to[0],y2:s.to[1],
      stroke,'stroke-width':Math.max(.45,width*scale),'stroke-linecap':'round'});
  }
}
