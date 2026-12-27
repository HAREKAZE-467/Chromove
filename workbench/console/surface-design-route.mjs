// SPDX-License-Identifier: GPL-3.0-only
// Strict controls; no browser positions or triangle data on the registered route
// apart from point barycentrics and explicitly entered axis endpoints.
const isObject=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const keys=(obj,allowed)=>isObject(obj)&&Object.keys(obj).every(k=>allowed.includes(k));
const numeric=x=>Number.isFinite(x)&&Math.abs(x)<=1e8;
const point3=p=>Array.isArray(p)&&p.length===3&&p.every(numeric);
const face=p=>Array.isArray(p)&&p.length===3&&p.every(n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff);
function invalid(message){throw Object.assign(Error(message),{status:400});}
function point(p){
  if(!keys(p,['face','barycentric'])||!face(p.face)||!point3(p.barycentric)||
    p.barycentric.some(n=>n< -1e-7||n>1+1e-7)||
    Math.abs(p.barycentric.reduce((sum,n)=>sum+n,0)-1)>=1e-7)
    invalid('展开锚点须为已登记原面、三个重心权重，且权重和为 1');
  return {face:[...p.face],barycentric:[...p.barycentric]};
}
export const routeModes=new Set(['path','cylinder','wrap','lowDistortion']);
export function routeSettings(route,mode){
  if(!routeModes.has(mode)){
    if(route!==undefined)invalid('当前展开方式不接受路径或管体参数');
    return undefined;
  }
  if(!isObject(route)||route.kind!==mode)invalid('展开方式和参数类型不匹配');
  if(mode==='path'){
    const {points,leftWidth,rightWidth,virtualSegments=[]}=route;
    if(!keys(route,['kind','points','leftWidth','rightWidth','virtualSegments'])||!Array.isArray(points)||points.length<2||points.length>48||
      !Array.isArray(virtualSegments)||virtualSegments.some(i=>!Number.isInteger(i)||i<1||i>=points.length)||new Set(virtualSegments).size!==virtualSegments.length||
      ![leftWidth,rightWidth].every(v=>numeric(v)&&v>1e-10))
      invalid('路径需 2–48 个锚点，左右带宽须大于零（模型单位）');
    return {kind:mode,points:points.map(point),leftWidth,rightWidth,...(virtualSegments.length?{virtualSegments:[...virtualSegments].sort((a,b)=>a-b)}:{})};
  }
  if(mode==='lowDistortion'){
    const {objective,protect=[],weights=[]}=route;
    if(!keys(route,['kind','objective','protect','weights'])||!['length','angle'].includes(objective)||
      !Array.isArray(protect)||protect.length>64||!protect.every(face)||new Set(protect.map(f=>f.join(':'))).size!==protect.length||
      !Array.isArray(weights)||weights.length>64||weights.some(w=>!keys(w,['face','weight'])||!face(w.face)||
      !Number.isFinite(w.weight)||w.weight<1||w.weight>50)||new Set(weights.map(w=>w.face.join(':'))).size!==weights.length)
      invalid('低变形需指定保长度或保角，硬锚与加权各最多 64 个不同原面，权重 1–50');
    return {kind:mode,objective,protect:protect.map(f=>[...f]),weights:weights.map(w=>({face:[...w.face],weight:w.weight}))};
  }
  const {axis,seam,reverse=false}=route;
  if(!keys(route,['kind','axis','seam','reverse'])||typeof reverse!=='boolean'||
    mode==='wrap'&&axis===undefined||axis!==undefined&&(!Array.isArray(axis)||axis.length!==2||!axis.every(point3)||
      Math.hypot(...axis[0].map((x,i)=>x-axis[1][i]))<=1e-10))
    invalid('环绕需两轴点；圆柱可留空自动拟合。两点必须不同');
  return {kind:mode,...(axis===undefined?{}:{axis:axis.map(p=>[...p])}),
    ...(seam===undefined?{}:{seam:point(seam)}),reverse};
}
