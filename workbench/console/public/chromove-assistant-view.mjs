// SPDX-License-Identifier: GPL-3.0-only
export const template=`
<div class="head" data-grip>
  <svg class="brand-mark" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/></svg>
  <strong>创作助手</strong><button id="home" aria-label="返回会话" title="返回会话"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5m7-7-7 7 7 7"/></svg></button><button id="tools" aria-label="工具与记录" title="工具与记录" aria-expanded="false" aria-controls="agent-navigation"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg></button><button id="connection" title="连接与模型设置">连接 ▾</button>
  <span class="space" data-grip></span>
  <button data-action="prefs" title="AI 与自动化设置" aria-label="AI 与自动化设置"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h8m4 0h4M4 17h3m4 0h9M12 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0"/></svg></button>
  <button data-action="mini" title="迷你指令栏" aria-label="迷你指令栏">−</button>
  <button data-action="expand" title="切换展开视图" aria-label="切换展开视图"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/></svg></button>
  <button data-action="detach" title="独立窗口" aria-label="独立窗口">↗</button>
  <button data-action="close" title="关闭窗口，保留任务" aria-label="关闭助手"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m6 6 12 12M6 18 18 6"/></svg></button>
</div>
<div class="strip">
  <select aria-label="任务模式" id="mode"><option value="manual">手动</option><option value="collaborative">协同</option><option value="autonomous">自主</option></select>
  <span id="state" role="status"></span><span class="space"></span>
  <button type="button" id="external-switch" title="暂停后将拒绝新的外部工作台写入，已开始的操作可能仍会完成" aria-pressed="false">暂停外部</button>
  <select aria-label="观察方式" id="watch"><option value="follow">跟随操作</option><option value="keep">保持视角</option><option value="off">后台运行</option></select>
</div>
<nav id="agent-navigation" aria-label="工具与记录" hidden>
  <button data-tab="chat">本地指令</button>
  <button data-tab="codex">AI 对话<span id="dialog-progress"></span></button>
  <button data-tab="images">图像<span id="image-progress"></span></button>
  <button data-tab="tasks">任务</button>
  <button data-tab="history">记录</button>
</nav>
<main>
  <div class="column">
    <section id="timeline" hidden>
      <div id="events" role="log" aria-label="操作记录"></div>
      <div id="welcome-line">
        <svg class="layers-art" width="116" height="80" viewBox="0 0 116 80" fill="none" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
          <defs>
            <linearGradient id="layer-paper" x1="0" x2="1" y1="0" y2="0.6">
              <stop stop-color="#ffcfaa"/><stop offset="1" stop-color="#e6996c"/>
            </linearGradient>
          </defs>
          <g stroke="currentColor" opacity=".35" stroke-dasharray="2 4">
            <path d="M6 48 63 76 111 51M6 35 58 61 109 35M58 7v69"/>
          </g>
          <g stroke="currentColor" stroke-width="1.2">
            <path fill="var(--surface)" d="m19 49 39-19 39 19-39 20z"/>
            <path fill="var(--raised)" d="m19 38 39-19 39 19-39 20z"/>
          </g>
          <path fill="url(#layer-paper)" d="m19 27 39-19 39 19-39 20z"/>
          <path fill="#a7502b" d="m19 27 22-11 12 6-5 3 14 7 5-3 15 6-24 12z" opacity=".58"/>
          <path stroke="#fff4de" stroke-width="1.4" d="m33 20 16 8 9-4 15 7 17-8"/>
          <path stroke="var(--accent)" stroke-width="1.4" d="M91 8v9m-4.5-4.5h9M14 36v6m-3-3h6"/>
        </svg>
        <h3>想怎么改这份贴图？</h3>
        <p class="connected-hint">说说你的想法，或粘贴参考图。<br>例如「保留人物，背景改成蓝白斜纹」。</p>
        <p class="connect-hint">点击上方「连接」，检查登录并连接 Codex。<br>返回会话选择模型，发送前可核对内容和用量。</p>
      </div>
    </section>
    <details id="brief-panel">
      <summary>工程要求与接手</summary>
      <div id="brief-form">
        <label>创作目标<textarea id="brief-goal" maxlength="240" rows="2"></textarea></label>
        <label>固定要求<textarea id="brief-rules" maxlength="420" rows="2" placeholder="例如保留主体位置、保持原有文字"></textarea></label>
        <label>当前进度和修改意见<textarea id="brief-progress" maxlength="320" rows="2"></textarea></label>
        <label>参考作品与风格<textarea id="brief-reference" maxlength="200" rows="2" placeholder="仅文字说明，参考图请在设计页选择"></textarea></label>
        <button type="button" id="brief-works">从旧作提取配色和材质</button>
        <select id="brief-other" aria-label="本机参考工程" hidden></select>
        <label><input type="checkbox" id="brief-attach">对话和图像请求附带以上文字，发送前核对</label>
        <label><input type="checkbox" id="brief-share">允许本机外部 Agent 读取以上文字</label>
        <div class="buttons"><button id="brief-save" type="button" class="primary" disabled>保存要求</button><button type="button" id="brief-refresh">重新读取</button></div>
      </div>
      <p id="brief-status" role="status"></p>
      <details><summary>接手工程与编辑图层</summary>
        <p id="brief-summary"></p><button type="button" id="brief-scan">重新分析图层</button>
        <select aria-label="可调整的图层" id="brief-targets"></select>
        <div id="brief-edit" hidden>
          <textarea rows="2" id="brief-content" aria-label="替换文字"></textarea>
          <div id="brief-surface">
            <label>颜色<input type="color" id="brief-color"></label>
            <label>粗糙度<input type="number" step="any" min="0" max="1" id="brief-roughness"></label>
            <label>金属度<input type="number" step="any" min="0" max="1" id="brief-metallic"></label>
          </div>
          <button type="button" id="brief-ask">带此层参数提问</button><button type="button" id="brief-write">确认修改此层</button>
        </div>
      </details>
      <details><summary>引用 SKILL.md</summary>
        <p>正文留在本机。选择可分享的片段，再勾选附加。不会执行文件中的脚本。</p>
        <input type="file" id="brief-file" accept=".md" aria-label="本地 SKILL.md">
        <textarea id="brief-skill" rows="6" readonly aria-label="技能正文"></textarea>
        <button type="button" id="brief-copy">摘录选中文字</button>
        <textarea id="brief-excerpt" maxlength="650" rows="3" aria-label="可分享的技能摘录"></textarea>
        <label><input type="checkbox" id="brief-use">本工程本次会话的请求附加摘录</label>
        <button type="button" id="brief-clear">移除技能</button>
      </details>
      <p id="brief-result" role="status"></p>
    </details>
    <section id="chat">
      <div class="eyebrow">本地指令 <span id="agent-status">· Agent 未连接</span></div>
      <div id="selection"></div>
      <label class="row">目标贴花<select id="target"></select></label>
      <label class="row">工程图片<select id="asset"></select></label>
      <div id="examples" class="buttons"></div>
      <div id="notes"></div>
    </section>
    <details id="options">
        <summary>本次任务选项</summary>
        <label><input type="checkbox" id="verify" checked>调整前后检查贴花</label>
        <label><input type="checkbox" id="confirm" checked>写入前停下确认</label>
        <label class="row">写入上限<input id="writes" type="number" min="0" value="1"></label>
        <label class="row">设计偏好<select id="quality"><option value="balanced">均衡</option><option value="quality">质量优先</option><option value="speed">速度优先</option><option value="cost">成本优先</option></select></label>
        <p>本地指令作用于所选目标。图像和对话需要另行核对发送内容。</p>
    </details>
    <section id="codex" hidden>
      <div class="eyebrow" id="dialog-model">本机智能体 · 文字会话</div>
      <div id="answers" role="log" aria-label="会话消息" aria-relevant="additions"></div>
      <div id="review-text" hidden>
        <strong id="recipient"></strong>
        <p id="outbound" dir="auto"></p>
        <img hidden id="review-attachment" alt="本轮将发送的参考图" style="width:100%;max-height:160px;object-fit:contain">
        <p id="chat-budget"></p>
        <p id="service-note"></p>
        <label><input id="accept-usage" type="checkbox"><span id="usage-caption"></span></label>
        <div class="buttons"><button id="submit-text" class="primary" disabled>确认发送</button><button id="reject-text">取消并修改</button></div>
      </div>
      <p id="dialog-status" role="status">请先在设置中连接本机智能体。</p>
      <div class="buttons"><button id="dialog-connect">打开连接设置</button><button id="dialog-reload" hidden>重新读取</button></div>
    </section>
    <section id="images" hidden>
      <div id="image-fields">
        <button id="design-open">设计与拆层…</button>
        <label class="row">操作<select id="image-kind">
          <option value="cutout">去纯色背景</option><option value="upscale">放大两倍</option>
          <option value="chat" disabled>API 对话</option><option value="vision">看图分析</option><option value="generate">生成图片</option><option value="edit">按描述改图</option>
        </select></label>
        <label class="row" id="image-source-row">工程图片<select id="image-source"></select></label>
        <label class="row" id="image-tolerance-row">颜色容差<input id="image-tolerance" type="number" min="0" max="100" value="12"></label>
        <div id="image-remote" hidden>
          <label class="row">模型服务<select id="image-service">
            <option value="">选择服务</option><option value="local">本机接口</option><option value="openai">OpenAI</option><option value="compat">兼容接口</option>
          </select></label>
          <p id="image-address"></p>
          <div id="image-model-row" hidden>
            <div class="buttons"><input list="image-models" id="image-model" aria-label="模型名称" placeholder="填写或选择模型" maxlength="128" autocomplete="off"><button id="image-probe">读取列表</button></div>
            <datalist id="image-models"></datalist>
            <p id="image-capability"></p>
            <textarea id="image-prompt" rows="3" maxlength="2048" placeholder="描述你的要求，不要填写私人资料" aria-label="图像要求" spellcheck="false"></textarea>
          </div>
        </div>
        <p id="image-help"></p>
      </div>
      <div id="image-review" hidden>
        <strong id="image-recipient"></strong>
        <p id="image-description"></p>
        <p id="image-manifest"></p>
        <p id="image-budget"></p>
        <label><input type="checkbox" id="image-accept">允许本次发送和用量，费用未知</label>
      </div>
      <label class="row" id="image-destination-row" hidden>应用方式<select id="image-destination"></select></label>
      <div id="image-pair" hidden>
        <figure><img id="image-before" alt="输入素材"><figcaption id="image-before-label"></figcaption></figure>
        <figure><img id="image-after" alt="处理结果"><figcaption id="image-after-label"></figcaption></figure>
      </div>
      <p id="image-analysis" hidden></p>
      <p id="image-status" role="status"></p>
    </section>
    <section id="tasks" hidden></section>
    <section id="history" hidden></section>
    <section id="prefs" hidden>
      <div class="cm-pref-bar"><label for="cm-pref-page">助手设置</label><select id="cm-pref-page"></select></div>
      <details id="agents"><summary>本机连接</summary>
        <label class="row">智能体<select id="agent-picker"><option value="codex">Codex</option><option value="antigravity">Antigravity</option><option value="dsh">DSH</option></select></label>
        <div id="agent-list"></div><p id="agent-capabilities"></p>
        <div class="buttons" id="agent-buttons"></div>
        <p id="agent-hint" role="status"></p>
        <p>连接后返回会话，直接描述需求。可用的工具取决于当前智能体。</p>
      </details>
      <details id="api-setup"><summary>API 连接</summary>
        <p id="api-message" role="status"></p>
        <div id="api-fields" hidden>
          <label class="row">服务地址<input id="api-base" value="https://api.openai.com/v1" autocomplete="off"></label>
          <label class="row">对话与识图<input id="api-llm" placeholder="语言模型 ID"></label>
          <label class="row">生成与改图<input id="api-image" placeholder="图像模型 ID"></label>
          <label class="row">密钥<input id="api-key" type="password" autocomplete="off"></label>
          <div class="buttons"><button id="api-save">保存连接</button><button id="api-disable" hidden>停用并移除密钥</button><button id="api-chat">API 对话</button></div>
        </div>
      </details>
      <details id="image-settings"><summary>服务状态</summary>
        <div id="image-list"></div>
        <p id="image-service-help">在“图像”页选择服务和模型。只有读取列表或确认发送时才会访问指定服务。本机接口也可能转发到云端。</p>
        <details id="vault"><summary>图像服务密钥</summary>
          <label class="row">服务<select id="vault-provider"><option value="openai">OpenAI</option><option value="compat">兼容接口</option><option value="local">本机接口</option></select></label>
          <p id="vault-address"></p>
          <div id="vault-fields" hidden>
            <label class="row">保存方式<select id="vault-storage"><option value="session">仅本次运行</option><option value="windows">Windows 账号加密保存</option></select></label>
            <label class="row">新密钥<input id="vault-secret" type="password" maxlength="4096" autocomplete="off" spellcheck="false" placeholder="仅用于所选服务"></label>
            <button id="vault-save">设置密钥</button>
          </div>
          <button id="vault-delete" hidden>移除已存密钥</button>
          <p id="vault-message" role="status"></p>
        </details>
      </details>
      <details id="usage"><summary>用量、预算与隐私</summary>
        <div class="row"><strong id="usage-total">今日用量</strong><button id="usage-refresh">刷新</button></div>
        <p id="usage-breakdown"></p>
        <div id="usage-holds"></div>
        <details id="usage-limits"><summary>每日上限和单次预留</summary>
          <label class="row">调用次数<input id="usage-calls" type="number" min="0" max="100000" step="1" placeholder="不限"></label>
          <label class="row">预留总额（元）<input id="usage-limit" type="number" min="0" max="1000000" step="0.01" placeholder="不限"></label>
          <p>留空不限，填 0 暂停。文字与图像共用每日上限。预留按次累计，实际费用请查服务商账单。</p>
          <div class="usage-rates">
            <label>对话<input id="rate-chat" type="number" placeholder="元 / 次"></label>
            <label>看图<input id="rate-vision" type="number" placeholder="元 / 次"></label>
            <label>生图<input id="rate-generate" type="number" placeholder="元 / 次"></label>
            <label>改图<input id="rate-edit" type="number" placeholder="元 / 次"></label>
          </div>
          <label><input type="checkbox" id="usage-strict">未设预留时暂停发送</label>
          <p>设置总额后必须填写对应操作的预留。失败也占用次数和预留。自动重试 0 次。</p>
          <button id="usage-save" class="primary">保存上限</button>
        </details>
        <p id="usage-message" role="status"></p>
        <details id="usage-history"><summary>传输记录</summary>
          <p>最多保留 128 条，不保存提示词、回复、图片、路径或密钥。</p>
          <div id="usage-rows"></div>
          <button id="usage-clear">清除传输记录</button>
        </details>
        <button id="usage-purge">清空本窗口的临时内容</button>
      </details>
      <details id="interaction"><summary>跟随与悬浮窗</summary>
      <label><input type="checkbox" id="hide">手动时隐藏底部入口</label>
      <label><input type="checkbox" id="mark">高亮目标图层</label>
      <label><input type="checkbox" id="outline">短暂显示贴花变换框</label>
      <label><input type="checkbox" id="select">跟随时选中贴花</label>
      <label><input type="checkbox" id="frame">跟随时聚焦 3D 投射</label>
      <label class="row">新任务步间隔<select id="pace"><option value="0">即时</option><option value="200">快速</option><option value="650">正常</option><option value="1400">演示</option></select></label>
      <label class="row">窗口不透明度<input type="range" id="opacity" min="75" max="100"></label>
      <button data-action="pin" hidden>窗口置顶</button>
      </details>
      <details id="catalog"><summary>本机技能库</summary>
        <p>私人技能留在本机。工作台核对描述，执行由外部智能体接手。</p>
        <div class="buttons"><select id="skill-stage" aria-label="筛选用途"><option value="">全部用途</option></select>
          <select id="skill-state" aria-label="筛选技能状态"><option value="">全部状态</option><option value="match">可匹配</option><option value="blocked">缺少条件</option><option value="off">已禁用</option></select>
          <button id="skill-refresh">重新检查</button></div>
        <input id="filter" placeholder="搜索名称或版本" aria-label="搜索技能">
        <div id="skills"></div>
        <details><summary>登记本机目录</summary>
          <input id="root" placeholder="包含 skill.json 的绝对目录" aria-label="技能目录" autocomplete="off">
          <input id="source" placeholder="来源" aria-label="技能来源" maxlength="100">
          <input id="license" placeholder="许可记录" aria-label="许可记录" maxlength="100">
          <button data-action="register">登记并保持禁用</button>
        </details>
        <p>仅加载已启用的描述。不会运行外部脚本。</p>
      </details>
    </section>
  </div>
  <aside hidden>
    <h3>图片对照</h3>
    <div id="compare"></div>
    <label class="row">对照图片<select id="candidate"></select></label>
    <div id="summary"></div>
  </aside>
</main>
<div id="notice" role="alert" hidden></div>
<footer>
  <div id="actions" class="buttons"></div>
  <div id="image-actions" class="buttons" hidden>
    <button id="image-prepare" class="primary">本机预览</button>
    <button id="image-send" class="primary" hidden disabled>确认发送</button>
    <button id="image-import" class="primary" hidden>加入工程素材</button>
    <button id="image-again" hidden>存为素材并继续改</button>
    <button id="image-reset" hidden>取消</button>
  </div>
  <div id="dialog-actions" hidden>
    <small id="model-features"></small><span id="turn-status" hidden></span>
    <div id="dialog-input" hidden><input type="file" hidden id="choose-image" accept="image/png,image/jpeg,image/webp"><div id="attached" hidden><img id="thumb" alt="附件"><span id="attached-size"></span><button type="button" id="forget-image" aria-label="移除附件"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m6 6 12 12M6 18 18 6"/></svg></button></div><small id="chat-context"></small><textarea id="question" rows="2" aria-keyshortcuts="Enter Shift+Enter" maxlength="2048" aria-label="给智能体的文字" placeholder="描述想做的修改，或粘贴参考图…" autocomplete="off" spellcheck="false"></textarea><input type="search" id="model-query" placeholder="搜索模型，回车选择" hidden><div class="compose-row">
      <select id="attachment" aria-label="添加图片与快捷工具" title="添加图片与快捷工具"><option value="">＋</option><option class="home-only" value="file">添加图片…</option><option class="home-only" value="layers">智能拆层…</option><option value="vision">分析图片</option><option value="edit">修改图片</option><option value="generate">生成图片</option></select>
      <button type="button" id="model-search" aria-label="搜索模型" title="搜索模型"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M16 16l5 5M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0"/></svg></button><select id="model-picker" aria-label="会话模型"></select><select id="effort-picker" aria-label="推理强度"></select>
      <button id="model-link" type="button">选择模型</button><button id="preview-text" aria-label="预览发送" title="预览发送 · Enter，Shift+Enter 换行"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V4m-7 7 7-7 7 7"/></svg></button></div></div>
    <button id="interrupt-text" hidden><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6h12v12H6z"/></svg>停止回复</button>
  </div>
  <form><input id="prompt" maxlength="1024" autocomplete="off" aria-label="本地指令或任务补充"><button class="primary" id="send" type="submit">执行</button></form>
</footer><i id='resize-panel' title='调整窗口大小'></i>`;
