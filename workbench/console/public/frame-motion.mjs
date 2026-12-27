// SPDX-License-Identifier: GPL-3.0-only
// Only the latest preview is useful between paints. Release always uses the actual end point.
export function frameMotion(signal,render){
 let raf=null,next=null,last=null
 const reset=()=>{if(raf!==null)cancelAnimationFrame(raf);raf=null;next=last=null}
 signal.addEventListener('abort',reset,{once:true})
 function push(e){
  if(signal.aborted)return
  next=e
  if(raf===null)raf=requestAnimationFrame(()=>{
    const sample=next
    raf=null;next=null
    if(sample&&!signal.aborted){render(sample);last=sample}
  })
 }
 function release(e){
  const same=last&&['pointerId','clientX','clientY','ctrlKey','shiftKey','metaKey','altKey'].every(k=>e[k]===last[k])
  reset()
  if(!same&&e.type==='pointerup'&&!signal.aborted)render(e)
 }
 return {push,release,reset}
}

