// SPDX-License-Identifier: GPL-3.0-only
// Axes in the registered scene's world frame. "Left" is the driver's left.
// The screen points right and down; down x right points towards the viewer.
export const axes=['+x','-x','+y','-y','+z','-z'];
export const vec=a=>{const i=axes.indexOf(a);if(i<0)throw Error('未知方向轴');return [0,1,2].map(k=>k===(i>>1)?(i%2?-1:1):0);};
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
export const neg=a=>a.map(x=>-x);
export const eye=f=>cross(f.down,f.right);
const unit=v=>{const n=Math.hypot(...v);if(!(n>1e-9))throw Error('车头和车顶必须互相垂直');return v.map(x=>x/n);};
export function validFrame(f){
  const ok=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)&&Math.abs(dot(v,v)-1)<1e-5;
  return ok(f?.right)&&ok(f?.down)&&Math.abs(dot(f.right,f.down))<1e-5;
}
export const pose=({right,down})=>({right:[...right],down:[...down]});
export function validate(p){
  if(!axes.includes(p?.front)||!axes.includes(p?.up)||p.front[1]===p.up[1]||
     !Number.isFinite(p.yaw)||Math.abs(p.yaw)>180||!validFrame(p.main)||!validFrame(p.aux))throw Error('请核对车头、车顶、炮塔角和两个视角');
  return {front:p.front,up:p.up,yaw:p.yaw,main:pose(p.main),aux:pose(p.aux)};
}
export function basis({front,up,yaw=0}){
  const f=vec(front),u=vec(up),r=unit(cross(f,u));
  if(!Number.isFinite(yaw)||Math.abs(yaw)>180)throw Error('炮塔偏角应在 −180° 到 180° 之间');
  const a=yaw*Math.PI/180,t=f.map((v,i)=>v*Math.cos(a)+r[i]*Math.sin(a));
  return {f,u,r,t};
}
export function look(out,up){
  const n=unit(out),right=unit(cross(up,n));
  return {right,down:unit(cross(right,n))};
}
export function direction(name,profile,current){
  if(name==='current')return pose(current);
  if(name==='main'||name==='aux'){
    if(!validFrame(profile[name]))throw Error('尚未记录此视角');
    return pose(profile[name]);
  }
  const {f,u,r,t}=basis(profile);
  const shot={left:[neg(r),u],right:[r,u],front:[f,u],rear:[neg(f),u],top:[u,f],
    under:[neg(u),f],gun:[u,t],gunRight:[cross(t,u),u],gunLeft:[neg(cross(t,u)),u]};
  if(shot[name])return look(...shot[name]);
  if(name==='sl'||name==='sr')return look(f.map((x,i)=>.72*x+(name==='sl'?-1:1)*r[i]+.52*u[i]),u);
  if(name==='offset'){
    // Offset from the physical main direction, including for vertical cameras.
    const n=eye(current),out=n.map((v,i)=>v+.56*current.right[i]-.22*current.down[i]);
    return look(out,neg(current.down));
  }
  throw Error('无法识别视角');
}
export function turn(frame,op){
  const {right:r,down:d}=frame;
  const pair={cw:[neg(d),r],ccw:[d,neg(r)],flip:[neg(r),d],vertical:[r,neg(d)]}[op];
  if(!pair)throw Error('无法识别画布操作');
  return {...frame,right:pair[0],down:pair[1]};
}
export function turnPoint([x,y],op){
  return {cw:[1-y,x],ccw:[y,1-x],flip:[1-x,y],vertical:[x,1-y]}[op];
}
export function arrow(vector,frame){
  const x=dot(vector,frame.right),y=dot(vector,frame.down);
  if(Math.hypot(x,y)<.12)return dot(vector,eye(frame))>0?'朝向观察者':'背向观察者';
  return ['→','↘','↓','↙','←','↖','↑','↗'][(8+Math.round(Math.atan2(y,x)*4/Math.PI))%8];
}
export async function viewSettings(id,modelSha256,signal,profile){
  const response=await fetch('/api/projects/'+encodeURIComponent(id)+'/surface-design/reading-view',{
    method:'POST',signal,headers:{'Content-Type':'application/json'},
    body:JSON.stringify({modelSha256,...(profile?{profile:validate(profile)}:{})})});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'读取观察方向失败');
  return data.profile?validate(data.profile):null;
}
