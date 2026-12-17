// SPDX-License-Identifier: GPL-3.0-only
import {textFonts} from './image-text-style.mjs';
import {themeDialog} from './chromove-theme-ui.mjs';
import {versionDialog} from './chromove-versions.mjs';
import {styleDialog} from './chromove-global-styles.mjs';
import {dialog,element,instances} from './chromove-instances.mjs';
import {defaultLibraryMaterial} from './paint-library.mjs';
import {libraryFill} from './smart-material-placement.mjs';
import {surfacePattern,textPathOperation,finishOps,styleOps} from './chromove-design-ops.mjs';
import {readPath} from './chromove-vector.mjs';
import {tileEditor} from './chromove-tile-editor.mjs';

export function field(parent,text,type,value,attrs={}){
  const label=element('label',text,parent);
  const input=element(Array.isArray(type)?'select':'input',null,label);input.setAttribute('aria-label',text);
  if(Array.isArray(type))for(const [key,name] of type)input.add(new Option(name,key));
  else input.type=type;
  Object.assign(input,attrs);
  if(type==='checkbox')input.checked=value;
  else if(type!=='file')input.value=value;
  return input;
}
const uid=()=>crypto.randomUUID();
export function setupDesign(ctx){
  const {read,run,api,editor,load,lib,artwork,selected,asset,fileBase64}=ctx;
  const byId=id=>document.getElementById(id);
  function trigger(id,fn,empty=false){
    byId(id).onclick=()=>{
      document.querySelectorAll('.paint-menu[open]').forEach(n=>n.open=false);
      if(!empty&&!read()){byId('status').textContent='请先新建或打开工程';return;}
      if(id==='welcome-design')ctx.dismiss();
      if(!ctx.available()){byId('status').textContent='请先结束当前编辑或等待保存';return;}
      try{fn();}catch(e){byId('status').textContent=e.message;}
    };
  }
  function write(d,doc,work,done){
    return async()=>{
      if(read()?.id!==doc.id||read().revision!==doc.revision)throw Error('当前修订已变化，请重新打开');
      if(await run(work,d.status)){d.box.close();await done?.();}
    };
  }
  function apply(d,doc,make){
    return write(d,doc,async()=>api('/api/projects/'+doc.id+'/paint/commands',{revision:doc.revision,operations:make()}));
  }
  function create(){
    const d=dialog('新建贴图'),{body,footer,button,box}=d;
    const mode=field(body,'起稿方式',[['blank','空白图像'],['file','打开图片'],['material','新建材质']],'blank');
    const name=field(body,'工程名称','text','未命名贴图',{maxLength:90});
    const side=field(body,'画布尺寸',[[512,'512 px'],[1024,'1K'],[2048,'2K'],[4096,'4K']],2048);
    const file=field(body,'图片','file',null,{accept:'.png,.jpg,.jpeg,.webp'});
    mode.onchange=()=>{file.parentNode.hidden=mode.value!=='file';side.parentNode.hidden=mode.value!=='blank';};
    mode.onchange();
    element('p','无需导入模型。起稿时使用内置平面预览，随后可在文件菜单中添加 GLB 模型。',body);
    button(footer,'创建',async()=>{
      const title=name.value.trim(),kind=mode.value,source=file.files[0],size=+side.value;
      if(!title)throw Error('请填写工程名称');
      if(kind==='file'&&(!source||!/[.](png|jpe?g|webp)$/i.test(source.name)))throw Error('请选择 PNG、JPEG 或 WebP 图片');
      let id=uid(),layerId=uid();
      const ok=await run(async()=>{
        const project=await api('/api/projects',{name:title,workflowType:'pbr_paint',workingColorSpace:'srgb',modelTemplate:'plane'});
        const path='/api/projects/'+project.id+'/paint/',revision=project.revision;
        if(kind==='file'){
          const result=await api(path+'assets',{revision,name:source.name,inputFormat:source.name.split('.').at(-1).toLowerCase().replace(/^jpg$/,'jpeg'),
            openWorkingSpace:'auto',data:await fileBase64(source)});
          id=result.documentId;layerId=result.layerId;
        }else{
          const operations=kind==='blank'?[{op:'image',action:'create',documentId:id,patch:{width:size,height:size,name:title}},
            {op:'image',action:'addLayer',kind:'pixel',documentId:id,layerId}]:
            [{op:'library',library:'materials',action:'create',id,patch:{name:title,graph:defaultLibraryMaterial()}},
             libraryFill({materials:{[id]:{name:title}}},id)];
          await api(path+'commands',{revision,operations});
        }
        await load(project.id);
      },d.status);
      if(!ok)return;
      box.close();if(byId('welcome-dialog').open)byId('welcome-dialog').close();
      if(kind==='material'){
        editor().areas.switchWorkspace('material');editor().areas.openEditor('library');lib().select('materials',id);
      }else{
        editor().openImage(id);
        editor().project.selectImage({documentId:id,layerId,target:'pixels'},undefined,{force:true,reveal:true});
      }
    },true);
    box.showModal();
  }
  function attach(){
    const doc=read(),d=dialog('添加首个模型');
    const file=field(d.body,'模型文件','file',null,{accept:'.glb'});
    element('p','保留工程、图像与平面贴图，使用新模型的 UV。请在添加后核对贴图位置。已有模型绑定的工程请使用更新工程模型。',d.body);
    d.button(d.footer,'添加模型',write(d,doc,async()=>{
      const model=file.files[0];if(!model)throw Error('请选择 GLB 文件');
      const response=await fetch('/api/projects/'+doc.id+'/paint/canvas-model?revision='+doc.revision,{
        method:'POST',headers:{'Content-Type':'model/gltf-binary'},body:model});
      const saved=await response.json();if(!response.ok)throw Error(saved.error);
      await load(doc.id);
    },()=>editor().areas.switchWorkspace('material')),true);d.box.showModal();
  }
  function components(){
    const doc=read(),p=doc.paint,d=dialog('组件与实例');
    const groups=p.designSystem?.groups??[],current=selected()?.id;
    const title=id=>p.layers.find(l=>l.id===id)?.name||id;
    const occupied=new Set();
    const action=(parent,label,id,action)=>d.button(parent,label,apply(d,doc,()=>[{op:'component',id,action}]));
    for(const group of groups){
      group.members.forEach(id=>occupied.add(id));
      const row=element('div',null,d.body);row.className='instance-row';
      element('strong','母版 · '+title(group.id),row);
      action(row,'关联复制',group.id,'copy');
      action(row,'解除全部关联',group.id,'detach');
      for(const links of group.instances){
        const root=links.find(l=>l.source===group.id).target;
        links.forEach(l=>occupied.add(l.target));
        const entry=element('div',null,d.body);entry.className='instance-row';
        const count=links.reduce((n,l)=>n+l.overrides.length,0);
        element('span',(links.some(l=>l.target===current)?'当前 · ':'')+title(root)+' · '+count+' 项覆盖',entry);
        action(entry,'重置覆盖',root,'reset').disabled=!count;
        action(entry,'解除关联',root,'detach');
      }
    }
    const choices=p.layers.filter(l=>l.kind==='group'&&!occupied.has(l.id)).map(l=>[l.id,l.name]);
    if(choices.length){
      const group=field(d.body,'主贴图组中的文件夹',choices,choices.find(([id])=>id===current)?.[0]??choices[0][0]);
      d.button(d.footer,'创建组件',apply(d,doc,()=>[{op:'component',action:'create',id:group.value}]),true);
    }else if(!groups.length)element('p','在主贴图组中将所选图层编组后，在这里创建母版。',d.body);
    element('p','母版同步颜色、不透明度与贴花位置等属性。直接编辑实例即可局部覆盖。笔触和蒙版图案独立，调整组结构前请解除关联。',d.body);
    d.box.showModal();
  }
  trigger('design-components',components);
  trigger('design-theme',()=>themeDialog({doc:read(),field,element,dialog,write,api,fonts:textFonts,slot:ctx.slot()}));
  trigger('design-versions',()=>versionDialog({doc:read(),field,element,dialog,apply}));
  trigger('design-styles',()=>styleDialog({doc:read(),field,element,dialog,apply,fonts:textFonts}));
  function catalog(){
    const doc=read(),d=dialog('素材索引'),p=doc.paint;
    const categories=[['images','图像'],['decal','贴花'],['materials','材质'],['pattern','图案'],['brushes','笔刷'],['components','组件'],['templates','图层模板'],['model','模型']];
    const filter=field(d.body,'类型',categories,'images'),search=field(d.body,'搜索','search','',{placeholder:'名称或贴图组'});
    const list=element('div',null,d.body);
    const jump=fn=>()=>{
      if(read()?.id!==doc.id||read().revision!==doc.revision)throw Error('工程已变化，请重新打开');
      d.box.close();fn();
    };
    const openLibrary=()=>editor().areas.openEditor('library',{reuse:'shader'});
    const rows=Object.entries(p.assets).filter(([,a])=>a.purpose!=='selection').map(([id,a])=>({id,a,refs:instances(doc,id)}));
    function refresh(){
      list.replaceChildren();
      const type=filter.value;
      function add(name,fn,image,action='打开'){
        if(!name.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase()))return;
        const row=element('div',null,list);row.className='instance-row';
        if(image){const img=element('img',null,row);img.width=40;img.height=40;img.loading='lazy';img.alt='';img.src='/api/projects/'+doc.id+'/paint/assets/'+image+'/preview';}
        element('span',name,row).style.flex='1';
        d.button(row,action,jump(fn));
      }
      if(type==='images'||type==='decal'||type==='pattern'){
        const patterns=new Set([p,...Object.values(p.textureSets??{})].flatMap(s=>s.layers.flatMap(l=>Object.values(l.maps??{}))));
        for(const {id,a,refs} of rows){
          if(type==='decal'&&!refs.length||type==='pattern'&&!patterns.has(id)&&!/图案|纹理|tile|pattern/i.test(a.name))continue;
          const name=a.name+' · '+a.width+' × '+a.height+(refs.length?' · '+refs.length+' 处 · '+[...new Set(refs.flatMap(r=>r.names))].join(' / '):'');
          add(name,()=>type==='decal'?artwork.manage(id):ctx.reveal(id),id,type==='decal'?'关联源稿':'定位');
        }
      }else if(type==='components'){
        for(const g of p.designSystem?.groups??[])add(p.layers.find(l=>l.id===g.id)?.name+' · '+g.instances.length+' 个实例',components,null,'管理');
        add('从图层组创建组件',components);
      }else if(type==='templates'){
        for(const l of p.layers)if(l.kind==='group')add(l.name,()=>{openLibrary();lib().saveSmart(l.id);},null,'保存为预设');
        add('个人库 · 图层组预设',()=>{openLibrary();lib().showTemplates();});
      }else if(type==='model'){
        for(const key of [doc.source.material,...Object.keys(p.textureSets??{})])add(doc.name+' · '+key,()=>{
          editor().areas.switchWorkspace('material');editor().project.selectTextureSet(key);
          editor().areas.openEditor('textureSets');
        });
      }else for(const [id,item] of Object.entries(p[type]??{}))add(item.name,()=>{openLibrary();lib().select(type,id);});
      if(!list.children.length)element('p','当前工程中没有匹配项',list);
    }
    filter.onchange=search.oninput=refresh;refresh();d.box.showModal();
  }
  const tile=()=>tileEditor({...ctx,field,write});
  trigger('design-new',create,true);trigger('welcome-design',create,true);
  trigger('design-attach',attach);trigger('design-catalog',catalog);trigger('shelf-catalog',catalog);
  trigger('design-tile',tile);
  function finish(){
    const doc=read(),item=selected(),slot=ctx.slot();
    if(!item||item.kind==='group')throw Error('请先选中贴花或填充图层');
    const d=dialog('图层效果与材质'),{body,button,footer,box}=d;
    element('h3',item.name,body);
    const effect=field(body,'效果',[['gold','烫金'],['gloss','局部亮膜'],['relief','凸印'],['roughness','仅粗糙度'],['height','仅高度'],['style','仅编辑外观']],'gold');
    const amount=field(body,'通道值','number',.35,{min:0,max:1,step:.01});
    const editable=item.kind==='decal'&&!item.text;
    const details=element('details',null,body);
    element('summary','在独立源稿中编辑外观',details);details.hidden=!editable;
    const outline=field(details,'描边','checkbox',false),width=field(details,'宽度','number',2,{min:1,max:32});
    const overlay=field(details,'颜色叠加','checkbox',false),color=field(details,'颜色','color','#dea245');
    const gradient=field(details,'渐变叠加','checkbox',true),end=field(details,'终色','color','#ffebac');
    const angle=field(details,'角度','number',80,{min:-180,max:180});
    const pattern=field(details,'图案叠加',[['','无'],...Object.entries(doc.paint.assets).filter(([,a])=>a.purpose!=='selection').map(([k,a])=>[k,a.name])],'');
    const opacity=field(details,'图案不透明度','range',.45,{min:0,max:1,step:.01});
    const note=element('p',null,body);
    effect.onchange=()=>{
      const scalar=['roughness','height'].includes(effect.value),foil=effect.value==='gold';
      amount.parentNode.hidden=!scalar;
      details.hidden=scalar||!editable;details.open=editable&&(foil||effect.value==='style');
      gradient.checked=foil;
      note.textContent=scalar?'只修改此通道，保留其余数值和图像。':
        '展开外观设置可同时创建分层副本。材质参数应用后，确认外观时点原位回贴。收起外观只改材质。';
    };
    effect.onchange();
    const documentId=uid();
    let styled=false;
    button(footer,'应用',write(d,doc,async()=>{
      styled=!details.hidden&&details.open;
      const ops=effect.value==='style'?[]:finishOps(item,effect.value,+amount.value,slot);
      if(styled)ops.push(...styleOps(item,doc.paint.assets[item.image],documentId,{
        outline:outline.checked,width:+width.value,overlay:overlay.checked,color:color.value,gradient:gradient.checked,
        end:end.value,angle:+angle.value,pattern:pattern.value,opacity:+opacity.value}));
      if(!ops.length)throw Error('请展开外观并选择一张图片贴花');
      return api('/api/projects/'+doc.id+'/paint/commands',{revision:doc.revision,operations:ops});
    },async()=>{
      const p=read().paint,layer=(slot?p.textureSets[slot]:p).layers.find(l=>l.id===item.id);
      if(styled)await artwork.revealDesign(documentId,item.image,layer);
    }),true);box.showModal();
  }
  function repeat(){
    const doc=read(),d=dialog('沿路径排列'),paths=[];
    for(const [documentId,image] of Object.entries(doc.paint.imageDocuments??{})){
      if(image.width!==4096||image.height!==4096)continue;
      for(const l of image.layers)if(l.shape?.kind==='path'&&!l.warp)paths.push([image.name+' · '+l.name,l,documentId]);
    }
    if(!paths.length){d.box.remove();throw Error('请先用 UV 钢笔生成一条 4K 平面路径');}
    const path=field(d.body,'路径',paths.map(([name],i)=>[i,name]),0);
    const letters=element('details',null,d.body);
    element('summary','路径文字 · 排版或重排',letters);
    const text=field(letters,'文字层',[],null);
    const start=field(letters,'起点 %','number',0,{min:0,max:98,step:1});
    const end=field(letters,'终点 %','number',100,{min:2,max:100,step:1});
    const offset=field(letters,'法向偏移 px','number',0,{min:-2048,max:2048,step:1});
    const mirror=field(letters,'水平镜像路径并保持文字正读','checkbox',false);
    const help=element('p',null,letters);
    function texts(){
      const [,guide,documentId]=paths[+path.value];
      const image=doc.paint.imageDocuments[documentId];
      text.replaceChildren();
      for(const l of image.layers)if(l.text&&!l.locked)text.add(new Option(l.name,l.id));
      end.value=guide.shape.geometry.closed?50:100;
      help.textContent=text.options.length?
        '按所选区段拉伸文字并替换当前变形网格。修改路径、字体或字距后可再次排版。闭合路径请选择一段。':
        '请先在同一素材画布创建可编辑的文字层。';
    }
    path.onchange=texts;texts();
    d.button(letters,'排版文字',apply(d,doc,()=>{
      const [,guide,documentId]=paths[+path.value];
      const item=doc.paint.imageDocuments[documentId].layers.find(l=>l.id===text.value);
      if(!item)throw Error('请选择同一画布上的文字');
      return [textPathOperation(documentId,item,doc.paint.assets[item.asset],readPath(guide),{
        start:start.valueAsNumber,end:end.valueAsNumber,offset:offset.valueAsNumber,mirror:mirror.checked})];
    }));
    const choices=Object.entries(doc.paint.assets).filter(([,a])=>a.purpose!=='selection').map(([id,a])=>[id,a.name]);
    const id=field(d.body,'图案',choices,asset()||choices[0]?.[0]);
    const count=field(d.body,'数量','number',8,{min:2,max:48,step:1});
    const scale=field(d.body,'宽度 %','number',5,{min:1,max:100});
    const tangent=field(d.body,'跟随切线','checkbox',true);
    element('p','在当前贴图组沿 UV 路径等距生成独立贴花。可逐一调整、隐藏和排序，整排可一次撤销。',d.body);
    d.button(d.footer,'生成贴花',apply(d,doc,()=>{
      if(!id.value)throw Error('请先导入图片');
      const ops=surfacePattern(readPath(paths[+path.value][1]),id.value,+count.value,+scale.value/100,tangent.checked);
      if(ops.length+doc.paint.layers.length>64)throw Error('当前组空间不足，请减少数量');
      return ops;
    }),true);d.box.showModal();
  }
  trigger('design-repeat',repeat);trigger('design-finish',finish);
}
