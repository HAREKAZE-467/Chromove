// SPDX-License-Identifier: GPL-3.0-only
import {layoutItems} from './chromove-theme-layout.mjs';

export function themeDialog({doc,field,element,dialog,write,api,fonts,slot}){
  const d=dialog('主题与跨模型布局'),p=doc.paint,url='/api/projects/'+doc.id+'/paint/theme';
  const options=element('details',null,d.body);element('summary','从当前工程提取主题',options);
  const include=field(options,'全局配色','checkbox',true);
  const refs=field(options,'字体引用清单','checkbox',true);
  const origin=field(options,'以贴花中心为布局锚点','checkbox',true);
  const choices=p.layers.filter(l=>l.kind==='group').map(l=>[l.id,field(options,l.name,'checkbox',false)]);
  element('p','勾选主贴图组中的组件或文件夹。主题只携带 UV 图层与所需素材，不包含字体文件。',options);
  d.button(options,'导出主题',async()=>{
    const ids=choices.filter(([,c])=>c.checked).map(([id])=>id);
    const data=await api(url,{action:'export',revision:doc.revision,ids,palette:include.checked,fonts:refs.checked,layout:origin.checked});
    const link=element('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
    link.download='Chromove.theme.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    d.status.textContent=data.components.length+' 个组 · '+data.dependencies.images.length+' 张图片';
  });
  const file=field(d.body,'选择主题','file',null,{accept:'.json'});
  const target=field(d.body,'目标贴图组',[doc.source.material,...Object.keys(p.textureSets??{})].map(id=>[id,id]),slot||doc.source.material);
  const font=field(d.body,'缺失字体替换',Object.entries({...fonts,...p.textFonts}).map(([k,v])=>[k,v.label||v.name||k]),'sourceHan');
  const controls=element('section',null,d.body);controls.hidden=true;
  const info=element('p',null,controls);
  const number=(name,v,min,max)=>field(controls,name,'number',v,{step:.01,min,max});
  const x=number('锚点 X',.5,0,1),y=number('锚点 Y',.5,0,1),scale=number('整体比例',1,.01,10),rotation=number('旋转度数',0,-360,360);
  const canvas=element('canvas',null,controls);canvas.width=canvas.height=420;
  Object.assign(canvas.style,{display:'block',width:'min(100%, 380px)',cursor:'crosshair',margin:'auto'});
  const note=element('p',null,controls),adjust=element('details',null,controls);
  element('summary','单独微调贴花的 UV 偏移',adjust);
  const entries=element('div',null,adjust);
  const guide=new Image(),images=new Map();
  let theme,shifts=[],serial=0,frame=null,loading=false,probe;
  async function measure(){
    probe?.abort();
    const request=probe=new AbortController();
    frame=null;loading=true;draw();
    try{
      const res=await fetch('/api/projects/'+doc.id+'/paint/live',{method:'POST',signal:request.signal,
        headers:{'Content-Type':'application/json'},body:JSON.stringify({textureSet:target.value,
          revision:doc.revision,resolution:256,format:'pbr8',uvGuide:true})});
      if(!res.ok)return;
      const bytes=new Uint8Array(await res.arrayBuffer());
      if(request===probe&&bytes.length===256*256*15)frame=bytes;
    }catch{}finally{
      if(request===probe){loading=false;draw();}
    }
  }
  d.box.addEventListener('close',()=>{probe?.abort();theme=null;});
  const layout=()=>({anchor:[+x.value,+y.value],scale:+scale.value,rotation:+rotation.value,shifts:shifts.map(([a,b])=>[+a.value,+b.value])});
  const apply=d.button(d.footer,'应用主题',write(d,doc,()=>api(url,{action:'apply',revision:doc.revision,theme,
    textureSet:target.value,font:font.value,layout:layout()})),true);
  apply.disabled=true;
  function draw(){
    if(!theme)return;
    try{
      const items=layoutItems(theme,layout(),frame),c=canvas.getContext('2d');
      c.setTransform(420,0,0,420,0,0);c.fillStyle='#26272b';c.fillRect(0,0,1,1);
      if(guide.naturalWidth&&target.value===doc.source.material)c.drawImage(guide,0,0,1,1);
      const issues=[];
      items.forEach(({layer,box:b},i)=>{
        c.save();c.translate(b.x,b.y);c.rotate(b.rotation*Math.PI/180);
        const img=images.get(layer.image);
        if(img?.naturalWidth)c.drawImage(img,-b.width/2,-b.height/2,b.width,b.height);
        const blocked=b.coverage&&b.coverage[0]===0;
        c.strokeStyle=b.invalid||blocked?'#ff5168':b.clipped?'#ffad36':'#65e4c9';c.lineWidth=.004;
        c.strokeRect(-b.width/2,-b.height/2,b.width,b.height);c.restore();
        if(b.coverage&&b.coverage[0]<1024){
          const [ok,overlap,locked]=b.coverage;
          issues.push((i+1)+' '+layer.name+' 可绘约 '+Math.round(ok*100/1024)+'%'+
            (overlap?' · UV 重叠':'')+(locked?' · 保护区':'')+(!ok?' · 未命中可绘区':''));
        }
        if(b.invalid||b.clipped)issues.push((i+1)+' '+layer.name+(b.invalid?' 超出范围':' 可能裁切'));
      });
      c.fillStyle='#ee5580';c.fillRect(+x.value-.009,+y.value-.009,.018,.018);
      apply.disabled=loading||items.some(r=>r.box.invalid);
      note.textContent='点击设置锚点。'+(target.value!==doc.source.material||!guide.naturalWidth?'当前仅显示贴花边界。':'底图为主贴图组 UV。')+
        (loading?'正在检测可绘区域…':frame?'已按贴花方框采样，透明区域也计入。':'覆盖检测不可用。')+
        '接缝与遮挡请在模型上复核。'+issues.join(' / ');
    }catch(e){note.textContent=e.message;apply.disabled=true;}
  }
  guide.onload=draw;
  canvas.onclick=e=>{
    const r=canvas.getBoundingClientRect();
    x.value=((e.clientX-r.left)/r.width).toFixed(4);y.value=((e.clientY-r.top)/r.height).toFixed(4);draw();
  };
  controls.oninput=draw;target.onchange=()=>void measure();
  file.onchange=async()=>{
    const token=++serial,input=file.files[0];apply.disabled=true;controls.hidden=true;theme=null;
    if(!input)return;
    try{
      if(input.size>100*1024*1024)throw Error('主题文件过大');
      const data=JSON.parse(await input.text());if(token!==serial)return;
      if(data?.format!=='chromove-theme/1'||!Array.isArray(data.components)||data.components.length>16)throw Error('无法读取主题');
      const rows=layoutItems(data);entries.replaceChildren();images.clear();
      shifts=rows.map(({asset,layer},i)=>{
        if(!images.has(layer.image)){
          const img=new Image();img.onload=draw;img.src='data:image/png;base64,'+asset.data;images.set(layer.image,img);
        }
        const line=element('div',null,entries);line.className='instance-row';
        const offset=k=>field(line,(i+1)+' '+layer.name+' '+k,'number',0,{step:.01,min:-2,max:2});
        return [offset('X'),offset('Y')];
      });
      info.textContent=data.components.length+' 个组 · '+Object.keys(data.assets).length+' 张图片 · 字体 '+data.dependencies.fonts.map(f=>f.name).join('、');
      [x.value,y.value]=data.origin??[.5,.5];scale.value=1;rotation.value=0;
      theme=data;controls.hidden=false;d.status.textContent='';
      guide.src='/api/projects/'+doc.id+'/paint/uv-layout?revision='+doc.revision;void measure();
    }catch(e){if(token===serial)d.status.textContent=e.message;}
  };
  d.box.showModal();
}
