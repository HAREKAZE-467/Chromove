// SPDX-License-Identifier: GPL-3.0-only
// The anchor is a standard draft. Every slice is an ordinary editable image document.
export function wideParts(id){
 const m=/^w21_(\d{1,5})_(\d{1,5})_([a-f0-9-]{36})$/.exec(id??'')
 if(!m)return
 const w=+m[1],h=+m[2],axis=w>h?0:1,len=Math.max(w,h)
 if(Math.min(w,h)<16||len>32768||len<=4096||Math.min(w,h)>4096||w*h>33554432)throw Error('长幅须为 4097–32768 px，短边 16–4096 px，总像素不超过 32 Mi。')
 const count=Math.ceil(len/4096)
 return Array.from({length:count},(_,i)=>{
  const start=Math.round(i*len/count),end=Math.round((i+1)*len/count)
  return {axis,len,start,end,x:axis?0:start,y:axis?start:0,width:axis?w:end-start,height:axis?end-start:h,id:id+'_'+i}
 })
}
function cut(poly,values,limit,sign){
 const d=b=>sign*(b[0]*values[0]+b[1]*values[1]+b[2]*values[2]-limit)
 const out=[]
 let a=poly.at(-1),u=d(a)
 for(const b of poly){
  const v=d(b)
  if(u*v<0){const t=u/(u-v);out.push(a.map((x,j)=>x+(b[j]-x)*t))}
  if(v>=0)out.push(b)
  a=b;u=v
 }
 return out
}
export function tileLayers(face,tiles,offset=0){
 const coord=tiles[0].axis,values=face.designUv.map(p=>p[coord]*tiles[0].len)
 const min=Math.min(...values),max=Math.max(...values),result=[]
 for(const [i,t] of tiles.entries()){
  if(max<t.start||min>=t.end)continue
  const pieces=[]
  for(const tri of face.coverage){
   const a=cut(tri,values,t.start,1)
   if(a.length<3)continue
   const b=cut(a,values,t.end,-1)
   for(let j=2;j<b.length;j++){
    const [x,y,z]=[b[0],b[j-1],b[j]]
    if(Math.abs((y[0]-x[0])*(z[1]-x[1])-(y[1]-x[1])*(z[0]-x[0]))>1e-14)pieces.push([x,y,z])
   }
  }
  if(pieces.length)result.push({image:offset+i,designUv:face.designUv.map((p,k)=>p.map((v,j)=>j===coord?(values[k]-t.start)/(t.end-t.start):v)),coverage:{pieces}})
 }
 return result
}
export function wideCommands(id,name,assets=[]){
 const parts=wideParts(id)
 if(!parts||assets.length&&assets.length!==parts.length)throw Error('长幅分区不完整')
 return parts.flatMap(({id:documentId,width,height},i)=>{
  const title=name.slice(0,48)+' · '+(i+1)+'/'+parts.length
  const asset=assets[i]
  return [{op:'image',action:'create',documentId,patch:{name:title,width,height,colorSpace:'srgb'}},
   {op:'image',action:'addLayer',documentId,layerId:crypto.randomUUID(),kind:asset?'image':'pixel',
    patch:{name:title,...(asset?{asset,x:.5,y:.5,scale:Math.max(width,height)/4096}:{})}}]
 })
}

export async function wideCanvas(id,at,max,signal,includeBase=false){
 const parts=wideParts(id),[w,h]=id.split('_').slice(1,3).map(Number),scale=max/parts[0].len
 const canvas=document.createElement('canvas')
 canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale))
 const ctx=canvas.getContext('2d')
 ctx.imageSmoothingQuality='high'
 for(const t of (includeBase?[{id,x:0,y:0,width:w,height:h},...parts]:parts)){
   signal.throwIfAborted()
   const r=await fetch('/api/projects/'+encodeURIComponent(at.id)+'/paint/image-export',{method:'POST',headers:{'Content-Type':'application/json'},signal,body:JSON.stringify({revision:at.revision,documentId:t.id,outputSpace:'srgb'})})
   if(!r.ok)throw Error('分区预览失败，请检查画板和工程修订')
   const img=await createImageBitmap(await r.blob())
   const x=Math.round(t.x*scale),y=Math.round(t.y*scale)
   try{ctx.drawImage(img,x,y,Math.round((t.x+t.width)*scale)-x,Math.round((t.y+t.height)*scale)-y)}finally{img.close()}
 }
 return canvas
}

