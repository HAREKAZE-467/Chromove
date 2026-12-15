// SPDX-License-Identifier: GPL-3.0-only
// Explicit OBJ import option. Translate the entire copy, never wrap individual corners.
export async function shiftObjV(file,offset){
  if(!offset)return file;
  if(![1,-1].includes(offset))throw Error('无效的 UV 平移量');
  const source=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
  let count=0;
  const text=source.replace(/^([ \t]*vt[ \t]+\S+[ \t]+)([^\s#]+)/gm,(_,prefix,v)=>{
    const value=Number(v);
    if(!Number.isFinite(value))throw Error('无法平移无效的 UV 坐标');
    count++;
    return prefix+String(value+offset);
  });
  if(!count)throw Error('OBJ 没有可平移的 UV');
  return new File([text],file.name,{type:file.type});
}

// Give each polygon a separate square and project onto its dominant plane.
// Only called explicitly for an OBJ without usable UVs. Never overwrite a supplied map.
export async function objWithUV(file){
  const lines=(await file.text()).split(/\r?\n/);
  if(lines.some(l=>/^\s*vt\s/.test(l)))throw Error('文件含已有 UV，请检查面上的纹理索引，避免覆盖原展开。');
  const count=lines.reduce((n,l)=>n+Number(/^\s*f\s/.test(l)),0);
  if(!count)throw Error('OBJ 没有可绘制的面');
  const side=Math.ceil(Math.sqrt(count)),vertices=[],out=[];
  let face=0,uv=0;
  for(const line of lines){
    if(/^\s*v\s/.test(line))vertices.push(line.trim().split(/\s+/).slice(1,4).map(Number));
    if(!/^\s*f\s/.test(line)){out.push(line);continue;}
    const refs=line.split('#')[0].trim().split(/\s+/).slice(1).map(r=>r.split('/'));
    const points=refs.map(([i])=>vertices[+i<0?vertices.length+(+i):+i-1]);
    if(points.length<3||points.some(p=>p?.length!==3||!p.every(Number.isFinite)))throw Error('OBJ 面索引无效，无法展开');
    const normal=[0,0,0],lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    points.forEach((p,i)=>{
      const q=points[(i+1)%points.length];
      for(let a=0;a<3;a++){
        const b=(a+1)%3,c=(a+2)%3;
        normal[a]+=(p[b]-q[b])*(p[c]+q[c]);
        lo[a]=Math.min(lo[a],p[a]);hi[a]=Math.max(hi[a],p[a]);
      }
    });
    const axes=[0,1,2],drop=axes.reduce((a,b)=>Math.abs(normal[a])>Math.abs(normal[b])?a:b);
    const x=(drop+1)%3,y=(drop+2)%3,span=Math.max(hi[x]-lo[x],hi[y]-lo[y]);
    if(!span||!normal[drop])throw Error('OBJ 含零面积面，请清理网格后重试');
    const field=(v,a,k)=>(k+.5+.94*(v-(hi[a]+lo[a])/2)/span)/side;
    const corners=points.map((p,i)=>{
      out.push('vt '+field(p[x],x,face%side)+' '+field(p[y],y,Math.floor(face/side)));
      const [vertex,,normalId]=refs[i];
      return vertex+'/'+(++uv)+(normalId?'/'+normalId:'');
    });
    out.push('f '+corners.join(' '));face++;
  }
  return new File([out.join('\n')],file.name,{type:'text/plain'});
}
