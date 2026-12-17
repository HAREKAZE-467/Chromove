// SPDX-License-Identifier: GPL-3.0-only
import {sourceMessage} from './chromove-wt-status.mjs';
export {sourceMessage};
export function installWtSource(root,importModel){
  const local=window.arachneDesktop?.wtLocal;
  if(!local||!root)return;
  root.hidden=false;
  void import('./chromove-wt-extensions.mjs').then(m=>m.installExtensionControls(window.arachneDesktop)).catch(()=>{});
  if(window.arachneDesktop.wtPlugin)void import('./chromove-wt-skin.mjs')
    .then(({installSkin})=>installSkin(root,window.arachneDesktop,importModel)).catch(()=>{});
  const view=root.querySelector('[role=status]'),buttons=[...root.querySelectorAll('button[data-action]')];
  const setSource=installSearch(root,window.arachneDesktop,importModel);
  let loaded=false;
  async function inspect(action){
    const last=view.textContent;
    buttons.forEach(b=>b.disabled=true);
    view.textContent='正在检查本机安装及资源目录…';
    try{
      const hit=await local(action);
      if(!hit){view.textContent=last;return;}
      if(hit.status!=='installed'){setSource(null);view.textContent=sourceMessage(hit.status);return;}
      setSource(hit.searchId);
      const {base,hq}=hit.packages;
      const counts=(label,data)=>!data?label+'目录未找到':
        label+' · '+data.grp+' 个 GRP，'+data.dxp+' 个 DXP'+
        (data.truncated?'（未扫完）':'')+(data.skipped?'（跳过 '+data.skipped+' 项）':'');
      view.textContent=[hit.root,hit.steamBuild?'Steam 构建 '+hit.steamBuild:'本机客户端',
        counts('基础包',base),counts('高清包',hq),
        hit.skins?'可在 WT 导出面板从本机 UserSkins 选择 BLK。':'未发现 UserSkins 目录。',
        '名称匹配不代表模型、贴图和 UV 已核对。'].join('\n');
    }catch{setSource(null);view.textContent=sourceMessage('unavailable');}
    finally{buttons.forEach(b=>b.disabled=false);}
  }
  root.addEventListener('toggle',()=>{
    if(root.open&&!loaded){loaded=true;void inspect('check');}
  });
  for(const b of buttons)b.onclick=()=>void inspect(b.dataset.action);
}

function installSearch(root,desktop,importModel){
  const panel=root.querySelector('[data-wt-search]');
  const input=panel.querySelector('input'),list=panel.querySelector('[data-results]');
  const prev=panel.querySelector('[data-prev]'),next=panel.querySelector('[data-next]');
  const summary=panel.querySelector('[aria-live]'),picked=panel.querySelector('[data-picked]');
  let source,version=0,offset=0,end=0,timer,selected;
  const picker=panel.querySelector('[data-wt-model]'),build=panel.querySelector('[data-wt-build]');
  const camo=document.createElement('div'),textures=document.createElement('div');
  textures.dataset.wtTextures='';panel.append(textures,camo);
  let detach;
  function resetModel(){
    detach?.();detach=null;textures.replaceChildren();
    camo.replaceChildren();
    picker.replaceChildren();picker.hidden=build.hidden=true;
  }
  async function resolve(row){
    resetModel();
    if(!desktop.wtPlugin)return;
    const ticket=++version;
    const active=()=>ticket===version&&selected===row.id;
    void import('./chromove-wt-camo.mjs').then(({showCamo})=>{
      if(!active())return;
      const view=document.createElement('div');camo.append(view);
      showCamo(view,args=>desktop.wtPlugin(args.op==='install'?'camo-install':'camo',{source,id:row.id,...args}),active);
    }).catch(()=>{}); // An omitted optional module must not disable the original UV path.
    const label='已选 '+(row.zh||row.en)+' · '+row.id;
    picked.textContent=label+' · 正在核对本机模型…';
    try{
      const data=await desktop.wtPlugin('resolve',{source,id:row.id});
      if(!active())return;
      if(data?.status!=='ok')throw Error(sourceMessage(data?.status));
      if(!data.items.length){
        picked.textContent=label+' · 没有对应的本机模型，请核对资源下载情况，或改用模型内部标识。';return;
      }
      const uncertain=data.items.length>1||data.items[0].score>1;
      if(uncertain)picker.add(new Option('请核对并选择模型…',''));
      for(const hit of data.items)picker.add(new Option(hit.model+' · '+hit.group+'/'+hit.pack,hit.token));
      picked.textContent=label+(uncertain?' · 候选需要手动核对':' · 已匹配本机模型');
      picker.hidden=build.hidden=false;
      build.disabled=uncertain;
      picker.onchange=()=>{build.disabled=!picker.value;};
      const origin=source;
      const choices=new Map(),files=new Map();
      void import('./chromove-wt-textures.mjs').then(({installTextureReview})=>{
        if(!active())return;
        detach=installTextureReview(textures,picker,build,(action,token,digest,extra)=>
          desktop.wtPlugin(action,{source:origin,id:row.id,token,digest,choices:[...choices],files:[...files],...extra}),active,choices,files);
      }).catch(()=>{});
      build.onclick=async()=>{
        if(!active()||!picker.value)return;
        const dialog=root.closest('dialog');
        const token=picker.value;
        build.disabled=picker.disabled=true;
        picked.textContent='正在拆包并核对 UV、颜色和材质贴图…';
        try{
          const reply=await desktop.wtPlugin('build',{source,id:row.id,token,choices:[...choices],files:[...files]});
          if(!active()||!dialog.open)return;
          if(reply?.status!=='ok')throw Error(sourceMessage(reply?.status));
          const {report}=reply;
          const detail=report.triangles+' 个三角面 · 已绑定 '+report.slots.length+' 组 · 颜色参考 '+
            report.slots.filter(x=>x.colorLoaded).length+' 组 · 材质参考 '+report.slots.filter(x=>x.normalLoaded).length+
            ' 组 · 无颜色源名 '+report.context+' 组'+(report.wrapped?' · 保留原 UV 的平铺面 '+report.wrapped+' 个':'');
          picked.textContent=detail+' · 正在登记工程…';
          await importModel(row,reply,picked,detail,()=>active()&&dialog.open);
        }catch(e){if(active())picked.textContent=e.message;}
        finally{picker.disabled=false;if(active())build.disabled=false;}
      };
    }catch(e){if(active())picked.textContent=e.message;}
  }
  root.closest('dialog').addEventListener('close',()=>{version++;resetModel();picked.hidden=true;});
  const clear=()=>{
    resetModel();picked.hidden=true;
    version++;clearTimeout(timer);
    list.replaceChildren();
    prev.disabled=next.disabled=true;
  };
  async function load(skip){
    clear();
    const ticket=version;
    summary.textContent='正在查询本机名称表…';
    try{
      const result=await desktop.wtSearch(source,input.value.trim(),skip);
      if(ticket!==version)return;
      if(result?.status!=='ok'){
        summary.textContent=sourceMessage(result?.status);return;
      }
      offset=result.offset;end=offset+result.rows.length;
      summary.textContent=result.total?
        '第 '+(offset+1)+'–'+end+' 条，共 '+result.total+' 条 · 本机名称索引 '+result.size+' 条':
        '没有匹配项，请缩短关键词或换用内部标识。';
      prev.disabled=!offset;next.disabled=end>=result.total;
      for(const row of result.rows){
        const b=document.createElement('button');b.type='button';
        const name=document.createElement('strong'),desc=document.createElement('small');
        name.textContent=row.zh||row.en;
        desc.textContent=[row.zh&&row.en!==row.zh?row.en:'',row.id,row.listed?'':'补充名称'].filter(Boolean).join(' · ');
        b.append(name,desc);
        b.setAttribute('aria-pressed',String(row.id===selected));
        b.onclick=()=>{
          selected=row.id;
          for(const item of list.children)item.setAttribute('aria-pressed',String(item===b));
          picked.textContent='已选 '+name.textContent+' · '+row.id+'，模型与贴图待核对';
          picked.hidden=false;void resolve(row);
        };
        list.append(b);
      }
      list.scrollTop=0;
    }catch{if(ticket===version)summary.textContent=sourceMessage('unavailable');}
  }
  const queue=()=>{
    clear();picked.hidden=true;selected=null;
    summary.textContent='正在搜索…';
    timer=setTimeout(()=>load(0),160);
  };
  input.addEventListener('input',e=>{if(!e.isComposing)queue();});
  input.addEventListener('compositionend',queue);
  input.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();void load(0);}
  });
  prev.onclick=()=>void load(Math.max(0,offset-12));
  next.onclick=()=>void load(end);
  return id=>{
    clear();source=id;panel.hidden=!id;
    input.value='';picked.hidden=true;selected=null;
    if(id)void load(0);
  };
}
