import {mountApplicationBar} from './compact-toolbar.mjs';
import {currentEditorCommands} from './editor-commands.mjs';
// SPDX-License-Identifier: GPL-3.0-only
// Menu controls own the action. The picker reads the same controls on every open.
const byId=id=>document.getElementById(id);
const $=s=>document.querySelector(s);
const mode=name=>$('[data-area-mode="'+name+'"]');
const aliases={
  'design-catalog':'素材库 素材画布 索引', 'design-finish':'图层效果与材质 分区材质 材质实验 _n 光滑度 金属度',
  'design-styles':'设计 风格', 'design-tile':'设计 无缝纹理', 'design-repeat':'设计 路径阵列',
  'design-components':'设计 关联实例', 'design-versions':'设计 版本管理',
  'open-delivery':'战争雷霆 交付 _c _n BLK DDS', 'open-normal-bake':'烘焙 法线 渲染',
  'open-photo-studio':'渲染 相机与灯光 摄影', 'open-artboards':'海报 排版 画板',
  'open-settings':'偏好设置 首选项', 'open-texture-sets':'窗口 材质槽',
  'u-surface':'表面选择 智能补面 首上 选面', 'u-layout':'UV 再展开 展开设计稿 预览设计稿 Re-Unwrap UV 再展開 连续主图 4K 构图自适应 沿共边展开 路径条带 局部曲面 轴向环绕 回贴预检',
  'u-uv':'修整 UV 检查原始UV 切缝', 'u-move':'沿曲面移动 三维移图', 'u-place':'投射贴花 放置素材',
  'workspace/material':'设计 贴图制作 涂装','workspace/drawing':'素材画布 素材合成台 图像编辑','workspace/modeling':'模型 建模 UV'
};
const selector={
  'u-place':'#studio-tools [data-tool=place]', 'u-transform':'#studio-tools [data-tool=adjust-decal]',
  'u-move':'#studio-tools [data-tool=view]', 'u-fill':'#studio-tools [data-tool=fillLayer]',
  'u-art':'#studio-tools [data-tool=new]', 'u-selection':'#studio-tools [data-tool=select]',
  'u-surface':'[data-unified-surface]', 'u-layout':'[data-unified-layout]',
  'u-uv':'[data-uv-layout]', 'u-scene':'#studio-docks [data-dock=scene]',
  'u-design':'[data-area-mode=material]',
  'u-image':'[data-area-mode=drawing]', 'u-3d':'#studio-views [data-canvas=viewport]',
  'u-both':'#studio-views [data-canvas=both]', 'u-2d':'#studio-views [data-canvas=uv]'
};
const tools=new Set(['u-place','u-transform','u-move','u-fill','u-art','u-selection','u-3d','u-2d','u-both']);
function resolve(id){
  if(tools.has(id)&&mode('material').getAttribute('aria-pressed')!=='true')return null;
  const candidates=[...document.querySelectorAll(selector[id])].filter(x=>!x.disabled&&!x.hidden&&!x.closest('[inert]'));
  return candidates.find(x=>x.closest('[data-active-area]')&&x.getClientRects().length)
    || candidates.find(x=>x.getClientRects().length)
    || (tools.has(id)||['u-scene','u-design','u-image'].includes(id)?candidates[0]:null);
}
export function installUnified(){
  const buttons=Object.keys(selector).map(byId);
  const refresh=()=>{
    const model=mode('modeling');
    model.hidden=model.getAttribute('aria-pressed')==='true';
    for(const b of buttons){
      const control=resolve(b.id);
      b.disabled=!control;
      if(b.id==='u-design')b.hidden=control?.getAttribute('aria-pressed')==='true';
      if(b.id==='u-uv'){
        const modeling=mode('modeling').getAttribute('aria-pressed')==='true';
        b.disabled=!control&&(mode('material').disabled||mode('drawing').getAttribute('aria-pressed')==='true');
        b.title=modeling?'在建模模式打开 UV 编辑器':'在双视图中修整 UV';
      }
      if(b.id==='u-uv')b.textContent=control?.dataset.uvLayout==='edit'?'返回绘制':'修整原始 UV';
      if(b.id==='u-surface')b.textContent=control?.getAttribute('aria-pressed')==='true'?'退出表面选择':'表面选择';
    }
  };
  for(const b of buttons)b.onclick=()=>{const c=resolve(b.id);if(c)c.click();else if(b.id==="u-uv")document.dispatchEvent(new Event("chromove-open-uv"))};
  const nav=$('.app-menus');
  // Native and HTML menus both need fresh enablement before opening.
  nav.addEventListener('click',e=>{if(e.target.closest('summary')){refresh();refreshLocal(e.target.closest('details'))}},true);
  nav.addEventListener('keydown',e=>{if(e.key==='ArrowDown'&&e.target.closest('summary')){refresh();refreshLocal(e.target.closest('details'))}},true);
  nav.addEventListener('toggle',e=>{if(e.target.open)refresh()},true);
  mountApplicationBar();refresh();
  return refresh;
}
export function menuCommands(original){
  const byKey=new Map(original.map(x=>[x.id,x]));
  for(const c of document.querySelectorAll('.app-menus button[id]:not(.paint-menu-branch>button),.app-menus button[data-dock]')){
    if(c.matches('#u-design,#u-image,#u-model,#u-scene,#open-command-picker,#open-command-favorites,#clear-recent-projects,[data-model-format]')||c.closest('#file-recent-options'))continue;
    const id=c.id||'dock/'+c.dataset.dock;
    const copy=c.cloneNode(true);
    copy.querySelectorAll('svg,kbd').forEach(e=>e.remove());
    const name=copy.textContent.trim();
    if(!name)continue;
    const parent=c.closest('details')?.querySelector('summary')?.textContent.trim();
    const branch=c.closest('.paint-menu-branch')?.querySelector('button')?.textContent.trim();
    const group=[parent,branch].filter(Boolean).join(' › ');
    const old=byKey.get(id);
    byKey.set(id,{...old,id,control:c,group,name:old?.name||name,search:[old?.search,name,group,aliases[id],c.title].join(' ')});
  }
  return [...byKey.values()].map((c,index)=>({...c,index,search:c.search+' '+(aliases[c.id]||'')}));
}

// Reuse the editor providers and their document-revision checks. Never persist closures.
const groups={
  'u-current':/^所选图层/,
  'u-layer-actions':/^(材质图层|图层|图像图层)/,
  'u-geometry':/^(物体|网格|着色)/,
  'u-create':/^添加/,
  'u-uv-ops':/^UV/,
  'u-observe':/^视图/
};
function refreshLocal(menu){
  if(!menu)return;
  const targets=Object.entries(groups).filter(([id])=>menu.contains(byId(id)));
  if(!targets.length)return;
  const live=currentEditorCommands();
  for(const [id,match] of targets){
    const trigger=byId(id),list=trigger.nextElementSibling;
    const actions=live.filter(x=>match.test(x.group)).sort((a,b)=>a.group.split(' › ').length-b.group.split(' › ').length);
    trigger.parentElement.hidden=!actions.length;
    const seen=new Set();
    const nodes=[];
    for(const x of actions){
      const label=x.group.includes(' › ')?x.group.split(' › ').slice(1).join(' · ')+' · '+x.name:x.name;
      if(seen.has(label))continue;
      seen.add(label);
      const button=Object.assign(document.createElement('button'),{type:'button',textContent:label});
      button.setAttribute('role','menuitem');
      if(x.shortcut){
        const key=document.createElement('kbd');key.textContent=x.shortcut;button.append(key);
      }
      button.onclick=()=>x.invoke();
      nodes.push(button);
      if(nodes.length===10&&actions.length>10){
        const more=Object.assign(document.createElement('button'),{type:'button',textContent:'查看全部操作…'});
        more.setAttribute('role','menuitem');
        more.onclick=()=>{
          byId('open-command-picker').click();
          const input=byId('command-search');
          if(input.closest('dialog')?.open){
            const roots=new Set(actions.map(x=>x.group.split(' › ')[0]));
            input.value=roots.size===1?[...roots][0]:id==='u-uv-ops'?'UV':'';
            input.dispatchEvent(new Event('input',{bubbles:true}));
          }
        };
        nodes.push(more);break;
      }
    }
    list.replaceChildren(...nodes);
  }
}
