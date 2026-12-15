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

发布版本以 Git 标签为准。首次预发布标签为 `v0.1.0-alpha.1`，应用内版本为 `0.1.0`。
