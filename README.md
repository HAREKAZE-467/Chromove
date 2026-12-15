<p align="center"><img src="workbench/console/public/arachne-icon.png" alt="Chromove" width="96"></p>

# Chromove 随形布色

面向《战争雷霆》涂装与通用 3D 表面纹理制作的桌面工作台。在模型上放置贴花，在 2D 贴图上精修图层，随时切换到双视图检查效果。

[下载 Windows x64 预发布版](https://github.com/HAREKAZE-467/Chromove/releases/tag/v0.1.0-alpha.1) · [使用说明](docs/windows.md) · [构建源码](docs/build.md) · [English](README.en.md)

## 第一次使用

1. 在发布页的 **Assets** 中下载 `Chromove-0.1.0-alpha.1-Windows-x64.zip`，完整解压至新的目录，打开 `Chromove.exe`。源码压缩包供开发者使用。
2. 打开示例工程，进入贴图制作的双视图，将图片拖到模型表面。拖动贴花、缩放或旋转，在另一侧查看 UV 对应位置。
3. 保留可编辑的工程，另行导出 DDS。正式替换游戏文件前，请先在独立目录核对贴图和 BLK 引用。

## 主要功能

| 工作区 | 可以做什么 |
| --- | --- |
| 贴图与模型 | 原色预览、投影贴花、高清替换、双视图定位、多套贴图 |
| 图层与素材 | 图层组、蒙版、选区、文字、素材复用、撤销与重做 |
| 作品输出 | DDS、BLK、摄影棚拍摄、带独立背景和可编辑文字的海报 |
| 可选的 AI 助手 | 连接本机 Agent 或自行配置服务，预览候选、接管操作、审阅结果 |

纯手动制作不需要 AI 账号。发行包仅附[公开工作台操作指南](skills/chromove-workbench/SKILL.md)，不提供作者私人创作流程、模型账号或付费额度。

## Alpha 使用范围

本版用于收集早期体验反馈。请用工程副本试用。部分 UV 接缝仍需手工检查，AI 改图和拆层效果取决于所连接的模型。本轮仅核对工作台及本机文件，尚未完成游戏客户端和全新系统安装验证。Windows 便携包未签名，下载后请核对 SHA-256。升级时请从发布页下载新包。

反馈时请提供软件版本、操作系统、复现步骤和预期结果。请勿公开凭据、私人素材或未脱敏的工程文件。

## 来源与许可

Chromove 基于 [AvroraCL/Arachne](https://github.com/AvroraCL/arachne) 继续开发，调整了贴图工作区、模型交互、图层、DDS 交付、助手、摄影棚和桌面品牌。贴花的两点定位交互参考了 WT SKIN GO。保留上游作者及第三方组件声明。

[GPL-3.0-only](LICENSE) · [第三方许可](THIRD_PARTY.md) · [版本记录](CHANGELOG.md)
