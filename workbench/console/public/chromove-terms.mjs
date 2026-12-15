// SPDX-License-Identifier: GPL-3.0-only
// Only UI copy belongs here. Project keys, filenames and user labels stay intact.
export const studioNames={
  workspaces:{material:'贴图制作',drawing:'素材画布',modeling:'建模'},
  editors:{viewport:'3D 视图',image:'素材画布',scene:'模型结构',properties:'涂装属性',
    layers:'涂装图层',textureSets:'贴图组',imageProperties:'素材属性',imageLayers:'素材图层',library:'素材库'}
};
export const terms=[
  ['创作','贴图制作、材质工作区','在模型或整张 UV 贴图上绘制。两种视图共用涂装图层。'],
  ['素材画布','绘制、图像编辑器','单独编辑一张图片或贴花的分层副本。双击贴花缩略图进入。'],
  ['2D 贴图','UV 视图','查看模型表面展开后的完整贴图。线框标出各块表面的边界。'],
  ['模型结构','大纲、场景树','查找模型部件、集合、灯光和相机。按 F9 开关。'],
  ['图层','材质图层、图层栈','创作区管理涂装图层。素材画布管理当前文档的素材图层。按 F7 开关。'],
  ['图层组','图层面板里的文件夹','整理一起操作的图层。选中同一级的多个图层后按 Ctrl+G 编组。'],
  ['填充图层','填充层','用统一颜色、贴图或材质预设填充表面，可用图层蒙版限制范围。'],
  ['绘画图层','材质绘制层、绘制层','存放在模型或 UV 上画出的笔触。素材画布的手绘内容使用像素图层。'],
  ['贴花','投射贴图','放置在模型上的图案。双击缩略图编辑内容，原位回贴保留位置与变换。'],
  ['图层蒙版','遮罩、蒙版','白色显示，黑色隐藏，灰色部分显示。点蒙版缩略图编辑。'],
  ['剪贴蒙版','剪贴关系','让素材画布中的上方图层仅在下方图层的可见范围内显示。'],
  ['混合模式','混合','控制图层与下方内容的合成方式，如正片叠底、滤色。'],
  ['图层不透明度','整层不透明度','选择全部贴图时调整整层。选定单一贴图时只调整该贴图的影响强度。'],
  ['贴图组','纹理集、Texture Set','同一个模型材质槽使用的一组贴图。先选部件使用的贴图组，再编辑它的图层。'],
  ['材质槽','Material Slot','模型部件引用表面材质的位置。多个部件可以共用一个槽。'],
  ['材质预设','材质库、材质资源','可重复使用的一套表面参数。链接预设时修改预设会影响引用它的图层。'],
  ['图层组预设','智能材质','把多个涂装图层及其设置保存到素材库，供其他工程复用。'],
  ['贴图设置','材质、材质通道','在属性面板选择图层要影响的贴图，例如颜色、金属度、粗糙度或法线。'],
  ['显示贴图','查看通道、图像通道','单独查看一种贴图。综合预览显示各种贴图在灯光下共同产生的效果。'],
  ['颜色通道','RGB、Alpha、RGBA','R、G、B 通常分别表示红、绿、蓝。Alpha 可保存不透明度，打包贴图可以另作他用。'],
  ['颜色贴图 _c','Base Color、底色','游戏涂装的颜色与不透明度。输出前请隐藏用于定位的参考底图。'],
  ['材质贴图 _n','DDS 通道、法线、光滑度、金属度','R 存光滑度，G 存法线 X，B 存金属度，A 存法线 Y。光滑度与粗糙度相反。'],
  ['环境遮蔽','AO、Ambient Occlusion','凹处和遮挡区域的环境光减弱程度，单独作为表面信息处理。'],
  ['渲染通道','EXR、渲染结果','分开输出的渲染信息，供后期合成使用。'],
  ['素材库','资源库、图片、笔刷','按 F6 调用。项目图片可拖放到模型。按空格预览，双击编辑，右键整理。'],
  ['快速导出','DDS、BLK、ZIP','创作区按 Ctrl+E 复用本工程上一次成功的游戏涂装设置。Ctrl+Shift+E 查看全部导出选项。']
];
export function installTermHelp(){
  const dialog=document.getElementById('studio-terms');
  const search=dialog.querySelector('input'),list=dialog.querySelector('dl');
  function show(){
    const query=search.value.trim().toLowerCase();
    list.replaceChildren();
    for(const [name,aliases,meaning] of terms){
      if(query&&![name,aliases,meaning].join(' ').toLowerCase().includes(query))continue;
      const title=document.createElement('dt'),alt=document.createElement('small'),detail=document.createElement('dd');
      title.textContent=name;alt.textContent=aliases;title.append(alt);
      detail.textContent=meaning;list.append(title,detail);
    }
    if(!list.childElementCount)list.textContent='没有匹配的术语，试试更短的关键词。';
    list.scrollTop=0;
  }
  search.oninput=show;
  document.getElementById('open-studio-terms').onclick=()=>{
    document.getElementById('window-menu').open=false;
    search.value='';show();dialog.showModal();search.focus();
  };
}
