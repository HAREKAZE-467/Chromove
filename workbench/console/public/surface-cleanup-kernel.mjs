// SPDX-License-Identifier: GPL-3.0-only
// Static view snapshot. Keep the native triangle numbers, including UV splits.
export function classify(parts){
  const bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
  for(const {positions:p,matrix:m} of parts){
    for(let i=0;i<p.length;i+=3){
      const x=p[i],y=p[i+1],z=p[i+2];
      for(let k=0;k<3;k++){
        const a=m[k]*x+m[k+4]*y+m[k+8]*z+m[k+12];
        p[i+k]=a;
        bounds[k]=Math.min(bounds[k],a);bounds[k+3]=Math.max(bounds[k+3],a);
      }
    }
  }
  const size=Math.hypot(...bounds.slice(3).map((x,i)=>x-bounds[i]));
  return parts.map(({positions:p,index,start,count,id})=>{
    const n=count/3,base=start/3,edges=new Map(),vertices=new Map();
    const labels=new Uint32Array(n),parent=Uint32Array.from({length:n},(_,i)=>i);
    const vertex=new Uint32Array(p.length/3);
    for(let k=0;k<vertex.length;k++){
      const key=p[k*3]+','+p[k*3+1]+','+p[k*3+2];
      if(!vertices.has(key))vertices.set(key,vertices.size);
      vertex[k]=vertices.get(key);
    }
    const root=i=>{while(i!==parent[i]){parent[i]=parent[parent[i]];i=parent[i];}return i;};
    const at=(i,k)=>index?index[start+i*3+k]:start+i*3+k;
    for(let i=0;i<n;i++)for(let j=0;j<3;j++){
      const a=vertex[at(i,j)],b=vertex[at(i,(j+1)%3)];
      if(a===b)continue;
      const key=Math.min(a,b)*vertex.length+Math.max(a,b),old=edges.get(key);
      if(!old)edges.set(key,{i,forward:a<b,other:-1});
      else old.other=old.other===-1&&old.forward!==(a<b)?i:-2;
    }
    for(const {i,other} of edges.values())if(other>=0)parent[root(i)]=root(other);
    const groups=new Map();
    for(let i=0;i<n;i++){
      const k=root(i);
      if(!groups.has(k))groups.set(k,{tag:groups.size,min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity],faces:0,area:0,largest:0});
      const g=groups.get(k);labels[i]=g.tag;g.faces++;
      const a=3*at(i,0),b=3*at(i,1),c=3*at(i,2);
      for(const o of [a,b,c])for(let d=0;d<3;d++){
        g.min[d]=Math.min(g.min[d],p[o+d]);g.max[d]=Math.max(g.max[d],p[o+d]);
      }
      const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2],u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
      const area=.5*Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u);
      g.area+=area;
      if(area>g.largest){g.largest=area;g.normal=[(y*w-z*v)/(2*area),(z*u-x*w)/(2*area),(x*v-y*u)/(2*area)];}
    }
    // Protect broad flat patches even on tessellated plates. Compare both sides.
    for(let i=0;i<n;i++){
      const g=groups.get(root(i));if(!g.normal)continue;
      const a=3*at(i,0),b=3*at(i,1),c=3*at(i,2);
      const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2],u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
      const [l,m,h]=g.normal,dx=y*w-z*v,dy=z*u-x*w,dz=x*v-y*u;
      const projection=Math.abs(l*dx+m*dy+h*dz);
      if(projection>.989*Math.hypot(dx,dy,dz))g.flat=(g.flat||0)+projection*.5;
    }
    const auto=new Uint8Array(groups.size);
    for(const g of groups.values()){
      const span=Math.hypot(...g.max.map((x,i)=>x-g.min[i]))/size;
      const area=g.area/(size*size),ratio=g.largest/g.area;
      const narrow=g.area<.34*(span*size)**2;
      if(g.faces>=8&&area>0&&ratio<.20&&span<(narrow?.05:.032)&&area<.00123&&
          (g.flat||0)<g.area*(span<.012?.66:.46))auto[g.tag]=1;
    }
    return {id,labels,auto,base};
  });
}
