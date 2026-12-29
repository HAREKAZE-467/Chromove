// SPDX-License-Identifier: GPL-3.0-only
export const studioActions=[];
const canvas={documentId:'Canvas ID. With a session, defaults to the bound canvas.'};
const layer={...canvas,layerId:'Stable canvas layer ID. May use the bound layer.'};
const region={...layer,rect:'Normalized canvas [left,top,right,bottom]',polygon:'Normalized canvas [[x,y],…], at least 3 points'};
function add(key,title,mode,params,required=[],gui='素材编辑'){
  studioActions.push({id:'studio.'+key,title,description:title,mode,params,required,gui,undo:mode==='write'});
}
add('select','矩形或套索选区与布尔运算','session',{...region,combine:'replace (default), add, subtract, intersect, invert or clear'});
add('selection','当前画布选区与剪贴板尺寸','read',{});
add('clear','擦除选区内像素','write',region);
add('cut','剪切选区','write',region);
add('copy','复制选区或合并复制到当前工程会话','session',{...region,merged:'true for composite, false for one layer'});
add('paste','原位粘贴为独立图层','write',{...canvas,center:'optional normalized [x,y] override',name:'PNG name'});
add('transform','像素自由变换、水平或垂直镜像','write',{...region,offset:'normalized canvas [dx,dy]',scale:'[sx,sy], negative to flip',angle:'degrees',copy:'copy before transforming'});
add('mask','用选区建立蒙版','write',{...region,reveal:'true reveals selection, false masks it'});
add('sample','读取画布或图层原精度 RGBA','read',{...layer,point:'normalized [x,y]',merged:'default true'},['point']);
add('crop','裁切画布','write',{...canvas,left:'integer px',top:'integer px',width:'integer px',height:'integer px'},['left','top','width','height']);
add('resize','独立调整输出宽高','write',{...canvas,width:'1..4096 px',height:'1..4096 px'},['width','height']);

add('viewport','在授权编辑视口选择、隔离、临时隐藏、恢复、定位 UV 或绑定机位','session',{
  operation:'state (default), brush, select, box, hide, show, isolate, restore, frame, locate, clearPin, resume (paired project only), camera',
  colors:'swap | reset',target:'paint | mask',mirror:'boolean',collectionId:'scene collection ID',
  nodes:'object IDs, or all. Last active. Defaults to current selection',mode:'object, vertex, edge or face',
  parts:'component selection [{primitive,selected:[indices]}]. Edges use vertex pairs',
  rect:'box [left,top,right,bottom] in 0..1',combine:'replace, extend, subtract, toggle or intersect',
  point:'locate [x,y] in 0..1',camera:'camera returned by state, or saved camera bookmark ID'
},[],'建模与 UV → ui connect → 3D 视口');
studioActions.at(-1).permission='AI enabled, connected agent tab, one ready viewport';

add('asset','保留原稿，镜像、裁切、缩放并生成工程内素材','write',{asset:'project asset ID',scale:'[sx,sy], negative to mirror',rect:'[left,top,right,bottom] preserve inside, clear outside',name:'PNG name'},['asset']);
add('uv','材质绘画层 UV 选区、局部擦除或自由变换','write',{id:'material paint layer ID',slot:'material name',operation:'select, clear pixels, transform',combine:'replace/add/subtract/intersect/invert/clear selection',rect:'[left,top,right,bottom]',polygon:'[[x,y],…]',offset:'[dx,dy]',scale:'[sx,sy]',angle:'degrees',copy:'boolean'},[],'涂装设计 → UV');

add('mesh','按授权视口选区移动、旋转、缩放、滑移、比例编辑、对齐分布、贴地与清除变换','write',{
  operation:'translate/rotate/scale/slide/ground/arrange/reset',values:'[x,y,z] meters, degrees or scale factors',
  proportional:'edit mode {radius,curve?:0..5,connected?:boolean}',rail:'slide rail index',factor:'slide distance 0..1 exclusive',
  kind:'reset position/rotation/scale',layout:'{axis:0..2,action:start|center|end|space|centers|fixed,gap?,reference?:active|zero}'
},['operation'],'建模与 UV → 已连接视口');
studioActions.at(-1).permission='AI enabled, connected editor, unprotected model and selection';
