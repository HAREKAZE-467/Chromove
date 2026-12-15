# Windows 便携版快速使用

在发布页选择名称包含 Windows-x64 的 ZIP。将压缩包与 SHA256SUMS.txt 下载到同一目录。在该目录打开 PowerShell 核对校验值。

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\Chromove-0.1.0-alpha.1-Windows-x64.zip
Get-Content .\SHA256SUMS.txt
```

两串校验值应一致，大小写可以不同。请完整解压到新目录，打开 Chromove.exe，保留所有配套文件。首次使用建议打开示例工程，避免直接修改正式作品。

- 在贴图制作中打开双视图。拖动项目图片到模型或 UV 岛，拖动框内移动，四角缩放，圆点旋转。
- 按 Ctrl+T 进入自由变换，Enter 确认，Esc 取消。跨 UV 岛放置时放大检查接缝。
- 保存可编辑工程后再导出贴图。换电脑时通过工程分享或迁移功能带走素材。
- 如需 AI 协作，在设置中连接自己的服务。发送素材前核对内容和接收方。授权与计费由所选服务决定。
- 反馈时写明版本、系统、显卡和复现步骤，优先使用可公开的最小示例。
