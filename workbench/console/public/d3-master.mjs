// SPDX-License-Identifier: GPL-3.0-only
// The selected surfaces share one affine map. Keep their original IDs and
// barycentric scopes, including where another selected panel sits above them.
function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
const project=(p,f)=>[dot(p,f.right)-dot(f.origin,f.right),dot(p,f.down)-dot(f.origin,f.down)];
const lerp=(pts,v)=>[0,1].map(k=>v[0]*pts[0][k]+v[1]*pts[1][k]+v[2]*pts[2][k]);
const area=([[a,b],[c,d],[e,f]])=>(c-a)*(f-b)-(d-b)*(e-a);
function bounds(){return [Infinity,Infinity,-Infinity,-Infinity];}
function include(b,p){
  b[0]=Math.min(b[0],p[0]);b[1]=Math.min(b[1],p[1]);
  b[2]=Math.max(b[2],p[0]);b[3]=Math.max(b[3],p[1]);
}
// Choose a nearby direction that maximizes the smallest projected face ratio.
// This only affects the new chart. Do not change the 3D camera or remove faces.
export function nearbyProjection(faces,{right,down}){
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit=a=>{const length=Math.hypot(...a);return a.map(v=>v/length);};
  const z=cross(right,down);
  const normals=faces.map(({positions:[a,b,c]})=>unit(cross(b.map((v,i)=>v-a[i]),c.map((v,i)=>v-a[i]))));
  let best=0,choice;
  for(let k=0;k<48;k++){
    const r=Math.tan((k<24?1:2)*Math.PI/180),angle=(k+.33)*Math.PI/12;
    const axis=unit(z.map((v,i)=>v+r*(right[i]*Math.cos(angle)+down[i]*Math.sin(angle))));
    let score=1;
    for(const normal of normals){
      score=Math.min(score,Math.abs(dot(normal,axis)));
      if(score<=best)break;
    }
    if(score>best){choice=axis;best=score;}
  }
  if(!choice)return null;
  const x=unit(cross(down,choice));
  return {right:x,down:unit(cross(choice,x))};
}
export function buildMaster({faces,frame},side=4096){
  if(!faces.length)
    throw Error('请先选取设计面。');
  if(![1024,2048,4096].includes(side))throw Error('请选择画布分辨率。');
  const box=bounds(),back=[],grazing=[],keys=new Set();
  const rows=faces.map(({positions,id,gameUv,coverage,target})=>{
    const points=positions.map(v=>project(v,frame)),a=area(points);
    if(!Number.isFinite(a)||Math.abs(a)<1e-14)throw Error('存在与视线平行的面 '+id.join('/')+'，请稍微转动模型重试。');
    if(keys.has(id.join('/')))throw Error('重复的模型面。');
    keys.add(id.join('/'));
    if(a>0)back.push(id);
    const [p,q,r]=positions,u=q.map((x,i)=>x-p[i]),v=r.map((x,i)=>x-p[i]);
    if(Math.abs(a)<.35*Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]))grazing.push(id);
    for(const tri of coverage)for(const weights of tri)include(box,lerp(points,weights));
    return {id,gameUv,coverage,target,points};
  });
  return {chart:fitDesign(rows,box,side,frame,"orthographic"),back,grazing};
}
function fitDesign(rows,box,side,frame,mode){
  const dx=box[2]-box[0],dy=box[3]-box[1],scale=(side-4)/Math.max(dx,dy);
  if(!(dx>0&&dy>0&&Number.isFinite(scale)))throw Error('选区没有有效的投影面积。');
  const width=Math.min(side,Math.ceil(scale*dx)+4),height=Math.min(side,Math.ceil(scale*dy)+4);
  const mapped=rows.map(({points,...f})=>({...f,designUv:points.map(([x,y])=>[
    ((x-box[0])*scale+2)/width,((y-box[1])*scale+2)/height])}));
  return {mode,width,height,frame,faces:mapped,edges:[]};
}
export function fitComposition({faces,frame},side,positions){
  const box=bounds();
  const rows=faces.map(({id,gameUv,coverage,target},i)=>{
    const points=positions[i];
    for(const tri of coverage)for(const weights of tri)include(box,lerp(points,weights));
    return {id,gameUv,coverage,target,points};
  });
  return fitDesign(rows,box,side,frame,'lowDistortion');
}

// Lightweight sampled context. Use the world coordinates used by chartInput;
// do not capture the GPU framebuffer, upload a screenshot or touch the model.
export function contextPoints(root,frame){
  const meshes=[];let count=0;
  root?.traverseVisible(mesh=>{
    const p=mesh.geometry?.getAttribute('position');
    if(mesh.isMesh&&p&&!mesh.isInstancedMesh&&!mesh.isSkinnedMesh){
      meshes.push([p,mesh.matrixWorld.elements]);count+=p.count;
    }
  });
  const step=Math.max(1,Math.ceil(count/36000)),points=[];
  for(const [p,m] of meshes)for(let i=0;i<p.count;i+=step){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    points.push(project([0,1,2].map(k=>m[k]*x+m[k+4]*y+m[k+8]*z+m[k+12]),frame));
  }
  return points;
}
const palette=['#58d7ce','#ffbf63','#86b7ff','#ee98c2','#afda79','#c4a7ff'];
function triangle(g,pts){
  g.beginPath();g.moveTo(...pts[0]);g.lineTo(...pts[1]);g.lineTo(...pts[2]);g.closePath();
}
function bary(p,[a,b,c]){
  const d=area([a,b,c]);if(Math.abs(d)<1e-9)return null;
  const u=area([p,b,c])/d,v=area([a,p,c])/d;
  return Math.min(u,v,1-u-v)<-1e-5?null:[u,v,1-u-v];
}
const el=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
function button(text,fn){
  const b=el('button',text);b.type='button';b.onclick=fn;return b;
}
function copy(c){
  const b=el('canvas');b.width=c.width;b.height=c.height;b.getContext('2d').drawImage(c,0,0);return b;
}
async function fingerprint(group){
  if(!group.key){
    const ids=group.faces.map(f=>f.id.join('/')).sort().join(';');
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ids));
    group.key=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
  }
  return group.key;
}
async function names(scope,patch){
  const response=await fetch('/api/projects/'+encodeURIComponent(scope.id)+'/surface-design/region-labels',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({modelSha256:scope.sha,...patch})
  });
  if(!response.ok)throw Error('区域名称暂不可用');
  return (await response.json()).labels;
}
function indexRows(rows,side,w,h){
  const cells=Array.from({length:24*24},()=>[]),wide=[];
  const col=x=>Math.max(0,Math.min(23,Math.floor(24*x/w)));
  const line=y=>Math.max(0,Math.min(23,Math.floor(24*y/h)));
  for(const r of rows){
    const b=bounds();for(const p of r[side])include(b,p);
    if(b[2]<0||b[3]<0||b[0]>w||b[1]>h)continue;
    const x0=col(b[0]),y0=line(b[1]),x1=col(b[2]),y1=line(b[3]);
    if((x1-x0+1)*(y1-y0+1)>64){wide.push(r);continue;}
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)cells[y*24+x].push(r);
  }
  return p=>cells[line(p[1])*24+col(p[0])].concat(wide);
}
import {translate} from "./workbench-language.mjs";
export function mountLocator(canvas,signal,{project:workspace,view}){
  const root=el('section'),mini=el('canvas'),read=el('div'),tools=el('div'),bar=el('div'),feedback=el('div');
  const select=el('select'),input=el('input');
  const save=button('记下名称',commit),zoom=button('局部放大',()=>{focus=focus<0?chosen:-1;refresh();}),
    mode=button('实景参照',()=>{real=!real;refresh();}),
    locate3d=button('三维聚焦',()=>{
      try{view().locateRegion(groups[chosen].faces);feedback.textContent='已将工作台相机对准该区域';}
      catch{feedback.textContent='请等待三维视图就绪';}
    });
  root.hidden=true;root.className='d4-locator';mini.width=800;mini.height=536;
  mini.setAttribute('aria-label','整车定位');mini.style.cssText='display:block;width:100%;max-width:460px;border-radius:6px;cursor:crosshair';
  read.style.cssText='font-size:12px;color:#99dcd9;margin:5px 0;min-height:18px;overflow-wrap:anywhere';
  tools.style.cssText=bar.style.cssText='display:flex;gap:5px;align-items:center;flex-wrap:wrap;margin:4px 0';
  feedback.style.cssText='font-size:12px;color:#d9c699;min-height:16px;overflow-wrap:anywhere';
  select.setAttribute('aria-label','连通区域');select.setAttribute('data-no-custom-select','');select.style.cssText='flex:1;min-width:88px;max-width:100%';
  input.setAttribute('aria-label','区域名称');input.maxLength=48;input.placeholder='自定义名称（可选）';
  input.style.cssText='flex:1;min-width:78px;background:#1a2732;border:1px solid #446071;color:white;border-radius:4px;padding:5px';
  save.title='仅本机保存，留空可清除名称';mode.title='用模型几何和中性光照替换点阵轮廓';
  bar.append(mode,zoom,locate3d);tools.append(select,input,save);
  const options=el('details');options.className='cm-locator-options';
  const opacity=el('input'),mix=el('label','选区透明度 ');
  opacity.type='range';opacity.min='0';opacity.max='100';opacity.value='65';
  opacity.setAttribute('aria-label','选区透明度');opacity.style.cssText='width:135px;vertical-align:middle;accent-color:#74d4c9;cursor:pointer';
  mix.style.cssText='color:#a7c1cd;font-size:12px';mix.append(opacity);mix.hidden=true;
  options.append(el('summary','定位选项'),bar,mix,tools,feedback);
  root.append(el('strong','模型位置'),mini,read,options);
  let groups=[],rows=[],data=null,scope,all,frame,cache,plate,chosen=-1,focus=-1,real=true,lock=null,pending=0;
  let pick={},modelImage=null,memo='',hover=null;
  const title=i=>groups[i].name||translate('区域')+' '+(i+1);
  function clear(){
    cancelAnimationFrame(pending);pending=0;groups=[];rows=[];data=scope=cache=plate=lock=hover=modelImage=null;
    memo='';pick={};chosen=focus=-1;root.hidden=true;select.replaceChildren();feedback.textContent='';
  }
  let restoreVersion=0;
  window.addEventListener('d5-label-import',({detail})=>{
    if(!scope||scope.id!==detail?.id||scope.sha!==detail.sha)return;
    for(const group of groups)if(!group.saving)group.changed=false;
    void restore(scope);
  },{signal});
  async function restore(local){
    const version=++restoreVersion;
    try{
      const labels=await names(local);
      if(local!==scope||version!==restoreVersion)return;
      for(let i=0;i<groups.length;i+=32){
        const batch=groups.slice(i,i+32);
        await Promise.all(batch.map(fingerprint));
        if(scope!==local||version!==restoreVersion)return;
        for(const g of batch)if(!g.changed){
          g.name=labels[g.key]??'';select.options[g.i].text=title(g.i);
          if(g.i===chosen&&!g.editing)input.value=g.name;
        }
      }
      paint(hover);
    }catch{if(scope===local)feedback.textContent='未能读取名称，仍可定位和编辑';}
  }
  async function commit(){
    const local=scope,g=groups[chosen],name=input.value.trim();
    if(!g||save.disabled)return;
    g.saving=g.changed=true;save.disabled=true;
    try{
      const key=await fingerprint(g);
      await names(local,{key,name});
      if(local!==scope)return;
      g.name=name;
      if(g.draft===undefined||g.draft.trim()===name){g.editing=false;delete g.draft;}
      select.options[g.i].text=title(g.i);
      if(g.i===chosen&&!g.editing)input.value=name;
      feedback.textContent=name?'已记在本机 · '+name:'已清除本机名称';paint(hover);
    }catch{if(local===scope)feedback.textContent='名称未保存，设计稿不受影响';}
    finally{g.saving=false;if(local===scope)save.disabled=false;}
  }
  input.oninput=()=>{const g=groups[chosen];if(g){g.editing=true;g.draft=input.value;}};
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();commit();}e.stopPropagation();};
  function choose(i){
    chosen=i;select.value=String(i);input.value=groups[i].draft??groups[i].name;
    if(focus>=0)focus=i;
  }
  select.onchange=()=>{
    cancelAnimationFrame(pending);choose(Number(select.value));
    const r=groups[chosen].largest;lock={r,t:[1/3,1/3,1/3]};
    if(focus>=0)refresh();else paint(lock);
  };
  function setup(d,source,cloud){
    clear();data=d;frame=source.frame;all=bounds();
    const seen=new Map(),parent=source.faces.map((_,i)=>i),shape=new Map(),islands=new Map();
    const normal=frame.down.map((_,i)=>frame.down[(i+1)%3]*frame.right[(i+2)%3]-frame.down[(i+2)%3]*frame.right[(i+1)%3]);
    function find(i){while(i!==parent[i])i=parent[i]=parent[parent[i]];return i;}
    source.faces.forEach((f,i)=>{
      shape.set(f.id.join(':'),{i,points:f.positions.map(p=>project(p,frame)),depth:f.positions.map(p=>dot(p,normal))});
      for(let k=0;k<3;k++){
        const a=f.vertices[k],b=f.vertices[(k+1)%3],e=f.id.slice(0,2).join(':')+':'+Math.min(a,b)+'/'+Math.max(a,b);
        if(seen.has(e))parent[find(i)]=find(seen.get(e));else seen.set(e,i);
      }
    });
    for(const p of cloud)include(all,p);
    for(const f of d.faces){
      const ref=shape.get(f.id.join(':'));if(!ref)continue;
      const island=find(ref.i);
      if(!islands.has(island)){
        const g={i:groups.length,name:'',box:bounds(),rows:[],faces:[],largest:null,weight:0};
        islands.set(island,g);groups.push(g);
      }
      const group=islands.get(island);group.faces.push(f);
      for(const tri of f.coverage){
        const xy=tri.map(v=>lerp(ref.points,v)),uv=tri.map(v=>lerp(f.designUv,v));
        for(const p of xy){include(group.box,p);include(all,p);}
        const r={xy,uv,depth:tri.map(v=>dot(v,ref.depth)),k:group.i,id:f.id,size:Math.abs(area(uv))};
        if(!group.largest||r.size>group.largest.size)group.largest=r;
        group.weight+=r.size;group.rows.push(r);rows.push(r);
      }
    }
    const list=document.createDocumentFragment();
    for(const g of groups)list.append(new Option(title(g.i),String(g.i)));
    select.append(list);save.disabled=false;
    if(groups.length)choose(groups.reduce((a,b)=>a.weight>b.weight?a:b).i);
    scope={id:workspace.document.id,sha:view().identityToken().modelSha256,cloud};
    restore(scope);
  }
  let change=0;
  opacity.oninput=()=>{
    cancelAnimationFrame(change);change=requestAnimationFrame(()=>{if(real&&!root.hidden)refresh();});
  };
  // A translucent pass per region avoids outlining every triangle twice.
  // Consistent winding prevents mirrored triangles from cancelling neighbours.
  function tint(g,side,skip){
    for(const group of groups){
      g.beginPath();
      for(const r of group.rows){
        if(skip?.has(r.id.join(':')))continue;
        const [a,b,c]=r[side],flip=area(r[side])<0;
        g.moveTo(...a);g.lineTo(...(flip?c:b));g.lineTo(...(flip?b:c));g.closePath();
      }
      g.fillStyle=group.weight<.006?'#99afbc':palette[group.i%palette.length];g.fill();
    }
  }
  function refresh(){
    if(!scope||!groups.length)return;
    const w=mini.width,h=mini.height,b=focus<0?all:groups[focus].box;
    const scale=Math.min(w*.86/Math.max(1e-6,b[2]-b[0]),h*.86/Math.max(1e-6,b[3]-b[1]));
    const x=(b[0]+b[2]-w/scale)/2,y=(b[1]+b[3]-h/scale)/2;
    const map=p=>[(p[0]-x)*scale,(p[1]-y)*scale];
    const g=mini.getContext('2d'),key=[focus,x,y,scale].join('/');
    feedback.textContent='';
    if(real){
      try{
        if(key!==memo||!modelImage){
          view().reference(frame,[x,y,x+w/scale,y+h/scale],mini);
          modelImage=copy(mini);memo=key;
        }else g.drawImage(modelImage,0,0);
      }catch{real=false;feedback.textContent='实景暂不可用，已恢复轮廓';}
    }
    if(!real){
      g.fillStyle='#101923';g.fillRect(0,0,w,h);g.fillStyle='#8b9aaa85';
      for(const p of scope.cloud)g.fillRect(...map(p),2.3,2.3);
    }
    mix.hidden=!real;
    mode.textContent=real?'点阵轮廓':'实景参照';
    zoom.textContent=focus<0?'局部放大':'返回整车';
    root.dataset.reference=real?'model':'cloud';root.dataset.zoom=String(focus);
    if(real)feedback.textContent='模型实景 · 彩色选区透视显示，含被遮挡的面';
    g.save();g.globalAlpha=real?1-Number(opacity.value)/100:.89;
    for(const r of rows){
      r.world=r.xy.map(map);
    }
    tint(g,'world');
    g.restore();cache=copy(mini);pick.world=indexRows(rows,'world',w,h);
    paint(lock);
  }
  function update(d,source,cloud,accents){
    if(!d||!source?.faces?.length){clear();return;}
    if(d!==data)setup(d,source,cloud);
    if(!groups.length)return;
    root.hidden=false;
    const g=canvas.getContext('2d');g.save();g.globalAlpha=.42;
    for(const r of rows){
      r.board=r.uv.map(([x,y])=>[x*canvas.width,y*canvas.height]);
      }
    tint(g,'board',accents);
    g.restore();plate=copy(canvas);pick.board=indexRows(rows,'board',canvas.width,canvas.height);
    if(!cache)refresh();else paint(lock);
  }
  function paint(hit){
    if(!plate||!cache||root.hidden)return;
    hover=hit;
    for(const [c,b,k] of [[canvas,plate,'board'],[mini,cache,'world']]){
      const g=c.getContext('2d');g.drawImage(b,0,0);
      if(!hit)continue;
      const size=c===mini?2:1;
      g.save();g.fillStyle='#fff1a655';
      const group=groups[hit.r.k];
      if(group.rows.length<1800&&!(k==='world'&&real&&Number(opacity.value)===100)){
        g.beginPath();
        for(const row of group.rows){
          const [a,b,c]=row[k],flip=area(row[k])<0;
          g.moveTo(...a);g.lineTo(...(flip?c:b));g.lineTo(...(flip?b:c));g.closePath();
        }
        g.fill();
      }
      const p=lerp(hit.r[k],hit.t);g.beginPath();g.arc(...p,5*size,0,2*Math.PI);
      g.lineWidth=2*size;g.strokeStyle='#fff';g.fillStyle='#dd4232';g.fill();g.stroke();g.restore();
    }
    root.dataset.hit=hit?hit.r.id.join('/'):'';
    read.textContent=hit?(lock?translate('已锁定')+' · ':'')+title(hit.r.k)+' · '+lerp(hit.r.uv,hit.t).map((v,i)=>Math.round(v*(i?data.height:data.width))).join(', ')+' px'+(hit.hits>1?' · '+translate('重叠')+' '+hit.hits:''):
      translate('连通区域')+' · '+groups.length;
  }
  function sample(e,c,side){
    const rect=c.getBoundingClientRect(),p=[(e.clientX-rect.left-c.clientLeft)*c.width/c.clientWidth,(e.clientY-rect.top-c.clientTop)*c.height/c.clientHeight];
    let best=null,hits=0;
    for(const r of pick[side](p)){
      const t=bary(p,r[side]);if(!t)continue;
      const depth=dot(t,r.depth);hits++;
      if(!best||depth>best.depth)best={r,t,depth};
    }
    if(best)best.hits=hits;
    return best;
  }
  for(const [c,side] of [[canvas,'board'],[mini,'world']]){
    c.addEventListener('pointermove',e=>{
      if(lock||root.hidden)return;
      cancelAnimationFrame(pending);
      pending=requestAnimationFrame(()=>{if(!lock&&!root.hidden)paint(sample(e,c,side));});
    },{signal});
    c.addEventListener('click',e=>{
      if(root.hidden)return;
      cancelAnimationFrame(pending);lock=lock?null:sample(e,c,side);
      if(lock){choose(lock.r.k);if(focus>=0){refresh();return;}}
      paint(lock);
    },{signal});
    c.addEventListener('pointerleave',()=>{cancelAnimationFrame(pending);if(!lock)paint(null);},{signal});
  }
  signal.addEventListener('abort',clear,{once:true});
  return {root,update,clear,reset(){clear();real=true;options.open=false;opacity.value='36';}};
}

