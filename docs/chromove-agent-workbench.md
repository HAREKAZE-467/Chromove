# Chromove 0.1.5 内部 Agent 工作台操作

## 目标和当前范围

用户通过创作助手发出一条自然语言任务，内部 Agent 根据当前工程选择工作台工具，每步等待实际结果。人工可以逐步确认、停止和撤销。长期目标是覆盖工作台可完成的任务。当前先接通建模、贴图、图层和会话反馈。

连接支持动态工具的本机 Codex，在贴图制作或建模区通过主对话框发令。未启用会话工具、正在处理选区或处于素材画布时，这组场景工具不开放。仅文字连接不会获得工程操作能力。旧图像候选、图像授权和本机任务继续使用原有入口。

默认每轮最多写入一次，可以在「本次任务选项」调整。组合建模含所有部件和各自基础颜色，只占一次写入。逐步确认时检查操作详情，确认后才会写入。自主模式还需要取消勾选「写入前停下确认」才能在本轮上限内自动提交。设为零时可读取场景。已有工程会保留原有物体，只有未编辑过的内置初始立方体可整体替换。

## 工具和实际入口

| 工具 | 实际工作台入口 | 能力与边界 |
| --- | --- | --- |
| `chromove_scene` | GET paint/render-objects | 工作区、修订、可编辑标记、初始物体、节点与贴图槽对应关系、图层数、素材数和剩余写入数。列表最多 128 个节点、每个节点 32 个槽，回执过大时再缩短。总数单列 |
| `chromove_build` | POST paint/mesh-edit，buildParts | 一次可添加多个具名部件。复用 Rust 基础几何体及其 UV，设置位置、尺寸、旋转和底色。按请求分批，建模历史不设固定总步数上限。整个批次只生成一条工程撤销记录 |
| `chromove_loft` | POST paint/mesh-edit，buildLofts | 沿有序截面生成发束、飘带、尾部等连续网格。每件至少两个截面，可用 segments 和 subdivisions 指定周向段数与截面间细分数，带独立材质、UV、封端与平滑侧面。按批撤销，可继续追加 |
| `chromove_gap` | POST paint/agent-plan，网格工作线程 | 按需只读测量 1–12 对静态节点，逐次确认后回传节点编号、表面最短距离及 A 到 B 的最近点向量，使用与建模一致的 Z 向上坐标 |
| `chromove_view` | 摄影棚或视口 | 单次确认后回传当前修订的 JPEG。新增 turnaround 选项，按同一比例自左向右排列正面、右侧和背面，使用当前贴图 |
| `chromove_transform` | GET viewport，POST paint/model | 根据当前模型指纹、节点和枢轴执行世界空间平移、旋转、缩放，追加到现有变换历史 |
| `chromove_mesh` | POST paint/mesh-edit | 复制物体、镜像、阵列。镜像及阵列作用于该节点的首个网格图元 |
| `chromove_paint` | POST paint/commands | 按贴图槽独立新增填充层，可在一次写入内设置多个槽的颜色、金属度、粗糙度 |
| `chromove_layer` | POST paint/commands | 修改指定图层的可见性和不透明度，锁定层拒绝修改 |
| `chromove_decal` | POST paint/commands | 通过素材序号向指明的贴图槽添加 UV 贴花，素材编号排除选区 |
| `chromove_context`、`chromove_pattern`、`chromove_image` | 原对话与图像候选流程 | 查询目标、本地纹样、图像请求。图像服务需另行授权 |

## 调用约定

- 工具定义与参数校验在 `public/chromove-workbench-tools.mjs`。新增工具需要同时声明接收参数、显示的预览、工作台入口和回执测试。模型不给出工程路径、URL、脚本或任意命令。
- `agent-studio.mjs` 注册工具，`agent-dialog.mjs` 绑定会话与轮次。同一个调用 ID 重放原结果。同一时刻仅保留一个待处理操作，持续工作的会话可继续调用工具，默认连续 15 分钟无工具活动后超时。
- `public/chromove-dialog.mjs` 接收操作并显示进度。`public/chromove-workbench.mjs` 复核模式、可见性、工程、修订、选区、工作区和目标。写入前再次检查会话令牌。调用 `public/paint-ui.mjs` 中现有工程写入与刷新流程，写后重读场景。停止会阻止后续操作，已提交的写入通过工程撤销回退。
- 常规场景回执只含预定义枚举、布尔值、数字及数字数组。物体名称、文件路径和错误详情留在本机。额外的视图像素和网格测量需逐次确认，视图可能呈现用户的贴图内容。返回序号从 0 开始，界面贴图顺序从 1 开始。场景信息不含屏幕图像，模型不能据此判断作品的视觉质量。
- 用户输入与工程简报仍按原对话核对。支持看图的 Codex 模型可附一张参考图。核对页显示重新编码的 PNG，确认时校验尺寸和 SHA-256，图片不会写入会话记录。候选图像服务使用单独的审核流程。当前写入上限用于本轮场景工具，手动保存候选属于单独操作。

## 验证与后续

在 `workbench/console` 配置本地原生工具与浏览器后执行以下命令。

```sh
node --test tests/chromove-workbench.test.mjs tests/chromove-conversation.test.mjs tests/chromove-dialog.test.mjs tests/chromove-texture-intent.test.mjs tests/chromove-agent-connections.test.mjs tests/mesh-assembly.test.mjs tests/hard-surface.test.mjs
node tests/chromove-decal-cli-integration.mjs --assistant-scene
node tests/chromove-decal-cli-integration.mjs --assistant-textures
```

浏览器场景测试替换了模型回复，保留工作台实际工程、渲染、建模和撤销。固定的 24 个部件仅存在于测试文件。测试用例从常规新工程出发，依次执行组合建模、底座变换、跨槽上色、人工确认调整图层，验证去重、超限拦截和四步撤销。测试结束后工程会还原。

## 复杂造型的增量能力

仅引入 [Arachne 0.3.0 的曲线放样实现](https://github.com/AvroraCL/arachne/blob/cdb49b1ea4df014db58514769e835d4ecc8efe3d/workbench/console/mesh-loft.mjs)（GPL-3.0-only）。在上游实现上将固定细分限制替换为按可用内存检查。Chromove 通过 mesh-primitives.mjs 适配尺寸和工程操作栈。放样和表面距离计算使用工作台的 JS 网格工作线程。画笔与图层操作沿用 Rust agent-plan。没有增加上游运行时依赖。

每个放样部件指定 name、color、position、twist 和 sections。每个截面的 center 是相对部件原点的 XYZ，radii 是两个正半径。长度与 chromove_build 一致，twist 以度为单位。避免控制点重合、急转或半径过大造成自交。间距为零包含相交与相切，正间距也可能是包裹关系。该测量不自动移动部件。

建议先做主体，在贴图前用三视图核对比例、侧面厚度和连接位置。按需测量节点，补充连续曲面。依据实际节点与贴图槽对应关系选择目标，平面纹饰优先使用绘画层或贴花。调整后再次核对三视图。助手在参考图建模或调用放样、三视图后跟踪 modelReview。currentSheet 表示模型已通过 chromove_view_check 读出该修订三视图的随机码。读图码仅用于验证图片通道。模型对造型的判断仍需人工核实。后续写入使旧视图失效。是否采用各步由模型和使用者决定。

本地回归可运行 `node --test tests/chromove-model-review-additions.test.mjs` 和 `node tests/chromove-decal-cli-integration.mjs --assistant-loft`。后者需要带 agent-plan 的 Rust CLI、原生绘画组件和 Playwright 浏览器，模拟助手发令，工作台实际建模、测量、在次级贴图上绘制并撤销。

涉及外发、覆盖和写入外部目录的动作仍需明确授权。真实 5F 验收需从自然语言输入开始，不注入部件清单，分别核对自主选工具、造型质量、贴图结果、失败恢复和人工接管。
