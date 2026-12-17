// SPDX-License-Identifier: GPL-3.0-only
const messages={
  disabled:'此扩展已停用，可在设置中的扩展管理内启用。',
  'no-plugin':'未找到 chromove-wt.exe，请检查桌面版 WT 组件。',
  'file-changed':'补入的本地贴图已变化或不可用，请重新选取或恢复自动匹配。',
  timeout:'读取超时，请检查游戏文件和磁盘状态。',
  unsupported:'该模型暂不支持，或资源已更新。请重新检测并核对资源完整性。',
  busy:'请等待本次处理完成。',
  'no-catalog':'未能读取本机载具名称表，请检查语言包和游戏版本。',
  'invalid-query':'查询内容过长，请缩短关键词。',
  missing:'未找到本机安装。请选择游戏安装目录或 Steam 库。',
  invalid:'请选择包含游戏客户端的安装目录。',
  'skins-only':'这里只有 UserSkins。请选择安装目录，已有涂装仍可从导出面板导入。',
  incomplete:'安装标记不完整，请检查客户端和基础资源。',
  multiple:'检测到多份安装，请选择要使用的目录。',
  stale:'上次选择的客户端已不可用，请重新检测或选择目录。',
  'no-skins':'该安装尚无 UserSkins 目录。可通过「导入 BLK」选择其他模板。',
  'invalid-template':'请选择不超过 1 MiB 的非空 BLK 文件。',
  unavailable:'无法读取本机来源，请检查目录权限与本机组件。'
};
export const sourceMessage=status=>messages[status]??messages.unavailable;
