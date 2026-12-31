## 0.2.4 · 涂装层与本机诊断

贴图组按资源扩展，单批仍须分批提交（每批最多 64 个底层绘制操作）。完整层列表用 ai run layer.list。超过 64 层请保留新版工作台。

ai stats 查询本机七天汇总，show 读取结构化详情，off 停用，on 启用，clear 清空。可选 ai stats show --save usage.json 新建导出。只统计到达工作台的 Rust AI 调用，外部耗时未知。

observe.model 的 size 控制画幅，textureSize 为采样上界，8192 意图最高按 4096 采样。exactTexture 为 true 时禁止降档。

# Chromove 0.2.4 · 视觉检查 / Visual inspection

## 工作台

在涂装、素材、建模与 UV、摄影工作区中使用「视图 → 视觉检查」。先保存正在编辑的笔画。查看画面时不需要连接 AI。选择模型、视口实帧、画布、UV 展开稿、单层或通道，按「拍摄」。素材工作区优先使用当前图像文档，其他工作区使用选定贴图组。选「整组」生成联系表，点缩略图后再点原图补拍局部。点击「设为基准」，关闭窗口修改后重开并选「复拍对照」。对照图按旧、新成对排列。基准按工程保存在当前浏览器。PNG 按钮可另存当前证据。

视口实帧取已完成的可见 3D 视口，大小受视口限制。模型下的「当前视口」用该相机在摄影棚重渲染，便于固定光照。视口实帧复拍前请恢复相机和布光。检查不到对应的已完成画面、修订改变或机位条件不同会报错。先核对模型朝向，可从「取景与布光」指定朝向、部件、斜光与透明底。批次内复用模型、贴图和渲染器。多贴图组会按纹理预算调整预览采样，记录在 textureSize。检查不会改写设计和最终导出精度。

在「候选与视觉 AI」填写主题及允许编辑的 UV 矩形，用空格分隔左、上、宽、高，均在 0 到 1 之间。按需填保护矩形、允许新层或修改当前选中层，再创建候选。遇共享 UV 请将相关保护面的 UV 足迹包含在保护框中。冲突项目跳过，手动工具保留原提醒流程。默认不连接模型。连接创作助手中支持看图的 Codex 后，单独授权一次最多三次视觉调用、两批编辑。会发送目标、可写层参数、局部范围、渲染与 UV，画面中可见的其他内容也会发送。需确认这些内容可以分享。不会检索个人库。中止后核对候选状态再继续。启动本机服务前设置环境变量 CHROMOVE_AI_OFF=1 可禁用内置视觉、对话与自动试稿，保留手动观察。该开关不限制其他独立进程的文件访问。

## Rust CLI 与外部 Agent

在完成更新并重启的 Windows 安装目录使用 PowerShell 7。下面的命令可独立选用。已经持有有效的图层会话 `$token` 时，直接修改不透明度。

```powershell
'{"opacity":0.6}' | .\Chromove-CLI.cmd ai run layer.opacity --session $token --stdin
```

需要接上本机工作台时用 `ai connect`。如果有多个目标，请用明确的工程 ID 和图层 ID。已有明确目标时无需先查目录或看完整说明。不要根据名称或最近使用时间猜测目标。下面的变量代表用户授权的目标和返回的会话。

```powershell
.\Chromove-CLI.cmd ai connect
.\Chromove-CLI.cmd ai connect --project $projectId --layer $layerId
.\Chromove-CLI.cmd ai find 面を選択
.\Chromove-CLI.cmd ai describe surface.unwrap
```

工作台未启动时，`ai find 环绕` 和 `ai describe surface.unwrap` 可查询本机目录。离线结果中 `authorized:false` 表示没有取得工程授权。已保存选区的长度环绕使用 `{"selectionId":"<selectionId>","mode":"hull"}`，仅预览用 `surface.preview`，创建稿件用 `surface.unwrap`。绕指定轴展开用 `wrap`。曲面框请从工作台的表面选择进入。

`ai` 和 `visual` 均不接受 `--brief`、`--limit`。默认已返回精简结果。旧离线命令可用 `--brief`，`layout --islands` 可用 `--limit 20`。查询 UV 三角面时使用动作输入 `{"offset":0,"limit":64}`。素材导入可直接沿用返回的 `asset` 和 `revision`。普通 JSON 上传保留 `document.revision`，PNG 与 JSON 上传均可选 `?receipt=1`。

一组相关改动可以一次提交。只有支持原子编辑的动作可放入此组，批内可用 `$名称` 引用前面创建的对象。需要保留独立提交时使用 `edit.sequence` 并检查停止位置。

```powershell
'{"steps":[{"action":"layer.fill","as":"band","args":{"name":"Band","color":"#174777"}},{"action":"layer.opacity","args":{"id":"$band","opacity":0.6}}]}' |
  .\Chromove-CLI.cmd ai batch --session $token --stdin
```

多步操作可保持 `ai pipe` 打开，逐行输入 UTF-8 JSON 并读取每行结果。举例来说，读取 UV 和贴图组可以在同一连接中完成。

```powershell
@(
  '{"name":"uv.second","input":{"node":0}}'
  '{"name":"material.list"}'
) | .\Chromove-CLI.cmd ai pipe --project $projectId
```

只需要看效果时可直接观察。先看返回的实际图像，多视角时优先打开合图。需要辨认接缝、细字时可指定局部 `crop` 或精细预览尺寸 `size`。默认预览 1024，展开稿制作精度独立设置。受管图像可能过期。回执、文件名和摘要无法代替看图。

```powershell
'{"views":["front-left","front-right"]}' | .\Chromove-CLI.cmd ai observe --session $token --stdin
```

批处理脚本会解释部分符号。带引号或中日文的内容优先使用 UTF-8 标准输入。不要把会话令牌存入共享文件。写入超时先按原 requestId 查询 `project.receipt`。提交已成功时只重试失败的观察。人工接管、修订变化、服务重启后核实当前状态再继续。个人库、图片外发、付费和受保护区域保留原有授权。

**English.** Run known actions directly with `ai run`. Use `ai connect` to resolve an unknown target, `ai find` for short queries or `ai describe` for a single action. Use `ai batch` for related edits and `ai pipe` for dependent calls. Open the image returned by `ai observe` when judging a result.

**日本語。** 操作が分かっていれば `ai run` で直接実行できます。接続先の確認には `ai connect`、操作の検索には `ai find`、引数の確認には `ai describe` を使います。まとめて編集する場合は `ai batch`、連続操作には `ai pipe`、仕上がりを確認するときは `ai observe` で得た実際の画像を開きます。

## 兼容入口 visual

**EN**  Offline catalog matches grant no access. Use `ai find hull` for `mode:"hull"` and `surface.preview` for a read-only check. Both CLI entry points reject `--brief` and `--limit`. Use `--brief` for legacy offline commands and `--limit` for `layout --islands`.

**JA**  オフライン検索では編集権限は付与されません。`ai find 船体展開` で `mode:"hull"` を確認できます。プレビューは `surface.preview` です。`ai` と `visual` は `--brief` と `--limit` に対応していません。`--brief` は従来のオフライン操作、`--limit` は `layout --islands` で使います。

从已启动桌面的当前更新槽进入 workbench/console，使用 Node 24。若安装提供统一启动器，可用 Chromove-CLI.cmd visual 替换下例中的 node visual-cli.mjs。旧宿主的原生 CLI 保持可用。用视觉检查页标出的工程 ID 和服务端口。已知命令可直接运行，帮助完全离线。

```text
node visual-cli.mjs run layer.opacity PROJECT --port PORT --session TOKEN --json '{"opacity":0.6}'
node visual-cli.mjs run uv.second PROJECT --port PORT
node visual-cli.mjs run observe.model PROJECT --port PORT
node visual-cli.mjs pipe PROJECT --port PORT
```

PowerShell 7 可直接用上述引号。也可把 UTF-8 JSON 送入 --stdin 或 --input -。旧的 --input FILE 仍然可用。查找工具可用 find UV2 或 describe surface.unwrap。内置助手用 chromove_call 直接调用已授权的动作。各工具可独立使用。

连续操作时，pipe 逐行读取 JSON 并逐行返回结果。下面两行示例绑定目标并修改一次透明度。

```jsonl
{"name":"session.open","input":{"id":"LAYER_ID","slot":"Turret"}}
{"name":"layer.opacity","input":{"opacity":0.6}}
```

可按需在同一连接传入 {"name":"surface.unwrap","use":["selectionId"]}，复用上一次 surface.select 的选区。已有 ID 可直接写入 input。studio.select、studio.cut、studio.paste 在同一会话内操作画布。studio.viewport 仅用于已授权的工作台视口。design.styles、design.theme、design.tile、design.repeat 可分别用于全局样式、贴花组合、纹理平铺与沿路径排列。

连接绑定单个工程，空闲 15 分钟或输入结束时释放自己打开的会话，保留桌面服务。服务端会话空闲 30 分钟失效。--detail 查看完整结果。观察返回的 file 指向短期受管图片，优先打开联系表，按需取单张。需要永久副本时显式使用 --out。只看效果时无需写入工程。研发诊断仅按用户指定的问题单独进行。

本机文件命令使用同一 --port PORT。open FILE.arcd 打开副本，import-glb FILE.glb --material 0 导入模型，check-glb FILE.glb 检查结构，附加 --save NEW.glb 可展开到新文件。attach-glb FILE.glb PROJECT --revision N 给平面工程添加首个模型。run export.backup PROJECT --revision N --save NEW.arcd 把工程写入新路径。文件冲突可用 run job.status PROJECT --json '{"jobId":"ID"}' --save NEW.arcd 取回同一任务。游戏包用 export.game 发起请求，设计师打开或重开游戏涂装导出页核对设置并确认。用 export.status 传 ticket 查询，failed 时可用 export.retry 重新请求。download_requested 表示已请求下载，落盘结果以实际文件为准。请求随修订变化、服务重启或 30 分钟超时失效。确认前可用 export.withdraw 撤回。export.game 的 kind 可设为 template 或 inspect。export.request 可指定 image、boards、maps、pbr、package。在对应的导出页选择内容并确认。完整交付返回 submitted 与 jobId 后用 job.status 继续查询。

import-folder DIR --port PORT 从指定目录解析模型及引用文件。多个模型时用 --model 指定扫描结果里的相对名。mask.save 可指定 asset 将已有 PNG 设为目标层蒙版。studio.viewport 的 clearPin 和 resume 分别清除 UV 标记和返回已配对的当前工程，不切换到其他工程。

也可单次提供 id 和 revision，无需会话。首次连接只需 session.open，或用 project.status 查版本与授权概况。layer.select 绑定稳定 ID，和 GUI 临时选中状态分开。遇修订冲突核实更改后，用 session.sync 传当前 revision 并重新选择。接管、切换项目或重启后重新连接。请求未明用 project.receipt 传 key 查询原 requestId。重要写入可自带 UUID。近期回执在本次服务中有界缓存，批编辑另保留最近 64 次工程回执。失效后先查现状，禁止盲目重写。

原子编辑 edit.batch 输入示例

```json
{"revision":2,"steps":[{"action":"layer.fill","as":"band","args":{"name":"Band","color":"#174777"}},{"action":"layer.opacity","args":{"id":"$band","opacity":0.6}}]}
```

Only actions marked atomic can be grouped in edit.batch. Refer to prior objects by $alias. Use edit.sequence for separate commits and jobs. Check results and skipped steps after a stop. Use history.undo only at a verified revision. Attach observe to a write or capture separately. Ordinary views default to 1024. Choose 4096 for fine placement. Use --out to download verified PNG files. A successful write with observation.retry requires capture only. A receipt or checksum does not establish a visual judgement. Candidate rounds are optional. Review actual images before a separate decision. Handoff actions require human interaction. The assistant exposes only its authorized subset. No action grants consent to share images or access a personal library.

### Coordinates and optional tools

For surface.project pass a projector with center, normal, up, size, depth and rotation. The default is the workbench frame with Z up. Use coordinates "gltf" for Y-up registered model vectors. A glTF front normal [0,0,1] maps to [0,-1,0]. For surface.place a rectangular panel mapped across a square can require uvScale [1,2]. Verify with a model view when judging the result. surface.unwrap uses a saved selectionId with default working resolution 4096, independent of preview size.

Use scene.list for registered names and node indices. Collections use source names. Mesh operations use node indices and, where required, primitive selections. Destructive operations require human review. For live viewport.controls and viewport.observe run the existing native ui connect command for the project and open its single-use local link. Use the existing ui disconnect command to end it.

## Legacy visual commands

Run with Node 24 in the active workbench/console directory. On a patched desktop use the active update workspace, not a stale bundled directory. Start the workbench first. Find the project ID and port in the Visual inspection footer. Use the port of the same local project service. The default is 8766. The optional CHROMOVE_PORT variable supplies a different port. Replace PROJECT and PORT below. Requests are UTF-8 JSON files.

```text
node visual-cli.mjs --help
node visual-cli.mjs round PROJECT --port PORT
node visual-cli.mjs catalog --input search.json
node visual-cli.mjs observe PROJECT --port PORT --input shot.json --out evidence
node visual-cli.mjs observe PROJECT --port PORT --live --input shot.json
node visual-cli.mjs history PROJECT --port PORT
node visual-cli.mjs cancel PROJECT --port PORT
node visual-cli.mjs round PROJECT --port PORT --input round.json
```

Default observe uses a local, project-bound renderer in the service (Edge on Windows). It blocks external requests and is released on project switch or after 90 seconds idle by default. Pass --temporary to observe for a one-shot private browser. Run node visual-cli.mjs release PROJECT --port PORT to stop queued or active private capture and release the page. Set CHROMOVE_BROWSER to a compatible browser executable if necessary. For an existing viewport use the Rust CLI's ui connect flow, open its one-time local link, then use --live. Cancel targets the live tab. Without --out only the receipt comes back over CLI. Files saved by --out are SHA-256 checked. The service retains up to 120 frames or 512 MiB per project in its visual-evidence directory. Copy important evidence before eviction. Project history records IDs and reasons, not the full PNGs.

### 连续创作 / Batch editing / まとめて編集

Use `node visual-cli.mjs work PROJECT --port PORT --stdin` from this directory. HTTP clients can POST the same JSON to `/api/projects/PROJECT/work` on the same authorized loopback service with X-Arachne-Client set to arachne-cli and Content-Type application/json. No desktop project switching or separate service required. Work is unavailable with AI disabled. Manual editing and local inspection stay available. The Rust CLI remains the entry for native operations.

1. Read once if needed. Omit --input for layers, locks and revision. Use `{"since":7}` for a delta. Replace example IDs and revisions with verified values. Use a new unique requestId per change.
2. To set an opacity, send `{"revision":7,"requestId":"edit-1","operations":[{"op":"update","id":"LAYER","patch":{"opacity":0.6}}]}`. Batch known edits in order. For another texture use `{"op":"textureSet","name":"Port","edit":{"op":"update","id":"OTHER","patch":{"text":{"color":"#ffffff"}}}}`. The primary stack is implicit. Keep surface preview tokens and protected scopes. Use scoped tools for constrained areas. No image is requested by default. An undo applies to the returned revision only.
3. For design, inspect a current trusted render or send `{"revision":8,"observe":{"forward":"+z","views":["front","front-left","front-right"],"textureSize":1024,"size":1024}}`. Check heading and permissions first. Keep routine views at 1024. Reserve textureSize 4096 for precise placement or detail inspection. A 1024 preview does not change the source or export. Repeat a comparison at its original settings. Open the PNG at the local contact URL or add --out evidence. Request individual frames only as needed.
4. For an optional variant, create a candidate and apply a group in one transaction. Example request for a blank, authorized Hull texture follows.

```json
{"round":{"action":"begin","goal":"Keep the number clear of the visor","revision":8,"requestId":"trial-1","scope":{"slot":"Hull","allowAdd":true},"edits":[{"type":"shape","shape":"rect","name":"Band","rect":[0.1,0.5,0.5,0.04],"color":"#ff7733","material":{"roughness":0.4,"metallic":0.1}},{"type":"text","text":"63","rect":[0.36,0.2,0.35,0.24],"color":"#ffffff"}]},"observe":{"before":["FRONT","LEFT","RIGHT"]}}
```

5. Open the comparison. Check warnings, skipped edits, seams and readability. Only if the number is obscured, for example, move it and compare with the new frame IDs. Use `{"round":{"action":"apply","roundId":"ROUND","revision":9,"requestId":"fix-1","edits":[{"type":"update","id":"NUMBER","rect":[0.23,0.2,0.3,0.24]}]},"observe":{"before":["NEW_FRONT","NEW_LEFT","NEW_RIGHT"]}}`. After inspection choose keep, pause or undo in a separate request, e.g. `{"round":{"action":"undo","roundId":"ROUND","revision":10,"requestId":"undo-1"}}`. Check preserved IDs for intervening edits. Keep the last unchanged verified evidence.
6. On disconnect query `{"requestId":"edit-1"}` for direct writes or `{"round":{"action":"status","requestId":"trial-1"}}`. Missing or expired receipt requires reconciliation. Never blindly retry. If write is committed and observation.error is present, request only observe at the confirmed revision. outputError refers to file saving. Use the history command to retrieve evidence. Inspect warnings and request alternative angles explicitly. No substitute qualifies as the original camera.


### Observation request

```json
{"kind":"model","vehicle":"ground","forward":"+z","views":["front","front-left","front-right","player"],"size":1024,"points":[[0.5,0.5]],"regions":[{"kind":"text","rect":[0.54,0.41,0.12,0.07],"surface":"Hull","slot":"Hull","layerId":"LABEL_ID"}]}
```

Use air, ground, sea or generic. Views include left/right, front/rear, top/bottom, front-left/front-right, rear-left/rear-right, player and current. Use {"view":"custom","yaw":30,"pitch":20,"lens":60} inside views, or a named object with a recorded camera. Save any combination as JSON. Model heading uses a supplied forward/up axis, a remembered heading or a fallback. Verify ambiguous models. The first response contains bounds, subjects and poseChoices. Use subject for part framing and poses such as [["PART",25,0,0]] for a movable part. Set transparent to true or lighting to "edge" to inspect finishes. Set crop to [left,top,width,height] in normalized screen coordinates and size to 2048 or 4096 for a detail. Supported sizes are 512, 1024, 2048 and 4096. Use up to 12 views per call.

- {"kind":"studio"} captures the completed preview in the open photo, grading or artboard workspace at preview resolution. Use --live.
- {"kind":"viewport"} uses the live viewport. Use --live.
- {"kind":"canvas","documentId":"ID"} selects an image document. Omit documentId to inspect a texture set.
- {"kind":"layer","layerId":"ID","textureSet":"Hull"} isolates one layer. For artwork supply documentId instead of textureSet.
- {"kind":"uv","uvGuide":true} adds outlines. Select an unfolded design with documentId.
- {"kind":"channel","channel":"roughness"} also supports color, metallic, normal, height, emission, alpha and ao.
- {"before":["FRAME_ID"]} reshoots source frames at matching settings and makes a comparison. Use individual frame IDs, not the contact ID.

Inspect the actual PNGs. Report unreviewed images explicitly. Metrics describe a sample of up to 384 pixels on the long edge, including background unless transparent. They include a palette, luma statistics, edge density and centroid, a 4×4 grid, and a change box for matched views. The delta counts pixels changing by over five channel levels. Annotations use normalized screen boxes supplied by the caller. Text size estimates describe that rectangle. Five horizontal rays check geometric occlusion and UV discontinuities. They cannot prove glyph boundaries, actual alpha visibility or the contribution of each layer. Points return visible stack candidates. Treat every hint as optional. Verify on both close and distant views before adjusting the editable source.

### Candidate workflow

Read status, establish the authorized UV scope and start a separate plan. Use a unique requestId per action, replay the identical body only after an interrupted request. Replace all example revisions and identifiers with actual receipts. When a visual decision is needed, inspect the current render or a matched comparison.

```json
{"action":"start","goal":"Readable route number","scope":{"slot":"Hull","rect":[0,0,1,1],"protectedRects":[[0.8,0,0.2,1]],"allowAdd":true,"layerIds":[],"assetIds":[]},"revision":0,"requestId":"trial-1"}
```

```json
{"action":"apply","roundId":"ROUND","revision":1,"requestId":"trial-2","reason":"Leave the right edge clear","edits":[{"type":"shape","shape":"bands","rect":[0.1,0.2,0.3,0.08],"color":"#ee6611"},{"type":"text","text":"27","rect":[0.12,0.33,0.2,0.16],"color":"#ffedcf","font":"plexMono"}]}
```

- Edit by {"type":"update","id":"LAYER","rect":[0.2,0.3,0.2,0.16]}. Text supports text, color, rotation, mirrorX and mirrorY. New shapes include rect, ellipse, ring, bands, ticks, chevron, frame, plate and arrow. Use position "bottom" for background additions.
- Search bundled elements with {"query":"number"}. Add {"type":"element","element":{"id":"builtin.industrial.plate-01","version":1},"values":{"serial":"A-7"},"rect":[0.1,0.1,0.6,0.15]}. Supported nodes become editable masks and text. Unsupported fonts, complex paths or oversized batches can be rejected. Use sourceHan, plexMono or a bundled font key from public/element-fonts.mjs. Image placement requires type "image" and image set to a project asset ID authorized at start.
- Read skipped entries. Locked, linked, changed or unauthorized layers may be refused. The scope covers this round interface. Do not route edits through unrelated commands to bypass it. Use the existing surface-design agent for analysis and projection previews. This editor writes UV footprints, not arbitrary 3D face selections.
- POST pause, takeover, resume, keep, undo or evidence with roundId, revision and requestId. Supply evidence as {"id":"FRAME_ID","view":"front-left","revision":2,"note":"..."} on the matching revision. Each accepted command advances revision. After a manual change verify status and explicitly resume. Undo preserves changed layers. Do not assume a task is complete after interruption.

### Local service

Use X-Arachne-Client: arachne-cli and application/json for local command requests. POST /api/projects/PROJECT/visual/round handles the round bodies above, including {"action":"status"}. POST /api/projects/PROJECT/ui/run with {"action":"observe","options":{...}} uses the connected workbench. GET /api/projects/PROJECT/visual lists receipts. Append /FRAME_ID for the record or /FRAME_ID?png for image bytes. Bind requests to an explicitly authorized project. Never forward local screenshots to a provider without permission.
