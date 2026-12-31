// One entry per release. Shared by the welcome dialog, signed patch and release notes.
import {DISPLAY_VERSION} from './app-version.mjs';
export const releaseVersion=DISPLAY_VERSION.replace(/-dev$/,'');
export const guideKey='chromove.whats-new.'+releaseVersion;
const releases={
 '0.2.4':[
  ['preview','继续叠加涂装图层','同一贴图组可超过 64 层，容量取决于资源。超过 64 层的工程请用新版打开。','Keep adding paint layers','Paint stacks can exceed 64 layers as resources allow. Open larger stacks with the new version.','塗装レイヤーを追加','リソースに応じて同じセットに 64 層を超えて追加できます。大きなスタックは新版で開いてください。'],
  ['preview','查看调用统计和采样档位','ai stats 可查本机汇总，off 停用，clear 清空。模型预览反馈实际采样，精确模式不降档。','Local usage and texture sampling','Use ai stats for local totals, off to disable and clear to reset. Model previews report sampling. Exact mode never falls back.','ローカル統計と解像度','ai stats で集計を表示し、off で停止、clear で消去します。モデルの実際の解像度を表示し、厳密指定時は下げません。'],
  ['surface','查找路径和展开工具','Rust CLI 的 ai find 贝塞尔 可查画布曲线示例，ai find 环绕 可查展开参数。工作台关闭时也能检索。','Find paths and unwrap modes','Use ai find bezier for a canvas curve example or ai find hull for unwrap settings. Both searches work offline.','パスと展開方法を検索','Rust CLI の ai find ベジェ曲線 で作例を、ai find 船体展開 で展開の引数を確認できます。オフラインでも検索できます。'],
  ['preview','接续编辑与复用素材','按工程和图层 ID 接续编辑。导入 PNG 后可直接使用返回的素材 ID 和修订号。','Resume edits and reuse assets','Continue with project and layer IDs. Reuse the asset ID and revision returned when you import a PNG.','編集の再開と素材の再利用','プロジェクトとレイヤーの ID で編集を続けられます。PNG 読み込み時の素材 ID とリビジョンを再利用できます。'],
  ['preview','共享 UV 预览','修复 1024 和 2048 预览中共享 UV 区域的文字和色带消失问题。显式保护仍然有效。','Preview shared UVs','Text and stripes on shared UVs now appear in 1024 and 2048 previews. Explicit protection still applies.','共有 UV のプレビュー','1024 と 2048 のプレビューで共有 UV 上の文字や帯が消える問題を修正しました。指定した保護は維持されます。'],
  ['preview','查看交付检查结果','已知绑定的矩形 DDS 可在模型上回看。文件解析、内容对照与模型比对分别显示，游戏效果仍需在客户端确认。','Review an export','Preview rectangular DDS textures with known bindings on the model. Parsing, content checks and model comparisons are reported separately. Verify in-game results in the client.','出力結果を確認','割り当てが分かる長方形の DDS をモデル上で確認できます。解析、内容照合、モデル比較の結果を個別に表示します。ゲーム内の表示はクライアントで確認してください。']
 ],
 '0.2.3':[
  ['preview','直接编辑','Rust CLI 可找到本机工作台，按图层 ID 连续编辑。用 ai find 搜索动作，按需查看参数。','Direct editing','The Rust CLI locates the running workbench and edits layers by ID. Use ai find to look up actions as needed.','直接編集','Rust CLI で起動中のワークベンチに接続し、レイヤー ID を指定して連続編集できます。操作は ai find で検索できます。'],
  ['preview','按需观察','复用相同视角的有效画面。常规预览 1024，精细布置可选 4K。导出精度保持不变。','Review on demand','Reuse current views. Preview at 1024 or choose 4K for precise placement. Export resolution stays unchanged.','必要なときに確認','同じ条件の画像を再利用します。通常は 1024、細かな配置には 4K を選べます。出力解像度は変わりません。'],
  ['surface','跨板改稿','在表面选择中预览写入范围，核对共享 UV 和受保护层。用母版同步调整两块板上的编号。','Edit across panels','Preview affected surfaces, shared UVs and protected layers. Edit a master to update numbers on linked panels.','パネルをまたぐ編集','書き込み範囲、共有 UV、保護レイヤーを確認し、マスターから複数のパネルの番号を更新できます。'],
  ['preview','导出与回读','可接收导出请求，确认内容后再生成文件。用绑定清单和基准包对照 BLK、DDS 和模型画面。','Export and inspect','Review requested exports before creating files. Use bindings and a reference to compare BLK, DDS mip levels and model views.','出力と確認','依頼内容を確認してから出力できます。割り当てと基準データで BLK、DDS、モデルを比較できます。'],
  ['update','资源与迁移','在导出工程中查看引用，补回缺失的原图。只勾选需要随工程带走的观察图。','Dependencies','Check references in project export, restore missing originals and select the observations to carry with your project.','リソースと移行','プロジェクトの出力画面で参照を確認し、欠けた元画像を復元できます。移行する観察画像だけを選択してください。']
 ],
 '0.2.2':[
  ['preview','视觉检查','打开「视图 → 视觉检查」，观察模型、画布和贴图。选择载具方向和机位，批量拍摄或放大局部。','Visual inspection','Open View → Visual inspection to review models, canvases and textures. Choose a heading and cameras for a contact sheet or detail view.','ビジュアルチェック','「表示 → ビジュアルチェック」でモデル、キャンバス、テクスチャを確認。向きと視点を選び、一覧や細部を撮影できます。'],
  ['surface','同机位对照','设为基准后改稿，再按相同参数复拍。查看明度、细节分布和差异位置。所有检查可离线使用。','Matched comparisons','Set a reference and reshoot after editing. Check luminance, detail distribution and where pixels changed, even offline.','同じ視点で比較','基準を設定し、編集後に再撮影。明るさ、細部の分布、変更箇所をオフラインでも確認できます。'],
  ['update','可接手的候选方案','在视觉检查中限定可写范围。可暂停、接手、保留或整轮撤销。视觉 AI 需要单独授权，手动创作不需要连接。','Editable candidates','Limit the editing area in Visual inspection. Pause, take over, keep or undo the round. Vision AI requires permission. Manual work remains offline.','編集できる候補','ビジュアルチェックで編集範囲を指定。一時停止、引き継ぎ、採用、一括取り消しができます。画像を AI に送るには許可が必要です。手動操作には接続不要です。']
 ],
 '0.2.1':[
  [
    "surface",
    "曲面框与 UV 再展开",
    "在「表面选择」中选「曲面框」，拖动手柄调整范围，按 Enter 预览 4K 展开稿。",
    "Surface Box and UV unwrapping",
    "In Surface Selection, choose Surface Box. Drag the handles and press Enter for a 4K preview.",
    "曲面ボックスと UV 再展開",
    "「面選択」で「曲面ボックス」を選び、ハンドルで範囲を調整。Enter で 4K 展開図を確認できます。"
  ],
  [
    "preview",
    "拖动更顺畅，停笔后看清细节",
    "4K 贴图先显示 1024 预览，空闲时细化到 2048 和 4096。复杂投影停笔后按原精度合成。",
    "Smoother dragging and sharper previews",
    "4K previews start at 1024 and refine to 2048 and 4096. Complex projections settle at full resolution.",
    "ドラッグと高精細プレビュー",
    "4K テクスチャは 1024 から 2048、4096 へ段階的に表示。複雑な投影は操作後に原寸で合成します。"
  ],
  [
    "erase",
    "直接擦除贴花和图片",
    "按 E 用蒙版擦除。要删除一块区域，按 Shift+L 圈选，Enter 闭合，再按 Delete。原图保留。",
    "Erase decals and images without changing the original",
    "Press E to erase with a mask, or use Shift+L to draw a polygon, Enter to close it and Delete to erase.",
    "デカールと画像の消去",
    "E でマスク消去。範囲指定は Shift+L で囲み、Enter で閉じて Delete で消去。元画像は残ります。"
  ],
  [
    "elements",
    "图形库直接贴放",
    "编号、色带和装饰可以直接贴到模型上，也能存为可调预设。个人库可按需授权 AI 检索与组合。",
    "Place elements directly on the model",
    "Place numbers, bands and motifs, or save editable presets. You can let AI search and combine personal elements.",
    "図形ライブラリから直接配置",
    "番号や帯、装飾を直接配置し、編集可能なプリセットに保存できます。個人ライブラリの AI 利用は任意です。"
  ],
  [
    "panels",
    "长幅设计与参考线",
    "整图导入后可分区编辑、预览全幅并贴为新图层。展开稿默认隐藏蓝色参考线，按需开启。",
    "Wide designs and guides",
    "Import one wide image, edit sections and apply as a new layer. Blue guides start hidden and can be toggled on.",
    "長尺デザインとガイド",
    "画像全体を読み込んで区画ごとに編集し、新規レイヤーとして適用できます。青いガイドは初期状態で非表示です。"
  ],
  [
    "camera",
    "摄影棚新增姿态和航迹控制",
    "模型保留分件和轴心时，可转动炮塔、调整炮管俯仰。镜头支持移轴，海面可调艏浪和尾流。",
    "Part poses, lens shift and wakes",
    "Rotate turrets and tilt barrels on models with separate parts and pivots. Adjust lens shift, bow waves and wakes.",
    "パーツの姿勢、レンズシフト、航跡",
    "パーツと回転軸があるモデルでは砲塔や砲身の角度を調整できます。レンズシフトと船首波、航跡にも対応。"
  ],
  [
    "update",
    "在工作台内获取新版",
    "打开「设置 → 检查更新」。同系列只下载差异文件，跨系列可下载完整包，确认后在原路径安装。",
    "Get updates in the workbench",
    "Open Settings → Check for updates. Patches download changes only. Major upgrades install in place after confirmation.",
    "アプリ内で更新",
    "「設定 → 更新を確認」で差分を取得。メジャー更新は確認後に完全版を同じ場所にインストールします。"
  ]
]
};
export function releaseFor(version,lang='zh-CN'){
 const i=lang==='ja'?5:lang==='en'?3:1;
 return (Object.hasOwn(releases,version)?releases[version]:[]).map(row=>({icon:row[0],title:row[i],text:row[i+1]}));
}
const details={
 '0.2.4':{
  intro:'适用于 Windows x64 的 0.2.0 至 0.2.3。请先备份工程，在设置中检查更新，下载后重启。',
  tips:'目录查询不授予工程权限。提交结果不明确时可用原请求号查询 project.receipt。设置中可重新打开本次更新和新手教程。'
 },
 '0.2.3':{
  intro:'适用于 Windows x64 的 0.2.0、0.2.1 和 0.2.2。保存工程后从设置检查更新，安装后重启。',
  tips:'共享 UV 可能同时影响多个表面。请先检查预览并备份工程。回读不验证游戏客户端显示，迁移包可能包含私有素材。'
 },
 '0.2.2':{intro:'适用于 0.2.0 和 0.2.1。保存工程后从设置检查更新，或在更新面板导入离线 .arcpatch，重启生效。',tips:'局部检查不改变输出尺寸。视觉建议仅供参考。请在接受候选前核对共享 UV 和重要表面。'},
 '0.2.1':{
  intro:'已安装 0.2.0 的用户可从「设置 → 检查更新」获取增量补丁。请先保存工程，更新后重启。离线安装时，在同一面板选择「导入离线更新」，打开 .arcpatch 文件。',
  tips:'展开稿中，单击可显示轮廓，Shift 单击可切换结构线。共享同一个原 UV 像素的多个面仍会同步变化。拖动中的预览与停笔后的 4K 结果可能略有差异。\n\n更新说明与教程支持中文、英语和日语。按 Esc 关闭，之后可从设置重新打开。'
 }
};
export function releaseCopy(version){
 const rows=releaseFor(version);
 for(const lang of ['zh-CN','en','ja']){
  const items=releaseFor(version,lang);
  if(!items.length||items.some(x=>!x.title?.trim()||!x.text?.trim()))throw Error('Missing release notes for '+version+' · '+lang);
 }
 const title='Chromove 随形布色 '+version+' · Windows x64';
 return {
  summary:[title,details[version]?.intro,rows.map(row=>'• '+row.title+'\n'+row.text).join('\n\n')].filter(Boolean).join('\n\n'),
  markdown:['# '+title,details[version]?.intro,...rows.map(row=>'## '+row.title+'\n\n'+row.text),details[version]?.tips&&'## 使用提示\n\n'+details[version].tips].filter(Boolean).join('\n\n')+'\n'
 };
}
