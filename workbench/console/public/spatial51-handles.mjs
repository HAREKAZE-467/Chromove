// SPDX-License-Identifier: GPL-3.0-only
import * as T from 'three'
import {makeBox} from './spatial51-geometry.mjs'
import {motion,resize,turn,translate} from './spatial51-drag.mjs'
const colors=['#ff9591','#b8df8c','#86c4ff']
const vec=a=>new T.Vector3().fromArray(a)
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
const fmt=n=>Number(n.toPrecision(6))
export function spatialHandles({view,viewport,signal,change,enabled,tr}){
 let svg,observer,canvas,drag,hot,anchor,opts,maps=[],raf=0,moveRaf=0,previousCursor
 const ns='http://www.w3.org/2000/svg'
 function node(tag,attrs={},parent=svg){
  const el=document.createElementNS(ns,tag)
  for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v)
  parent.append(el)
  return el
 }
 function cursor(style){
  if(!canvas)return
  if(style){
   if(previousCursor===undefined)previousCursor=canvas.style.cursor
   canvas.style.setProperty('cursor',style,'important')
  }else if(previousCursor!==undefined){canvas.style.cursor=previousCursor;previousCursor=undefined}
 }
 function reset(){
  const was=drag
  drag=hot=null;maps=[]
  cursor(null)
  if(was&&canvas?.hasPointerCapture(was.id))canvas.releasePointerCapture(was.id)
  observer?.disconnect();observer=null;svg?.remove();svg=anchor=opts=canvas=null
  cancelAnimationFrame(raf);raf=0;cancelAnimationFrame(moveRaf);moveRaf=0
 }
 function schedule(){
  if(!svg||raf)return
  raf=requestAnimationFrame(()=>{raf=0;render()})
 }
 function show(a,options){
  if(!svg){
   canvas=viewport().spatial.lens()?.canvas
   if(!canvas)return
   svg=node('svg',{'class':'spatial-handles','aria-hidden':'true'},view)
   svg.style.cssText='pointer-events:none;position:absolute;z-index:4;overflow:hidden;user-select:none'
   observer=new ResizeObserver(schedule);observer.observe(canvas);observer.observe(view)
  }
  anchor=a;opts=options
  schedule()
 }
 function screen(){
  const lens=viewport().spatial.lens()
  if(!lens||!canvas)return
  const rect=canvas.getBoundingClientRect(),w=rect.width,h=rect.height,cam=lens.camera
  if(w<1||h<1)return
  const project=p=>{
   const q=p.clone().project(cam)
   return [(q.x+1)*w/2,(1-q.y)*h/2,q.z]
  }
  return {cam,w,h,rect,project}
 }
 function render(){
  if(!svg)return
  const s=screen()
  if(!s)return
  const {rect,w,h,project}=s,base=view.getBoundingClientRect()
  Object.assign(svg.style,{left:rect.left-base.left+'px',top:rect.top-base.top+'px',width:w+'px',height:h+'px'})
  const box=makeBox(anchor,opts),center=vec(box.center)
  const corners=[],placed=[],next=[]
  const position=axes=>axes.reduce((p,[i,sign])=>p.addScaledVector(vec(box.basis[i]),sign*box.half[i]),center.clone())
  for(let i=0;i<8;i++)corners.push(project(position([0,1,2].map(k=>[k,i&(1<<k)?1:-1]))))
  function handles(key,kind,axes,axis){
   const p=position(axes),[x,y,z]=project(p)
   if(!Number.isFinite(x+y+z)||Math.abs(z)>1||x<0||x>w||y<0||y>h)return
   let a=x,b=y
   const tooClose=()=>placed.some(q=>Math.hypot(q.x-a,q.y-b)<(kind==='edge'?13:20))
   if(tooClose()){
    if(kind==='edge')return
    const [i,sign]=axes[0]
    const angle=[0,-Math.PI/2,-Math.PI/4][i]
    for(let k=1;k<=6&&tooClose();k++){
     a=clamp(x+sign*Math.cos(angle)*23*k,10,w-10)
     b=clamp(y+sign*Math.sin(angle)*23*k,10,h-10)
    }
   }
   const row={key,kind,axes,p,x:a,y:b,axis,z}
   if(a!==x||b!==y)row.leader=[x,y]
   next.push(row);placed.push(row)
  }
  handles('move','move',[])
  for(let i=0;i<3;i++)for(const sign of [-1,1])handles('face'+i+(sign>0?'+':'-'),'face',[[i,sign]],i)
  for(let i=0;i<3;i++)for(let j=i+1;j<3;j++)for(const m of [-1,1])for(const n of [-1,1])
   handles('edge'+i+j+(m>0?'+':'-')+(n>0?'+':'-'),'edge',[[i,m],[j,n]])
  const visible=corners.filter(p=>Math.abs(p[2])<=1&&Number.isFinite(p[0]+p[1]))
  const bounds=visible.length?visible:next.map(o=>[o.x,o.y])
  if(bounds.length&&next.length){
   const xs=bounds.map(q=>q[0]),ys=bounds.map(q=>q[1])
   const top=Math.min(...ys),bottom=Math.max(...ys)
   const px=clamp((Math.min(...xs)+Math.max(...xs))/2,54,w-54)
   const py=clamp(top>=53?top-30:bottom+30,25,h-25)
   for(let i=0;i<3;i++)next.push({key:'turn'+i,kind:'turn',axis:i,x:px+32*(i-1),y:py,axes:[],p:center})
  }
  maps=next
  svg.replaceChildren()
  for(const q of maps){
   const {x,y,kind,axis,key}=q
   const active=(drag?.handle.key??hot)===key
   const ink=active?'#ffcf86':kind==='turn'?colors[axis]:kind==='edge'?'#efffff':'#6ae2ee'
   if(q.leader)node('line',{x1:q.leader[0],y1:q.leader[1],x2:x,y2:y,stroke:'#9de4ea','stroke-dasharray':'2 2'})
   const g=node('g',{'data-handle':key,transform:'translate('+x+' '+y+')',fill:ink,stroke:'#14242d','stroke-width':1.5})
   if(kind==='turn'){
    node('circle',{r:12,fill:'#182831','fill-opacity':.94,stroke:ink,'stroke-width':active?2:1},g)
    node('path',{d:'M-7 -3 A8 8 0 0 1 6 -5 L6 -8 M6 -5 L3 -5',stroke:ink,fill:'none','stroke-width':1.1},g)
    node('text',{y:5,'text-anchor':'middle','font-size':10,'font-weight':700,stroke:'none',fill:ink},g).textContent='XYZ'[axis]
   }else if(kind==='move'){
    node('path',{d:'M0 -8 L8 0 0 8 -8 0 Z',fill:active?ink:'#172831',stroke:active?'#14242d':ink},g)
    node('circle',{r:2,stroke:'none',fill:active?'#14242d':ink},g)
   }else if(kind==='face'){
    node('rect',{x:-5,y:-5,width:10,height:10,rx:2},g)
   }else node('circle',{r:active?5:3.4},g)
   if(active)node('circle',{r:kind==='turn'?15:9,stroke:'#ffce87','stroke-width':1,fill:'none'},g)
  }
  const q=drag?.handle??maps.find(q=>q.key===hot)
  if(q){
   const xyz='XYZ'
   const label=q.kind==='turn'?tr('旋转','Rotate','回転')+'  '+xyz[q.axis]+'  '+fmt(opts.tilt[q.axis])+'°':
    q.kind==='move'?tr('移动','Move','移動')+'  '+opts.offset.map(fmt).join('  ')+' mm':
    q.axes.map(([i,sign])=>xyz[i]+(sign<0?'−':'+')+' '+fmt(opts.size[i])).join('   ')+' mm'
   const text=node('text',{fill:'#fff','font-size':12,'text-anchor':'middle','font-family':'system-ui'})
   text.textContent=label
   const width=Math.ceil(text.getComputedTextLength())+18
   const pos=drag?.at??[q.x,q.y],x=clamp(pos[0],width/2+3,w-width/2-3),y=pos[1]<56?pos[1]+37:pos[1]-31
   text.setAttribute('x',x);text.setAttribute('y',y+4)
   svg.insertBefore(node('rect',{x:x-width/2,y:y-12,width,height:24,rx:6,fill:'#18242c','fill-opacity':.96}),text)
  }
 }
 function find(e){
  if(!svg||!enabled()||e.target!==canvas||e.altKey)return
  const b=canvas.getBoundingClientRect()
  let best,limit=Infinity
  for(const q of maps){
   const d=Math.hypot(e.clientX-b.left-q.x,e.clientY-b.top-q.y)
   if(d<=({edge:7,face:9,move:10,turn:14}[q.kind])&&d<limit){best=q;limit=d}
  }
  return best
 }
 function hover(e){
  if(!svg||drag)return
  const q=e&&!e.buttons?find(e):undefined
  if((q?.key??null)===hot)return
  hot=q?.key??null
  cursor(q?.kind==='turn'?'ew-resize':q?'grab':null)
  schedule()
 }
 function eat(e){e.preventDefault();e.stopImmediatePropagation()}
 function begin(e){
  if(!svg||drag||e.button!==0)return
  const handle=find(e),s=screen()
  if(!handle||!s)return
  eat(e)
  canvas.focus({preventScroll:true})
  const box=makeBox(anchor,opts),{cam,w,h,rect}=s
  const point=handle.p.clone().applyMatrix4(cam.matrixWorldInverse)
  const depth=cam.isOrthographicCamera?1:-point.z
  const scale=h*Math.abs(cam.projectionMatrix.elements[5])/(2*depth)
  const depthTerms=[]
  const vectors=handle.axes.map(([i])=>{
   const d=vec(box.basis[i]).transformDirection(cam.matrixWorldInverse)
   const t=cam.isOrthographicCamera?0:d.z/depth
   depthTerms.push(t)
   return [scale*(d.x+t*point.x),-scale*(d.y+t*point.y)]
  })
  const plane=[0,1].map(i=>new T.Vector3().setFromMatrixColumn(cam.matrixWorld,i).normalize())
  drag={id:e.pointerId,handle,box,start:opts,x:e.clientX,y:e.clientY,rect,scale,vectors,depthTerms,plane,moved:false,dx:0,dy:0}
  hot=handle.key;cursor('grabbing')
  canvas.setPointerCapture(e.pointerId)
  schedule()
 }
 function move(e){
  if(!drag||drag.id!==e.pointerId)return
  eat(e)
  const {x,y,scale,vectors,depthTerms,handle,box,start,plane,rect}=drag
  const fine=e.shiftKey ? .1 : 1
  if(!drag.moved&&Math.hypot(e.clientX-x,e.clientY-y)<1.5)return
  const dx=drag.dx+=(e.clientX-x)*fine,dy=drag.dy+=(e.clientY-y)*fine
  drag.x=e.clientX;drag.y=e.clientY
  drag.moved=true
  drag.at=[e.clientX-rect.left,e.clientY-rect.top]
  let result
  if(handle.kind==='turn')result=turn(start,handle.axis,dx,e.ctrlKey||e.metaKey)
  else if(handle.kind==='move'){
   const delta=plane[0].clone().multiplyScalar(dx/scale).addScaledVector(plane[1],-dy/scale)
   result=translate(start,anchor,delta.toArray())
  }else result=resize(start,anchor,box,handle.axes,motion(vectors,scale,dx,dy,depthTerms))
  drag.result=result
  if(!moveRaf)moveRaf=requestAnimationFrame(()=>{
   moveRaf=0
   if(drag?.result)change(drag.result,true)
  })
 }
 function finish(cancel){
  if(!drag)return
  cancelAnimationFrame(moveRaf);moveRaf=0
  const {id,moved,start,result}=drag
  drag=null;hot=null;cursor(null)
  if(canvas?.hasPointerCapture(id))canvas.releasePointerCapture(id)
  if(moved)change(cancel?start:result,false)
  schedule()
 }
 const listen=(el,k,fn)=>el.addEventListener(k,fn,{capture:true,signal})
 listen(view,'pointerdown',begin)
 listen(view,'pointermove',hover)
 listen(view,'pointerleave',()=>hover(null))
 listen(window,'pointermove',move)
 listen(window,'pointerup',e=>{
  if(!drag||drag.id!==e.pointerId||e.button!==0)return
  if(drag.moved&&(drag.x!==e.clientX||drag.y!==e.clientY))move(e)
  eat(e);finish(false)
 })
 for(const typ of ['pointercancel','lostpointercapture'])listen(window,typ,e=>{if(drag?.id===e.pointerId)finish(true)})
 listen(window,'blur',()=>finish(true))
 listen(window,'keydown',e=>{
  if(!drag)return
  if(e.key==='Escape'){eat(e);finish(true)}
  else if(e.key==='Enter'||e.key.toLowerCase()==='z'&&(e.ctrlKey||e.metaKey))eat(e)
 })
 listen(view,'viewport-camera',()=>{if(svg){hover(null);schedule()}})
 signal.addEventListener('abort',reset,{once:true})
 return {show,reset,get active(){return !!drag}}
}
