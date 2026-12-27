// SPDX-License-Identifier: GPL-3.0-only
// Rust registration uses one sampler-authorized, signed integer offset for
// an entire registered material contained in one tile. Follow that same
// transform for all three corners and owners of the original output atlas.
// Persist/validate raw gameUv elsewhere; never independently wrap a vertex.
// A multi-tiled original is not represented by today's registered protection
// atlas. Stop before any write instead of clipping away those owners.
export function registeredTargetUv(receiver,target){
  const candidate=registeredTargetCandidate(receiver,target);
  if(candidate.crosses)throw unsupportedRegisteredTile(receiver,target);
  return candidate.gameUv;
}

// Only Apply/preflight can try a supplemental authoritative protection plane.
// Masks and old tools continue to use registeredTargetUv unless separately proved.
export function registeredTargetCandidate(receiver,target){
  const {gameUv,repeatUvTile}=receiver;
  if(!Array.isArray(repeatUvTile)||repeatUvTile.length!==2||
     !repeatUvTile.every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=2147483648)){
    throw Error('原贴图缺少可信的整片 UV 平移登记');
  }
  if(!Array.isArray(gameUv)||gameUv.length!==3||gameUv.some(pair=>!Array.isArray(pair)||pair.length!==2||
      pair.some(value=>!Number.isFinite(value))))
    throw Error('原贴图存在无效 UV 角点');
  const normalized=gameUv.map(([u,v])=>[u-repeatUvTile[0],v-repeatUvTile[1]]);
  if(normalized.some(pair=>pair.some(value=>Math.abs(value)>1_000_000)))throw unsupportedRegisteredTile(receiver,target);
  return {gameUv:normalized,crosses:normalized.some(pair=>pair.some(value=>!(value>=0&&value<=1)))};
}
export function unsupportedRegisteredTile({id,owner},target,reason){
  const message=reason??('原贴图 '+target+' 存在未登记的跨瓦片、镜像或夹取 UV：面 '+id.join(':')+'。已停止，未改动任何贴图。');
  return Object.assign(Error(message),{status:409,surfaceConflict:{code:'unregisteredUvTile',target,face:id,owner,stage:'periodicDomain'}});
}


// Explanation only, after Rust has already refused the entire operation.
// Resolve which registered owners touch that protected texel using the same
// half-open edge rule, so both parts can be located without loosening a mask.
export function locateProtectedPeriodicOwners(owners,side,x,y){
  if(![side,x,y].every(Number.isSafeInteger)||side<1||x<0||y<0||x>=side||y>=side)return [];
  const EPS=1e-9;
  const edge=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
  const topLeft=(a,b)=>b[1]<a[1]||b[1]===a[1]&&b[0]>a[0];
  const pixel=[x+.5,y+.5];
  const out=[];
  for(const row of owners){
    if(!row.gameUv?.length)continue;
    const bounds=[0,1].map(axis=>{
      const c=row.gameUv.map(uv=>uv[axis]);
      return [Math.ceil(pixel[axis]/side-Math.max(...c)-EPS),Math.floor(pixel[axis]/side-Math.min(...c)+EPS)];
    });
    const [[ox0,ox1],[oy0,oy1]]=bounds;
    if(ox1<ox0||oy1<oy0||(ox1-ox0+1)*(oy1-oy0+1)>32)continue;
    let covered=false;
    for(let oy=oy0;oy<=oy1&&!covered;oy++)for(let ox=ox0;ox<=ox1&&!covered;ox++){
      const [a,b,c]=row.gameUv.map(([u,v])=>[(u+ox)*side,(v+oy)*side]);
      const det=edge(a,b,c);
      if(!Number.isFinite(det)||Math.abs(det)<=EPS)continue;
      covered=[[b,c],[c,a],[a,b]].every(([u,v])=>{
        if(det<0)[u,v]=[v,u];
        const d=edge(u,v,pixel);
        const eps=EPS*Math.max(Math.abs(v[0]-u[0]),Math.abs(v[1]-u[1]),1);
        return d>=-eps&&(Math.abs(d)>eps||topLeft(u,v));
      });
    }
    if(covered)out.push({owner:row.owner,id:row.id,selected:row.selected});
    if(out.length>=8)break;
  }
  return out;
}
