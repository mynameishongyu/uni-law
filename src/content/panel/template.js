'use strict';

globalThis.UniLaw.panelTemplate = (() => {
  // Lucide 1.8.0，许可见 icons/LUCIDE-LICENSE.txt。所有图形随扩展打包。
  const icons = {
    History: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4 0v5l3 2"/>',
    Trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
    Close: '<path d="m6 6 12 12M18 6 6 18"/>',
    Settings2:
      '<path d="M14 17H5"/><path d="M19 7h-9"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
    Play: '<path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"/>',
    Pause: '<rect x="14" y="3" width="5" height="18" rx="1"/><rect x="5" y="3" width="5" height="18" rx="1"/>',
    Square: '<rect width="18" height="18" x="3" y="3" rx="2"/>',
    ChevronDown: '<path d="m6 9 6 6 6-6"/>',
    RotateCcw: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  };
  const icon = key =>
    `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${icons[key]}</svg>`;
  const markup = /* html */ `
    <style>${globalThis.UniLaw.panelStyles}</style>
    <section lang="zh-CN">
      <div class="sr" role="status" id="out"></div>
      <div class="sr" id="score" role="status" hidden></div>
      <div class="top">
        <header>
          <span class="brand">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="16 12 104 104" aria-hidden="true">
              <defs>
                <radialGradient id="fold" gradientUnits="userSpaceOnUse" cx="27" cy="71" r="30">
                  <stop stop-color="#0c624e"/>
                  <stop offset="0.5" stop-color="#34b78c"/>
                  <stop offset="1" stop-color="#75fac0"/>
                </radialGradient>
              </defs>
              <path fill="#fff" d="M22 44C22 37.4 26.4 32 32.8 30.4L68 21.7C71.3 20.9 74 23 74 26.4V62Q74 69.4 66.8 70.6L44 74.7V95L29 96.8C24.6 93.5 22 88.5 22 82Z"/>
              <path fill="url(#fold)" d="M44 74.7L57.5 90.5L94 48.5Q96.2 46 99.5 46H112C115 46 116 48.8 114 51.1L69 102.8Q65 107.4 59.1 106L36 100.3Q32 99.05 29 96.8C20.8 86.3 30 77.2 44 74.7Z"/>
            </svg>
            <b id="heading"><span id="label"></span><span class="sr" id="version"></span><span id="state"></span></b>
          </span>
          <span id="mini" class="truncate"></span>
          <button type="button" id="history" aria-haspopup="dialog" aria-label="历史记录">${icon('History')}历史</button>
          <button type="button" id="quick" hidden></button>
          <button type="button" id="toggle" aria-controls="hero body" aria-expanded="true" aria-label="收起" title="收起">${icon('ChevronDown')}</button>
        </header>
        <div id="hero" aria-hidden="true">
          <div class="row" id="overline" hidden><span id="caption"></span><span id="gap"></span></div>
          <div class="metric">
            <span class="value"><b id="number"></b><span id="unit"></span></span>
            <span id="position" class="truncate" hidden></span>
          </div>
          <div id="meter" hidden></div>
          <div id="subline" hidden><span id="totals"></span><span id="period"></span></div>
        </div>
      </div>
      <footer id="body">
        <div class="content">
          <div id="context" class="row" hidden aria-hidden="true"><strong class="truncate"></strong><span class="truncate"></span></div>
          <div id="stats" hidden aria-hidden="true">
            <div><b id="left"></b><span id="leftLabel">本页待办</span></div>
            <div><b id="pending"></b>后台处理</div>
            <div><b id="confirmed"></b>已确认</div>
            <div><b id="missed"></b>未确认</div>
          </div>
          <div hidden id="hint" class="note" aria-hidden="true"></div>
          <div id="help" class="note" hidden>自动核对<a href="#/work/points" target="_blank" rel="noopener">我的积分</a>。<span id="condition"></span>按篇结算，可能超出目标。</div>
          <div hidden id="options">
            <div class="fields">
              <div class="field">
                <label for="kind" class="caption">计分方式</label>
                <select id="kind"><option value="delta">本次新增</option><option value="total">当日总分</option><option value="range">区间总分</option></select>
                <span class="suffix">${icon('ChevronDown')}</span>
              </div>
              <div class="field">
                <label for="target" class="caption">目标分数<small>选填</small></label>
                <input id="target" inputmode="numeric" autocomplete="off" placeholder="不限制" maxlength="22">
                <span class="suffix">分</span>
              </div>
            </div>
            <label class="scope">
              <strong>到达末页后自动切换到下一栏目</strong>
              <input id="cross" type="checkbox" role="switch">
            </label>
            <label class="scope">
              <strong>已读文章也核对点赞</strong>
              <input id="includeRead" type="checkbox" role="switch" aria-describedby="scopeNote" checked>
            </label>
          </div>
          <details hidden id="issues"><summary>查看未确认记录</summary><div></div></details>
        </div>
        <div class="actions">
          <button type="button" hidden id="end" data-icon="Square">${icon('Square')}停止任务</button>
          <button type="button" hidden id="configure" aria-expanded="false" aria-controls="options">${icon('Settings2')}调整设置</button>
          <button type="button" id="auto" class="primary"></button>
        </div>
        <div id="scopeNote"></div>
      </footer>
    </section>
    <dialog id="historyDialog" aria-labelledby="historyTitle">
      <div class="row">
        <h2 id="historyTitle">历史记录</h2>
        <button id="clearHistory" type="button" hidden>${icon('Trash')}清空历史</button>
        <button id="back" type="button" aria-label="关闭历史记录" autofocus>${icon('Close')}</button>
      </div>
      <p id="historyScope"></p>
      <p role="status" id="historyNotice"></p>
      <ol id="records"></ol>
    </dialog>
    <dialog id="clearDialog" aria-labelledby="clearTitle" aria-describedby="clearDetails">
      <h2 id="clearTitle">确认清空历史记录？</h2>
      <div id="clearDetails">
        <p id="clearWarning"></p>
        <p>当前任务和恢复进度会保留，平台上的已读状态、点赞和积分不受影响。</p>
      </div>
      <div class="row">
        <button id="cancelClear" type="button" autofocus>取消</button>
        <button id="confirmClear" type="button">确认清空</button>
      </div>
    </dialog>`;

  return { icon, markup };
})();
