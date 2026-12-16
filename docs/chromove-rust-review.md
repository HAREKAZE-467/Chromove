# Chromove 0.1.3 候选分支 · 大模型和表面检查

## 基线与复现

开发目录分支 chromove，HEAD 为 5930606ec50f3a7df6a0a74af8eec7566ce8d108，包含未提交的开发改动。公开 v0.1.2 对应 38580bf4423b1808abc42fcb65b19afcfd86f2c8。交付以已保留的 RC1 对应源码为基线，修改前逐个比对本轮涉及的现有实现，保留助手和非主材质编辑。开发机原生版本元数据为 0.1.1，候选源码包继承 RC1 的 0.1.2 运行时版本。不要混用不同版本的 DLL 和 Web 端。

本地 Arachne 副本 e9697c6 的 glb_scene 和 gltf_input 仍有旧限制。未取得截图作者所说的其他插件分支，因此无法确认其修复提交。模型导入和表面检查均在当前调用路径上复现了旧行为。另有 chromove-import-check.mjs 的 UV 重叠预检预算，耗尽会提示未查完，与物理共享边接缝检查独立。

## 入口与职责

| 能力 | 实际入口及参数 | 最终结果与归属 |
|---|---|---|
| 文件选择 | Windows main.mjs，paint-project-files.mjs，chromove-model-bundle.mjs。传文件、附件或 ZIP | JS 校验路径并按需读取。桌面一次最多 24 个附件，ZIP 最多 4096 个候选文件。独立图片导入原有总预算仍为 128 MiB |
| 传输 | server.mjs 下的 POST /api/projects/model-import、gltf-import、obj-import。GLB 原始流或 multipart | Rust model_upload 通过 WASM 产生计划。upload_body 和 multipart_upload 将输入流写入临时文件。模型传输最多 4294967295 字节，multipart 额外预留 65536 字节。GLB 头的长度为 u32。桌面文件选择还按可用内存为两份 IPC 副本留空间 |
| 模型转换与登记 | arachne-paint-tools obj-import、gltf-embed、glb-register 接收 JSON 配置路径。工作台调用同一原生库 | obj_import 对有效面三角化，glb_scene 按实例展开计数，glb_binary 核对 accessor、步长和数据边界，mesh_ids 核对面绑定。输出自包含 GLB 和登记数据。坏面容错沿用 RC1 |
| 视口 | viewport3d 读取已登记模型、材质与 UV | Three.js 负责加载、可见性、拾取和显示。建模操作的单次选区限制、导出图片限制、工程归档限制与模型导入独立 |
| 表面检查 | 工作台“检查当前组”获取 revision、textureSet 对应的 256 px 实时 PBR 数据。surfaceChunks 提取当前可见 UV 三角面 | Rust surface_scan 统一判断接缝色差、边缘漏色、金属度与粗糙度差异、投射背面。工作台在 Worker 中使用同源 WASM，CLI 直接使用 Rust。单次 4096 面，跨块保持共享边。风险按标签与 UV 位置去重，列表每页 40 条。覆盖、越界和通道提示仍属工作台 UI |
| 工程目标与编辑 | arachne --json --project ID project brief、material inspect、decal list、decal propose，传槽、层、request-id、if-revision | 保留 CLI、工作台与助手已有入口。读取结果含目标与修订，写操作经过现有工程事务和冲突检查。未增加直接改写工程文件的途径 |
| 预览和导出 | CLI view、check，工作台交付面板和原有 DDS 打包流程 | 现有 Rust 绘制、校验和导出入口保留。JS 预览、候选交互和部分格式处理没有在这轮全部迁移。未验证独立第三方插件 |

## 新接口

`arachne --json surface-check` 从 stdin 读取一份单材质快照，成功返回 count、truncated=false、issues。每条风险为 [u,v,中文标签]。数据无效或缺少流结束标记时命令失败。此接口不加载或修改工程。原命令行调用无需迁移。

所有整数和浮点使用小端。每块以 u32 字节长度开头，最后写一个 u32 零。首块包含 u32 贴图边长、u32 投射器数量，每个投射器用 8 个 f64 表示中心 xyz、法向 xyz、尺寸和深度。之后紧接边长平方乘 15 字节的工作台 PBR 像素。后续块每三个顶点为一面，每顶点 5 个 f64，依次是工程坐标 xyz 和 uv。参见 tests/chromove-full-surface.test.mjs 的序列化示例。WASM 接口为 scan_start、scan_push、scan_report 和 scan_free。

检查沿用三维坐标按 1e-5 量化的物理边匹配，比较同组内两侧的采样差异。结果是纹理风险报告，并非全部拓扑切口清单。完全重合但拓扑独立的几何可能被归为同一边。遮蔽、隐藏、无 UV 或其他材质的面不参与当前组检查。

## 测试与结果

在 workbench/console 下使用 Node 24，预先构建 native 和 uv-selection，安装项目依赖和 Playwright Chromium。测试只使用自动创建的工程和合成模型。

- tests/large-model-bench.py 接收旧、新 arachne-paint-tools 路径和临时目录。两面 OBJ 在 134217727、134217728、134217729 字节时，旧、新原生转换均成功。旧上传计划只接受前两个，新计划三者全部通过。999999、1000000、1000001 面 OBJ 约 14 MB，旧原生只拒绝第三组，新转换全部成功并核对两组材质、UV 和输出索引。1000001 面转换 1102 ms，进程峰值工作集 377.5 MiB。此压力样本含重复三角形，另做独立网格测试。
- node tests/chromove-large-import.mjs 使用真实本机服务和 Chromium 软件渲染。22050288 字节配套网格包含 1000001、2、2 面，UV 顶点数分别为 502502、4、4。一次测试导入 520 ms，从请求开始到视口就绪 3869 ms，主材质扫描 3224 ms，16 ms 计时器最大间隔 34.1 ms。134217732 字节的 6 面配套样本导入 1433 ms，视口就绪 4511 ms，扫描 2 面。带资源监测的另一次测试中，百万面扫描 5801 ms，最长间隔 117.1 ms。测试进程树工作集采样峰值约 2308 MiB，含浏览器、测试驱动、服务和原生子进程。计时器测量限于扫描期。
- node --test tests/chromove-full-surface.test.mjs 使用 60007 个目标面及一个其他材质面。接缝前置、后置、跨块、固定种子乱序测试，另含连续边和空间不相连的重叠投影。旧代码实际只处理 60000 面，计数多加一次，四次分别报告 1、0、0、1 项。新 CLI 与 WASM 各次都报告同一项。一次对照中 WASM 含快照提取 66–96 ms，CLI 含进程启动与管道传输 114–120 ms，旧 JS 截断检查 232–300 ms。这些时间不能直接视为内核速度比。
- 196 项工作台、文件上传、CLI、材质测试和另 26 项 GLB 与模型测试通过。tests/chromove-decal-cli-integration.mjs 验证旧 CLI 贴花、撤销、锁定、冲突和修订校验。tests/chromove-secondary-edit.mjs 与 tests/chromove-conversation-browser.mjs 验证 RC1 多材质和模拟助手流程。

未测范围包括接近 4 GiB 格式边界的真文件、极端退化或大量非流形共边、Windows 独立安装包、外部插件及真实 AI 服务。输入放宽后仍受可用内存、GPU、WASM 地址空间与原有超时限制。没有对所有资源耗尽场景做故障注入。

## 变更清单

### 1 Import larger OBJ and GLB scenes with checked lengths and separate upload budgets

- `workbench/console/native-paint/glb_binary.rs`
- `workbench/console/native-paint/glb_scene.rs`
- `workbench/console/native-paint/gltf_embed.rs`
- `workbench/console/native-paint/gltf_input.rs`
- `workbench/console/native-paint/mesh_ids.rs`
- `workbench/console/native-paint/obj_import.rs`
- `workbench/console/native-paint/uv-selection-wasm/src/mesh_material.rs`
- `workbench/console/native-paint/uv-selection-wasm/src/model_upload.rs`
- `workbench/console/native-paint/uv-selection-wasm/src/uv_diagnostics.rs`
- `workbench/console/public/chromove-model-bundle.mjs`
- `workbench/console/public/paint-project-files.mjs`
- `workbench/console/release-support/windows/main.mjs`
- `workbench/console/server.mjs`
- `workbench/console/tests/glb-binary.test.mjs`
- `workbench/console/tests/large-model-bench.py`
- `workbench/console/public/uv-selection-geometry.mjs`

### 2 Scan physical edges across chunks in Rust and expose WASM sessions

- `workbench/console/native-paint/surface_scan.rs`
- `workbench/console/native-paint/uv-selection-wasm/src/lib.rs`
- `workbench/console/public/uv-selection-kernel.wasm`
- `workbench/console/public/uv-selection-geometry.mjs`

### 3 Move workbench seam checks to a worker and paginate complete reports

- `workbench/console/public/chromove-surface-checks.mjs`
- `workbench/console/public/chromove-surface-worker.mjs`
- `workbench/console/public/chromove-surface-workflow.mjs`
- `workbench/console/public/viewport3d.mjs`
- `workbench/console/tests/chromove-large-import.mjs`

### 4 Expose read-only surface-check CLI and verify equivalence with the workbench

- `workbench/console/native-paint/cli/main.rs`
- `workbench/console/tests/chromove-full-surface.test.mjs`
- `skills/chromove-workbench/SKILL.md`
- `docs/chromove-rust-review.md`
