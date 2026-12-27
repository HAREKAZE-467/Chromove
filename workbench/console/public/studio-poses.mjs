// SPDX-License-Identifier: GPL-3.0-only
export function validPoses(list){
 return Array.isArray(list)&&list.length<=256&&new Set(list.map(r=>r?.[0])).size===list.length&&list.every(r=>Array.isArray(r)&&r.length===4&&typeof r[0]==='string'&&r[0].length>0&&r[0].length<=512&&r.slice(1).every(n=>Number.isFinite(n)&&Math.abs(n)<=180))
}
export function poseRig(T,model){
 const entries=new Map(),choices=new Map()
 function visit(n,path,depth){
   if(n.name&&n!==model&&!n.isBone&&(n.isGroup||n.isMesh||n.children.length)){
    const key=path+'#'+n.name
    if(key.length<=512){
     choices.set(key,'　'.repeat(Math.min(4,depth))+n.name+' · '+path)
     entries.set(key,{n,base:n.quaternion.clone(),matrix:n.matrix.clone()})
    }
   }
   n.children.forEach((child,i)=>visit(child,path?path+'.'+i:String(i),depth+1))
 }
 visit(model,'',-1)
 const active=new Set()
 function apply(rows=[]){
   if(!validPoses(rows)||rows.some(r=>!entries.has(r[0])))throw Error('原姿态与场景不匹配，请复位部件姿态')
   if(!active.size&&!rows.length)return
   for(const k of active){
    const {n,base,matrix}=entries.get(k)
    n.quaternion.copy(base);n.matrix.copy(matrix);n.matrixWorldNeedsUpdate=true
   }
   active.clear()
   for(const [k,y,x,z] of rows){
    const {n,base}=entries.get(k)
    const rad=Math.PI/180
    n.quaternion.copy(base).multiply(new T.Quaternion().setFromEuler(new T.Euler(x*rad,y*rad,z*rad,'YXZ')))
    n.updateMatrix();active.add(k)
   }
   model.updateMatrixWorld(true)
 }
 return {choices,apply}
}
