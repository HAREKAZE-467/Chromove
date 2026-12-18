// SPDX-License-Identifier: GPL-3.0-only
import {installPurpose} from './chromove-purpose-export.mjs';
const tasks={
  image:['图像 · PNG','按原始画布大小导出 sRGB 图像，保留透明区域。多张图像自动合为 ZIP。'],
  boards:['展示图 · ZIP','选择展示画板，按各自的版式批量输出 PNG 与文件清单。'],
  maps:['贴图 PNG · ZIP','默认导出颜色贴图。需要 DDS 和 BLK 时，请选「游戏涂装 DDS」。'],
  pbr:['PBR 材质 · ZIP','默认导出全部贴图组和八张独立贴图，可另选 RGBA 通道组合。'],
  game:['游戏涂装 · DDS',window.arachneDesktop?.wtPlugin?
    '一键导出战争雷霆模板可下载独立涂装文件夹。4K 直装写入 UserSkins，同名自动另存。':
    '颜色贴图 _c 与可选材质贴图 _n，连同 BLK 一起下载为 ZIP。'],
  texture:['工程贴图 · ZIP','按材质槽整理贴图及工程文件。游戏用 DDS 请选游戏涂装。'],
  model:['三维模型 · GLB','嵌入当前模型和全部已绘制材质的 4K 贴图。'],
  render:['渲染图片','打开出图设置，选择相机、尺寸和图片格式。'],
  package:['完整交付 · ZIP','包含模型、贴图与渲染结果。请先检查 4K 预览。'],
  project:['工程文件','两种方式都能从「文件 → 打开工程文件」恢复为新工程。']
};
const $=id=>document.getElementById(id);
export function installDelivery({syncTransfer,exportProject,state}){
  const dialog=$('delivery-dialog'),nav=$('export-types'),skin=$('wt-skin');
  const content=dialog.querySelector('.delivery-content'),footer=dialog.querySelector('.delivery-footer');
  const links=$('export-project-links');
  const actions=$('wt-actions');
  const purpose=installPurpose(state);
  const key=()=> 'chromove.delivery.'+state().doc.id;
  const tabs=[...nav.children],more=document.createElement('button');
  more.id='export-more';more.type='button';
  const frequent=['image','maps','game','render','project'];
  function showTabs(expanded){
    const simple=document.documentElement.dataset.interface==='simple';
    more.hidden=!simple;
    more.setAttribute('aria-expanded',String(expanded));
    more.textContent=expanded?'收起其他格式':'更多格式';
    for(const tab of tabs){
      const type=tab.dataset.export;
      tab.hidden=simple&&!expanded&&!frequent.includes(type)&&type!==dialog.dataset.task;
      tab.setAttribute('aria-pressed',String(type===dialog.dataset.task));
    }
  }
  more.onclick=()=>showTabs(more.getAttribute('aria-expanded')!=='true');
  nav.append(more);
  function select(task,remember=false){
    if(!task){
      const {doc,workArea}=state();
      let game=false;
      try{
        task=localStorage.getItem(key()+'.'+workArea);
        if(!task&&workArea==='material')task=localStorage.getItem(key());
        game=!!doc.paint?.wtBinding||!!localStorage.getItem('chromove-game-export-v1:'+doc.id);
      }catch{}
      if(!Object.hasOwn(tasks,task)){
        task=workArea==='drawing'?'image':workArea==='modeling'?'render':game?'game':'maps';
      }
    }
    if(!Object.hasOwn(tasks,task)||skin.dataset.working)return;
    const [title,note]=tasks[task];
    if(remember){try{localStorage.setItem(key()+'.'+state().workArea,task);}catch{}}
    purpose(task);
    dialog.dataset.task=task;
    $('export-heading').textContent=title;$('export-note').textContent=note;
    const game=task==='game',full=task==='package',preview=game||full||task==='maps'||task==='pbr'||task==='texture'||task==='model';
    showTabs(remember&&more.getAttribute('aria-expanded')==='true');
    for(const selector of ['.delivery-overview','#export-reports'])dialog.querySelector(selector).hidden=!preview;
    $('export-reports').open=!game&&task!=='maps'&&task!=='pbr';
    $('delivery-preview-slot').closest('label').classList.toggle('task-off',!preview);
    skin.hidden=!game;links.hidden=task!=='project';
    $('project-transfer').hidden=task!=='project';
    if(task==='project')syncTransfer();
    dialog.querySelector('.delivery-texture-options').hidden=!full&&task!=='texture';
    dialog.querySelector('.delivery-render-options').hidden=!full;
    $('approved').closest('label').hidden=!full;
    $('delivery').hidden=!full;
    $('export-glb').hidden=task!=='model';
    $('export-textures').hidden=task!=='texture';
    $('export-project').hidden=task!=='project';
    $('export-render').hidden=task!=='render';
    actions.hidden=!game;
    $('export-recent').hidden=!$('purpose-options').hidden||game||task==='project'||task==='render';
    $('export-recent').open=!$('export-recent').hidden;
    dialog.dispatchEvent(new Event('delivery-task'));
    content.scrollTop=0;
  }
  footer.prepend(actions);
  for(const b of tabs)b.onclick=()=>select(b.dataset.export,true);
  $('export-project').onclick=exportProject;
  for(const id of ['transfer-share','transfer-personal'])$(id).onchange=syncTransfer;
  $('export-render').onclick=()=>{dialog.close();$('open-paint-render').click();};
  select('game');
  return select;
}
