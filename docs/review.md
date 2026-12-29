# 成品回读与工程迁移 · Inspect skins and move projects

## 成品回读

在「导出 → 游戏涂装 → 成品回读」选择一个目录或 ZIP，里面应有一份 BLK 和实际 DDS。目录只读。要核对内容，请另选独立生成的对照 ZIP 和绑定 JSON。绑定可按以下结构提供，节点编号以当前模型为准。

```json
{
  "side": 4096,
  "textureSets": [{
    "slot": "Hull",
    "receiverNodes": [0, 2],
    "sources": {"color": "Hull_c", "material": "Hull_n"},
    "expected": {"color": "Hull_c.dds", "material": "Hull_n.dds"}
  }]
}
```

缺少独立对照时只能检查结构与已有绑定。展开每行查看各级 mip、差异包围框、首个差异像素和通道计数。压缩包应使用同样的编码参数。DXT5 另比较原始压缩块。预览面向同尺寸方形贴图和地面 WT 通道。模型对照使用顶级贴图，显示用 mip 由 GPU 生成。节点是定位线索，无法确定具体三角形。检查不安装文件，也不验证游戏内显示。

在 workbench/console 下用 Node 24 运行以下命令。首尾参数均接受目录或 ZIP。发现文件问题返回 1。自动化应另检查 verified 为真，避免把结构通过当作内容已核实。

```sh
node skin-check.mjs output.zip binding.json reference.zip
```

## 工程迁移

在「导出 → 工程 → 资源与迁移」展开查看使用资源的对象。缺失 PNG 时选择相同内容的原件。系统按 SHA-256 核对，拒绝覆盖。先确认清理的缓存总量，清理影响全部工程可重建的贴图缓存。按需勾选观察图，再生成个人迁移 ZIP。新位置导入后检查模型、字体与母版，另存并重做一次成品对照。

- 本地接口 GET `/api/projects/{id}/dependencies` 返回修订、引用和缓存预估。POST `/api/projects/{id}/dependencies/{sha256}?revision={revision}` 接受原始 image/png。使用现有工作台或受控客户端身份，遇到 409 时重新读取状态。
- 个人包可包含模型、工程素材以及所选观察图，最多 12 张共 8 MiB。字体文件、个人库目录、成品和缓存不会自动附带。发送前确认分发权。视觉试稿授权涵盖画面中的私有素材，停止后续请求需重新确认。外部客户端不能直接浏览或导入个人库。

## English quick start

In game skin export, select **Inspect skin**. Open a folder or ZIP with one BLK and its DDS files. Add independent bindings and a reference ZIP before relying on content checks. Match compression settings. Expand a row for mip, channel and block differences. Model preview uses the top mip and WT ground packing. It does not check the game client.

Open **Dependencies** in project export. Expand a resource to see references. Restore a missing PNG using an identical original. Clearing the rebuildable cache affects all projects. Select observations before exporting a personal ZIP. Check fonts, reopen in a new location and compare another export. Only share files and screenshots you have permission to distribute.
