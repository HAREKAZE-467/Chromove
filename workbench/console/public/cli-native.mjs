// SPDX-License-Identifier: GPL-3.0-only
// Names of prior commands support discovery only. Never pass argv to a child process.
export const nativeActions=[];
function define(id,title,gui,description,params={},required=[],more={}) {
  const aliases=more.native?[more.native.join(' ')]:[];
  nativeActions.push({id:'native.'+id,title,description,gui,params,required,mode:'read',undo:false,aliases,...more});
}
const material='material name, defaults to primary';
const page={offset:'first item, default 0',limit:'1…512, default 64'};
const atlas={material,method:'unwrap | pack | cut | sew | density | alignU | alignV',angle:'1…85 degrees',
  rotate:'allow island rotation',margin:'1…128 px',normalize:'equalize density',correct:'correct distortion',
  keepSize:'pack only, without normalize or correct',mode:'manual selection 0 vertex, 1 edge, 2 face, 3 island',
  selection:'manual methods use selection indices [i,…], pack/unwrap use island indices per primitive [[i,…],…]'};
const uv={native:['mesh'],defaults:{method:'unwrap',margin:8,angle:60,rotate:true,normalize:false,correct:false,keepSize:false}};
const write={mode:'write',requiresRevision:true,undo:true,permission:'AI enabled, unprotected GLB without existing artwork'};
define('uv.layout','读取可编辑 UV 顶点与岛','建模与 UV / UV 编辑器','GLB 左上原点。按图元分页取点、岛与索引，inspect 可计算密度、拉伸与重叠。',
  {material,part:'primitive ordinal, default 0',inspect:'boolean',...page},[],{native:['mesh']});
define('uv.plan','试算展开或打包','建模与 UV / 自动布局','预览 UV 布局或接缝修改，按需返回指定图元的角点，不写入工程。',{...atlas,part:'primitive ordinal',...page},[],uv);
define('uv.atlas','展开、打包、切缝、缝合与对齐','建模与 UV / UV 菜单','修改 GLB 模型 UV。支持整组或指定选区，已有作品或游戏模板请交设计师处理。',atlas,[],{...uv,...write});
define('uv.edit','修改 UV 坐标','建模与 UV / 移动 UV','按布局中的稳定节点、图元和顶点索引修改原始 UV，坐标左上原点，范围 0…1。',
  {material,changes:'[{node,primitive,points:[[index,u,v],…]}]'},['changes'],{native:['mesh'],...write});
define('surface.binding','读取模型与 UV 绑定','涂装设计 / 表面设计','核实登记模型与 UV 摘要及当前工程修订。',{},[],{native:['surface-design','binding']});
define('surface.quality','检查展开稿质量','涂装设计 / 表面设计 / 检查','按图稿和可选贴图目标检查质量。',{designId:'saved draft ID',target:'target name',offset:'first face'},['designId']);
define('surface.visibility','检查展开稿可见性','涂装设计 / 表面设计 / 可见区','指定方向检查遮挡，结果仅用于观察。',{designId:'saved draft ID',
  view:'front|rear|left|right|top|bottom|oblique|current',options:'front, up, camera and parts (current requires frozen viewport)',protectedRects:'up to 32 normalized [x0,y0,x1,y1] rectangles'},['designId','view']);
define('surface.regions','识别原模型区域','涂装设计 / 区域分析','按视角、选面或关联条件分析可用区域。',{offset:'0…192',options:'front, up, camera, parts',selectIds:'up to 32 [node,primitive,face] triples',seedFace:'[node,primitive,face]',related:'similar | sameLine, requires seedFace'});
define('texture.list','读取贴图组清单','涂装设计 / 贴图组','列出工程已登记的贴图组、原生尺寸与使用信息。',{},[],{native:['material','slots']});
define('history.usage','检查历史占用','历史 / 快照','仅查询占用，不清理历史。');
define('scene.index','读取设计对象索引','场景 / 对象','查询设计对象和跨贴图投影关联。');
define('scene.objects','读取渲染对象','摄影 / 可见物体','取得路径追踪使用的可见对象清单。',{},[],{native:['render','objects']});
define('decal.list','查看图片贴花','涂装设计 / 图层','按贴图组列出 UV 或投影贴花，回传图层及其父组锁定信息。',{slot:'texture set name, defaults to primary'},[],{native:['decal','list']});
define('mesh.history','读取网格操作栈','建模 / 操作历史','返回当前 GLB 的可编辑操作类型与序号。',page,[],{native:['mesh']});
