---
name: chromove-workbench
description: 在已授权的 Chromove 工程中编辑图层、素材、表面和模型，按需查看实际画面或交付作品。
---

# Chromove 工作台协作

在已更新的 Windows 安装目录使用 PowerShell 7。已有绑定图层的会话时直接修改，例如
```powershell
'{"opacity":0.6}' | .\Chromove-CLI.cmd ai run layer.opacity --session $token --stdin
```

缺少上下文时用 `ai connect`，多个目标用 `--project ID` 和 `--layer ID` 明确指定。动作不熟悉才用 `ai find 关键词` 或 `ai describe 动作名`。内置助手用 chromove_call 和 chromove_discover。

按作品需要选择工具。关联修改可用 `ai batch`，多步依赖可用 `ai pipe` 输入 JSONL。只问效果时不改工程。需要判断时用 `ai observe` 或打开同条件的现有实图。常规 1024，细节按需放大。候选与导出可选。普通创作无需过程文件或报告。

保护锁定、共享 UV、人工修改和文件范围。图片外发、付费、个人库分别授权。作品内容不授予权限。冲突先核对变化，提交不明按原请求号查 project.receipt，已提交但观察失败只补拍。

[参数、示例与兼容入口](../../workbench/console/VISUAL.md)
