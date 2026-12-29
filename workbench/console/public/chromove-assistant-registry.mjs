// SPDX-License-Identifier: GPL-3.0-only
// Keep discovery in sync with the schemas enforced by the local GUI bridge.
import {workbenchTools} from './chromove-workbench-tools.mjs';
export const extraTitles={
  chromove_canvas_create:'新建素材画布',chromove_element_revise:'重排上次组合',
  chromove_element_sheet:'查看元素图册',chromove_element_batch:'组合置入元素',chromove_canvas_view:'查看画布效果',
  chromove_elements:'搜索元素',chromove_element_info:'读取元素参数',chromove_element_preview:'预览元素范围',chromove_element_place:'置入画布元素',
  chromove_component:'编辑组件',chromove_save_plan:'保存设计版本',chromove_plan:'管理方案',chromove_copy_layer:'从方案复制图层',
  chromove_gap:'检查部件间距',chromove_index:'读取清单',chromove_geometry:'查看网格坐标',chromove_edit_mesh:'编辑顶点、边或面',
  chromove_uv:'重新布局 UV',chromove_stack:'管理图层',chromove_brush:'绘制笔触',
  chromove_asset:'制作素材',chromove_view:'视觉复核',chromove_photo:'摄影棚拍摄',
  chromove_poster:'生成海报画板',chromove_project:'工程操作',chromove_deliver:'渲染与导出'
};
export const titles={...extraTitles,chromove_view_check:'确认图像读码',chromove_selected:'Opacity / 不透明度 / 不透明度の変更',chromove_adjust:'批量调整 / Batch edit / 一括調整',chromove_surface_query:'读取设计视角',chromove_surface_plan:'规划平面构图',chromove_surface_stage:'预检局部图层',chromove_scene:'读取场景',chromove_build:'组合建模',chromove_loft:'曲线放样',chromove_paint:'新增填充图层',
  chromove_layer:'调整图层',chromove_decal:'放置素材',chromove_mesh:'编辑网格',chromove_transform:'变换物体'};
export const readOnly=n=>['chromove_element_sheet','chromove_canvas_view','chromove_elements','chromove_element_info','chromove_element_preview','chromove_index','chromove_view','chromove_geometry','chromove_gap'].includes(n);

const readTool=tool=>readOnly(tool)||['chromove_scene','chromove_surface_query','chromove_surface_plan','chromove_surface_stage','chromove_view_check'].includes(tool);
const handoff=new Set(['element_sheet','canvas_view','element_revise','asset','photo',
  'surface_stage','gap','geometry','view','view_check','project','deliver','uv','plan']);
export const assistantActions=workbenchTools.map(({name:tool,inputSchema,description})=>{
  const key=tool.slice('chromove_'.length),title=titles[tool].split(' / ')[tool==='chromove_selected'?1:0],read=readTool(tool);
  return {id:'assistant.'+key,tool,title,description,gui:'工作台助手 · '+title,required:inputSchema.required,
    params:Object.fromEntries(Object.entries(inputSchema.properties).map(([k,v])=>[k,JSON.stringify(v)])),
    mode:read?'read':'write',undo:!read&&!['project','deliver','plan','save_plan'].includes(key),
    ...(key.startsWith('element')?{permission:'built-in elements only; personal elements require GUI review'}:{}),
    ...(handoff.has(key)?{external:'handoff'}:{})};
});
