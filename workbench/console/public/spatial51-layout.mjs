// SPDX-License-Identifier: GPL-3.0-only
// Project only the selected barycentric patches. Full source corners may
// legitimately lie outside [0,1] for a partial triangle.
const key=id=>id.join(':')
export function indexCurve(rows,layout){
 if(!layout||layout.xy?.length!==6*rows.length)return null
 const byId=new Map()
 for(let i=0;i<rows.length;i++)byId.set(key(rows[i].id),i*6)
 return byId.size===rows.length?{...layout,byId}:null
}
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
export function curveChart(input,map,long){
 if(!map||![1024,2048,4096].includes(long)||!input.faces.length)return null
 const {xy,byId,frame}=map
 let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
 const faces=[],warnings=[]
 for(const {id,positions,coverage,gameUv,target} of input.faces){
  const k=byId.get(key(id))
  if(k===undefined)return null
  const pts=[0,2,4].map(j=>[xy[k+j],xy[k+j+1]])
  const [a,b,c]=pts
  const det=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))
  if(!(det>1e-16&&Number.isFinite(det)))return null
  const face={id,coverage,gameUv,target,designUv:pts}
  faces.push(face)
  if(positions&&pts.some((q,j)=>{
   const h=(j+1)%3,ratio=dist(q,pts[h])/dist(positions[j],positions[h])
   return ratio<.8||ratio>1.25
  }))warnings.push(face)
  for(const tri of coverage)for(const t of tri){
   const x=a[0]*t[0]+b[0]*t[1]+c[0]*t[2],y=a[1]*t[0]+b[1]*t[1]+c[1]*t[2]
   left=Math.min(left,x);right=Math.max(right,x)
   top=Math.min(top,y);bottom=Math.max(bottom,y)
  }
 }
 const dx=right-left,dy=bottom-top,scale=(long-4)/Math.max(dx,dy)
 if(!(dx>0&&dy>0&&Number.isFinite(scale)))return null
 const pixels=s=>Math.min(long,Math.max(5,Math.ceil(s*scale-1e-8)+4))
 const width=pixels(dx),height=pixels(dy)
 for(const face of faces)for(const q of face.designUv){
  q[0]=((q[0]-left)*scale+2)/width
  q[1]=((q[1]-top)*scale+2)/height
  if(!q.every(Number.isFinite))return null
 }
 // Same persisted schema as the composition solver. No new project fields.
 return {chart:{width,height,frame,mode:'lowDistortion',faces,edges:[]},warnings}
}
