// SPDX-License-Identifier: GPL-3.0-only
// Sample a cubic path by cumulative distance rather than by control-point index.
export function surfacePattern(path,image,count,scale,rotate=true){
  const a=path?.anchors;
  if(!a||a.length<2||!Number.isInteger(count)||count<2||count>48||!(scale>=.01&&scale<=1))
    throw Error('请选择有效路径，数量 2–48，尺寸 1–100%');
  const points=[{p:a[0].point,d:0}];
  for(let i=0;i<a.length-(path.closed?0:1);i++){
    const l=a[i],r=a[(i+1)%a.length];
    for(let step=1;step<=64;step++){
      const t=step/64,v=1-t;
      const p=l.point.map((x,k)=>x*v**3+3*(x+(l.outgoing?.[k]??0))*v*v*t+
        3*(r.point[k]+(r.incoming?.[k]??0))*v*t*t+r.point[k]*t**3);
      const last=points.at(-1),dx=p[0]-last.p[0],dy=p[1]-last.p[1],len=Math.hypot(dx,dy);
      if(len>1e-10)points.push({p,d:last.d+len,angle:Math.atan2(dy,dx)*180/Math.PI});
    }
  }
  if(points.length<2)throw Error('路径长度为零');
  let j=1;
  return Array.from({length:count},(_,i)=>{
    const d=points.at(-1).d*i/(path.closed?count:count-1);
    while(j<points.length-1&&points[j].d<d)j++;
    const from=points[j-1],to=points[j];
    const [x,y]=from.p.map((v,k)=>v+(to.p[k]-v)*(d-from.d)/(to.d-from.d));
    if([x,y].some(n=>!Number.isFinite(n)||n<0||n>1))throw Error('路径超出 UV 范围，请调整后再试');
    return {op:'add',kind:'decal',patch:{name:'图案 · '+(i+1),space:'uv',image,x,y,scale,rotation:rotate?to.angle:0}};
  });
}
export function finishOps(layer,finish,amount,slot){
  if(!layer||layer.kind==='group'||!Number.isFinite(amount)||amount<0||amount>1)throw Error('请选择图层并输入 0–1 的强度');
  const options={gold:{metallic:1,roughness:.24},gloss:{roughness:.08},relief:{height:.8},roughness:{roughness:amount},height:{height:amount}};
  if(!Object.hasOwn(options,finish))throw Error('未知效果');
  const changes=options[finish];
  if(Object.keys(changes).some(key=>layer.maps?.[key]||layer.documentMaps?.[key])||layer.materialId)
    throw Error('该通道由贴图或材质驱动，请先编辑来源');
  const op={op:'update',id:layer.id,patch:{channels:{...layer.channels,...Object.fromEntries(Object.keys(changes).map(k=>[k,true]))},
    values:{...layer.values,...changes}}};
  return [slot?{op:'textureSet',name:slot,edit:op}:op];
}
export function styleOps(layer,asset,documentId,options){
  if(layer.kind!=='decal'||layer.text||!asset||Math.max(asset.width,asset.height)>4096)throw Error('请选择不超过 4K 的图片贴花');
  const base={op:'image',documentId},name=layer.name.slice(0,60),{width,height}=asset;
  const styles={};
  if(options.outline)styles.outline={enabled:true,color:options.color,width:options.width,position:'outside'};
  if(options.overlay)styles.overlay={enabled:true,color:options.color};
  if(options.gradient)styles.gradient={enabled:true,start:options.color,end:options.end,angle:options.angle};
  const shape={x:.5,y:.5,scale:Math.max(width,height)/4096};
  const ops=[{...base,action:'create',patch:{width,height,name:name+' · 效果'}},
    {...base,action:'addLayer',layerId:crypto.randomUUID(),kind:'image',patch:{asset:layer.image,name,...shape,styles}}];
  if(options.pattern)ops.push({...base,action:'addLayer',layerId:crypto.randomUUID(),kind:'image',
    patch:{name:'图案叠加',asset:options.pattern,clipped:true,opacity:options.opacity,...shape}});
  return ops;
}
