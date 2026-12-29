// SPDX-License-Identifier: GPL-3.0-only
// Keep discovery metadata free of filesystem and renderer dependencies.
const actions = [];
function define(id,title,description,gui,params={},required=[],write=false) {
  actions.push({id,title,description,gui,params,required,mode:write?(['surface.place','surface.project'].includes(id)?'edit':'write'):'read',undo:write,
    requiresRevision:write});
}
const uvParams = {node:'GLB node index ≥0',primitive:'primitive index ≥0',offset:'triangle offset ≥0, default 0',limit:'1..512, default 64'};
for(const [id,title,channel] of [['uv.original','原始 UV','TEXCOORD_0'],['uv.second','UV2','TEXCOORD_1']]) {
  define(id,title,'直接读取登记模型 '+channel+' 三角面、材质和 UV 顶点坐标。原点左上，保留超出 0..1 的坐标。','建模与 UV / 纹理坐标',uvParams);
}
const pick = {
  view:'front (default) | back | left | right | top | bottom 或 {direction:"front",aspect:1}，登记姿态',
  polygon:'[[x,y],…] 屏幕左上原点，右下 [1,1]，至少三点。与 operation 二选一',
  operation:'原生选面操作对象，例如 {op:"point",point:[0.3,0.5],mode:"triangle"}',
  hiddenNodes:'隐藏节点编号数组',excludeNodes:'排除节点编号数组',
  combine:'replace (default) | add | subtract | intersect',selectionId:'参与布尔运算的已保存选区 ID'
};
define('surface.pick','查询表面选区','返回可见面、命中范围和模型绑定，不保存。','涂装设计 / 多边形选面',pick);
define('surface.select','保存表面选区','按视图直接选面并保存为独立选区，返回 selectionId。','涂装设计 / 保存选区',{...pick,name:'选区名称'},[],true);
define('surface.list','已保存选区和设计稿','读取可复用选区、设计稿和关联画布 ID。','涂装设计 / 选区与设计稿');
const create = {
  selectionId:'已保存选区 ID',view:'front (default) | back | left | right | top | bottom',
  mode:'orthographic (default) | boards | bridge | hull | fold | curved | path | cylinder | wrap | lowDistortion',
  resolution:'制作长边 256 | 512 | 1024 | 2048 | 4096 (default)',
  seed:'起始面 [node,primitive,face]',cutEdges:'[{face:[node,primitive,face],edge:0..2}]',keepEdges:'同 cutEdges，合计最多 32 条',
  route:'path: {kind:"path",points:[{face,barycentric}],leftWidth,rightWidth} | lowDistortion: {kind:"lowDistortion",objective:"angle|length"} | {kind:"cylinder|wrap",axis:[[x,y,z],[x,y,z]],reverse:false}，圆柱可略去 axis'
};
define('surface.preview','检查展开候选','检查指定选区的可绘制范围、变形与重叠。','涂装设计 / 展开预览',create,['selectionId']);
define('surface.unwrap','选区再展开','从已保存选区创建独立可编辑画布，自动核验候选。返回 designId 和 imageDocumentId。','涂装设计 / 新建设计稿',{...create,name:'设计稿名称'},['selectionId'],true);
const design = {designId:'已保存设计稿 ID'};
define('surface.draft','读取设计稿','获取绑定的画布 ID、稿件版本、尺寸和回贴目标。','涂装设计 / 打开设计稿',design,['designId']);
const apply={...design,baseVersion:'正整数，默认当前稿件版本'};
define('surface.preflight','回贴检查','检查回贴范围、共享 UV 和冲突，不写入。','涂装设计 / 回贴预检',apply,['designId']);
define('surface.apply','独立图层回贴','将已有设计稿回贴到独立图层，保留画布与共享 UV 保护。','涂装设计 / 回贴为图层',apply,['designId'],true);
const layer={image:'本工程图片资产 ID',name:'图层名称',slot:'目标贴图组名，默认主组',textureSet:'slot 的别名',opacity:'0..1'};
define('surface.place','原始 UV 布置','在原始 UV 上新建独立可编辑贴花，位置为图像中心。','涂装设计 / 贴花',{...layer,uvScale:'[水平,垂直] 非等比 UV 校正',rotation:'旋转角度',x:'横向 UV，默认 0.5',y:'纵向 UV，默认 0.5',scale:'相对宽度，默认 1'},['image'],true);
define('surface.project','直接投影','按登记模型坐标新建可编辑投影贴花。','涂装设计 / 投影贴花',{...layer,coordinates:'workbench (default, Z up) | gltf (Y up)',projector:'{center:[x,y,z],normal:[x,y,z],up:[x,y,z],size,depth,rotation}，长度按模型单位。glTF 正面 +Z 对应工作台 -Y'},['image','projector'],true);
export const surfaceActions=actions;
