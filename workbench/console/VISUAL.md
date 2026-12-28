# Chromove 0.2.2 · 视觉检查 / Visual inspection

## 工作台

在涂装、素材、建模与 UV、摄影工作区中使用「视图 → 视觉检查」。先保存正在编辑的笔画。查看画面时不需要连接 AI。选择模型、视口实帧、画布、UV 展开稿、单层或通道，按「拍摄」。素材工作区优先使用当前图像文档，其他工作区使用选定贴图组。选「整组」生成联系表，点缩略图后再点原图补拍局部。点击「设为基准」，关闭窗口修改后重开并选「复拍对照」。对照图按旧、新成对排列。基准按工程保存在当前浏览器。PNG 按钮可另存当前证据。

视口实帧取已完成的可见 3D 视口，大小受视口限制。模型下的「当前视口」用该相机在摄影棚重渲染，便于固定光照。视口实帧复拍前请恢复相机和布光。检查不到对应的已完成画面、修订改变或机位条件不同会报错。先核对模型朝向，可从「取景与布光」指定朝向、部件、斜光与透明底。批次内复用模型、贴图和渲染器。多贴图组会按纹理预算调整预览采样，记录在 textureSize。检查不会改写设计和最终导出精度。

在「候选与视觉 AI」填写主题及允许编辑的 UV 矩形，用空格分隔左、上、宽、高，均在 0 到 1 之间。按需填保护矩形、允许新层或修改当前选中层，再创建候选。遇共享 UV 请将相关保护面的 UV 足迹包含在保护框中。冲突项目跳过，手动工具保留原提醒流程。默认不连接模型。连接创作助手中支持看图的 Codex 后，单独授权一次最多三次视觉调用、两批编辑。会发送目标、可写层参数、局部范围、渲染与 UV，画面中可见的其他内容也会发送。需确认这些内容可以分享。不会检索个人库。中止后核对候选状态再继续。启动本机服务前设置环境变量 CHROMOVE_AI_OFF=1 可禁用内置视觉、对话与自动试稿，保留手动观察。该开关不限制其他独立进程的文件访问。

## CLI / Agent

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

The default renderer opens a temporary headless Edge tab on Windows, blocks external requests, and closes after capture. Set CHROMOVE_BROWSER to a compatible browser executable if necessary. For an existing viewport use the Rust CLI's ui connect flow, open its one-time local link, then use --live. Cancel targets the live tab. Without --out only the receipt comes back over CLI. Files saved by --out are SHA-256 checked. The service retains up to 120 frames or 512 MiB per project in its visual-evidence directory. Copy important evidence before eviction. Project history records IDs and reasons, not the full PNGs.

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

Read status, establish the authorized UV scope and start a separate plan. Use a unique requestId per action, replay the identical body only after an interrupted request. Replace all example revisions and identifiers with actual receipts. Keep before images, inspect renders after every change, and act on what changed.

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
