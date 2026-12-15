// SPDX-License-Identifier: GPL-3.0-only
export const layout=`
<style>
:host{color-scheme:dark;--line:#44403d;--orange:#e7a577;font:13px/1.5 "Microsoft YaHei UI",sans-serif;color:#eeeae6}
*{box-sizing:border-box} [hidden]{display:none!important}
main{display:grid;grid-template-rows:auto minmax(0,1fr) auto;background:#242424;height:100%;overflow:hidden}
header,footer,nav,.row,.actions{display:flex;align-items:center;gap:8px}
header,footer{padding:12px 16px;background:#302e2c}
header{border-bottom:1px solid var(--line)}footer{border-top:1px solid var(--line)}
strong{font-size:15px}small,#info,#status{color:#d0c9c3;font-size:12px}#status{flex:1;overflow-wrap:anywhere}
button,select,input,textarea{background:#353331;color:inherit;font:inherit;border:1px solid #514e49;min-width:0;border-radius:5px;padding:6px 9px}
button,select,summary,input[type=color]{cursor:pointer}
button:hover,button[aria-pressed=true]{background:#514036;color:#ffd4b7;border-color:#94684b}button.primary{background:var(--orange);color:#251910;font-weight:600}
button:disabled{opacity:.46;cursor:default}
input{accent-color:var(--orange)}input[type=checkbox]{margin:0 6px 0 0}input[type=color]{height:31px;padding:2px}
input:not([type=checkbox]),select,textarea{background:#202020;width:100%}
label,.row{display:flex;align-items:center;gap:6px;white-space:nowrap;margin:8px 0}
label>*{flex:1}label>input[type=checkbox]{flex:none}
.body{display:grid;grid-template-columns:minmax(0,1fr) 316px;min-height:0}
aside{overflow:auto;border-left:1px solid var(--line);padding:0 16px 18px;background:#2b2a29}
section{min-width:0;min-height:0;display:grid;grid-template-rows:auto minmax(0,1fr) auto}
nav{padding:10px 12px 4px;background:#2b2a29;position:sticky;top:0;z-index:2;margin:0 -16px 12px;border-bottom:1px solid var(--line)}
nav button{border:none;background:transparent;border-radius:0;flex:1;padding:7px 3px}
nav button[aria-pressed=true]{border-bottom:2px solid var(--orange)}
.tools{display:flex;align-items:center;flex-wrap:wrap;padding:8px 12px;gap:6px}
#stage{overflow:auto;display:grid;background:#181818;padding:12px;min-height:0}
canvas{touch-action:none;cursor:crosshair;display:block;margin:auto;background:repeating-conic-gradient(#353535 0 25%,#414141 0 50%) 0 0/18px 18px;box-shadow:0 1px 16px #0005}
#strip{display:flex;gap:7px;padding:10px;overflow:auto;border-top:1px solid var(--line)}
#strip button{padding:4px;flex-shrink:0;font-size:12px;max-width:120px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#strip img{display:block;width:86px;height:48px;object-fit:contain;background:#1c1b1a;margin-bottom:3px}
.actions{flex-wrap:wrap;margin:10px 0}.actions button{flex:auto}
details{border-top:1px solid var(--line);padding:10px 0;margin:8px 0}
summary{color:#e4b798}p{margin:8px 0;color:#c4bfbb;font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere}
#layers label{padding:7px;background:#353331;border-radius:5px}
#report{color:#f5bf94}#steps{max-height:210px;overflow:auto}#steps button{width:100%;text-align:left;margin-bottom:4px}
#review{position:absolute;inset:0;background:#1d1c1bf5;padding:24px;overflow:auto;z-index:4}
#review img{display:block;max-width:100%;max-height:45vh;object-fit:contain}
@media(max-width:820px){.body{grid-template-columns:minmax(0,1fr) 268px}footer,header{flex-wrap:wrap;padding:7px}#status{min-width:120px}.tools button{padding:4px}#strip img{height:30px;width:58px}}
@media(max-width:530px){.body{display:flex;flex-direction:column;overflow:auto}section{flex:none;height:49vh}aside{flex:auto;min-height:250px}#info{display:none}}
</style>
<main>
<header><strong>设计与拆层</strong><span id="info"></span><span style="flex:1"></span><button id="dds">导出工程 · DDS</button><button id="close">返回工作台</button></header>
<div class="body">
<section>
<div class="tools">
<select id="tool" aria-label="画布工具" style="width:110px"><option value="rect">矩形选区</option><option value="pick">相近颜色</option><option value="wand">连续色块</option><option value="brush">涂选</option><option value="guard">保护笔</option><option value="erase">擦除标记</option></select>
<input id="brush" type="number" aria-label="笔刷直径" min="1" max="1024" value="24" style="width:63px" hidden>
<button id="undo">撤销标记</button><button id="clear">清选区</button><button id="unprotect">清保护</button>
<span style="flex:1"></span>
<select id="zoom" aria-label="缩放" style="width:90px"><option value="0">适合窗口</option><option value="1">100%</option><option value="2">200%</option><option value="4">400%</option></select>
</div>
<div id="stage"><canvas id="art"></canvas></div><div id="strip"></div>
</section>
<aside>
<nav><button data-tab="input">设计</button><button data-tab="edit">修图</button><button data-tab="layers">拆层</button><button data-tab="flow">流程</button></nav>
<div id="input">
<label>源图<select id="source"></select></label>
<div class="actions"><button id="load">载入源图</button><button id="ortho">正交俯视</button></div>
<label>参考图<select id="ref"></select></label>
<details id="art-panel"><summary>AI 设计与选稿</summary>
<textarea id="art-brief" aria-label="设计简报" rows="3" maxlength="480" placeholder="描述主体、配色、留白和希望保留的细节"></textarea>
<label>构图方向<select id="art-direction"></select></label>
<p>用当前候选和可选参考图制作两稿。每次生成单独核对，保留原稿。</p>
<div class="actions"><button id="art-generate" class="primary">创作两稿…</button><button id="art-ballot" disabled>盲选两稿</button></div>
<div class="actions"><button id="art-proof">实模四视图</button><button id="art-history">评审记录</button></div>
<button id="art-copy">作为贴花副本应用</button>
</details>
<details id="arrange"><summary>参考图试排</summary>
<p>选好参考图后生成左、中、右三稿。仅在本机运行，模型调用与写入预算均为零。</p>
<label>配色主题<select id="theme"><option value="0">暖橙</option><option value="1">海蓝</option><option value="2">灰紫</option></select></label>
<label id="auto-row"><input type="checkbox" id="auto-pick">自主选稿，停在最终预览</label>
<button id="propose">试排三稿</button>
<div id="arrange-result" hidden>
<p id="scores"></p>
<div class="row">构图<select id="layout-pick" aria-label="构图"></select>配色<select id="tone-pick" aria-label="配色"></select></div>
<button id="compose">组合为新候选</button>
</div></details>
<label>对齐<select id="fit"><option value="contain">等比居中</option><option value="cover">等比裁满</option><option value="stretch">铺满画布</option></select></label>
<div class="actions"><button id="reference">按参考图回填</button><button id="selection">读取画布选框</button></div>
<details><summary>轮廓、可绘区与草图</summary>
<p>仅用于已对齐的正交稿。青色表示选区，红色为保护区。仅编辑可绘区，取色可点选连续色块。</p>
<button id="guides">套用俯视范围</button> <button id="noguide">移除范围</button>
<label>显示<select id="overlay"><option value="">设计稿</option><option value="silhouette">轮廓</option><option value="receiver">可绘区</option><option value="protected">保护区</option></select></label>
<label>草图<select id="sketch"></select></label>
</details>
<label>色板<input type="color" id="color" value="#cf9065" list="swatches"></label><datalist id="swatches"></datalist>
<label>强度<input id="tone" type="range" min="1" max="100" value="36"></label>
<div class="actions"><button id="tint">试色</button><button id="palette">三种配色</button></div>
<label>比较<select id="against"></select></label>
<label>左图占比<input id="wipe" type="range" min="0" max="100" value="0"></label>
<div class="actions"><button id="mix">选区取左图</button><button id="drop">删除当前候选</button></div>
</div>
<div id="edit" hidden>
<p>先在图上框选或取色。选区外、保护区内的像素沿用当前稿。提取会将选区外设为透明。</p>
<label>取色容差<input id="tolerance" type="number" value="24" min="0" max="255"></label>
<div class="actions"><button id="extract">提取选区</button><button id="remove">去纯色背景</button><button id="repair">邻域修复</button><button id="scale">放大两倍</button></div>
<label>每边扩展<input id="border" type="number" min="1" max="1024" value="32">px</label>
<button id="extend">延展边缘</button>
<details open><summary>模型局部重绘</summary>
<label>服务<select id="service"><option value="">选择服务</option><option value="local">本机接口</option><option value="compat">兼容接口</option><option value="openai">OpenAI</option></select></label>
<label>模型<input id="model" placeholder="使用服务默认模型"></label>
<textarea rows="3" id="prompt" maxlength="2048" placeholder="说明需要修改的部分"></textarea>
<label><input type="checkbox" id="context">附上参考图与草图作为拼图</label>
<p>默认仅发送选区外接框内允许编辑的像素。拼图会附上完整参考图与草图，请核对发送副本。</p>
<div class="actions"><button id="edit-model" class="primary">预览重绘</button><button id="generate">纯文字生图</button></div></details>
</div>
<div id="layers" hidden>
<p id="anchor">先确认当前候选，再选择 AI 重绘或本地提取。</p>
<button id="freeze" class="primary">确认当前稿</button>
<details id="redraw-panel" open><summary>AI 智能拆层</summary>
<p>每次只发送同一张确认稿，逐层重绘。遮挡区由模型推断，需核对叠回差异。选区和保护区只限制回写，发给模型的是整张图。</p>
<label>前景次序 · 从底到顶</label>
<textarea id="redraw-names" rows="2" aria-label="前景次序" placeholder="装饰、人物、字标"></textarea>
<textarea id="redraw-notes" rows="2" maxlength="600" aria-label="拆层要求" placeholder="可选，补充保留和重绘要求"></textarea>
<label>图像服务<select id="redraw-provider"><option value="">自动选择可用图像模型</option></select></label>
<button id="redraw-start" class="primary">逐层重绘…</button>
<div id="redraw-steps"></div>
<p id="redraw-state" role="status"></p>
<label id="redraw-ack" hidden><input id="redraw-accept" type="checkbox">已核对合成差异与隐藏前景效果</label>
<button id="redraw-stop" hidden>结束重绘并清除本次候选</button></details>
<details id="local-layers"><summary>本地像素提取与蒙版</summary>
<label>色组数<input id="count" type="number" min="2" max="12" value="4"></label>
<button id="auto">按颜色提取像素</button>
<label>元素<input id="name" maxlength="48" placeholder="如人物、字标"></label>
<button id="identify" title="使用修图页选定的模型预览发送内容">用模型按名称选取…</button><div class="actions"><button id="add">选区成层</button><button id="replace">重做所选层</button><button id="delete">删除所选层</button></div>
<label><input id="fill" type="checkbox" checked>用邻近颜色推断遮挡底图</label>
</details><div id="tree"></div>
<label>检查<select id="check"><option value="visible">当前可见层</option><option value="original">确认稿</option><option value="all">全部合成</option><option value="base">只看底图</option><option value="diff">合成差异</option><option value="holes">推断补全区</option><option value="edges">待核对边缘</option></select></label>
<p id="report"></p>
<div class="actions"><button id="document" class="primary">创建分层文档</button><button id="zip">分层 PNG</button></div>
</div>
<div id="flow" hidden>
<label>模板<select id="template"><option value="layout">配色与参考</option><option value="subject">透明素材</option><option value="fix">局部修复</option><option value="layers">拆层检查</option><option value="mine">本工程保存</option></select></label>
<div class="actions"><button id="loadflow">载入</button><button id="external">导入 JSON</button><input type="file" id="file" accept=".json" hidden></div>
<label><input type="checkbox" id="stop" checked>新步骤完成后暂停</label>
<div id="steps"></div>
<p>点击步骤可单独重跑。参考图与选区取当前值，模型发送和工程写入仍需确认。</p>
<div class="actions"><button id="next">继续流程</button><button id="saveflow">保存流程</button><button id="download">导出 JSON</button><button id="empty">清空步骤</button></div>
<label>偏好范围<select id="scope"><option value="project">本工程</option><option value="global">所有工程</option></select></label>
<div class="actions"><button id="savepref">保存偏好</button><button id="loadpref">读取偏好</button><button id="forget">移除偏好</button></div>
<p>只保存工具参数和模型选择。工程偏好优先。不会保存提示词、密钥、素材或路径。</p>
</div>
</aside>
</div>
<footer><span id="status" role="status"></span><button id="redo">重做上一步</button><button id="save">存为素材</button><button id="uv">新建 2D 贴花</button><button id="model-place">放到模型</button><button id="apply" class="primary">原位回贴</button></footer>
<div id="review" hidden><strong>核对发送内容</strong><p id="manifest"></p><img id="preview" alt="实际发送副本"><label><input id="approve" type="checkbox">仅允许本次发送，实际费用未知</label><button id="send" class="primary" disabled>确认发送</button> <button id="cancel">取消</button><p id="progress" role="status"></p></div>
</main>`;
