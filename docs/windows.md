# Windows x64 安装与更新 · 0.2.1

### 首次安装或从 0.1.x 升级

1. [下载 0.2.0 完整 ZIP](https://github.com/HAREKAZE-467/Chromove/releases/download/v0.2.0/Chromove-0.2.0-Windows-x64.zip) 和[同版本校验表](https://github.com/HAREKAZE-467/Chromove/releases/download/v0.2.0/SHA256SUMS.txt)。将两者放在同一目录。在该目录打开 PowerShell。

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\Chromove-0.2.0-Windows-x64.zip
Get-Content -LiteralPath .\SHA256SUMS.txt
```

2. 核对 ZIP 对应的 SHA-256。保存工程并退出旧版，将 ZIP 完整解压到新目录，运行 Chromove.exe。需要时从设置选回原工作目录。
3. 按下一节更新至 0.2.1。首次安装需要先完成基础包安装。

### 已安装 0.2.0

保存工程，在「设置 → 检查更新」下载补丁，点击「重启并切换」。重启后确认工作台显示 0.2.1。按 Esc 关闭更新页，之后可从设置重新打开。

若在线下载失败，重试或[下载离线补丁](https://github.com/HAREKAZE-467/Chromove/releases/download/v0.2.1/chromove-preview-windows-x64.arcpatch)。在 0.2.0 更新面板选择「导入离线更新」，打开 .arcpatch 文件。程序会校验签名。手动核对文件时使用 [0.2.1 的校验表](https://github.com/HAREKAZE-467/Chromove/releases/download/v0.2.1/SHA256SUMS.txt)。

### 开始设计

首次使用建议打开示例工程，避免直接修改正式作品。

- 在贴图制作中打开双视图。拖动项目图片到模型或 UV 岛，拖动框内移动，四角缩放，圆点旋转。
- 按 Ctrl+T 进入自由变换，Enter 确认，Esc 取消。跨 UV 岛放置时放大检查接缝。
- 多贴图模型在双视图中打开 **多图**。先用 **选择贴图** 核对范围。编号来自模型中的材质槽，可能不连续。贴图显示“点击重试”时可以单独重载。
- 要跨多个表面落笔，先选 **联合绘画层** 再在模型上绘制。在画板直接落笔只改变当前这张图。要让同一张素材覆盖多个表面，开启 **联动投射** 后拖到模型，再次点击即可退出。
- 保存可编辑工程后再导出贴图。换电脑时通过工程分享或迁移功能带走素材。
- 支持软件更新的 Windows 版可点击欢迎页或状态栏的版本号，也可以打开「设置 → 检查更新」。默认定期检查公测版本，可选择手动检查或自动下载。下载过程中能暂停和继续。保存当前工程后点击「重启并切换」，也可以等下次启动。
- 如需 AI 协作，在设置中连接自己的服务。发送素材前核对内容和接收方。授权与计费由所选服务决定。
- 反馈时写明版本、系统、显卡和复现步骤，优先使用可公开的最小示例。
