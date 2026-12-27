// SPDX-License-Identifier: GPL-3.0-only
// Opt-in material experiment. Never applies a RGB layer or installs a skin.
import {checkDDS,encodeDDS,referenceDDS} from './chromove-dds.mjs';
import {linkedLayers} from './d5-material-layers.mjs';
import {decodeRows} from './d5-material-rows.mjs';

const element=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const option=(value,text)=>Object.assign(element('option',text),{value});
const select=()=>{const el=element('select');el.setAttribute('data-no-custom-select','');return el;};
const button=(text,action)=>Object.assign(element('button',text),{type:'button',onclick:action});
const input=(type,props={})=>Object.assign(element('input'),{type,...props});
const row=(text,field)=>{
  const name=element('label'),caption=element('span',text),check=field.type==='checkbox';
  Object.assign(name.style,{display:check?'flex':'grid',gridTemplateColumns:'minmax(108px,.8fr) minmax(0,1.2fr)',
    columnGap:'10px',alignItems:'center',margin:'5px 0'});
  field.style.minWidth='0';
  if(check)name.append(field,caption);else name.append(caption,field);
  return name;
};
const identity=({draft,origin})=>({revision:origin.revision,draftVersion:draft.version,designId:draft.id});
const fp=draft=>[draft.id,draft.version,draft.modelSha256,draft.uvSha256,draft.width,draft.height];
const signature=context=>JSON.stringify([...fp(context.draft),context.origin.id,context.origin.revision]);
const jsonEqual=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const asBytes=token=>Uint8Array.from(atob(token.replaceAll('-','+').replaceAll('_','/')),x=>x.charCodeAt(0));
const hash=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');
const finite=(n,min,max)=>{const v=Number(n.value);if(n.value===''||!Number.isFinite(v)||v<min||v>max)throw Error(n.getAttribute('aria-label')+'无效');return v;};
const fileSave=(blob,name)=>{
  const link=element('a'),url=URL.createObjectURL(blob);link.href=url;link.download=name;
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
const endpoint=(ctx,name)=>'/api/projects/'+encodeURIComponent(ctx.origin.id)+'/surface-design/'+name;
const targetLabel=(ctx,target)=>ctx.doc.paint?.wtBinding?.slots?.find(row=>row[0]===target)?.[1]??'';
const sizeFor=(ctx,target)=>ctx.doc.paint?.textureLayout?.[target]?.size??4096;
const clamp=v=>Math.max(0,Math.min(1,v));

export function mountSurfaceDesignMaterial({getContext,report}){
  const panel=element('details'),title=element('summary','材质实验（关闭时仍为颜色模式）');
  panel.className='surface-design-material';
  panel.hidden=true;
  Object.assign(panel.style,{border:'1px solid var(--border,#454545)',borderRadius:'8px',padding:'8px 10px',marginBlock:'8px'});
  const info=element('p','只生成独立材质候选，原件和工程保持不变。法线默认锁定。勾选凹凸后，钢笔路径或关联透明度的边缘将写入 G 和 A。');
  const layout=select(),target=select(),alpha=select();
  alpha.setAttribute('aria-label','关联图层透明度');
  target.setAttribute('aria-label','目标材质贴图组');layout.setAttribute('aria-label','原文件已知通道格式');
  const source=input('file',{accept:'.dds,.DDS'}),confirmed=input('checkbox');
  const roughEnabled=input('checkbox'),metalEnabled=input('checkbox');
  const normal=input('checkbox'),follow=input('checkbox'),profile=element('div');
  const slider=(label,value)=>{const a=input('number',{value,min:'0',max:'1',step:'0.01'});a.setAttribute('aria-label',label);return a;};
  const rough=slider('粗糙度','0.55'),metal=slider('金属度','0.35'),opacity=slider('强度','1');
  const pathOnly=input('checkbox'),space=element('p');
  const usePath=input('checkbox'),canvas=element('canvas'),pathControls=element('div');
  canvas.style.maxWidth='100%';canvas.style.display='block';canvas.style.touchAction='none';
  canvas.setAttribute('aria-label','分割线钢笔画板，点击加点，拖动节点');
  const direction=select();
  direction.append(option('recessed','凹槽'),option('raised','凸起'));
  const number=(name,value,min,max,step)=>{
    const a=input('number',{value,min,max,step});a.setAttribute('aria-label',name);return a;
  };
  const width=number('分割线宽度','32','0.5','512','0.5'),bevel=number('倒角宽度','8','0.25','256','0.25');
  const depth=number('深度','0.004','0','1','0.001'),strength=number('法线边缘强度','1','0','4','0.05');
  const status=element('output'),stats=element('pre'),preview=element('img');
  status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  status.style.display='block';stats.style.whiteSpace='pre-wrap';
  preview.alt='分割线高度预览，浅色凸起，深色下凹';preview.style.maxWidth='100%';
  const sampleControls=element('div'),sampleCanvas=element('canvas'),view=select();
  view.append(option('0','R · 光滑度（反粗糙）'),option('2','B · 金属度'),option('1','G · 法线分量'),option('3','A · 法线分量'));
  sampleCanvas.style.maxWidth='100%';sampleCanvas.setAttribute('aria-label','原图和材质候选通道对照，左原右候选');
  sampleControls.append(row('通道对照 · 左原图／右候选',view),sampleCanvas);
  let context=null,marker=null,active=null,points=[],drag=-1,dragBefore=null,receipt=null;
  const setStatus=msg=>{status.value=msg;};
  // A zone snapshots native scalar settings and (optionally) its design-space path.
  // Identity, target and channel layout are bound once for the entire stack.
  const zonesEnabled=input('checkbox'),zoneBox=element('div'),zoneList=element('div');
  const zoneName=input('text',{placeholder:'自动命名',maxLength:32});
  const maxZones=6,palette=['#a8ceff','#ffc076','#bcf8aa','#f994ae','#caaaff','#75f3ef'];
  let zones=[],editing=-1,scheduled;
  const past=[],future=[];
  function checkpoint(){
    past.push(structuredClone(zones));if(past.length>40)past.shift();future.length=0;
  }
  function travel(from,to){
    if(!from.length)return;
    to.push(zones);zones=from.pop();editing=-1;zoneName.value='';
    zoneChange('已恢复分区列表，单次编辑表单保持不变。');
  }
  const back=button('撤销分区修改',()=>travel(past,future)),forward=button('重做分区修改',()=>travel(future,past));
  function settings(ctx){
    const {revision,draftVersion,designId,target,layout,...values}=payload(ctx);
    return values;
  }
  function restore(row){
    alpha.value=row.alphaKey??'';
    const g=row.groove;
    normal.checked=row.normal===true;
    if(!g&&normal.checked){direction.value=row.normalProfile?.direction??'raised';strength.value=row.normalProfile?.strength??1;}
    roughEnabled.checked=row.roughness!==undefined;rough.value=row.roughness??'.55';
    metalEnabled.checked=row.metalness!==undefined;metal.value=row.metalness??'.35';
    opacity.value=row.opacity;usePath.checked=!!g;pathOnly.checked=row.pathOnly;
    points=g?g.points.map(p=>p.slice()):[];
    if(g){width.value=g.width;bevel.value=g.bevel;depth.value=g.depth;strength.value=g.strength;direction.value=g.direction;}
  }
  function zoneChange(msg){
    invalidate();renderZones();redraw();setStatus(msg);
  }
  function clearZones(){
    past.length=future.length=0;
    zones=[];editing=-1;zoneName.value='';zonesEnabled.checked=false;renderZones();
  }
  function putZone(replace){
    try{
      if(!replace&&zones.length>=maxZones)throw Error('最多添加 '+maxZones+' 个分区');
      const values=settings(context),i=replace?editing:zones.length;
      if(values.roughness===undefined&&values.metalness===undefined&&!values.normal)throw Error('请至少选择一项材质通道');
      if(replace&&!zones[i])throw Error('请先选择要编辑的分区');
      const name=zoneName.value.trim()||(replace?zones[i].name:'分区 '+(i+1));
      checkpoint();zones[i]={name,enabled:replace?zones[i].enabled:true,values};
      editing=i;zoneName.value='';
      zoneChange('已记录「'+name+'」的参数。可更换预设和路径后继续添加。');
    }catch(e){setStatus(e.message);}
  }
  const addZone=button('加入分区',()=>putZone(false)),replaceZone=button('更新分区',()=>putZone(true));
  function renderZones(){
    back.disabled=!past.length;forward.disabled=!future.length;
    zoneBox.hidden=zoneActions.hidden=!zonesEnabled.checked;
    zoneList.replaceChildren();
    addZone.disabled=zones.length>=maxZones;
    replaceZone.disabled=editing<0;
    replaceZone.textContent=editing<0?'更新分区':'更新第 '+(editing+1)+' 区';
    zones.forEach(({name,enabled,values:v},i)=>{
      const line=element('div'),toggle=input('checkbox',{checked:enabled});
      const caption=(i+1)+' · '+name+' · '+(v.pathOnly?'路径':'全选区')+(v.alphaKey?' × '+([...alpha.options].find(o=>o.value===v.alphaKey)?.text??'失效图层'):'')+
        (v.roughness!==undefined?' R '+Math.round((1-v.roughness)*100)+'%':'')+
        (v.metalness!==undefined?' B '+Math.round(v.metalness*100)+'%':'')+(v.normal?' G/A 凹凸':'')+' × '+Math.round(v.opacity*100)+'%';
      toggle.onchange=()=>{checkpoint();zones[i].enabled=toggle.checked;zoneChange('已调整启用范围，请重新生成。');};
      Object.assign(line.style,{borderLeft:'3px solid '+palette[i],paddingLeft:'6px',margin:'8px 0',overflowWrap:'anywhere'});
      const up=button('上移',()=>{
        if(i===0)return;
        checkpoint();[zones[i-1],zones[i]]=[zones[i],zones[i-1]];
        editing=editing===i?i-1:editing===i-1?i:editing;
        zoneChange('已调整叠加顺序。');
      });
      up.disabled=i===0;
      line.append(row(caption,toggle),button('编辑',()=>{
        restore(v);editing=i;zoneName.value=name;
        zoneChange('正在编辑「'+name+'」，修改后请点击更新。');
      }),up,button('移除',()=>{
        checkpoint();zones.splice(i,1);editing=-1;zoneName.value='';zoneChange('已移除「'+name+'」。');
      }));
      zoneList.append(line);
    });
  }
  const presets=element('div');
  for(const [name,r,m] of [['哑光',.82,.02],['亮面',.12,.02],['金属',.26,.93]]){
    presets.append(button(name,()=>{
      roughEnabled.checked=metalEnabled.checked=true;rough.value=r;metal.value=m;
      if(zonesEnabled.checked)zoneName.value=name;
      invalidate();redraw();setStatus('已填入'+name+'的 R、B 参数。'+(zonesEnabled.checked?'请加入或更新分区。':''));
    }));
  }
  const zoneActions=element('div');
  zoneActions.append(row('分区名称',zoneName),addZone,replaceZone);
  zoneBox.append(element('p','最多 6 区，按列表从上到下叠加。仅已加入且勾选的分区参与生成。全选区适合作底层，局部处理请勾选“标量修改仅限路径蒙版”。修改后须更新分区。'),
    back,forward,zoneList);
  zonesEnabled.onchange=()=>zoneChange(zonesEnabled.checked?'已启用分区模式。':'已切回单次编辑，分区列表保留。');
  function drawZones(ctx,w,h,scale){
    if(!zonesEnabled.checked)return;
    ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
    zones.forEach(({enabled,values:v},i)=>{
      if(!enabled||!v.groove||!v.pathOnly&&!v.normal)return;
      ctx.strokeStyle=palette[i];ctx.globalAlpha=.4;ctx.lineWidth=Math.max(1,v.groove.width*scale);
      ctx.beginPath();v.groove.points.forEach(([x,y],j)=>j?ctx.lineTo(x*w,y*h):ctx.moveTo(x*w,y*h));
      ctx.stroke();
    });
    ctx.restore();
  }
  const update=()=>{
    const has=!!context&&panel.open&&!panel.hidden;
    rough.disabled=!roughEnabled.checked;metal.disabled=!metalEnabled.checked;
    pathControls.hidden=!usePath.checked;
    profile.hidden=!normal.checked&&!usePath.checked;
    bakeButton.textContent=(zonesEnabled.checked?zones.some(z=>z.enabled&&z.values.normal):normal.checked)?'生成含凹凸材质候选':'生成标量材质候选';
    pathOnly.disabled=!usePath.checked;
    if(!usePath.checked)pathOnly.checked=false;
    previewButton.disabled=!has||!usePath.checked||points.length<2||!!active;
    bakeButton.disabled=!has||!layout.value||!source.files?.[0]||!confirmed.checked||
      (zonesEnabled.checked?!zones.some(z=>z.enabled):(!roughEnabled.checked&&!metalEnabled.checked&&!normal.checked)||
       normal.checked&&!alpha.value&&!usePath.checked||usePath.checked&&points.length<2)||!!active;
    cancel.disabled=!active;saveDDS.disabled=!receipt||!!active;
    saveRecipe.disabled=!has||!!active||zonesEnabled.checked&&!zones.length;
    stats.hidden=sampleControls.hidden=!receipt;
  };
  function invalidate(){
    clearTimeout(scheduled);
    active?.abort();active=null;receipt=null;preview.removeAttribute('src');preview.hidden=true;
    update();
  }
  function sourceChanged(){confirmed.checked=false;invalidate();redraw();setStatus('');}
  function drawCoverage(ctx,draft){
    ctx.fillStyle='#325866';
    ctx.beginPath();
    const step=Math.max(1,Math.ceil(draft.faces.length/9000));
    for(let k=0;k<draft.faces.length;k+=step){
      const face=draft.faces[k];
      if(face.target!==target.value)continue;
      for(const tri of face.coverage){
        for(const [i,bary] of tri.entries()){
          const [x,y]=[0,1].map(a=>bary.reduce((s,n,j)=>s+n*face.designUv[j][a],0));
          i?ctx.lineTo(x*canvas.width,y*canvas.height):ctx.moveTo(x*canvas.width,y*canvas.height);
        }
        ctx.closePath();
      }
    }
    ctx.fill();
  }
  function redraw(){
    if(!panel.open||!context||!usePath.checked)return;
    const {draft}=context,scale=Math.min(520/draft.width,220/draft.height,1);
    canvas.width=Math.max(12,Math.round(draft.width*scale));canvas.height=Math.max(12,Math.round(draft.height*scale));
    const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
    ctx.fillStyle='#141c20';ctx.fillRect(0,0,w,h);drawCoverage(ctx,draft);drawZones(ctx,w,h,scale);
    ctx.lineWidth=2;ctx.strokeStyle='#efbf76';ctx.fillStyle='#ffe0ad';
    ctx.beginPath();for(const [i,[x,y]] of points.entries())i?ctx.lineTo(x*w,y*h):ctx.moveTo(x*w,y*h);
    ctx.stroke();
    for(const [x,y] of points){ctx.beginPath();ctx.arc(x*w,y*h,3.3,0,2*Math.PI);ctx.fill();}
    space.textContent='点击加点，拖动已有节点。'+points.length+' / 128 个点 · 画面只作编辑参考，正式保护使用全部原面。';
  }
  const coords=e=>{const r=canvas.getBoundingClientRect();return [clamp((e.clientX-r.left)/r.width),clamp((e.clientY-r.top)/r.height)];};
  canvas.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary||active)return;
    const p=coords(e),r=canvas.getBoundingClientRect();
    drag=points.findIndex(a=>Math.hypot((a[0]-p[0])*r.width,(a[1]-p[1])*r.height)<9);
    dragBefore=points.map(a=>[...a]);
    if(drag<0&&points.length<128){drag=points.length;points.push(p);}
    if(drag>=0){
      canvas.setPointerCapture(e.pointerId);invalidate();redraw();
    }
  };
  canvas.onpointermove=e=>{if(drag<0||!canvas.hasPointerCapture(e.pointerId))return;points[drag]=coords(e);redraw();};
  canvas.onpointerup=e=>{if(drag>=0&&canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);drag=-1;dragBefore=null;update();};
  canvas.onpointercancel=()=>{if(dragBefore)points=dragBefore;drag=-1;dragBefore=null;redraw();update();};
  const undo=button('撤去末点',()=>{points.pop();invalidate();redraw();});
  const clear=button('清空路径',()=>{points=[];invalidate();redraw();});
  profile.append(row('凹凸',direction),row('边缘强度',strength));
  pathControls.append(row('宽度（稿面像素）',width),row('倒角（稿面像素）',bevel),
    row('深度（预览用模型单位，写入按比例）',depth),space,canvas,undo,clear);
  function groove(){
    if(!usePath.checked)return undefined;
    if(points.length<2)throw Error('分割线至少需要两个点');
    const w=finite(width,.5,512);
    return {points:points.map(p=>p.map(v=>Math.round(v*1e7)/1e7)),width:w,bevel:finite(bevel,.25,w*.5),
      depth:finite(depth,0,1),strength:finite(strength,0,4),direction:direction.value};
  }
  function payload(ctx){
    if(normal.checked&&!usePath.checked&&!alpha.value)throw Error('请选择关联图层透明度或钢笔路径');
    return {...identity(ctx),target:target.value,layout:layout.value,...(alpha.value?{alphaKey:alpha.value}:{}),opacity:finite(opacity,0,1),pathOnly:pathOnly.checked,groove:groove(),
      ...(normal.checked?{normal:true,...(!usePath.checked?{normalProfile:{direction:direction.value,strength:finite(strength,0,4)}}:{})}:{}),
      ...(roughEnabled.checked?{roughness:finite(rough,0,1)}:{}),...(metalEnabled.checked?{metalness:finite(metal,0,1)}:{})};
  }
  function ensure(ctx){
    const now=getContext();
    if(!now||signature(now)!==signature(ctx))throw Error('工程或设计稿已经改变，候选已丢弃');
  }
  async function run(work){
    if(active)return;
    const ctx=getContext();
    if(!ctx){setStatus('请先保存或重开设计稿');return;}
    const controller=new AbortController();
    active=controller;
    update();
    const check=()=>{controller.signal.throwIfAborted();ensure(ctx);};
    try{await work(ctx,controller.signal,check);}
    catch(e){if(!controller.signal.aborted){setStatus(e.message);report?.(e);}}
    finally{if(active===controller){active=null;update();}}
  }
  const previewButton=button('预览分割线高度',()=>void run(async(ctx,signal,check)=>{
    setStatus('正在计算原生高度预览…');
    const response=await fetch(endpoint(ctx,'material-height'),{method:'POST',signal,headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...identity(ctx),groove:groove()})});
    const result=await response.json();
    check();
    if(!response.ok)throw Error(result.error||'高度预览失败');
    if(typeof result.png!=='string'||result.png.length>2*1024*1024||!/^[\w+/]+={0,2}$/.test(result.png))throw Error('高度预览格式无效');
    preview.src='data:image/png;base64,'+result.png;preview.hidden=false;
    setStatus('仅预览高度，未修改颜色、法线或游戏文件');
  }));
  async function diff(raw,base,check,allowNormal=false){
    if(raw.length!==base.length)throw Error('材质回读尺寸不一致');
    const rgbaChanges=[0,0,0,0];
    let changedPixels=0,stamp=performance.now();
    for(let start=0;start<raw.length;start+=4194304){
      const end=Math.min(raw.length,start+4194304);
      for(let i=start;i<end;i+=4){
        const g=raw[i+1]!==base[i+1],a=raw[i+3]!==base[i+3];
        if(!allowNormal&&(g||a))throw Error('法线通道发生变化，已阻止保存');
        if(g)rgbaChanges[1]++;
        if(a)rgbaChanges[3]++;
        const r=raw[i]!==base[i],b=raw[i+2]!==base[i+2];
        if(r)rgbaChanges[0]++;
        if(b)rgbaChanges[2]++;
        if(r||b||g||a)changedPixels++;
      }
      if(performance.now()-stamp>12){await new Promise(resolve=>setTimeout(resolve,0));check();stamp=performance.now();}
    }
    return {rgbaChanges,changedPixels};
  }
  let cacheToken=null;
  async function nativePass(ctx,body,previous,sourceHash,signal,check){
    const query=new URLSearchParams({options:JSON.stringify({...body,sourceHash,sourceConfirmed:true,transport:'rows-v1'})});
    const post=token=>fetch(endpoint(ctx,'material-candidate')+'?'+query,{method:'POST',signal,
      headers:{'Content-Type':'application/octet-stream','X-Chromove-Source-Cache':'1',
        ...(token?{'X-Chromove-Source-Token':token}:{})},body:token?null:previous});
    const likely=cacheToken?.hash===sourceHash&&cacheToken.target===body.target?cacheToken.token:null;
    let response=await post(likely);
    if(likely&&response.status===412){
      await response.body?.cancel();check();cacheToken=null;
      response=await post(null);
    }
    if(!response.ok)throw Error((await response.json()).error||'材质候选被拦截');
    const data=new Uint8Array(await response.arrayBuffer()),token=response.headers.get('X-Chromove-Material-Report')??'';
    check();
    const meta=JSON.parse(new TextDecoder().decode(asBytes(token)));
    const raw=meta.transport==='rows-v1'?decodeRows(previous,data,sizeFor(ctx,body.target)):data;
    if(!!meta.normal!==!!body.normal)throw Error('法线通道权限与回执不一致');
    if(meta.revision!==ctx.origin.revision||meta.draftVersion!==ctx.draft.version||meta.target!==body.target||
       meta.alphaKey!==body.alphaKey||meta.layout!==body.layout||meta.sourceHash!==sourceHash||meta.resultHash!==await hash(raw))
      throw Error('材质回执与当前原文件或稿件不一致');
    check();
    const delta=await diff(raw,previous,check,!!body.normal),changes=delta.rgbaChanges;
    if(!jsonEqual(meta.rgbaChanges,changes)||body.roughness===undefined&&changes[0]||body.metalness===undefined&&changes[2])
      throw Error('回读发现受锁定通道变化，已阻止保存');
    if(meta.sourceToken)cacheToken={target:body.target,hash:sourceHash,token:meta.sourceToken};
    return {raw,meta,delta};
  }
  const bakeButton=button('生成标量材质候选',()=>void run(async(ctx,signal,check)=>{
    const shared={...identity(ctx),target:target.value,layout:layout.value};
    const passes=zonesEnabled.checked?zones.filter(z=>z.enabled).map(z=>({...shared,...z.values})):[payload(ctx)];
    if(!passes.length)throw Error('至少启用一个分区');
    const file=source.files[0],side=sizeFor(ctx,shared.target);
    if(file.size>128*1024*1024)throw Error('原 DDS 超出 128 MiB');
    receipt=null;sampleControls.hidden=true;stats.hidden=true;
    setStatus('正在读取同尺寸原材质并检查接收范围…');
    const base=referenceDDS(new Uint8Array(await file.arrayBuffer()),side,side);
    check();
    const sourceHash=await hash(base);
    check();
    // Only the verified output of the previous pass is eligible for the next.
    // Each pass still runs the complete native ownership/protection checks.
    let raw=base,meta,delta;
    const counts=[];
    for(const [index,body] of passes.entries()){
      setStatus('正在计算材质 '+(index+1)+' / '+passes.length+'…');
      ({raw,meta,delta}=await nativePass(ctx,body,raw,meta?.resultHash??sourceHash,signal,check));
      check();counts.push(delta.changedPixels);
    }
    const relief=passes.some(p=>p.normal);
    if(passes.length>1)delta=await diff(raw,base,check,relief);
    check();
    receipt={raw,base,side,meta:{...meta,sourceHash,...delta},ctx};
    stats.textContent=(zonesEnabled.checked?'各启用分区逐步改动 '+counts.join(' / ')+' 像素。\n':'')+
      '净改动 '+delta.changedPixels+' 像素，R / G / B / A 各变更 '+delta.rgbaChanges.join(' / ')+' 字节。原文件和工程未改。';
    drawComparison();
    setStatus('候选已生成。可保存 DDS。'+(relief?'已启用 G/A 凹凸，请对照通道。':'颜色与法线保持原状。'));
  }));
  const cancel=button('取消计算',()=>{invalidate();setStatus('已取消，不改原图或项目');});
  const reset=button('复位材料设置',()=>{
    follow.checked=normal.checked=usePath.checked=pathOnly.checked=roughEnabled.checked=metalEnabled.checked=confirmed.checked=false;
    alpha.value='';rough.value='0.55';metal.value='0.35';opacity.value='1';source.value='';
    points=[];clearZones();sourceChanged();
  });
  function drawComparison(){
    if(!receipt)return;
    const {base,raw,side}=receipt,w=Math.min(192,side);
    const c=Number(view.value);
    sampleCanvas.width=w*2+4;sampleCanvas.height=w;
    const ctx=sampleCanvas.getContext('2d'),image=ctx.createImageData(sampleCanvas.width,w);
    for(let y=0;y<w;y++)for(let x=0;x<w;x++){
      const p=(Math.floor(y*side/w)*side+Math.floor(x*side/w))*4+c;
      for(const [offset,value] of [[0,base[p]],[w+4,raw[p]]]){
        const d=(y*sampleCanvas.width+x+offset)*4;
        image.data.set([value,value,value,255],d);
      }
    }
    ctx.putImageData(image,0,0);
  }
  view.onchange=drawComparison;
  const saveDDS=button('保存候选 _n DDS',()=>{
    if(!receipt||active)return;
    try{
      ensure(receipt.ctx);
      const {raw,side,meta}=receipt,bytes=encodeDDS(raw,side,side);
      checkDDS(bytes,raw,side,side,'_n');
      const stem=(targetLabel(context,meta.target)||meta.target).replace(/[^A-Za-z0-9_-]/g,'-').replace(/(?:_n)?$/i,'_n');
      fileSave(new Blob([bytes],{type:'application/octet-stream'}),stem+'-D5.dds');
      setStatus('DDS 已通过逐级回读。正式模板可将此文件作为原 _n，并取消勾选原导出器三项重写开关。');
    }catch(e){setStatus(e.message);report?.(e);}
  });
  const saveRecipe=button('保存可编辑参数',()=>{
    try{
      const ctx=getContext();if(!ctx)return;
      const editable={target:target.value,layout:layout.value,...(zonesEnabled.checked?zones[0].values:settings(ctx))};
      const value={format:'chromove.surface-material.v1',binding:fp(ctx.draft),editable};
      if(zonesEnabled.checked){value.format='chromove.surface-material.v2';value.zones=zones;}
      fileSave(new Blob([JSON.stringify(value)],{type:'application/json'}),'Chromove-D5-材质参数.json');
      setStatus('已保存参数；不包含 DDS 或私有位置。');
    }catch(e){setStatus(e.message);}
  });
  const recipes=input('file',{accept:'.json'});
  recipes.onchange=async()=>{
    try{
      const ctx=getContext(),file=recipes.files?.[0];
      if(!ctx||!file)return;
      if(file.size>64*1024)throw Error('材质参数文件过大');
      const parsed=JSON.parse(await file.text());ensure(ctx);
      const row=parsed.editable;
      const stacked=parsed.format==='chromove.surface-material.v2';
      if(!stacked&&parsed.format!=='chromove.surface-material.v1'||!jsonEqual(parsed.binding,fp(ctx.draft))||
         !row||![...target.options].some(o=>o.value===row.target))throw Error('参数不属于当前保存的设计稿版本');
      const validate=(row)=>{
        const allowed=['target','layout','roughness','metalness','opacity','pathOnly','groove','alphaKey','normal','normalProfile'];
        if(row.alphaKey!==undefined&&!Array.from(alpha.options).some(o=>o.value&&o.value===row.alphaKey))throw Error('参数所关联的图层已不可用');
        const g=row.groove,inRange=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
        const p=row.normalProfile;
        if(row.normal!==undefined&&typeof row.normal!=='boolean'||row.normal&&!g&&!row.alphaKey||
           p!==undefined&&(!row.normal||g||!p||Object.keys(p).some(k=>!['direction','strength'].includes(k))||
             !['raised','recessed'].includes(p.direction)||!inRange(p.strength,0,4)))throw Error('参数文件的凹凸通道无效');
        if(Object.keys(row).some(k=>!allowed.includes(k))||!['','wtImported','chromoveLegacy'].includes(row.layout)||
           !inRange(row.opacity,0,1)||typeof row.pathOnly!=='boolean'||
           [row.roughness,row.metalness].some(n=>n!==undefined&&!inRange(n,0,1))||row.pathOnly&&!g)
          throw Error('参数文件的材质通道或蒙版无效，现有设置保留');
        if(g!==undefined&&(!g||Object.keys(g).some(k=>!['points','width','bevel','depth','strength','direction'].includes(k))||!Array.isArray(g.points)||g.points.length<2||g.points.length>128||
           g.points.some(p=>!Array.isArray(p)||p.length!==2||p.some(x=>!inRange(x,0,1)))||
           !inRange(g.width,.5,512)||!inRange(g.bevel,.25,g.width*.5)||!inRange(g.depth,0,1)||!inRange(g.strength,0,4)||
           !['raised','recessed'].includes(g.direction)))
          throw Error('参数文件的分割线无效，现有设置保留');
      };
      validate(row);
      if(stacked){
        if(!Array.isArray(parsed.zones)||!parsed.zones.length||parsed.zones.length>maxZones)throw Error('分区数量无效');
        for(const entry of parsed.zones){
          if(!entry||typeof entry.enabled!=='boolean'||typeof entry.name!=='string'||entry.name.length>32||
             Object.keys(entry).some(k=>!['name','enabled','values'].includes(k))||!entry.values||typeof entry.values!=='object'||
             'target' in entry.values||'layout' in entry.values||
             entry.values.roughness===undefined&&entry.values.metalness===undefined&&!entry.values.normal)throw Error('分区数据无效，已保留原设置');
          validate({...entry.values,layout:row.layout});
        }
      }
      source.value='';target.value=row.target;
      layout.value=[...layout.options].some(o=>o.value===row.layout)?row.layout:'';
      clearZones();
      if(stacked){
        zones=parsed.zones;zonesEnabled.checked=true;editing=0;zoneName.value=zones[0].name;renderZones();
      }
      restore(stacked?zones[0].values:row);
      sourceChanged();setStatus('已重开可编辑参数。请重新选取并确认同一原材质。');
    }catch(e){setStatus(e.message);}
    finally{recipes.value='';}
  };
  for(const control of [layout,source])control.onchange=sourceChanged;
  target.onchange=()=>{follow.checked=normal.checked=usePath.checked=pathOnly.checked=false;points=[];clearZones();source.value='';sourceChanged();setStatus('已切换贴图组，分区和原材质已清空。');};
  confirmed.onchange=()=>{invalidate();setStatus(confirmed.checked?'已确认原文件。':'请确认原材质文件。');};
  follow.onchange=()=>{if(!follow.checked)clearTimeout(scheduled);};
  for(const control of [alpha,normal,roughEnabled,rough,metalEnabled,metal,opacity,pathOnly,usePath,direction,width,bevel,depth,strength]){
    control.onchange=()=>{if(control===usePath&&usePath.checked&&zonesEnabled.checked)pathOnly.checked=true;invalidate();redraw();setStatus(zonesEnabled.checked?'仅编辑表单发生变化，请加入或更新分区。':'参数已变化，请重新预览或计算。');};
  }
  panel.ontoggle=()=>{if(!panel.open)invalidate();else{update();redraw();}};
  const commands=element('div');
  Object.assign(commands.style,{display:'flex',flexWrap:'wrap',gap:'6px',marginBlock:'8px'});
  commands.append(previewButton,bakeButton,cancel,reset,saveDDS,saveRecipe);
  panel.append(title,info,row('贴图组',target),row('已知原材质布局',layout),row('同尺寸原 _n DDS',source),
    row('已核对所选文件确为此贴图组的原材质',confirmed),
    row('启用分区材质',zonesEnabled),zoneBox,presets,row('关联图层透明度',alpha),
    row('编辑粗糙度 R（反向写光滑度）',roughEnabled),row('粗糙度',rough),row('编辑金属度 B',metalEnabled),row('金属度',metal),row('强度',opacity),
    row('写入凹凸 G/A（路径或图层边缘）',normal),profile,
    row('分割线钢笔路径',usePath),row('标量修改仅限路径蒙版',pathOnly),pathControls,zoneActions,
    row('工程修订后自动重算关联材质候选',follow),commands,preview,
    row('重开可编辑参数',recipes),status,stats,sampleControls);
  clearZones();preview.hidden=true;
  function show(next,visible=true){
    panel.hidden=!next||!visible;
    if(panel.hidden&&active)invalidate();
    const key=next?signature(next):null;
    if(key!==marker){
      const sameDraft=context&&next&&context.origin.id===next.origin.id&&jsonEqual(fp(context.draft),fp(next.draft));
      if(!sameDraft){clearZones();follow.checked=normal.checked=usePath.checked=pathOnly.checked=false;points=[];panel.open=false;source.value='';confirmed.checked=false;}
      marker=key;context=next;invalidate();
      if(next){
        const lastKey=alpha.value,image=next.doc.paint.imageDocuments?.[next.draft.imageDocumentId];
        alpha.replaceChildren(option('','不关联'));
        if(image){
          alpha.append(option('composite','画布合成透明度'));
          for(const layer of image.layers.slice().reverse()){
            if(linkedLayers(image.layers,'layer/'+layer.id))
              alpha.append(option('layer/'+layer.id,(layer.kind==='group'?'组 · ':layer.clipped?'剪贴 · ':'')+layer.name));
          }
        }
        if(sameDraft&&lastKey){
          if(!Array.from(alpha.options).some(o=>o.value===lastKey))alpha.append(option(lastKey,'关联图层不可用，请重选'));
          alpha.value=lastKey;
        }
        const old=target.value,names=[...new Set(next.draft.faces.map(f=>f.target))];
        target.replaceChildren(...names.map(n=>option(n,n+(targetLabel(next,n)?' · '+targetLabel(next,n):''))));
        if(names.includes(old))target.value=old;
        const knownWt=!!next.doc.paint.wtBinding;
        const last=layout.value;
        layout.replaceChildren(option('','未知格式（只读）'),knownWt?option('wtImported','已登记战雷导入（R 光滑 / G 法线 Y / B 金属 / A 法线 X）'):
          option('chromoveLegacy','明确是 Chromove 旧式手工布局（R 光滑 / G 法线 X / B 金属 / A 法线 Y）'));
        if(sameDraft&&[...layout.options].some(o=>o.value===last))layout.value=last;
        renderZones();
        if(sameDraft&&follow.checked&&panel.open&&!panel.hidden&&
           (zonesEnabled.checked?zones.some(z=>z.enabled&&z.values.alphaKey):alpha.value)){
          scheduled=setTimeout(()=>{if(follow.checked&&marker===key&&!bakeButton.disabled)bakeButton.click();},550);
        }
      }
    }
    update();redraw();
  }
  return {panel,show,close:()=>{panel.open=false;invalidate();}};
}
