// SPDX-License-Identifier: GPL-3.0-only
import {assistantActions} from './chromove-assistant-registry.mjs';
import {studioActions} from './cli-studio.mjs';
import {surfaceActions} from './cli-surface.mjs';
import {nativeActions} from './cli-native.mjs';

// No executable routes in user input. Definitions are shared with offline discovery.
const core=[];
function define(id,title,gui,mode='read',params={},required=[],more={}){
  core.push({id,title,gui,description:title,mode,params,required,undo:mode==='edit',...more});
}
const layer={slot:'texture set name; primary if omitted',id:'stable layer ID; omit only with a bound selection'};
const pbr={color:'#rrggbb',metallic:'0..1',roughness:'0..1'};
const fill={name:'layer name',slot:layer.slot,...pbr,opacity:'0..1',parentId:'group ID'};
const uv={x:'0..1 from left',y:'0..1 from top',scale:'UV width fraction',rotation:'degrees'};
const image={documentId:'canvas ID',layerId:'canvas layer ID'};
const view={vehicle:'generic, air, ground or sea',view:'one camera name',points:'screen points',uvGuide:'boolean',views:'camera names or records[]',forward:'e.g. +z',size:'512|1024 (default)|2048|4096',textureSize:'model texture upper bound: 512|1024|2048|4096|8192 (output size unchanged)',exactTexture:'boolean, model only: require exact sampling (512|1024|2048|4096)',crop:'[x,y,w,h] normalized',before:'frame IDs[]',fresh:'render again',bypass:'skip reuse',lighting:'lighting preset',poses:'part poses',subject:'model part',transparent:'boolean',textureSet:'slot',layerId:'layer ID',documentId:'canvas ID',channel:'color|metallic|roughness|normal|height|ao|emission|alpha'};
define('session.open','连接当前工程并取得修订','协作连接','session',layer);
define('session.sync','确认当前修订并清除旧选中目标','协作连接','session',{revision:'current revision'},['revision']);
define('session.close','释放本次连接','协作连接','session');
define('project.status','版本、授权与工程摘要','工程信息');
define('project.receipt','核实请求和当前修订','操作历史','read',{key:'original requestId'},['key']);
define('project.dependencies','工程依赖及缺图','工程导出');
define('project.migrate','从备份生成迁移包','工程导出','job',{jobId:'completed backup ID',evidenceIds:'selected frame IDs[]'},['jobId']);
define('layer.list','图层与锁状态','图层','read',{since:'previous revision'});
define('layer.select','绑定稳定图层 ID 到会话','图层','session',layer,['id']);
define('layer.get','指定层详细参数','图层属性','read',layer);
define('layer.opacity','设置指定或已选层不透明度','图层','edit',{...layer,opacity:'0..1'},['opacity'],{tool:'chromove_selected'});
define('layer.adjust','按贴图与图层索引批量调整','图层','write',{items:'[{slot,layer,patch:JSON string}]'},['items'],{tool:'chromove_adjust',undo:true});
define('layer.fill','添加分色填充层','图层','edit',fill);
define('layer.paint','创建可绘制图层','绘画','edit',fill);
define('layer.rect','矩形 UV 蒙版填充','蒙版','edit',{...fill,rect:'[left,top,width,height] in UV'},['rect']);
define('layer.decal','添加可编辑 UV 贴花','放置素材','edit',{...fill,...uv,image:'project image ID'},['image','x','y','scale']);
define('layer.update','修改图层属性','图层','edit',{...layer,patch:'changed properties only'},['patch']);
define('layer.move','调整图层顺序','图层','edit',{...layer,index:'bottom first'},['index']);
define('layer.arrange','将图层放到指定锚点','图层','edit',{...layer,placement:'above|below|inside',anchorId:'layer ID',parentId:'parent ID'},['placement']);
define('layer.group','创建图层组','图层','edit',{ids:'layer IDs[]',name:'group name',slot:layer.slot},['ids']);
define('layer.duplicate','复制图层','图层右键','edit',layer);
define('material.list','查看贴图组与槽','贴图组');
define('material.set','编辑颜色、金属度与粗糙度','材质','edit',{...layer,...pbr});
define('text.add','添加可编辑文字','文字','edit',{...fill,...uv,text:'text content',style:'font, tracking etc.'},['text','x','y','scale']);
define('text.set','调整文字样式或内容','文字','edit',{...layer,text:'partial text style object'},['text']);
define('brush.stroke','绘画或蒙版笔触','笔刷','edit',{...layer,target:'material or mask',stroke:'paint stroke object'},['stroke']);
define('mask.set','启用蒙版或设置底值','图层蒙版','edit',{...layer,enabled:'boolean',base:'0..1'},['enabled']);
define('scene.list','查询部件、场景和材质槽','场景树','read',{},[],{tool:'chromove_scene'});
define('scene.rename','物体改名','场景树','edit',{names:'registered object name to display name'},['names']);
define('scene.visibility','设置部件可见性或隔离','场景树','edit',{visibility:'object name to visibility'},['visibility']);
define('scene.shade','物体着色','物体属性','edit',{options:'{objects:[node indexes],mode:smooth|flat|auto|original,angle?:0..180}'},['options']);
define('mesh.edit','网格非破坏性编辑','建模','write',{operation:'{type:buildParts|buildLofts|duplicateObjects, ...assistant.build/loft/mesh args}'},['operation'],{undo:true});
define('viewport.controls','读取当前授权视口语义控件','自动化 → ui connect','read',{prefix:'control prefix'});
define('viewport.observe','观察已连接实时视口','自动化 → ui connect','read',view);
define('viewport.prepare','准备工程模型与视口缓存','建模','job');
define('job.log','读取任务日志','任务中心','read',{jobId:'job ID'},['jobId']);
define('render.bookmark','保存或修改机位书签','摄影棚','write',{id:'existing bookmark ID for updates',patch:'{name,camera,lighting?,optics?}'},['patch'],{undo:true});
define('collection.add','新建集合并可移入物体','场景树','write',{name:'name',parentId:'optional parent',objects:'registered names[]'},[],{undo:true});
define('collection.assign','移入集合或移回根级','场景树','write',{objects:'registered names[]',collectionId:'omit for root'},['objects'],{undo:true});
define('collection.move','移动集合','场景树','write',{id:'collection ID',parentId:'optional parent'},['id'],{undo:true});
define('collection.rename','重命名集合','场景树','write',{id:'collection ID',name:'name'},['id','name'],{undo:true});
define('collection.visibility','集合渲染显隐','场景树','write',{id:'collection ID',visible:'boolean'},['id','visible'],{undo:true});
const geometry={
  addPrimitive:'添加平面、立方体、棱角球、UV 球体、圆盘、圆锥、圆环或圆柱',
  duplicateObjects:'复制物体',joinObjects:'合并物体',parentObjects:'设置父级',unparentObjects:'清除父级',
  duplicateFaces:'复制选中面',separateFaces:'按选中面分离',separateMaterial:'按材质分离',separateLoose:'按松散部件分离',
  setOrigin:'设置原点',applyTransform:'应用变换',assignMaterial:'指定材质',fillVertices:'封闭顶点',fillEdges:'封闭开口',
  bridgeEdges:'桥接循环边',flipNormals:'翻转法线',normalsOutside:'重算法线朝外',normalsInside:'重算法线朝内',
  triangulateFaces:'三角化',joinTriangles:'转四边面',markSeam:'标记缝合边',clearSeam:'清除缝合边',
  knife:'切刀',dissolveVertices:'融并顶点',dissolveEdges:'融并边',difference:'布尔差集'
};
for(const [op,title] of Object.entries(geometry)){
  const part=/Faces|Edges|Normals|normals|Triangles|Seam|Vertices|knife/.test(op);
  const params=op==='addPrimitive'?{shape:'plane|cube|circle|sphere|icosphere|cylinder|cone|torus',position:'[x,y,z] default origin',node:'optional active edit node'}:{
    node:'active node index',nodes:'node indices, default [node]',...(part?{parts:'mesh element selections by node and primitive'}:{}),
    mode:'applyTransform: location|rotation|scale|rotationScale|all, setOrigin: bounds|world|cursor',
    offset:'world coordinates [x,y,z]',material:'existing material name',options:'additional native mesh operation fields'};
  define('mesh.'+op,title,'建模 → 网格','write',params,op==='addPrimitive'?['shape']:part?['node','parts']:['node'],
    {undo:true,permission:'editable GLB without paint, selections, locks, template or object restrictions'});
}
define('mesh.status','模型几何准备状态','建模');
define('asset.list','工程素材清单','素材库');
define('asset.import','导入指定 PNG 为工程素材','素材导入','write',{name:'filename.png',data:'PNG base64 or use --png FILE',imageLayer:'optional {documentId,x,y,scale} in a project canvas'},['name','data']);
define('canvas.list','素材画布与可编辑图层','素材创作台');
define('canvas.create','新建素材画布','素材创作台','edit',{name:'name',width:'pixels, default 4096',height:'pixels, default 4096' });
define('canvas.add','添加画布图层','素材创作台','edit',{documentId:image.documentId,index:'stack index',parentId:'parent layer',kind:'pixel|image|group|shape',patch:'layer properties. For a path use shape.geometry. Handles are offsets from each anchor.'},['documentId','kind']);
define('canvas.update','编辑画布图层','素材创作台','edit',{...image,patch:'changed layer fields'},['documentId','layerId','patch']);
define('element.search','查找内置图形','内置图形库','read',{query:'keyword',offset:'first match'});
define('element.describe','仅查看一个图形的参数','内置图形库','read',{element:'builtin ID',version:'default 1'},['element']);
define('element.place','置入可编辑图形','素材创作台','write',{element:'builtin ID',version:'default 1',documentId:'canvas ID',values:'element parameters',centerPx:'[x,y]',widthPx:'pixels',rotationDeg:'degrees'},['element','documentId','centerPx','widthPx'],{undo:true});
define('history.list','查询撤销与重做历史','历史');
for(const id of ['undo','redo'])define('history.'+id,id==='undo'?'撤销':'重做','历史','write',{steps:'positive integer, default 1'},[],{undo:true});
define('history.checkpoint','保存工程检查点','历史','write',{name:'only for an untitled project'});
for(const [key,title] of Object.entries({model:'模型多机位',composition:'三视图构图',uv:'UV 设计稿',layer:'独立图层',canvas:'画布',channel:'材质通道'}))
  define('observe.'+key,title+'观察','视觉检查','read',view,[],key==='composition'?{tool:'chromove_view'}:{});
define('observe.history','观察证据列表','视觉检查');
define('observe.release','取消拍摄并释放私有页','视觉检查','session');
define('edit.batch','原子批量编辑，使用 as 和 $名称 引用新图层','制作命令','write',{steps:'[{action,args,as?}] edit actions only'},['steps'],{undo:true,batch:'atomic'});
define('edit.sequence','顺序执行不同事务，遇错即停，保留逐项结果','制作命令','write',{steps:'[{action,args}] independent commits'},['steps'],{batch:'separate'});
define('design.round','可选候选、修改、接管与恢复','视觉候选','write',{action:'begin|start|apply|pause|resume|takeover|keep|undo|evidence',roundId:'candidate ID',scope:'allowed targets',goal:'design goal',edits:'visual edits[]',reason:'optional',evidence:'optional frame receipt'},['action'],{undo:true});
const editableDesign={undo:true};
define('mask.save','将已导入的灰度素材保存为图层蒙版','保存蒙版','edit',{...layer,asset:'project PNG ID'},['asset']);
define('design.targets','可绑定的全局样式目标','全局样式');
define('design.styles','更新全局样式绑定和配色','全局样式','write',{palette:'partial primary, accent, width, angle, font, weight, tracking',bindings:'replacement [{id,documentId?,mode,reset?}], omitted keeps saved bindings'},['palette'],editableDesign);
define('design.tile','无缝贴图平铺与独立重复','无缝纹理','write',{slot:'texture set',name:'layer name',maps:'project image IDs {color,normal?,height?,roughness?,metallic?,ao?}',repeat:'0.05..32',repeatY:'independent repeat',rotation:'degrees',offsetX:'-1..1',offsetY:'-1..1'},['maps'],editableDesign);
define('design.theme','整组调整主题贴花布局','主题布局','write',{ids:'UV decal IDs in one slot',slot:'texture set',origin:'[u,v] pivot',anchor:'new pivot',scale:'relative multiplier',rotation:'degrees',shifts:'per-item [[du,dv],…]'},['ids'],editableDesign);
define('design.repeat','沿路径等距排列贴花或文字','沿路径排列','write',{documentId:'canvas',layerId:'4K path layer',path:'or {closed,anchors:[{point:[u,v]},…]}',image:'project image ID',slot:'texture set',count:'2..48',scale:'0.01..1',rotate:'follow tangent',textId:'canvas text layer instead of image',range:'{start,end,offset,mirror}'},[],editableDesign);
define('design.status','候选状态与修订','视觉候选','read',{roundId:'optional'});
define('render.settings','查询机位、光照、镜头与渲染设置','摄影棚');
for(const [key,title] of Object.entries({camera:'机位',lighting:'灯光',optics:'镜头',appearance:'外观',preset:'渲染预设'}))
  define('render.'+key,'设置'+title,'摄影棚','edit',{[key]:'validated project '+key+' object'},[key]);
define('render.batch','按镜头批量出图','摄影棚','job',{options:'batch settings with cameras'},['options']);
define('render.retry','重试出图任务','任务中心','job',{jobId:'previous render'},['jobId']);
define('scene.collections','查询集合与物体标志','场景树');
define('canvas.stroke','画布或蒙版笔触','素材创作台','edit',{...image,target:'pixels or mask',stroke:'canvas stroke'},['documentId','layerId','stroke']);
define('canvas.clip','剪贴到下层','素材创作台','edit',{...image,clipped:'boolean'},['documentId','layerId','clipped']);
define('canvas.mask','新建或反转图层蒙版','素材创作台','edit',{...image,action:'createMask or invertMask',options:'{reveal:true|false} for createMask'},['documentId','layerId','action']);
define('render.start','摄影出图任务','摄影棚','job',{settings:'render settings'});
define('poster.create','建立海报画板','海报','write',{options:'artboard creation parameters'},['options'],{undo:true});
define('export.request','请求导出选定格式，交设计师确认内容','导出','write',{kind:'image | boards | maps | pbr | package'},['kind'],{permission:'human confirmation in export dialog'});
define('export.withdraw','撤回尚未确认的导出请求','导出','write',{ticket:'pending ticket'},['ticket']);
define('export.status','获取导出交接结果','导出','read',{ticket:'request ticket'},['ticket']);
define('export.retry','重新请求失败的导出','导出','write',{ticket:'failed ticket'},['ticket']);
define('export.game','请求导出游戏 DDS 和 BLK、模板或通道检查','导出 → 游戏涂装 DDS','write',{kind:'game (default) | template | inspect'},[],{permission:'human approval in the game export dialog'});
define('export.backup','生成可编辑工程备份','导出工程','job');
define('export.preview','制作交付核验预览','导出','job');
define('export.channel','按指定精度导出通道 PNG','贴图导出','read',{...view,channel:'channel',size:'default 4096'},['channel']);
define('job.list','工程任务记录','任务中心');
define('job.status','查询任务产物','任务中心','read',{jobId:'job ID'},['jobId']);
define('job.cancel','停止本工程任务','任务中心','job',{jobId:'job ID'},['jobId']);
for(const [id,title,gui] of [
 ['permission.delete','删除工程或图层','文件或图层 → 删除'],['permission.lock','修改锁定与保护范围','图层 → 保护'],
 ['permission.storage','移动缓存或更改存储目录','设置 → 存储'],['settings.shortcuts','编辑快捷键','设置 → 输入'],
 ['settings.automation','授权自动化任务','任务中心 → 审核'],['settings.preferences','偏好、插件与布局','设置 → 首选项'],
 ['export.glb','确认模型交付','导出 → GLB'],['export.textures','确认贴图交付','导出 → 贴图'],
 ['permission.library','个人库授权','个人素材库'],['permission.share','图像发送确认','助手 → 分享预览'],
 ['settings.update','选择与安装更新','设置 → 软件更新'],['settings.provider','连接及付费授权','创作助手 → 连接']
])define(id,title,gui,'handoff');

export const actions=[...core,...studioActions,...surfaceActions,...nativeActions,...assistantActions].map(a=>({
  required:[],params:{},undo:false,batch:a.mode==='edit'?'atomic':'no',
  location:'project service',permission:'local project, AI enabled',...a,
  ...(a.external==='handoff'||a.mode==='handoff'?{mode:'handoff',location:'GUI',permission:'human review'}:{})
}));
const index=new Map(actions.map(a=>[a.id,a]));
if(index.size!==actions.length)throw Error('Duplicate action ID');
export function describeAction(id){
  const a=index.get(id);
  if(!a)return;
  const write=['write','job','edit'].includes(a.mode),
    shot=(id.startsWith('observe.')||id==='export.channel')&&Object.hasOwn(a.params,'size');
  const defaults=shot?{size:id==='export.channel'?4096:1024}:
    ['uv.original','uv.second'].includes(id)?{offset:0,limit:64}:
    ['surface.pick','surface.select'].includes(id)?{view:'front',combine:'replace'}:
    ['surface.preview','surface.unwrap'].includes(id)?{resolution:4096,mode:'orthographic',view:'front'}:
    id==='surface.place'?{x:.5,y:.5,scale:1}:
    id==='surface.project'?{coordinates:'workbench'}:
    id==='canvas.create'?{width:4096,height:4096}:
    id==='history.undo'||id==='history.redo'?{steps:1}:
    id==='element.describe'||id==='element.place'?{version:1}:{};
  return {output:a.mode==='handoff'?'human_required and GUI entry':a.mode==='job'?'job or status':shot?'observation or status':write?'revision and write receipt':'revision and result',
    defaults,requiresRevision:write,controls:write?{session:'token or explicit revision',requestId:'optional retry key',observe:'optional capture after commit'}:{session:'optional token'},
    recovery:'Check project.receipt after disconnect. Resolve conflicts before session.sync.',...a};
}
export function searchActions(query=''){
  const terms=query.trim().toLowerCase().split(/\s+/);
  // Existing visual scripts consume catalog order. Append intent hits only.
  const legacy=actions.filter(a=>terms.every(t=>[a.id,a.title,a.gui,a.description,...a.aliases??[]].join(' ').toLowerCase().includes(t)));
  const matches=relatedActions(query);
  return [...legacy,...matches.filter(a=>!legacy.includes(a))].map(({id,title,mode})=>({
    id,title,mode,...searchHint(id,query)
  }));
}
export function directory(){
  const groups={};
  for(const {id} of actions){const group=id.split('.')[0];groups[group]=(groups[group]??0)+1}
  return groups;
}

// Synonyms add search terms only. They never act as executable aliases.
// Descriptions, availability and accepted parameters still come from actions.
export const intents = {
  'canvas.add':['添加画布图层','キャンバスにレイヤーを追加','add canvas layer','贝塞尔曲线','贝塞尔','ベジェ曲線','ベジエ曲線','bezier curve','bézier path','bezier path','bézier curve'],
  'layer.opacity':['透明度','不透明度','透過率','opacity','transparency'],
  'assistant.layer':['图层','レイヤー','layer'],
  'layer.list':['图层列表','图层锁定','レイヤー一覧','list layers','locked layers'],
  'layer.get':['图层属性','レイヤー情報','layer properties'],
  'layer.select':['选择图层','レイヤー選択','select layer'],
  'layer.fill':['填充层','分色','塗りつぶし','fill layer'],
  'layer.update':['修改图层','レイヤー編集','update layer'],
  'layer.move':['图层顺序','重排图层','レイヤー順','reorder layers'],
  'material.set':['粗糙度','金属度','粗さ','金属感','roughness','metallic'],
  'material.list':['贴图组','マテリアル一覧','texture sets'],
  'text.add':['加文字','写字','加编号','文字を追加','テキスト追加','add text','lettering'],
  'mask.set':['蒙版','マスク','mask'],
  'asset.import':['导入素材','导入图片','素材の読み込み','画像を読み込む','import image','import png'],
  'asset.list':['素材清单','素材一覧','list assets'],
  'element.search':['图形库','元素库','図形検索','search elements'],
  'uv.original':['原始UV','原UV','UV1','元のUV','original UV','texcoord_0'],
  'uv.second':['第二套UV','第二UV','第二组UV','第二通道','第2UV','UV2','UV第2チャンネル','second UV','texcoord_1'],
  'surface.select':['选面','选择表面','保存选区','面選択','面を選択','面を選ぶ','select surface','select faces','save selection'],
  'surface.pick':['表面拾取','面を取得','pick face'],
  'surface.list':['已保存选区','保存済みの選択','saved selections'],
  'surface.unwrap':['展开','重新展平','展開','unwrap','unfold','再展开'],
  'surface.preview':['展开预览','检查展开','展開を確認','preview unwrap'],
  'surface.preflight':['共享UV','共享纹素','回贴范围','UV共有','shared UV'],
  'surface.project':['投影','投射','投影デカール','project decal','projection','project onto'],
  'surface.apply':['回贴','貼り戻し','apply draft'],
  'surface.place':['原UV布置','UV貼り付け','place decal'],
  'edit.batch':['批量','批处理','一括編集','まとめて編集','batch edit','atomic edits'],
  'edit.sequence':['顺序执行','逐次実行','sequential edits'],
  'observe.model':['看效果','看模型','拍摄模型','多视角','多视图','联系表','遮挡','被挡','预览','プレビュー','複数視点','遮蔽','隠れ','preview','blocked','obscured','contact sheet','occlusion','model view'],
  'observe.uv':['UV设计稿','UV预览','UVプレビュー','UV preview'],
  'observe.channel':['材质通道','チャンネル表示','channel preview'],
  'observe.canvas':['画布预览','キャンバス表示','canvas preview'],
  'studio.select':['套索','像素选区','矩形选区','投げ縄','ピクセル選択','lasso','pixel selection'],
  'studio.viewport':['隔离','隐藏物体','框选','定位UV','単独表示','非表示','矩形選択','isolate','box select','hide objects'],
  'studio.transform':['自由变换','镜像','自由変形','反転','transform selection','flip','mirror'],
  'studio.sample':['取色','スポイト','sample color'],
  'design.tile':['无缝','平铺','纹样','タイル','seamless','repeat pattern'],
  'design.repeat':['路径排列','沿路径排列','沿线排列','路径文字','文字沿路径','パスに沿う','repeat along path','text on path'],
  'design.styles':['全局配色','整体调色','配色を変更','global palette','渐变','描边','轮廓','gradient','outline','グラデーション','縁取り'],
  'design.targets':['渐变目标','描边目标','轮廓目标','style targets','スタイルの対象'],
  'assistant.index':['母版','实例清单','图层关联','master groups','マスター一覧'],
  'assistant.component':['编辑母版','母版实例','linked groups','マスター編集'],
  'layer.group':['图层编组','组合图层','グループ化','group layers'],
  'text.set':['换字','改字','修改文字','文字を変更','edit text'],
  'observe.history':['拍摄记录','观察记录','撮影履歴','view history'],
  'observe.layer':['单层预览','单独看图层','単一レイヤー','preview layer'],
  'canvas.list':['素材画布','源画布','キャンバス一覧','list canvases'],
  'project.dependencies':['资源依赖','缺失素材','リンク切れ','missing resources'],
  'history.undo':['撤销','撤回修改','元に戻す','取り消し','undo'],
  'history.redo':['重做','やり直し','redo'],
  'project.receipt':['回执','提交结果','操作履歴照会','request status'],
  'export.game':['游戏包','游戏导出','ゲーム用','DDS','BLK','game export'],
  'export.backup':['另存','保存工程','バックアップ','名前を付けて保存','save project','backup'],
};
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[\s_.\-]+/gu,'');
// Only modes accepted by surface.create. The curve-box editor is GUI-only.
const unwrapModes={
 hull:['舰体','船体','舷侧','环绕','沿表面长度','船体展開','表面長','hull wrap','wrap by surface length'],
 wrap:['绕轴','轴向环绕','軸周り','axis wrap'],
 cylinder:['圆柱展开','炮管展开','円柱','cylindrical'],
 bridge:['跨板','接边','パネル接続','join panels'],
 boards:['多板','装甲板展开','複数パネル','multi-panel'],
 fold:['沿共边','折角展开','共有辺','unfold edges'],
 curved:['局部曲面','曲面展开','局所曲面','curved surface'],
 path:['路径条带','路径展开','経路に沿って展開','path unwrap'],
 orthographic:['正交展开','正投影展開','orthographic unwrap'],
 lowDistortion:['低变形','低畸变','低歪み','low distortion']
};
const isSurface=id=>id==='surface.unwrap'||id==='surface.preview';
const compareTerms=['同机位','复拍','对照','比较','同じ視点','比較','compare views','same camera'];
const modes=Object.entries(unwrapModes).flatMap(([mode,words])=>[mode,...words].map(word=>[normalize(word),mode]))
 .sort(([a],[b])=>b.length-a.length);
function modeFor(key){
  return modes.find(([word,mode])=>word===key||word!==normalize(mode)&&key.includes(word))?.[1];
}
export function searchHint(id,query){
  const key=normalize(query);
  if(id==='canvas.add'&&/贝塞尔|ベジェ|ベジエ|b[eé]zier/.test(key))return {input:{documentId:'<documentId>',kind:'shape'},inspect:'canvas.add'};
  if(id==='assistant.index'&&/母版|实例清单|图层关联|mastergroups|マスター/.test(key))
    return {input:{kind:'components',slot:0,offset:0}};
  if(id==='design.styles'&&/渐变|描边|轮廓|gradient|outline|グラデーション|縁取り/.test(key))
    return {inspect:'design.targets',bindingModes:/渐变|gradient|グラデーション/.test(key)?['gradient']:['outline','stroke']};
  if(id==='design.tile')return {input:{maps:{color:'<image>'},repeat:4}};
  if(isSurface(id)){
    const mode=modeFor(key);
    if(mode)return {input:{selectionId:'<selectionId>',mode},...(mode==='path'?{needs:['route']}:{}),
      ...(key==='环绕'?{alternatives:['wrap']}: {})};
  }
  if(id==='observe.model'&&compareTerms.some(t=>key.includes(normalize(t))))return {input:{before:['<frameId>'],views:['front-left']}};
  if(id==='design.repeat')return {input:{documentId:'<documentId>',layerId:'<pathLayerId>',
    ...(/文字|text/.test(key)?{textId:'<textLayerId>'}:{image:'<image>'})}};
  return {};
}
const terms=new Map(actions.map(a=>[a.id,{
  labels:[a.id,a.title,...intents[a.id]??[],...a.aliases??[]].map(normalize),
  context:normalize([a.description,a.gui].join(' '))
}]));

// Rank only the caller's authorized subset. Exact IDs always win and no
// project text, recent operations or personal library names enter this index.
export function relatedActions(query,candidates=actions,limit=4){
  const text=query.trim().normalize('NFKC').toLowerCase();
  if(!text||text.length>160)return [];
  const exact=candidates.find(a=>a.id.toLowerCase()===text);
  if(exact)return [exact];
  if(/^[a-z]+\.[\w.]+$/i.test(text))return [];
  const key=normalize(text),words=text.split(/[\s_.-]+/u).filter(Boolean);
  if(!/[\p{L}\p{N}]/u.test(key))return [];
  const mode=modeFor(key),preview=/预览|检查|確認|preview/.test(key);
  const compare=compareTerms.some(t=>key.includes(normalize(t)));
  return candidates.map(a=>{
    const entry=terms.get(a.id);
    if(!entry)return [a,0];
    const {labels,context}=entry;
    let score=0;
    for(const label of labels){
      if(!label)continue;
      if(key===label)score=1000;
      else if(label.length>=2&&key.includes(label))score=Math.max(score,500+label.length);
      else if(label.includes(key))score=Math.max(score,200+key.length);
    }
    if(!score&&context.includes(key))score=80;
    if(!score&&words.length>1&&words.every(w=>labels.some(t=>t.includes(w))||context.includes(w)))score=60;
    if(mode&&isSurface(a.id))score=(a.id==='surface.preview')===preview?1200:1100;
    if(compare&&a.id==='observe.model')score=1100;
    return [a,score];
  }).filter(([,score])=>score).sort((a,b)=>b[1]-a[1]).slice(0,limit).map(([a])=>a);
}
