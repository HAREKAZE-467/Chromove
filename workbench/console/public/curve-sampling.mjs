// SPDX-License-Identifier: GPL-3.0-only
// Split the least accurate cubic first. Keep all original joins under the UV kernel's point budget.
const middle=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2]
const offset=(a,b)=>b?[a[0]+b[0],a[1]+b[1]]:a
function distance2(p,a,b){
 const x=b[0]-a[0],y=b[1]-a[1],d=x*x+y*y,u=p[0]-a[0],v=p[1]-a[1]
 const t=d===0?0:Math.max(0,Math.min(1,(x*u+y*v)/d))
 return (u-t*x)**2+(v-t*y)**2
}
function span(a,b,c,d){
 return {a,b,c,d,err:Math.max(distance2(b,a,d),distance2(c,a,d))}
}
export function flattenRing(nodes,budget=1024,tolerance=.22/4096){
 if(!nodes.length||nodes.length>budget)throw Error('路径节点数量超出范围')
 const parts=nodes.map((n,i)=>{
  const m=nodes[(i+1)%nodes.length]
  return span(n.point,offset(n.point,n.outgoing),offset(m.point,m.incoming),m.point)
 })
 while(parts.length<budget){
  let max=tolerance**2,index=-1
  for(let i=0;i<parts.length;i++)if(parts[i].err>max){max=parts[i].err;index=i}
  if(index<0)break
  const {a,b,c,d}=parts[index],p=middle(a,b),q=middle(b,c),r=middle(c,d)
  const s=middle(p,q),t=middle(q,r),h=middle(s,t)
  parts.splice(index,1,span(a,p,s,h),span(h,t,r,d))
 }
 return parts.map(seg=>seg.a.map(v=>Math.min(1,Math.max(0,v))))
}

