import {labels} from './workbench-translations.mjs';

export const defaultLanguage='zh-CN';
const valid=lang=>['zh-CN','en','ja'].includes(lang);
const key='chromove.ui.language.v1';
const desktop=window.arachneDesktop?.interfaceLanguage;
let language=defaultLanguage,observer;
export const currentLanguage=()=>language;
export async function readLanguage(){
  let lang;
  try{lang=await desktop?.();}catch{}
  if(!valid(lang))try{lang=localStorage.getItem(key);}catch{}
  return valid(lang)?lang:defaultLanguage;
}
export async function saveLanguage(lang){
  if(lang===language)return;
  try{
    if(!valid(lang))throw Error();
    if(desktop&&await desktop(lang)!==lang)throw Error();
    try{localStorage.setItem(key,lang);}catch(e){if(!desktop)throw e;}
  }catch{throw Error('未能保存界面语言');}
  displayLanguage(lang);
}

// Only exact UI messages and known parameterized formats. Never replace
// substrings in arbitrary text, filenames or user-entered fields.
const contextLabels={
  "仅展开此项":["Expand only this section","この項目のみ展開"],
  "全部展开":["Expand all","すべて展開"],
  "全部收起":["Collapse all","すべて折りたたむ"],
  "素材与源稿":["Artwork and source","素材と元データ"],
  "打开图像":["Open image","画像を開く"],
  "切换到此贴图组":["Activate texture set","このテクスチャセットに切り替え"],
  "显示贴图组":["Show texture set","テクスチャセットを表示"],
  "隐藏贴图组":["Hide texture set","テクスチャセットを隠す"],
  "仅显示此贴图组":["Isolate texture set","このセットのみ表示"],
  "显示全部贴图组":["Show all texture sets","すべてのセットを表示"],
  "复制贴图组名称":["Copy texture set name","セット名をコピー"],
  "完成":["Done","完了"],
  "撤销上一个点":["Remove last point","直前の点を削除"],
  "取消当前轮廓":["Cancel outline","輪郭をキャンセル"],
  "清除选区":["Clear selection","選択を解除"],
  "选择方式":["Selection tool","選択方法"],
  "自动清理":["Auto clean","自動整理"],
  "隐藏选中":["Hide selected","選択を隠す"],
  "点选隐藏":["Click to hide","クリックで隠す"],
  "点选恢复":["Click to restore","クリックで戻す"],
  "恢复全部":["Restore all","すべて戻す"],
  "绘画工具":["Paint tools","ペイントツール"],
  "返回移动工具":["Switch to Move","移動ツールに戻る"],
  "重开表面设计稿":["Reopen surface design","表面デザインを開き直す"],
  "在模型上圈选":["Outline on model","モデル上で囲む"],
  "物体着色":["Object shading","オブジェクトのシェーディング"],
  "网格操作":["Mesh tools","メッシュ操作"],
  "反向选择":["Invert selection","選択範囲を反転"],
  "隐藏标尺":["Hide rulers","定規を隠す"],
  "显示标尺":["Show rulers","定規を表示"],
  "排列图层":["Arrange layers","レイヤーの順序"],
  "选区与蒙版":["Selection and mask","選択範囲とマスク"],
  "从透明度载入选区":["Select from opacity","不透明度から選択"],
  "导入图片":["Import images","画像を読み込む"],
  "退出多选":["Exit multi-select","複数選択を終了"],
  "多选图片":["Select multiple images","画像を複数選択"],
  "重置筛选":["Reset filters","フィルターをリセット"],
  "关联源稿":["Link source","元データをリンク"],
  "图像处理":["Image processing","画像処理"],
  "交给创作助手":["Send to assistant","アシスタントに渡す"],
  "更多图层操作":["More layer actions","その他のレイヤー操作"],
  "更多蒙版操作":["More mask actions","その他のマスク操作"],
  "重置镜头角度":["Reset camera angle","カメラの角度をリセット"],
  "预览尺寸":["Preview size","プレビューサイズ"],
  "关闭透明底":["Use opaque background","背景を不透明にする"],
  "使用关联源稿":["Use linked source","リンク元を使用"],
  "重置调色":["Reset adjustments","色調補正をリセット"],
  "UV 工具":["UV tools","UV ツール"],
  "表面局部 · 15% 贴图宽度":["Local area · 15% of texture width","局所範囲 · テクスチャ幅の15%"],
  "2D 贴图":["2D texture","2D テクスチャ"],
  "上移图层":["Move layer up","レイヤーを上へ"],
  "添加白色蒙版":["Add white mask","白いマスクを追加"],
  "显示所选图层":["Show selected layers","選択したレイヤーを表示"],
  "复制所选图层":["Duplicate selected layers","選択したレイヤーを複製"],
  "删除所选图层":["Delete selected layers","選択したレイヤーを削除"],
  "恢复参与导出":["Include in export","書き出しに含める"],
  "设为参考图层 · 仅编辑可见":["Set as reference · Editor only","参照レイヤーに設定（編集時のみ）"],
  "在项目库中显示原图":["Reveal original in project library","プロジェクト内の元画像を表示"],
  "从当前贴花新建副本":["Duplicate decal as artwork","デカールから素材を複製"],
  "用选中的素材原位替换":["Replace with selected asset","選択した素材で置換"],
  "转换为参数化图形":["Convert to parametric shape","パラメトリック図形に変換"],
  "编辑参数化图形":["Edit parametric shape","パラメトリック図形を編集"],
  "退出图层独显":["Exit layer isolation","レイヤーの単独表示を終了"],
  "保存为图层组预设":["Save layer group preset","レイヤーグループをプリセットに保存"],
  "全部其他纹理集":["All other texture sets","他の全テクスチャセット"],
  "实例化到纹理集":["Instance in texture set","テクスチャセットにインスタンスを作成"],
  "解除实例关联":["Unlink instance","インスタンスのリンクを解除"],
  "取消发布锚点":["Unpublish anchor","アンカーの公開を解除"],
  "添加蒙版生成器 / 效果":["Add mask generator or effect","マスク生成・効果を追加"],
  "智能蒙版预设":["Smart mask presets","スマートマスクのプリセット"],
  "退出蒙版查看":["Exit mask view","マスク表示を終了"],
  "查看蒙版":["View mask","マスクを表示"],
  "反相蒙版":["Invert mask","マスクを反転"],
  "清空蒙版":["Clear mask","マスクをクリア"],
  "复制蒙版":["Copy mask","マスクをコピー"],
  "删除蒙版":["Delete mask","マスクを削除"],
  "定位贴花图层":["Locate decal layer","デカールレイヤーを表示"],
  "原位替换当前贴花":["Replace decal in place","位置を保ってデカールを置換"],
  "将所选图层成组":["Group selected layers","選択したレイヤーをグループ化"],
  "编辑内嵌源稿":["Edit embedded source","埋め込み元を編集"],
  "转换为内嵌对象":["Convert to embedded object","埋め込みオブジェクトに変換"],
  "解散图层组":["Ungroup layers","レイヤーのグループを解除"],
  "解锁透明像素":["Unlock transparent pixels","透明ピクセルのロックを解除"],
  "释放剪贴蒙版":["Release clipping mask","クリッピングマスクを解除"],
  "创建剪贴蒙版":["Create clipping mask","クリッピングマスクを作成"],
  "从可见范围载入选区":["Select visible pixels","表示ピクセルを選択"],
  "从蒙版载入选区":["Select from mask","マスクから選択"],
  "链接图层和蒙版":["Link layer and mask","レイヤーとマスクをリンク"],
  "单独查看蒙版":["View mask only","マスクのみ表示"],
  "用蒙版隐藏选区":["Mask selection","選択範囲をマスクで隠す"],
  "用蒙版隐藏全部":["Hide all with mask","マスクで全体を隠す"],
  "取消选择":["Deselect","選択解除"],
  "选择相连 UV":["Select linked UVs","連結した UV を選択"],
  "从三维视图读取选区":["Use 3D selection","3D ビューの選択を使用"],
  "沿选面边界切缝":["Cut along selection boundary","選択面の境界で切り離す"],
  "将选边缝到对应边":["Stitch selected edges","選択辺を縫合"],
  "统一所选岛密度":["Match island density","アイランドの密度を揃える"],
  "对齐 U 坐标":["Align U","U 座標を揃える"],
  "对齐 V 坐标":["Align V","V 座標を揃える"],
  "顺时针旋转 90°":["Rotate 90° clockwise","時計回りに90°回転"],
  "沿 U 镜像":["Mirror U","U 方向に反転"],
  "沿 V 镜像":["Mirror V","V 方向に反転"],
  "游标到所选":["Cursor to selection","カーソルを選択位置へ"],
  "游标到原点":["Cursor to origin","カーソルを原点へ"],
  "从所选 UV 创建参数化图形":["Create shape from UV selection","選択した UV から図形を作成"],
  "导出 UV 布局 PNG":["Export UV layout as PNG","UV 配置を PNG で書き出す"],
  "设为活动摄像机并查看":["Make active camera and view","アクティブカメラに設定して表示"],
  "对齐活动摄像机到当前视角":["Align camera to view","カメラをビューに合わせる"],
  "进入编辑模式":["Enter Edit Mode","編集モードへ"],
  "聚焦所选物体":["Frame selected objects","選択したオブジェクトにフォーカス"],
  "隐藏所选物体":["Hide selected objects","選択したオブジェクトを隠す"],
  "选择关联":["Select linked","連結部分を選択"],
  "聚焦所选元素":["Frame selection","選択部分にフォーカス"],
  "返回物体模式":["Return to Object Mode","オブジェクトモードに戻る"],
  "新建子集合":["New subcollection","子コレクションを追加"],
  "重命名集合":["Rename collection","コレクション名を変更"],
  "选中集合内物体":["Select objects in collection","コレクション内の物体を選択"],
  "隐藏集合内物体":["Hide objects in collection","コレクション内の物体を隠す"],
  "显示集合内物体":["Show objects in collection","コレクション内の物体を表示"],
  "从渲染排除集合":["Exclude collection from render","コレクションをレンダーから除外"],
  "加入渲染":["Include in render","レンダーに含める"],
  "删除集合":["Delete collection","コレクションを削除"],
  "更新相机到当前视角":["Update camera from view","現在のビューでカメラを更新"],
  "移除摄像机":["Remove camera","カメラを削除"],
  "进入此机位视角":["View from this camera","このカメラで表示"],
  "重命名机位":["Rename shot","カメラ位置の名前を変更"],
  "停用灯光":["Disable light","ライトを無効にする"],
  "重命名灯光":["Rename light","ライト名を変更"],
  "批量重命名":["Batch rename","一括で名前を変更"],
  "复制物体":["Duplicate object","オブジェクトを複製"],
  "合并到活动物体":["Join to active object","アクティブオブジェクトに結合"],
  "聚焦选中物体":["Frame selected objects","選択したオブジェクトにフォーカス"],
  "移至集合":["Move to collection","コレクションに移動"],
  "隐藏选中物体":["Hide selected objects","選択したオブジェクトを隠す"],
  "显示选中物体":["Show selected objects","選択したオブジェクトを表示"],
  "删除所选物体":["Delete selected objects","選択したオブジェクトを削除"],
  "物体与变换":["Object and transform","オブジェクトと変換"],
  "编辑与合并":["Edit and merge","編集と結合"]
};
function label(s,lang){
  if(!s||lang===defaultLanguage||!/[一-鿿]/.test(s))return s;
  const ja=lang==='ja',t=x=>label(x,lang);
  if(Object.hasOwn(labels,s))return labels[s][ja?1:0];
  if(Object.hasOwn(contextLabels,s))return contextLabels[s][ja?1:0];
  if(s.endsWith('…')&&Object.hasOwn(contextLabels,s.slice(0,-1)))return t(s.slice(0,-1))+'…';
  if(s.endsWith('…')&&Object.hasOwn(labels,s.slice(0,-1)))return t(s.slice(0,-1))+'…';
  let m;
  if((m=s.match(/^(\d+) 分钟(前)?$/)))return m[1]+(ja?' 分':' min')+(m[2]?(ja?'前':' ago'):'');
  if((m=s.match(/^([\d.]+) 秒$/)))return m[1]+(ja?' 秒':' s');
  if((m=s.match(/^(\d+) (秒|小时|天)前$/)))return m[1]+({秒:[' s ago',' 秒前'],小时:[' h ago',' 時間前'],天:[' d ago',' 日前']})[m[2]][ja?1:0];
  if((m=s.match(/^当前磁盘缓存 (\S+ \S+)\s+内存 (\S+ \S+)$/)))return (ja?'ディスク ':'Disk ')+m[1]+(ja?'　メモリ ':' · Memory ')+m[2];
  if((m=s.match(/^当前工程的历史快照占用 (.+)$/)))return (ja?'履歴のサイズ ':'History size ')+m[1];
  if((m=s.match(/^(用户|前视|后视|左视|右视|顶视|底视|相机视图) (正交|透视)$/)))return t(m[1])+' '+t(m[2]);
  if((m=s.match(/^已选 (\d+) 个三角面$/)))return ja?m[1]+' 三角面を選択中':m[1]+' triangles selected';
  if((m=s.match(/^选面设置 · (\d+) 面$/)))return t('选面设置')+' · '+m[1];
  if((m=s.match(/^选区 · (\d+) 面$/)))return ja?'選択中 · '+m[1]+' 面':'Selection · '+m[1]+' faces';
  if((m=s.match(/^已标记 (\d+) 个点 · Esc 取消$/)))return ja?m[1]+' 点 · Esc で取消':m[1]+' points · Esc to cancel';
  if((m=s.match(/^查看容易拉伸的区域 · (\d+) 面$/)))return ja?'伸びやすい範囲 · '+m[1]+' 面':'Possible stretching · '+m[1]+' faces';
  if((m=s.match(/^沿 ([+−-][XYZ]) 轴观察$/)))return ja?m[1]+' 軸方向': 'Along '+m[1];
  if((m=s.match(/^(物体|原件|文档|实际预览) ([0-9 ×/]+(?: px)?)$/)))return t(m[1])+' '+m[2];
  if((m=s.match(/^(隐藏|显示|锁定(?! [/])|锁定防误选|从渲染排除|启用阻隔（路径追踪抠透明洞）|渲染显隐|在项目素材库中显示) (.+?)( · Alt 点击独显)?$/)))return t(m[1])+' '+m[2]+(m[3]?' · '+t('Alt 点击独显'):'');
  if((m=s.match(/^(横版|竖版|方形|全部图片|我的收藏|最近使用|已上模|未上模|未分类|修订|当前修订)\s+(r?\d+.*)$/)))return t(m[1])+' '+m[2];
  if((m=s.match(/^(\d+) (个物体|已选|条提示|个贴图组|张 DDS)$/)))return m[1]+' '+t(m[2]);
  if((m=s.match(/^(\d+) 个节点，(\d+) 条连线$/)))return ja?m[1]+' ノード、'+m[2]+' リンク':m[1]+' nodes, '+m[2]+' links';
  if((m=s.match(/^([XYZ]{3}) 欧拉$/)))return m[1]+(ja?' オイラー':' Euler');
  if((m=s.match(/^(侧栏|锁定|三维游标)(位置|旋转|缩放|尺寸) ([XYZ])$/)))return t(m[1])+' '+t(m[2])+' '+m[3];
  if((m=s.match(/^(基础 PBR )?(颜色|金属度|粗糙度|法线|高度|自发光|不透明度|透明度|环境遮蔽|表面)(输出|输入)?(；拖动输入线头改接，放空断开)?$/)))return [m[1]?t('基础 PBR'):'',t(m[2]),t(m[3]),m[4]?t(m[4].slice(1)):''].filter(Boolean).join(' ');
  if(s.endsWith('· 点击查看大图'))return s.slice(0,-6)+t('点击查看大图');
  if((m=s.match(/^已启用的贴图：(.+)$/)))return t('已启用的贴图')+' · '+m[1].split(' / ').map(t).join(' / ');
  if((m=s.match(/^(\d+ × \d+)\s+正在合成 (.+)$/)))return m[1]+(ja?' 合成中 ':' Compositing ')+m[2];
  if((m=s.match(/^已切换布光为「(.+)」$/)))return ja?'照明を「'+t(m[1])+'」に変更しました':'Lighting switched to '+t(m[1]);
  if((m=s.match(/^已新建机位「(.+)」· 可在3D 视图与属性面板调整$/)))return ja?'「'+m[1]+'」を作成しました。3D ビューとプロパティで調整できます':'Created camera '+m[1]+'. Adjust in 3D view and Properties.';
  if((m=s.match(/^已确认 · (.+)。以此图为拆层依据。$/)))return ja?m[1]+' をレイヤー分解の基準に決定しました':'Confirmed · Use '+m[1]+' for layer separation.';
  if((m=s.match(/^随本轮发送：目标类型（(.+)）及有无参考图。不发送图层名、路径或像素。需要图像服务时再核对一次。$/)))return ja?'今回は対象の種類（'+t(m[1])+'）と参照画像の有無を送信します。レイヤー名、パス、ピクセルは送りません。画像サービス利用時に再確認します。':'This turn sends the target type ('+t(m[1])+') and whether a reference is attached. Layer names, paths and pixels stay local. Review again before using the image service.';
  if((m=s.match(/^第 ([0-9]+) 组 · ([0-9]+) 张$/)))return ja?'グループ '+m[1]+' · '+m[2]+' 枚':'Group '+m[1]+' · '+m[2]+(m[2]==='1'?' image':' images');
  if((m=s.match(/^分析中 · 第 ([0-9 /]+) 组$/)))return (ja?'解析中 · グループ ':'Analyzing · Group ')+m[1];
  if((m=s.match(/^当前未连接支持(看图|改图)的模型，可关闭并继续本地制作。$/)))return ja?t(m[1])+'対応モデルが未接続です。閉じてローカルで作業を続けられます。':'No model connected for '+(m[1]==='看图'?'image analysis':'image editing')+'. Close to continue working locally.';
  if((m=s.match(/^Chromove +[/] +当前版本 (.+)$/)))return 'Chromove / '+(ja?'現在のバージョン ':'Version ')+m[1];
  if((m=s.match(/^正在生成 4K 贴图，完成后写入 UserSkins [/] (.+)$/)))return (ja?'4K テクスチャを生成中。完了後の保存先は ':'Generating 4K textures for ')+'UserSkins / '+m[1];
  if((m=s.match(/^超出原稿色域，确定后使用 (.+)。$/)))return ja?'元の色域外です。確定すると '+m[1]+' を使用します':'Outside source gamut. Confirm to use '+m[1]+'.';
  if((m=s.match(/^无法显示试装预览：(.+)$/)))return (ja?'試着プレビューを表示できません。':'Preview unavailable. ')+t(m[1]);
  if((m=s.match(/^已复制「(.+)」的蒙版$/)))return ja?'「'+m[1]+'」のマスクをコピーしました':'Copied mask from '+m[1];
  if((m=s.match(/^已启用的贴图：(.+)$/)))return (ja?'有効なマップ　':'Enabled maps · ')+m[1].split(' / ').map(t).join(' / ');
  if((m=s.match(/^几何蒙版 · (排除|仅包含) ([0-9]+) 个部件$/)))return t('几何蒙版')+' · '+(ja?m[2]+' パーツ'+(m[1]==='排除'?'を除外':'のみ'):(m[1]==='排除'?'Exclude ':'Include only ')+m[2]+(m[2]==='1'?' part':' parts'));
  if((m=s.match(/^([0-9]+) (项素材|个素材文档)$/)))return m[1]+(ja?(m[2]==='项素材'?' 素材':' 素材ドキュメント'):(m[2]==='项素材'?' asset':' asset document')+(m[1]==='1'?'':'s'));
  if((m=s.match(/^重新下载迁移包 · r(.+)$/)))return (ja?'移行パッケージを再ダウンロード':'Download migration package again')+' · r'+m[1];
  if((m=s.match(/^已导入为新工程，恢复 ([0-9]+) 条回贴关联(?:，跳过 ([0-9]+) 条失效关联)?$/)))return ja?'新規プロジェクトとして読み込み、貼り戻しリンクを '+m[1]+' 件復元しました'+(m[2]?'。無効な '+m[2]+' 件をスキップしました':''):'Imported as new project. Restored links · '+m[1]+(m[2]?' · Invalid links skipped · '+m[2]:'');
  if((m=s.match(/^已导出模型 GLB　r(.+)$/)))return (ja?'GLB モデルを書き出しました':'GLB model exported')+'　r'+m[1];
  if((m=s.match(/^源稿定位：(.+?) px · (.+?) · (输出层 .+|尚无输出层)$/)))return (ja?'原稿位置　':'Source position · ')+m[1]+' px · '+t(m[2])+' · '+(m[3]==='尚无输出层'?t(m[3]):(ja?'出力レイヤー ':'Output layer ')+m[3].slice(4).replace(/（锁定）$/,ja?'（ロック）':' (locked)'));
  if((m=s.match(/^沿稿件横纵边约 (.+) 游戏像素；原 UV 包围框约 (.+)。这是同一覆盖片的几何估算，不代表压缩后的清晰度。$/)))return ja?'原稿の幅と高さはゲーム上で約 '+m[1]+' px、元の UV の境界枠は約 '+m[2]+'。同じ面の形状からの推定で、圧縮後の鮮明さは示しません。':'Design edges span about '+m[1]+' game pixels. Original UV bounds are about '+m[2]+'. This estimate uses one patch’s geometry and cannot predict sharpness after compression.';
  if((m=s.match(/^已新增「(.+)」· 可编辑，可一次撤销；未回贴到游戏贴图。$/)))return ja?'「'+m[1]+'」を追加しました。編集と一括取り消しが可能です。ゲームのテクスチャには未適用です。':'Added '+m[1]+'. Editable with one-step undo. Game textures unchanged.';
  if((m=s.match(/^为显示的 ([0-9]+) 张贴图新建共用绘画层$/)))return ja?'表示中の '+m[1]+' 枚のテクスチャに共通ペイントレイヤーを作成':'New shared paint layer for '+m[1]+' visible '+(m[1]==='1'?'texture':'textures');
  if((m=s.match(/^请在「(.+)」的可见表面绘制$/)))return ja?'「'+m[1]+'」の見えている面に描画してください':'Paint on a visible surface of '+m[1];
  if((m=s.match(/^在视口中绘制「(.+)」的蒙版$/)))return ja?'ビューで「'+m[1]+'」のマスクを描画':'Paint mask for '+m[1]+' in viewport';
  if((m=s.match(/^只处理选中的 ([0-9]+) 个岛$/)))return ja?'選択した '+m[1]+' 個のアイランドのみ処理':'Process only '+m[1]+' selected '+(m[1]==='1'?'island':'islands');
  if((m=s.match(/^当前：(.+)$/)))return (ja?'現在　':'Current · ')+t(m[1]);
  if((m=s.match(/^选择蒙版 (?!·)(.+)$/)))return t('选择蒙版')+' '+m[1];
  if((m=s.match(/^为「(.+)」新建绘画图层$/)))return ja?'「'+m[1]+'」にペイントレイヤーを追加':'New paint layer for '+m[1];
  if((m=s.match(/^贴图内存 (.+)　显存 (.+)　磁盘 (.+)$/)))return (ja?'テクスチャ RAM ':'Texture RAM ')+m[1]+'　VRAM '+m[2]+(ja?'　ディスク ':'　Disk ')+m[3];
  if((m=s.match(/^三角面 ([0-9,]+)$/)))return (ja?'三角面 ':'Triangles ')+m[1];
  if((m=s.match(/^包含 (.+)$/)))return (ja?'対象 ':'Includes ')+m[1];
  if((m=s.match(/^读取 ([0-9]+K) 缓存 ([0-9]+%)$/)))return (ja?'読み込み中 ':'Loading ')+m[1]+(ja?' キャッシュ ':' cache ')+m[2];
  if((m=s.match(/^锁定 [/] 解锁 ([XYZ]) 轴$/)))return ja?m[1]+' 軸のロック切替':'Toggle '+m[1]+' axis lock';
  if((m=s.match(/^(今日|已回报|未设预留) ([0-9 /]+) 次$/)))return ({今日:['Calls today ','本日 '],已回报:['Reported ','報告済み '],未设预留:['No reserve ','確保額なし ']})[m[1]][ja?1:0]+m[2]+(ja?' 回':'');
  if((m=s.match(/^已预留 (¥[0-9.,¥ /]+)$/)))return (ja?'確保済み ':'Reserved ')+m[1];
  if((m=s.match(/^输入 ([0-9]+) [/] 输出 ([0-9]+) tokens$/)))return (ja?'入力 ':'Input ')+m[1]+(ja?' ・出力 ':' · Output ')+m[2]+(ja?' トークン':' tokens');
  if((m=s.match(/^车头 ([+-][XYZ])　车顶 ([+-][XYZ])　炮塔 (.+°)$/)))return (ja?'前方 ':'Forward ')+m[1]+(ja?' 上方 ':' Up ')+m[2]+(ja?' 砲塔 ':' Turret ')+m[3];
  if((m=s.match(/^自动取景。 *([0-9]+) 次采样(.*)$/)))return (ja?'自動フレーミング。':'Auto framing. ')+m[1]+(ja?' サンプル':' samples')+(m[2]?'　'+t(m[2].trim()):'');
  if(s==='1 处贴花'&&!ja)return '1 decal';
  if((m=s.match(/^启用(颜色|金属度|粗糙度|法线|高度|自发光|不透明度|透明度|环境遮蔽)$/)))return ja?t(m[1])+'を有効化':'Enable '+t(m[1]);
  if((m=s.match(/^搜索模型，匹配 ([0-9]+) 项$/)))return ja?'モデルを検索・'+m[1]+' 件':'Search models · '+m[1]+' matches';
  if((m=s.match(/^([0-9]+) (个模型|处贴花|条记录|个图层|个素材|项|个命令)$/)))return m[1]+' '+t(m[2]);
  if((m=s.match(/^(上模|选择模型|输出|生成|第) ([0-9]+(?: × [0-9]+)?)$/)))return t(m[1])+' '+m[2];
  if((m=s.match(/^(左键|右键|中键|空格[+]左键) (.+)$/)))return t(m[1])+' '+t(m[2]);
  if((m=s.match(/^连接 (Codex|DSH|Antigravity)$/)))return ja?m[1]+' に接続':'Connect '+m[1];
  if((m=s.match(/^检查通过。请点击「连接 (.+)」，连接后返回会话选择模型。$/)))return ja?'確認完了。「'+m[1]+' に接続」を押し、会話に戻ってモデルを選択します。':'Ready. Connect '+m[1]+', then choose a model in chat.';
  if((m=s.match(/^请先在 (.+) 客户端完成登录，再重新检查。$/)))return ja?m[1]+' にログインしてから再確認してください。':'Sign in to '+m[1]+', then check again.';
  if((m=s.match(/^预览(横版|竖版|方形)，不更改勾选$/)))return ja?t(m[1])+'をプレビュー（選択を維持）':'Preview '+t(m[1])+' without changing selection';
  if((m=s.match(/^创建(横版|竖版|方形)$/)))return ja?t(m[1])+'を作成':'Create '+t(m[1]);
  if((m=s.match(/^展开 ([0-9]+) 面 · 跨 UV 接合 ([0-9]+) 边(?: · ([0-9]+) 区已降低强度)?$/)))
    return ja?m[1]+' 面を展開 · UV 境界で '+m[2]+' 辺を接合'+(m[3]?' · '+m[3]+' 領域で強度を調整':''):
      m[1]+' faces unfolded · '+m[2]+' UV edges joined'+(m[3]?' · Strength reduced in '+m[3]+' regions':'');
  if((m=s.match(/^构图自适应 ([0-9 ×]+) · ([0-9]+) 面 · 重叠处共用画面$/)))
    return t('构图自适应')+' '+m[1]+' · '+m[2]+(ja?' 面 · 重なる面は画像を共有します':' faces · Overlapping faces share artwork');
  if((m=s.match(/^查看容易拉伸的区域 · ([0-9]+) 面$/)))return (ja?'伸びやすい範囲 · ':'Check stretch · ')+m[1]+(ja?' 面':' faces');
  for(const sep of [' · ','\n','　'])if(s.includes(sep))return s.split(sep).map(t).join(sep);
  return s;
}
export const translate=(s,lang=language)=>label(s,lang);

// Keep original UI labels on the node, not on a global reverse translation
// table. Several commands have the same English translation.
const originals=new WeakMap();
const skip='script,style,code,pre,#outbound,#answers article p,#manifest,#brief-excerpt,#ref option:not([value=""]),#source option:not([value=""]):not([value=live]):not([value=preview]):not([value=original]),#sketch option:not([value=""]),#dialog-model[data-user-label],#image-source option:not([value=""]),#brief-targets option:not([value=""]),#asset option:not([value=""]),#target option:not([value=""]),#brief-other option:not([value=""]),[contenteditable=true],[translate=no],.window-project-title,.layer-title,.editor-layer-name,.layer-effect-name,.asset-name,.material-name,.task-row-name,#welcome-recent-items,[data-project-id] .project-name,.project-title,.asset-title,.chat-message,.assistant-message,.history-title,.model-object-name,option:not([value])';
const attributes=['title','aria-label','aria-description','placeholder','alt','label'];
function render(node,attr=''){
  const old=originals.get(node)?.[attr];
  const current=attr?node.getAttribute(attr):node.data;
  if(!current||(!old&&!/[一-鿿]/.test(current)))return;
  const source=old&&old.output===current?old.source:current;
  const trimmed=source.trim();
  const owner=attr?node:node.parentElement;
  const strength=owner?.closest('#effort-picker')&&owner.tagName==='OPTION'&&
    ({low:['Low','低'],medium:['Medium','中'],high:['High','高'],xhigh:['Extra high','最高']})[owner.value];
  const localized=strength&&language!==defaultLanguage?strength[language==='ja'?1:0]:
    trimmed==='关闭'&&language!==defaultLanguage&&owner?.closest('#settings-interface')
    ?(language==='ja'?'オフ':'Off'):label(trimmed,language);
  const output=source.replace(trimmed,()=>localized);
  if(output===current)return;
  if(!owner||(!attr&&owner.closest('textarea,[data-user-label]'))||owner.closest(skip))return;
  if(!originals.has(node))originals.set(node,Object.create(null));
  originals.get(node)[attr]={source,output};
  if(attr)node.setAttribute(attr,output);
  else node.data=output;
}
function visit(root){
  if(root.nodeType===3){render(root);return;}
  if(root.nodeType!==1&&root.nodeType!==11)return;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);
  do{
    const n=walker.currentNode;
    if(n.nodeType===3)render(n);
    else if(n.nodeType===1&&n.hasAttributes())for(const name of attributes)if(n.hasAttribute(name))render(n,name);
  }while(walker.nextNode());
}
const options={childList:true,subtree:true,characterData:true,attributeFilter:attributes};
// Two long-lived panels use shadow trees. Document observers cannot see them.
const panels=new Set();
export function localizePanel(tree){
  panels.add(tree);
  if(language!==defaultLanguage){
    visit(tree);
    observer?.observe(tree,options);
  }
}
export function displayLanguage(lang){
  observer?.disconnect();
  const previous=language;
  language=valid(lang)?lang:defaultLanguage;
  document.documentElement.lang=language;
  if(previous!==language){
    visit(document.body);
    for(const tree of panels)visit(tree);
    for(const title of document.querySelectorAll('head>title'))visit(title);
  }
  if(language===defaultLanguage)return;
  observer??=new MutationObserver(records=>{
    for(const r of records){
      if(!r.target.isConnected)continue;
      if(r.type==='attributes')render(r.target,r.attributeName);
      else if(r.type==='characterData')render(r.target);
      else for(const node of r.addedNodes)if(node.isConnected)visit(node);
    }
  });
  observer.observe(document.body,options);
  for(const tree of panels)observer.observe(tree,options);
}
