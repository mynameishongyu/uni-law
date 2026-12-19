(() => {
  'use strict';
  // 从当前页逐篇核对，同一任务内按文章编号去重。
  // 详情页：检查点赞，未点赞则点赞，已点赞则关闭本页
  const header = '.publicity-more-right-cart-list-header';
  const button = '.review-content-bottom-item';
  const LIST = '#/publicityPage/more/';
  const DETAIL = '#/publicity/operationsManagement/review/';
  const POINTS = '#/work/points';

  function parseScore(text) {
    const m = (text || '').match(/(\d{4}年\d{1,2}月\d{1,2}日)\s*[-–至]\s*(\d{4}年\d{1,2}月\d{1,2}日)\s*全部积分\s*([\d,]+)\s*分/);
    if (!m || m[1] !== m[2]) return null;
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(m[3])) return null;
    const total = Number(m[3].replaceAll(',',''));
    return Number.isSafeInteger(total) ? {date:m[1], total} : null;
  }
  function classify(clicked, active, wasActive) {
    if (!clicked) return active ? '当前已赞' : '当前未赞';
    if (wasActive) return active ? '点击前已赞，当前已赞' : '注意，已取消点赞';
    return active ? '点击后已显示点赞成功' : '尚未确认点赞成功';
  }
  if (typeof document === 'undefined') { module.exports={parseScore,classify};return; }

  // 标题可含 SVG、图标或空节点。已读标记不参与文章匹配。
  const text = e => (e?.innerText ?? e?.textContent ?? '').trim();
  const visible = e => Boolean(e?.getClientRects().length) && getComputedStyle(e).visibility !== 'hidden';
  const shown = selector => [...document.querySelectorAll(selector)].filter(visible);
  const read = h => /(^|\s)已读$/.test(text(h)) || [...h.children].some(c => text(c) === '已读');
  const name = h => text(h).replace(/\s*已读\s*$/, '').trim();
  const active = b => Boolean(b?.classList.contains('review-content-bottom-item-active'));
  const disabled = e => e.matches('[disabled],[aria-disabled="true"],.ant-pagination-disabled');
  const eligible = b => b && !active(b) && text(b) === '点赞' && !disabled(b);
  const typing = () => document.activeElement?.matches('input,textarea,[contenteditable="true"]');
  const spinning = () => shown('.ant-spin-spinning').length > 0;
  const scoreNow = () => {
    if (spinning()) return null;
    const boxes = shown('.work-points-content .warning-box .warning');
    if (shown('.work-points-content').length) return boxes.length === 1 ? parseScore(text(boxes[0])) : null;
    return parseScore(text(document.body));
  };
  const plan = createLawPlan({text, shown, visible, disabled, spinning, typing, POINTS});
  function control() {
    const items = shown(button).filter(e => text(e).includes('点赞'));
    return items.length === 1 ? items[0] : null;
  }
  function snapshot() {
    const list = shown(header), bars = shown('.ant-pagination');
    const bar = bars.length === 1 ? bars[0] : null;
    const page = bars.length ? text(bar?.querySelector('.ant-pagination-item-active')) : '1';
    const arrow = bar?.querySelector('.ant-pagination-next');
    const column = shown('.ant-breadcrumb').map(text).join('|');
    const signature = JSON.stringify(list.map(h => [name(h), h.querySelector('a[href]')?.href || '']));
    const selected = plan.selected(), empty = list.length === 0 && plan.empty();
    const valid = /^[1-9]\d*$/.test(page) && (list.length || empty) && list.every(name) && !spinning();
    return {list, bar, page, arrow, column, selected, empty, signature, valid, count:list.filter(read).length};
  }
  function gotoPage(bar, page) {
    const item = [...bar.querySelectorAll('.ant-pagination-item')].find(e => text(e) === page && visible(e));
    if (item && !disabled(item)) { item.click(); return true; }
    const input = bar.querySelector('.ant-pagination-options-quick-jumper input');
    if (!visible(input) || disabled(input)) return false;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, page);
    input.dispatchEvent(new Event('input', {bubbles:true}));
    input.dispatchEvent(new Event('change', {bubbles:true}));
    for (const type of ['keydown', 'keyup'])
      input.dispatchEvent(new KeyboardEvent(type, {key:'Enter', code:'Enter', keyCode:13, bubbles:true}));
    return true;
  }

  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;z-index:2147483646;bottom:18px;left:16px;max-width:min(380px,90vw);';
  const root = panel.attachShadow({mode:'closed'});
  root.innerHTML = `
    <style>
      section{background:#102839;color:white;border-radius:10px;padding:12px 16px;box-shadow:0 3px 16px #0002;
        font:14px/1.7 system-ui;max-height:78vh;overflow:auto}
      b,#status{color:#87efda}
      .brand{display:inline-flex;align-items:center;gap:6px;vertical-align:middle;white-space:nowrap}
      #options{border-block:1px solid #375162;margin:8px 0 0;padding:8px 0;white-space:normal}
      #options label,.goal-row{display:flex;align-items:center;gap:6px}
      .goal-row+label{margin-top:6px}
      input,select{font:inherit;color:white;background:#163b50;border:1px solid #6290a4;border-radius:5px;padding:4px}
      input::placeholder{color:#bdccd3}input[type=checkbox]{accent-color:#0a9686;margin:0;width:16px;height:16px}
      #target{width:128px;min-width:64px}#help{color:#c0d6df;font-size:12px;white-space:normal}
      a{color:#97f0df}#score{color:#a4f5dd;font-variant-numeric:tabular-nums}
      input:focus-visible,select:focus-visible,a:focus-visible{outline:2px solid #adeadc}
      div{white-space:pre-wrap;overflow-wrap:anywhere;margin-top:5px}
      button{font:inherit;background:#235068;border:0;color:white;padding:4px 9px;border-radius:5px;cursor:pointer;margin-left:8px}
      button:disabled{opacity:.7;cursor:default}button:focus-visible{outline:2px solid white}
      footer button{margin:8px 8px 0 0;background:#047467;padding:5px 10px}
      summary{cursor:pointer}details{margin-top:5px;color:#ffda98;font-size:13px}
      #end{background:#824337}#status{font-size:13px}#out.warn{color:#ffda98}
      @media (max-width:410px){
        section{padding-inline:10px}
        .brand,section>button{font-size:clamp(12px,3.6vw,14px)}
        section>button{margin-left:4px;padding-inline:4px}
      }
    </style>
    <section>
      <span class="brand">
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="8 8 112 112" aria-hidden="true">
          <path fill="#fff" d="M16 54Q16 48 22 49Q44 52 60 68V110Q43 97 21 94Q16 93 16 88Z M68 68Q84 52 106 49Q112 48 112 54V88Q112 93 107 94Q85 97 68 110Z"/>
          <path d="M42 32L60 50L90 20" fill="none" stroke="#73f6d7" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <b id="heading"></b>
      </span><button id="toggle">收起</button><button id="verify">核对当前页</button>
      <div id="out" role="status"></div>
      <footer>
        <div hidden id="score"></div>
        <div hidden id="options">
          <div class="goal-row"><select id="kind" aria-label="目标口径"><option value="delta">本次新增</option><option value="total">当日总分</option><option value="range">区间总分</option></select>
            <input id="target" inputmode="numeric" autocomplete="off" aria-label="目标分数" placeholder="目标分数（选填）" maxlength="22">分</div>
          <label><input id="cross" type="checkbox">按左侧顺序继续下一个栏目</label>
        </div>
        <div id="help" hidden>自动核对<a href="#/work/points" target="_blank" rel="noopener">我的积分</a>。<span id="condition"></span>按篇结算，可能超出目标。</div>
        <button hidden id="next">打开下一篇未读</button><button hidden id="locate">定位点赞</button>
        <button hidden id="like">为本篇点赞</button><button hidden id="auto">开启自动化</button>
        <button hidden id="end">停止任务</button><button hidden id="baseline">记录基线</button>
        <details hidden id="issues"><summary>查看未确认记录</summary><div></div></details>
        <div id="status"></div>
      </footer>
    </section>`;
  const byId = id => root.getElementById(id);
  const heading = byId('heading'), toggle = byId('toggle'), verify = byId('verify'), out = byId('out');
  const next = byId('next'), locate = byId('locate'), like = byId('like');
  const auto = byId('auto'), end = byId('end'), baseline = byId('baseline');
  const status = byId('status'), issues = byId('issues');
  const footer = root.querySelector('footer');
  const options = byId('options'), kind = byId('kind'), target = byId('target'), cross = byId('cross');
  const scoreLine = byId('score'), help = byId('help');
  function describeKind() {
    byId('condition').textContent = {
      total:'起止日期都选今天，积分类型选全部积分。',
      range:'对比截至今天的区间总分，积分类型选全部积分。',
      delta:'从启动时的区间分数起算，含同一账号的其他操作。'
    }[kind.value];
  }
  kind.onchange = describeKind;
  describeKind();
  let explicitScope = false;
  cross.onchange = () => { explicitScope = true; };
  target.oninput = () => {
    if (!explicitScope) cross.checked = !!target.value.trim();
    help.hidden = !target.value.trim();
  };
  const version = chrome.runtime.getManifest?.().version || '1.0.0';
  document.body.append(panel);

  let route = '', task = null, notice = '', candidate = null, manual = null;
  let detail = null, lastView = '';
  async function request(kind, data = {}) {
    let timer;
    try {
      return await Promise.race([
        chrome.runtime.sendMessage({kind, ...data}),
        new Promise(resolve => { timer = setTimeout(() => resolve(false), kind === 'score' ? 17500 : 8000); })
      ]);
    } catch { return false; }
    finally { clearTimeout(timer); }
  }
  function getTarget(h) {
    const attr = 'data-law-check-destination';
    return new Promise(resolve => {
      const timeout = setTimeout(() => {
        h.dispatchEvent(new Event('law-check:cancel'));
        done();
      }, 1400);
      function done() {
        clearTimeout(timeout);
        h.removeEventListener('law-check:resolved', done);
        const url = h.getAttribute(attr);
        h.removeAttribute(attr);
        resolve(url);
      }
      h.removeAttribute(attr);
      h.addEventListener('law-check:resolved', done);
      h.dispatchEvent(new Event('law-check:resolve', {bubbles:true}));
    });
  }

  // 一个任务只属于启动时的列表文档。暂停保留游标，停止才释放所有权。
  const running = t => task === t && t.mode === 'running' &&
    (t.url === location.href || (t.move && location.hash.startsWith(LIST)));
  const changedColumn = (t, s) => !t.move && (t.url !== location.href || t.column !== s.column ||
    (t.selected && s.selected && t.selected !== s.selected));
  const samePage = (t, s) => s.page === t.page && s.signature === t.signature;
  function bindPage(t, s) {
    t.page = s.page;
    t.signature = s.signature;
    t.size = s.list.length;
    t.cursor = 0;
    t.ready = t.waitRead = t.nextQuery = 0;
    t.transition = null;
    t.hint = '正在核对第 ' + s.page + ' 页';
  }
  function start(s) {
    if (!s.valid) { notice = '列表或页码尚未就绪，请等加载完成后再试。'; return; }
    const goal = plan.newGoal(target.value, kind.value);
    if (goal?.error) { notice = goal.error; task = null; return; }
    notice = status.textContent = '';
    issues.open = false;
    manual = null;
    task = {
      run:crypto.getRandomValues(new Uint32Array(4)).join('-'), url:location.href, column:s.column, mode:'running', epoch:0,
      goal, multi:cross.checked, selected:s.selected, visited:new Set(), place:null, move:null,
      seen:new Set(), registered:false, busy:false, stats:{pending:0, confirmed:0, missed:0},
      lastProgress:Date.now(), timer:0, invalidAt:0
    };
    bindPage(task, s);
  }
  function pause(t, reason) {
    if (task !== t || t.mode !== 'running') return;
    clearTimeout(t.timer);
    t.timer = 0;
    t.epoch++;
    t.mode = 'paused';
    t.hint = reason;
    t.ready = 0;
  }
  function resume(t, s) {
    t.mode = 'running';
    t.lastProgress = Date.now();
    t.expanding = '';
    if (t.goal) {
      // 继续时保留原基线，允许重新连接用户修正后的积分页。
      t.goal.check = 'resume';
      t.goal.source = null;
      t.goal.waitAt = 0;
      t.goal.opening = null;
      t.goal.after = 0;
    }
    if (t.move) {
      if (t.move.timedOut && s.selected === t.place.key && samePage(t, s) && location.href === t.url)
        t.move = null;
      else { t.move.at = Date.now(); t.move.stable = 0; t.move.jumped = false; }
    }
    t.waitRead = t.invalidAt = 0;
    // 翻页超时后，如果仍在原页，继续时允许重新发起翻页，不重复处理文章。
    if (t.transition?.timedOut && s.valid && samePage(t, s)) t.transition = null;
    if (t.transition) {
      t.transition.at = Date.now();
      t.transition.tries = t.transition.last = 0;
    }
    t.hint = '正在恢复任务';
  }
  function stop(reason) {
    if (task) {
      const old = task;
      clearTimeout(old.timer);
      task = null;
      void request('end', {run:old.run});
    }
    notice = reason;
  }
  function finish(t) {
    t.mode = 'done';
    if (t.goal) {
      t.reached = plan.remaining(t.goal) === 0;
      t.hint = t.reached ? '积分已达标，已停止后续操作。' :
        (t.multi ? '已到最后一个栏目，仍未达标。' : '本栏目已遍历，仍未达标。');
    } else t.hint = t.stats.missed ? '遍历结束，仍有未确认的详情页' : '自动化已完成';
    void request('end', {run:t.run});
  }
  function authorize(run) {
    if (!task || run !== task.run || task.mode === 'done') return 'stopped';
    if (task.move) return 'paused';
    if (task.url !== location.href) return 'stopped';
    const s = snapshot();
    if (changedColumn(task, s)) return 'stopped';
    if (task.goal && task.goal.date !== plan.today()) return 'paused';
    return running(task) && s.valid && samePage(task, s) && !task.transition ? 'running' : 'paused';
  }
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg.kind === 'query-points') {
      plan.queryScore({kind:msg.mode, range:msg.range}).then(reply, () => reply({error:'未能读取“我的积分”查询结果。'}));
      return true;
    }
    if (msg.kind === 'authorize') reply(authorize(msg.run));
    if (msg.kind === 'confirm-close')
      reply(Boolean(detail?.managed && detail.closing && document.hidden && !spinning() &&
        detail.url === location.href && location.href === msg.url && active(control())));
  });

  // 刷新前记住目标页。只有页码和内容都匹配才允许继续。
  function transition(t, s, now) {
    const p = t.transition, flip = p.kind === 'flip';
    if (now - p.at >= (flip ? 15000 : 20000)) {
      p.timedOut = true;
      pause(t, flip ? '翻页未确认，请检查页码和列表。' : '刷新或恢复页码超时，请检查列表。');
      return;
    }
    if (!s.valid || now - p.at < 1500) return;
    if (flip) {
      if (s.page === p.target && s.signature !== t.signature) {
        bindPage(t, s);
        manual = null;
      }
      return;
    }
    if (samePage(t, s)) {
      t.transition = null;
      t.hint = '已更新第 ' + t.page + ' 页';
    } else if (s.page === '1' && t.page !== '1' && s.bar && now - p.last >= 2500) {
      if (p.tries >= 3 || !gotoPage(s.bar, t.page)) {
        pause(t, '无法恢复到第 ' + t.page + ' 页，请检查分页控件。');
        return;
      }
      p.tries++;
      p.last = now;
      t.hint = '正在恢复第 ' + t.page + ' 页';
    }
  }
  function refresh(t, now) {
    if (!t.waitRead) {
      t.waitRead = now;
      t.nextQuery = now + 10000;
    }
    if (now - t.waitRead >= 45000) {
      pause(t, '已读标记仍未更新，请核对列表。继续时只核对结果。');
      return;
    }
    if (now < t.nextQuery) {
      t.hint = '等待已读标记更新，' + Math.ceil((t.nextQuery - now) / 1000) + ' 秒后查询';
      return;
    }
    const q = shown('button#btn1').find(b => text(b).replace(/\s/g, '') === '查询' && !disabled(b));
    if (!q) { pause(t, '没有找到可用的查询按钮。'); return; }
    t.transition = {kind:'query', at:now, tries:0, last:0};
    t.nextQuery = now + 10000;
    t.hint = '正在刷新第 ' + t.page + ' 页';
    q.click();
  }
  function expandGroup(t, section, btn) {
    if (!btn) return false;
    if (t.expanding === section) {
      if (Date.now() - t.expandAt > 6000) pause(t, '无法展开「' + section + '」，请检查左侧栏目。');
      return true;
    }
    t.expanding = section;
    t.expandAt = Date.now();
    t.hint = '正在展开「' + section + '」';
    btn.click();
    return true;
  }
  function identifyColumn(t) {
    const menu = plan.menu();
    if (menu.error) { pause(t, menu.error); return false; }
    if (!menu.current) {
      if (menu.hidden && expandGroup(t, menu.hidden.section, menu.hidden.expand)) return false;
      pause(t, '没有识别到当前选中的栏目，请核对左侧红色选中项。');
      return false;
    }
    t.place = menu.current;
    t.visited.add(t.place.key);
    t.selected = t.place.key;
    t.expanding = '';
    return true;
  }

  // 到达当前组最后一个可见栏目时才展开，按页面顺序走到末组，不绕回。
  function nextColumn(t, s, now) {
    const menu = plan.menu();
    if (menu.error) { pause(t, menu.error); return; }
    if (menu.current?.key !== t.place.key) { stop('所选栏目已改变，原任务已停止。'); return; }
    const {next, current} = menu;
    if (next?.section !== current.section && expandGroup(t, current.section, current.expand)) return;
    t.expanding = '';
    if (!next) { finish(t); return; }
    if (t.visited.has(next.key)) { pause(t, '栏目顺序已变化，已阻止重复进入「' + next.label + '」。'); return; }
    if (!t.ready) t.ready = now;
    if (now - t.ready < 1500) { t.hint = '本栏目已核对，下一栏目「' + next.label + '」'; return; }
    t.hint = '正在切换至「' + next.section + ' · ' + next.label + '」';
    t.move = {target:next, at:now, previous:s.list[0], stable:0, loaded:false};
    next.el.click();
  }

  function waitColumn(t, s, now) {
    const m = t.move, dest = m.target;
    if (now - m.at > 22000) {
      m.timedOut = true;
      pause(t, '未确认「' + dest.label + '」第 1 页，请检查栏目和页码。');
      return;
    }
    if (s.selected && s.selected !== t.place.key && s.selected !== dest.key) {
      stop('已切换到其他栏目，原任务已停止。');
      return;
    }
    if (!s.valid || spinning()) { m.loaded = true; m.stable = 0; return; }
    if (s.selected !== dest.key) {
      // 组件重绘后可能再次折叠，选中项需要重新显示。
      if (!s.selected) {
        const g = plan.menu().groups?.find(g => g.section === dest.section);
        if (g?.expand) expandGroup(t, dest.section, g.expand);
      }
      m.stable = 0; return;
    }
    const crumbs = shown('.ant-breadcrumb-link').map(text);
    if (crumbs.length && (!crumbs.includes(dest.section) || !crumbs.includes(dest.label))) {
      m.stable = 0; return;
    }
    if (s.page !== '1') {
      if (!m.jumped && now - m.at > 1600 && s.bar) m.jumped = gotoPage(s.bar, '1');
      m.stable = 0; return;
    }
    // 选中样式可能先变，须等正文也完成切换。
    if (!m.loaded && !s.empty && s.signature === t.signature && m.previous === s.list[0]) return;
    const stamp = JSON.stringify([location.href, s.column, s.signature, s.empty]);
    if (!m.stable || stamp !== m.stamp) { m.stamp = stamp; m.stable = now; return; }
    if (now - m.stable < 1000) return;
    t.url = location.href;
    t.column = s.column;
    t.selected = s.selected;
    t.place = dest;
    t.visited.add(dest.key);
    t.move = null;
    t.expanding = '';
    t.invalidAt = 0;
    bindPage(t, s);
    if (t.goal) t.goal.check = 'column';
  }

  async function checkGoal(t, current) {
    const g = t.goal;
    if (g.after > Date.now()) { t.hint = '等待积分入账后复查'; return; }
    t.hint = g.base === null ? '正在查询起始分数' : '正在核对区间积分';
    drawList(snapshot());
    const allowOpen = !g.triedOpen && g.base === null;
    g.triedOpen = true;
    const score = await request('score', {run:t.run, source:g.source, mode:g.kind,
      range:g.range, opening:g.opening, allowOpen});
    if (!current()) return;
    if (score?.waiting) {
      g.waitAt ||= Date.now();
      g.opening ||= score.opening;
      t.hint = '等待“我的积分”页面就绪';
      if (Date.now() - g.waitAt > 20000) pause(t, '等待积分页超时，请核对登录和页面状态后继续。');
      return;
    }
    g.waitAt = g.opening = null;
    const error = plan.updateGoal(g, score);
    if (error) { pause(t, error); return; }
    g.source = score.source;
    if (!plan.remaining(g)) { finish(t); return; }
    g.fresh = true;
    t.hint = g.check ? '等待积分入账后复查' : '已核对积分，继续本次任务';
  }

  function advance(t, s, now) {
    if (s.count !== s.list.length) {
      t.ready = 0;
      refresh(t, now);
      return;
    }
    if (s.empty || !s.bar || (s.arrow && disabled(s.arrow))) {
      if (t.multi) nextColumn(t, s, now);
      else finish(t);
      return;
    }
    if (!visible(s.arrow) || s.arrow.getAttribute('aria-disabled') !== 'false') {
      pause(t, '无法确认下一页是否可用，请核对分页控件。');
      return;
    }
    if (!t.ready) t.ready = now;
    if (now - t.ready < 2000) { t.hint = '本页已核对，即将翻页'; return; }
    t.transition = {kind:'flip', target:String(Number(t.page) + 1), at:now};
    t.hint = '正在等待第 ' + t.transition.target + ' 页加载';
    s.arrow.click();
  }

  const connectionError = '无法确认后台状态，请检查扩展是否已重新加载，并刷新列表页。';
  async function dispatch(t, h, current) {
    const title = name(h);
    t.hint = '正在核对「' + title + '」';
    const url = await getTarget(h);
    if (!current() || !h.isConnected || typing()) return;
    const live = snapshot();
    if (!live.valid || changedColumn(t, live) || !samePage(t, live) || live.list[t.cursor] !== h) return;
    if (!url) { pause(t, '无法安全取得「' + title + '」的详情地址。'); return; }
    const parsed = new URL(url);
    const id = new URLSearchParams(parsed.hash.slice(parsed.hash.indexOf('?') + 1)).get('articleId')?.trim();
    if (!id || parsed.origin !== location.origin || !parsed.hash.startsWith(DETAIL)) {
      pause(t, '未识别到有效文章编号，请核对详情地址。');
      return;
    }
    // 以文章 ID 去重，同名不同文仍可独立核对。收到后台回执后才移动游标。
    if (!t.seen.has(id)) {
      const ok = await request('open', {run:t.run, page:t.page, column:t.place?.label, url, title});
      if (!ok) { if (current()) pause(t, '未能在后台打开「' + title + '」，请检查扩展和详情页。'); return; }
      if (task !== t) return;
      t.seen.add(id);
      if (t.goal) t.goal.check = 'article';
      t.stats.pending++;
      t.lastProgress = Date.now();
    }
    t.cursor++;
    if (!current()) return;
    t.hint = t.cursor === t.size ? '等待后台返回核对结果' : '正在逐篇核对';
  }
  function scheduleNext(t, current) {
    t.timer = setTimeout(() => {
      t.timer = 0;
      if (current()) render();
    }, 800);
  }
  async function step(t, current) {
    if (t.goal && t.goal.date !== plan.today()) { pause(t, '已跨日，请停止任务并重新核对积分日期。'); return; }
    if (t.move) {
      if (!typing()) waitColumn(t, snapshot(), Date.now());
      return;
    }
    if (!t.registered) {
      const ok = await request('start', {run:t.run, goal:Boolean(t.goal)});
      t.registered = ok === true;
      if (!current()) return;
      if (!t.registered) { pause(t, ok?.error || connectionError); return; }
    }
    const stats = await request('status', {run:t.run});
    if (!current()) return;
    if (!stats || stats.pending + stats.confirmed + stats.missed !== t.seen.size) {
      pause(t, connectionError);
      return;
    }
    const now = Date.now(), s = snapshot();
    if (stats.pending !== t.stats.pending) t.lastProgress = now;
    t.stats = stats;
    if (changedColumn(t, s)) { stop('栏目已切换，原任务已停止。'); return; }
    if (typing()) { t.hint = '输入中，暂缓列表操作'; t.ready = 0; return; }
    if (t.transition) { transition(t, s, now); return; }
    if (!s.valid) {
      if (!t.invalidAt) t.invalidAt = now;
      t.hint = '等待文章和页码加载';
      if (now - t.invalidAt >= 20000) pause(t, '没有识别到完整的文章或页码。');
      return;
    }
    t.invalidAt = 0;
    if (!samePage(t, s)) { stop('页码或文章列表已改变，原任务已停止。'); return; }
    if (stats.pending && now - t.lastProgress >= 45000) {
      pause(t, '后台详情页等待超时，请检查未返回的页面。');
      return;
    }
    if (!stats.pending && t.goal && (t.goal.check || (!t.goal.fresh && now - t.goal.checkedAt > 20000))) {
      await checkGoal(t, current);
      return;
    }
    if (t.goal) t.goal.fresh = false;
    if (t.multi && !t.place && !identifyColumn(t)) return;
    if (t.cursor < t.size && stats.pending < (t.goal ? 1 : 2)) {
      await dispatch(t, s.list[t.cursor], current);
      if (current() && t.cursor < t.size) scheduleNext(t, current);
      return;
    }
    if (stats.pending) {
      t.hint = '等待后台返回核对结果';
      if (t.cursor < t.size) scheduleNext(t, current);
      return;
    }
    if (document.hidden && !t.goal && !t.multi) { t.hint = '请回到列表页，继续核对和翻页'; return; }
    advance(t, s, now);
  }
  function drive(t) {
    if (t.busy || t.timer || !running(t)) return;
    const epoch = t.epoch, current = () => running(t) && t.epoch === epoch;
    t.busy = true;
    step(t, current).catch(error => {
      console.warn('[law-check]', error.message);
      if (current()) pause(t, '页面结构或扩展状态异常，请核对后继续。');
    }).finally(() => {
      t.busy = false;
      if (route === location.hash && route.startsWith(LIST)) drawList(snapshot());
    });
  }

  // 详情只接受后台登记的文档。用户接管、切换文章或操作结果不明时不再自动点击。
  function release(d) {
    if (!d || d.released) return;
    d.released = true;
    d.managed = false;
    if (d.claiming || d.owned) void request('release');
  }
  function enterDetail() {
    const d = detail = {
      url:location.href, managed:false, released:false, claiming:document.hidden, owned:false,
      clicked:false, locked:false, checking:false, closing:false, observed:null, stableAt:0, activeAt:0
    };
    if (d.claiming) {
      request('claim').then(ok => {
        d.claiming = false;
        d.activeAt = 0;
        d.owned = ok === true;
        if (d.owned && !d.released && d === detail && d.url === location.href && document.hidden)
          d.managed = true;
        else if (d.owned) release(d);
      });
    }
  }
  function observe(d) {
    const b = control();
    if (b !== d.observed || !b || spinning()) {
      d.observed = b;
      d.stableAt = Date.now();
      d.activeAt = 0;
    }
    if (active(b)) {
      d.locked = true;
      if (!d.activeAt) d.activeAt = Date.now();
    } else d.activeAt = 0;
    return b;
  }
  function focusItem(b) {
    b.scrollIntoView({block:'center'});
    b.animate?.([{outline:'4px solid #079d91'}, {outline:'4px solid transparent'}], 1800);
  }
  function doLike(d, b) {
    if (d.locked || !eligible(b) || b !== d.observed || spinning() || Date.now() - d.stableAt < 1500) return;
    d.locked = d.clicked = true;
    if (!d.managed) focusItem(b);
    b.click();
  }
  async function checkDetail(d) {
    if (d.checking || !d.managed || d.closing || !document.hidden || spinning()) return;
    d.checking = true;
    try {
      const mode = await request('check');
      if (detail !== d || !d.managed || !document.hidden || d.url !== location.href) return;
      d.paused = mode === 'paused';
      if (d.paused) { d.activeAt = 0; return; }
      if (mode !== 'running') { release(d); return; }
      const b = observe(d);
      if (!b || spinning()) return;
      if (!active(b)) { doLike(d, b); return; }
      if (Date.now() - d.activeAt < 1500) return;
      d.closing = true;
      const result = await request('close');
      if (result === 'paused') d.closing = false;
      else if (result !== true) release(d);
    } catch (error) {
      console.warn('[law-check]', error.message);
      release(d);
    } finally { d.checking = false; }
  }
  function leave() {
    if (route.split('?')[0] === POINTS) void request('points-leave');
    if (task) stop('原列表已离开，任务已停止。');
    release(detail);
    detail = null;
    route = '';
  }
  function syncRoute() {
    if (route === location.hash) return;
    if (task?.move && location.hash.startsWith(LIST)) {
      route = location.hash;
      status.textContent = lastView = '';
      return;
    }
    const changed = Boolean(task && task.mode !== 'done');
    leave();
    notice = changed ? '页面已切换，原任务已停止。' : '';
    route = location.hash;
    candidate = manual = null;
    status.textContent = lastView = '';
    auto.hidden = end.hidden = next.hidden = locate.hidden = like.hidden = baseline.hidden = issues.hidden = true;
    options.hidden = help.hidden = scoreLine.hidden = true;
    if (plan.onPoints()) void request('points-ready');
    if (route.startsWith(DETAIL)) enterDetail();
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) release(detail);
  });
  document.addEventListener('click', e => {
    if (task && task.mode !== 'done' && e.isTrusted && plan.inMenu(e.target)) stop('手动选择了栏目，原任务已停止。');
  }, true);
  window.addEventListener('pagehide', leave);
  window.addEventListener('hashchange', render);
  window.addEventListener('popstate', render);

  // 手动核对的基线独立于列表任务。
  const scoreKey = score => 'law-check:baseline:' + score.date;
  function readBaseline(score) {
    try {
      const raw = sessionStorage.getItem(scoreKey(score));
      return raw !== null && /^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null;
    } catch { return null; }
  }
  function describeScore(score) {
    baseline.hidden = !score;
    if (!score) {
      const range = plan.rangeNow();
      if (range) return range.start + ' 至 ' + range.end + '\n区间总分 ' + range.total.toLocaleString('zh-CN') +
        ' 分\n自动任务从列表页启动。单日手动基线需选择同一天。';
      return '请选择全部积分并查询，单日基线需选择同一天。';
    }
    const value = readBaseline(score);
    baseline.textContent = value === null ? '记录基线' : '清除基线';
    const lines = [score.date + ' · 当日 ' + score.total + ' 分'];
    if (value === null) lines.push('查询后可记录基线，按当前标签页和日期保存。');
    else {
      const delta = score.total - value;
      lines.push('基线 ' + value + ' 分 · 本次变化 ' + (delta >= 0 ? '+' : '') + delta + ' 分');
      if (delta < 0) lines.push('总分低于基线，请核对日期、账号和查询结果。');
      else lines.push('此处为手动基线，自动任务按启动时的分数核对。');
    }
    lines.push('以最近一次查询为准，含同日其他操作。');
    return lines.join('\n');
  }
  baseline.onclick = () => {
    if (!location.hash.startsWith(POINTS)) return;
    const score = scoreNow();
    if (!score || lastView !== JSON.stringify(score)) { render(); return; }
    try {
      if (readBaseline(score) === null) sessionStorage.setItem(scoreKey(score), String(score.total));
      else sessionStorage.removeItem(scoreKey(score));
      status.textContent = '';
    } catch { status.textContent = '当前标签页无法保存基线，请检查浏览器存储设置。'; }
    render();
  };

  toggle.onclick = () => {
    out.hidden = footer.hidden = !out.hidden;
    toggle.textContent = out.hidden ? '展开' : '收起';
  };
  auto.onclick = () => {
    syncRoute();
    if (!route.startsWith(LIST)) return;
    const s = snapshot();
    if (task?.mode === 'running') pause(task, '已保留当前进度。');
    else if (task?.mode === 'paused') resume(task, s);
    else start(s);
    render();
  };
  end.onclick = () => {
    if (task) stop('任务已停止，未关闭的详情页交由手动管理。');
    render();
  };
  next.onclick = e => {
    syncRoute();
    if (!e.isTrusted || next.disabled || task || !route.startsWith(LIST)) return;
    const s = snapshot(), h = s.list.find(h => name(h) && !read(h));
    if (!s.valid || !h || h !== candidate || name(h) !== next.title) { render(); return; }
    manual = {page:s.page, signature:s.signature, index:s.list.indexOf(h), title:name(h)};
    (h.querySelector('span') || h).click();
    render();
  };
  locate.onclick = e => { if (e.isTrusted && control()) focusItem(control()); };
  like.onclick = e => {
    syncRoute();
    if (!e.isTrusted || like.disabled || !detail || detail.managed || detail.claiming) return;
    doLike(detail, control());
    render();
  };
  verify.onclick = () => {
    syncRoute();
    out.hidden = footer.hidden = false;
    toggle.textContent = '收起';
    let result;
    if (route.startsWith(LIST)) {
      const list = shown(header), unread = list.filter(h => !read(h));
      result = !list.length ? '等待文章列表加载' : unread.length ?
        '未读 ' + unread.length + ' 篇，首篇为「' + name(unread[0]) + '」' : '当前页全部已读';
    } else if (route.startsWith(POINTS)) {
      const range = plan.rangeNow();
      const rows = shown('.work-points-content table tr').map(r => [...r.querySelectorAll('td')].map(text));
      const recent = range && rows.find(r => r.length >= 5 && /浏览普法|点赞文章/.test(r[1]) &&
        /^\d+$/.test(r[3]) && r[4].slice(0,10) >= range.start && r[4].slice(0,10) <= range.end);
      result = !range ? '请选择全部积分并查询。' : recent ?
        '可见流水 · ' + recent[1] + ' +' + recent[3] + ' 分\n' + recent[4] : '当前表格未显示这段时间的浏览或点赞流水';
    } else {
      const b = control();
      result = !b ? '未找到唯一点赞控件' : active(b) ? '页面已显示点赞，积分请在明细核对' : '当前页面尚未显示已赞';
    }
    status.textContent = new Date().toLocaleTimeString('zh-CN') + ' 核对记录\n' + result;
  };

  function write(msg, label = '', warn = false) {
    panel.hidden = !msg;
    const headingText = '自动验收 · ' + version + (label ? ' · ' + label : '');
    if (heading.textContent !== headingText) heading.textContent = headingText;
    out.classList.toggle('warn', warn);
    if (out.textContent !== msg) out.textContent = msg;
  }
  function drawList(s) {
    const t = task, view = s.page + s.signature;
    if (lastView !== view) { lastView = view; status.textContent = ''; }
    const lines = [(s.page ? '第 ' + s.page + ' 页 · ' : '') + '当前页 ' + s.list.length + ' 篇 · 已读 ' + s.count + ' 篇'];
    options.hidden = Boolean(t && t.mode !== 'done');
    help.hidden = options.hidden ? !(t.goal && t.mode === 'paused') : !target.value.trim();
    scoreLine.hidden = !t?.goal;
    if (t?.goal) {
      const g = t.goal, type = {total:'当日总分',delta:'本次新增',range:'区间总分'}[g.kind];
      const fmt = n => n.toLocaleString('zh-CN');
      scoreLine.textContent = g.base === null ? type + '目标 ' + fmt(g.target) + ' 分 · 等待起始分数' :
        type + ' ' + fmt(plan.progress(g)) + ' / ' + fmt(g.target) + ' 分 · ' +
        (plan.remaining(g) ? '还差 ' + fmt(plan.remaining(g)) + ' 分' : '已达标') +
        '\n' + (g.range.start === g.date ? g.date : g.range.start + ' 至 ' + g.date) +
        '\n起始 ' + fmt(g.base) + ' 分 · 当前 ' + fmt(g.total) + ' 分';
    }
    auto.hidden = false;
    auto.disabled = (!t || t.mode === 'done') && !s.valid;
    auto.textContent = !t ? '开启自动化' : t.mode === 'paused' ? '继续任务' :
      t.mode === 'done' ? '从当前页重新开始' : '暂停自动化';
    end.hidden = !t || t.mode === 'done';
    next.hidden = Boolean(t);
    issues.hidden = !t?.stats.missed;
    if (t) {
      const {pending, confirmed, missed, records = []} = t.stats;
      const label = t.mode === 'paused' ? '已暂停' : t.mode === 'done' ?
        (t.goal ? (t.reached ? '已达标' : '未达标') : missed ? '待核对' : '已完成') : '运行中';
      if (t.place) lines.unshift(t.place.section + ' › ' + t.place.label + ' · 第 ' + t.visited.size + ' 个栏目');
      if (t.mode === 'done' && t.reached) {
        if (t.cursor < t.size) lines.push('已停止，本页剩余 ' + (t.size - t.cursor) + ' 篇未处理。');
      } else lines.push('本页待处理 ' + (t.size - t.cursor) + ' 篇 · 后台 ' + pending + ' 篇');
      lines.push('累计确认 ' + confirmed + ' 篇 · 未确认 ' + missed + ' 篇', t.hint);
      if (missed) {
        const log = (missed > records.length ? '仅显示最近 ' + records.length + ' 条\n' : '') + records.join('\n');
        const body = issues.querySelector('div');
        if (body.textContent !== log) body.textContent = log;
      }
      write(lines.join('\n'), label, Boolean(missed || t.mode === 'paused' || t.reached === false));
    } else {
      candidate = s.list.find(h => name(h) && !read(h));
      next.title = candidate ? name(candidate) : '';
      if (manual && !samePage(manual, s)) manual = null;
      const waiting = manual && candidate === s.list[manual.index];
      next.disabled = !s.valid || !candidate || Boolean(waiting);
      next.textContent = s.empty ? '暂无文章' : !s.list.length ? '等待读取列表' : !candidate ? '本页全部已读' :
        waiting ? '等待列表更新' : '打开下一篇未读';
      if (notice) lines.push(notice);
      else if (!s.valid) lines.push('等待文章和页码加载');
      else if (s.empty) lines.push('本栏目暂无文章，可选择按顺序继续。');
      else lines.push('从当前页开始，逐篇核对，含已读文章。');
      if (manual) lines.push('刚打开「' + manual.title + '」', read(s.list[manual.index]) ? '已从未读变为已读' : '等待已读标记');
      write(lines.join('\n'), '未运行', Boolean(notice));
    }
  }
  function render() {
    syncRoute();
    if (route.startsWith(LIST)) {
      const s = snapshot();
      if (task && changedColumn(task, s)) stop('栏目已切换，原任务已停止。');
      drawList(s);
      if (task) drive(task);
    } else if (route.startsWith(POINTS)) {
      const score = scoreNow(), view = JSON.stringify(score || plan.rangeNow());
      if (lastView !== view) status.textContent = '';
      lastView = view;
      write(describeScore(score));
    } else if (route.startsWith(DETAIL)) {
      const d = detail, b = observe(d);
      let msg = b ? classify(d.clicked, active(b), false) : '等待文章和点赞按钮加载';
      locate.hidden = like.hidden = d.managed || d.claiming || !b;
      if (d.managed) {
        msg += d.paused ? '\n列表任务已暂停' : '\n由原列表任务管理';
        void checkDetail(d);
      } else if (!d.claiming) {
        msg += '\n手动管理 · 本页不会自动关闭';
        like.disabled = d.locked || !eligible(b) || Date.now() - d.stableAt < 1500 || spinning();
        like.textContent = active(b) ? '已点赞' : d.locked ? '请核对页面状态' : like.disabled ? '核对状态中' : '为本篇点赞';
      }
      write(msg);
    } else write('');
  }
  render();
  setInterval(render, 1000);
})();
