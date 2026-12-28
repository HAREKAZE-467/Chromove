# 构建与发布 Chromove 0.2.2

0.2.2 在 [f6a8aa6](https://github.com/HAREKAZE-467/Chromove/commit/f6a8aa6b9f0b911e7f0afafe90403187703b14a0) 的基础上更新工作台。可从[操作指南](../workbench/console/VISUAL.md)查看视觉观察和候选编辑的入口。桌面包继续使用原版 0.2.0 宿主及 0.2.1 已验证的原生组件。签名清单中的 baseVersion 与 baseBuildId 标识宿主，version 与 buildId 标识工作台。

验证累计补丁时使用两个独立更新目录。一个从 0.2.0 直接更新，另一个先安装正式 0.2.1，再安装同一个 0.2.2 累计补丁。两条路径都要核对签名、文件摘要、原生服务版本、重启后的更新设置及回退目标。最后在桌面端切换中文、英文、日文，检查首次启动的更新页和七步教程。

## 源码范围与历史版本

本次在 `main` 补入了 0.2.0 和 0.2.1 的累计修改。0.2.1 工作台的浏览器与本地服务模块、图形库字体、随附声明及四个预编译 WebAssembly 均按已发布的签名索引核对。Windows 桌面入口来自 0.2.0 宿主。0.2.1 的公开下载仍采用这个宿主加增量补丁。

- 历史标签 `v0.2.0`、`v0.2.1` 和 `v0.1.7-alpha.1` 都指向 [6d878ae](https://github.com/HAREKAZE-467/Chromove/commit/6d878aee2c67f27c979b70ed20c059e2545538f3)。对应的 GitHub 自动源码归档保留了当时的仓库状态。查看本轮补录请使用主分支的提交历史。
- 可编译部分包含既有 Rust 绘制内核、HD 预览程序入口、恢复的 UV 选择与 D3 屏幕选区模块。D3 提供选区辅助计算。完整 D2 原生表面绑定和写回实现仍缺失。本机编译的原生库和重新生成的 WASM 尚未证实与公版完全等价，尤其是绑定、回贴和旧工程兼容。测试时请使用示例或工程副本。
- 需要正式桌面功能的用户可按[安装与更新](windows.md)使用公版。源码树不包含已签名的 Windows 插件、更新私钥、个人素材库或用户工程。

## 0.2.1 源码补录时的验证范围

在 Windows x64 上使用 Node 24 与 MSVC 工具链完成了源码构建和示例初始化。隔离配置中可打开工作台、七项更新说明和新生成的 GLB 示例，1024 与 2048 的实时预览均能返回完整帧。D3 的 19 项测试、签名增量升级及桌面升级回归均通过。未以源码树重发公版。

## Windows x64 源码启动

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
npm run package:win
```

未配置发布密钥时，便携构建会关闭在线更新。工作台代码和发布说明仍可在本地核对。

## 可选的战争雷霆插件

以下命令在仓库根目录运行，需要 Git、Rust、Node.js 及已配置的 Windows 构建环境。两个 Rust 组件都使用随源码提供的锁文件，UV2 转换需要 [MinatoJT 的上游代码](https://github.com/MinatoJT/WarThunder-Camo-Translator) 中的 51f5e761fd23b7f44ea7a81d75cac533b93725ba。请使用全新临时目录。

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

## 发布顺序与校验

1. 在根目录、控制台、锁文件和 Windows 应用元数据中同步版本号。更新 `public/app-version.mjs` 和 `public/release-notes.mjs`，为每个功能填写中、英、日标题及操作说明。运行 `npm run verify:release -- --write-notice` 从同一版本记录生成 `workbench/console/notices/<版本>.md`。更新两份 README、CHANGELOG 和 Windows 下载指引。
2. 执行下方本地检查，使用独立目录构建和试运行。检查差异，排除用户文件、凭据和测试缓存。提交并推送 main，基于同一提交建立新版本标签。不要将历史标签移到新提交。
3. 准备公开发布前运行 `npm run verify:release -- --remote`。它检查工作树、远端 main 和目标标签是否指向同一提交。此检查适用于后续发布，历史 0.2.1 的旧标签会按预期报告不一致。
4. 使用仓库外的签名密钥和空输出目录生成发布文件。先上传草稿，核对签名、摘要、版本和下载链接，再公开。通过上一版的真实更新入口检查发现、下载、重启、回退。保留小版本依赖的完整基础包。

```powershell
npm run verify:release
node --test workbench/console/tests/chromove-visual-analysis.test.mjs
node workbench/console/tests/chromove-hd-preview.mjs
node --test workbench/console/tests/chromove-updates.test.mjs workbench/console/tests/chromove-desktop-upgrade.test.mjs
cargo test --locked --manifest-path workbench/console/d3-uv-mask/Cargo.toml
```

### 小版本增量更新

从同系列的原始完整安装目录取得 resources，单独准备目标工作区。确认目标包含所需的原生辅助程序和签名插件，且程序版本与源码一致。以 0.2.x 为例，累计补丁基线是 0.2.0，用户无需逐个安装中间版本。

```powershell
node workbench/console/scripts/windows-workspace-patch.mjs "<基础包 resources>" "<新 workspace>" "<空输出目录>"
```

发布时一同上传同名的 `.patch.json` 和 `.arcpatch`，以及校验表。补丁按原生宿主的构建编号和公钥验签。

### 完整安装与跨系列升级

桌面完整包需与增量补丁分开生成。保留上一个工作系列的基础包和恢复入口。使用新版的原路径安装功能时，还需要按目标 ZIP 生成匹配的签名 `.desktop.json`，并对安装路径冲突、重启和回滚做隔离验证。旧版 `.arcupdate` 是兼容桥接包，无法替代该清单。0.2.1 仅发布了同系列增量补丁。
