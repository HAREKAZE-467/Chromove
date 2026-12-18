# 从源码构建 Windows x64 版

使用 Node.js 24、npm、Rust stable MSVC（1.89 或更新）、Visual Studio C++ 生成工具与 Windows SDK。首次安装依赖需要网络。使用 Git 检出此版本，打包脚本会记录当前提交。

在仓库根目录运行下列命令准备原生工具、示例工程和源码工作台。

```powershell
npm run setup:win
npm run start:win
```

预编译的四个 WebAssembly 模块随源码提供。更改内核后可在仓库根目录重新构建。

```powershell
rustup target add wasm32-unknown-unknown
cargo run --locked --manifest-path workbench/console/native-paint/build-tools/Cargo.toml -- wasm all
```

用下列命令准备浏览器并生成 Windows 便携包。若需要 Intel Open Image Denoise，可在打包前运行 `npm --prefix workbench/console run install:oidn`，保留其随附许可。

```powershell
Push-Location workbench/console
npx --no-install playwright-core install --only-shell chromium
Pop-Location
npm run package:win
```

输出默认位于 `workbench/console/release`。可设置 `ARACHNE_PACKAGE_OUTPUT_DIR` 选择新的空目录。未设置签名证书时生成未签名包。源代码保留部分上游文件名以维持工程兼容。

发布版本以 Git 标签和构建记录为准。

## Windows 工作台增量发布

从 0.1.5 开始，Windows 便携包可使用独立的 Ed25519 更新密钥。它和 Windows 可执行文件的签名证书用途不同。公测版首次安装时包含公钥和启动器。0.1.4 没有启用更新入口，需要先安装一次带公钥的新版。

首次发布时在仓库外的受限目录生成密钥，并单独备份。以下命令在仓库根目录执行。已有密钥时跳过初始化。

```powershell
$env:CHROMOVE_UPDATE_KEY = Join-Path $HOME "chromove-update-ed25519.pem"
node workbench/console/scripts/update-release.mjs init $env:CHROMOVE_UPDATE_KEY
```

后续发布时仍指定同一私钥。私钥不得放进源码、安装目录或附件。使用空的输出目录，避免覆盖以往的签名包。

```powershell
$env:CHROMOVE_UPDATE_KEY = Join-Path $HOME "chromove-update-ed25519.pem"
$env:CHROMOVE_UPDATE_NOTES = "本次工作台改进摘要"
npm run package:win
```

1. 未提供更新密钥的本地构建会提示并关闭更新功能。公测发布前核对 `resources/build-info.json` 的 `updateKey` 与上一版相同。更新签名与发布者账号权限分开管理。
2. 同一份构建向对应的 GitHub 预发布草稿上传便携 ZIP、校验值、`chromove-preview-windows-x64.json` 和 `chromove-preview-windows-x64.arcupdate`。标签使用 `v` 加应用版本。不要重新格式化 JSON 或修改包内容。发布前核对文件大小和摘要。
3. 工作台查找公开预发布中最新且带有两份更新附件的版本。检查时读取签名索引，下载时按字节范围请求变动文件。中断后按已接收长度续传。若服务器无法分段，可在错误提示中选择完整工作台。完整工作台仍复用 Electron 和浏览器。
4. 升级写到默认工作台目录下的 `updates/<安装构建编号>/slots`，与工程分离。重启先校验签名和全部文件，再由 Rust 核对服务版本和构建编号。切换失败后保留旧版并锁定，修复原因后可解除锁定。回退只切换软件版本。
5. 从 0.1.6 起，签名归档覆盖便携包的全部文件。工作台保留原相对路径，未变的文件由旧版复用。桌面程序、浏览器、主进程、预加载桥和许可证也在签名清单内。旧版工作台中没有的桌面文件需要完整下载。签名密钥和旧版能识别的索引协议必须保持兼容。
6. 开发验证使用 `node --test workbench/console/tests/chromove-updates.test.mjs`。正式公测还要从已发布的旧宿主测试一次真实下载、重启和回退。

## 可选的战争雷霆插件

0.1.6 需要新版桌面接口，请使用完整便携包或在 0.1.5 中完成内置桌面更新。以下命令在仓库根目录运行，需要 Git、Rust、Node.js 及已配置的 Windows 构建环境。两个 Rust 组件都使用随源码提供的锁文件，UV2 转换需要 [MinatoJT 的上游代码](https://github.com/MinatoJT/WarThunder-Camo-Translator) 中的 51f5e761fd23b7f44ea7a81d75cac533b93725ba。请使用全新临时目录。

```powershell
$pluginBuild = Join-Path $env:TEMP ("chromove-plugins-" + [guid]::NewGuid())
git clone https://github.com/MinatoJT/WarThunder-Camo-Translator.git "$pluginBuild/upstream"
node workbench/console/native-wt/prepare-camo.mjs "$pluginBuild/upstream" "$pluginBuild/camo"
cargo build --locked --release --target-dir "$pluginBuild/build" --manifest-path workbench/console/native-wt/Cargo.toml
cargo build --locked --release --target-dir "$pluginBuild/build" --manifest-path "$pluginBuild/camo/Cargo.toml" --bin chromove-camo
$env:CHROMOVE_WINDOWS_WT_DIR = "$pluginBuild/build/release"
npm run package:win
```

构建前请确认两个组件 chromove-wt.exe 和 chromove-camo.exe 均已生成。插件清单与两份 MIT 许可会随 Windows 包一起写入。游戏资源由用户从本机安装目录读取。

## 验证桌面更新

打包时由 scripts/windows-desktop-update.mjs 自动加入桌面文件。过渡版本使用 0.1.5 已有的签名工作区和原生窗口初始化入口。原生安装提示只在更新后的桌面窗口出现，网页不能指定目标路径或启动程序。用户选择上级目录后，先在其中的临时目录还原所有文件，检查完整文件清单、散列、版本、公钥和构建编号，再将新目录命名为 Chromove-版本号-Windows-x64。同名目录会拒绝覆盖。当前桌面程序和工程目录保持原样。重启后用户需从新目录启动，旧快捷方式不会自动修改。

若更新试启动失败，原选择器可恢复工作台。如果新目录启动失败，请从旧目录启动，在安装提示选择稍后，再通过检查更新面板回退。两个目录共用用户工程，版本回退不恢复工程内容。测试命令为 node --test workbench/console/tests/chromove-updates.test.mjs workbench/console/tests/chromove-desktop-upgrade.test.mjs。正式发布还需用上一版验证签名、下载、重启及插件可用性。


## 0.1.6 v2 工作区补丁

旧版按严格版本顺序选择升级，0.1.6 v2 使用内部标识 0.1.7-alpha.1。安装新宿主后，以其原始 resources 和独立准备的新版本 workspace 生成累计补丁。使用同一仓库外的发布密钥，在 workbench/console 下运行以下命令。

    node scripts/windows-workspace-patch.mjs "<原始 resources>" "<新版 workspace>" "<空输出目录>"

将生成的 .patch.json 和 .arcpatch 同时发布到与新版内部版本对应的标签。签名清单绑定基线构建编号。修改桌面主进程、预加载或宿主更新器时，仍需发布完整的桌面过渡包。
