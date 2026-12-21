'use strict';

// 只负责面板显示和用户操作。任务状态由 runner 传入。
globalThis.UniLaw.createPanel = function createPanel(
  { name, short_name: shortName = name, version },
  { controlTask, stopTask, clearInputError, historyRequest }
) {
  const {
    panelTemplate: { icon, markup },
    panelView,
  } = globalThis.UniLaw;
  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483646;left:min(16px,3vw);bottom:min(18px,3vh);';
  const root = host.attachShadow({ mode: 'closed' });
  const byId = id => root.getElementById(id);
  root.innerHTML = markup;
  const history = globalThis.UniLaw.createHistory(root, historyRequest);

  const card = root.querySelector('section'),
    meter = byId('meter');
  const toggle = byId('toggle'),
    quick = byId('quick'),
    configure = byId('configure');
  const historyButton = /** @type {HTMLButtonElement} */ (byId('history'));
  const auto = /** @type {HTMLButtonElement} */ (byId('auto')),
    end = byId('end'),
    issues = /** @type {HTMLDetailsElement} */ (byId('issues'));
  const content = root.querySelector('.content');
  const score = byId('score'),
    options = byId('options'),
    help = byId('help');
  const target = /** @type {HTMLInputElement} */ (byId('target')),
    kind = /** @type {HTMLSelectElement} */ (byId('kind')),
    cross = /** @type {HTMLInputElement} */ (byId('cross')),
    includeRead = /** @type {HTMLInputElement} */ (byId('includeRead'));
  const put = (el, value) => {
    if (el.textContent !== String(value)) el.textContent = value;
  };
  const set = (id, value) => put(byId(id), value);
  const describe = (button, label) => {
    button.title = label;
    button.setAttribute('aria-label', label);
  };
  // 每秒刷新时只更新变化的内容，保留焦点、输入光标和已展开的记录。
  function button(el, glyph, label) {
    if (el.dataset.icon !== glyph) {
      el.dataset.icon = glyph;
      el.innerHTML = icon(glyph) + '<span></span>';
    }
    put(el.lastElementChild, label);
  }
  card.setAttribute('aria-label', name);
  root.querySelector('.brand').setAttribute('title', name + ' v' + version);
  set('label', shortName);
  set('version', ' · ' + version + ' · ');
  function quickAction() {
    const action = card.dataset.action;
    quick.hidden = !card.classList.contains('folded') || !action;
    if (quick.hidden) return;
    const pause = action === 'running';
    if (quick.dataset.action === action) return;
    quick.dataset.action = action;
    quick.innerHTML = icon(pause ? 'Pause' : 'Play');
    quick.dataset.icon = pause ? 'Pause' : 'Play';
    describe(quick, pause ? '暂停自动化' : '继续任务');
  }
  function fold(closed) {
    card.classList.toggle('folded', closed);
    toggle.setAttribute('aria-expanded', String(!closed));
    describe(toggle, closed ? '展开' : '收起');
    quickAction();
  }
  toggle.onclick = () => fold(!card.classList.contains('folded'));
  auto.onclick = () => controlTask(auto.dataset.mode);
  quick.onclick = () => {
    if (!quick.hidden) controlTask(quick.dataset.action);
  };
  end.onclick = stopTask;
  function showOptions(visible) {
    options.hidden = !visible;
    byId('scopeNote').hidden = !visible;
    if (visible) auto.setAttribute('aria-describedby', 'scopeNote');
    else auto.removeAttribute('aria-describedby');
  }
  configure.onclick = () => {
    const visible = options.hidden;
    configure.setAttribute('aria-expanded', String(visible));
    showOptions(visible);
    help.hidden = !visible || !target.value.trim();
    if (visible) {
      target.focus({ preventScroll: true });
      content.scrollTop += options.getBoundingClientRect().top - content.getBoundingClientRect().top - 10;
    }
  };
  function progress(done, total, segmented) {
    meter.hidden = !total;
    if (!total) return;
    const count = segmented && total <= 20 ? total : 1;
    if (meter.childElementCount !== count)
      meter.replaceChildren(...Array.from({ length: count }, () => document.createElement('i')));
    meter.classList.toggle('single', count === 1);
    if (count === 1) meter.style.setProperty('--done', Math.min(100, Math.max(0, (100 * done) / total)) + '%');
    else [...meter.children].forEach((el, i) => el.classList.toggle('done', i < done));
  }
  function show({
    label,
    summary,
    tone = '',
    action = '',
    mini,
    caption = '',
    gap = '',
    value,
    unit = '',
    position = '',
    subline = '',
    period = '',
    periodTitle = '',
    phrase = false,
    done = 0,
    total = 0,
    segmented = false,
    hint = '',
    caution = false,
  }) {
    host.style.display = 'block';
    card.dataset.tone = tone;
    card.dataset.action = action;
    set('state', label);
    set('out', summary);
    set('mini', mini);
    byId('mini').title = mini;
    byId('overline').hidden = !caption;
    set('caption', caption);
    set('gap', gap);
    set('number', value);
    byId('number').classList.toggle('phrase', phrase);
    byId('number').classList.toggle('long', !phrase && String(value).length > 9);
    set('unit', unit);
    byId('position').hidden = !position;
    set('position', position);
    byId('position').title = position;
    byId('subline').hidden = !subline;
    set('totals', subline);
    set('period', period);
    byId('period').title = periodTitle;
    byId('hint').title = hint;
    byId('hint').hidden = !hint;
    byId('hint').classList.toggle('caution', caution);
    set('hint', hint);
    progress(done, total, segmented);
    quickAction();
  }
  let explicitScope = false;
  function describeKind() {
    set(
      'condition',
      {
        delta: '从启动时的区间分数起算，含同一账号的其他操作。',
        total: '起止日期都选今天，积分类型选全部积分。',
        range: '查询区间需截至今天，积分类型选全部积分。',
      }[kind.value]
    );
  }
  kind.onchange = describeKind;
  describeKind();
  cross.onchange = () => {
    explicitScope = true;
  };
  function describeScope() {
    set(
      'scopeNote',
      includeRead.checked
        ? '从本页起打开所有文章，未点赞时自动补赞。'
        : '从本页起只打开未读文章，未点赞时自动补赞。'
    );
  }
  includeRead.onchange = describeScope;
  describeScope();
  target.oninput = () => {
    if (!explicitScope) cross.checked = !!target.value.trim();
    help.hidden = !target.value.trim();
    target.removeAttribute('aria-invalid');
    clearInputError();
  };

  function draw(s, state, connection) {
    const view = panelView(s, state, connection);
    const { mode, context, stats, display } = view;
    historyButton.disabled = !!connection && !connection.ready;
    historyButton.title = connection?.temporary ? '历史记录（仅本标签页）' : '历史记录';
    auto.dataset.mode = mode;
    auto.disabled = view.disabled;
    button(auto, view.button[0], view.button[1]);
    end.hidden = !display.action;
    issues.hidden = !view.hasIssues;
    if (issues.hidden) issues.open = false;
    put(issues.querySelector('div'), view.issues);
    configure.hidden = mode !== 'done';
    if (configure.hidden) configure.setAttribute('aria-expanded', 'false');
    showOptions(mode === 'idle' || configure.getAttribute('aria-expanded') === 'true');
    score.hidden = !('scoreText' in display);
    if ('scoreText' in display) put(score, display.scoreText);
    help.hidden = options.hidden ? score.hidden || mode !== 'paused' : !target.value.trim();
    if (view.inputError) target.setAttribute('aria-invalid', 'true');
    else target.removeAttribute('aria-invalid');
    byId('context').hidden = !context;
    if (context) {
      const title = byId('context').firstElementChild;
      put(title, context.text);
      title.setAttribute('title', context.title);
      put(byId('context').lastElementChild, context.detail);
    }
    byId('stats').hidden = !stats;
    if (stats) {
      for (const [id, value] of Object.entries(stats)) set(id, value);
      byId('missed').classList.toggle('hasIssues', view.hasIssues);
    }
    show(display);
  }

  function restore(t) {
    target.value = t.goal ? String(t.goal.target) : '';
    kind.value = t.goal?.kind || 'delta';
    includeRead.checked = t.includeRead;
    cross.checked = t.multi;
    explicitScope = true;
    describeKind();
    describeScope();
  }

  function reset() {
    history.reset();
    host.style.display = 'none';
    target.value = '';
    kind.value = 'delta';
    includeRead.checked = true;
    cross.checked = explicitScope = false;
    describeKind();
    describeScope();
    configure.setAttribute('aria-expanded', 'false');
    issues.open = false;
    target.removeAttribute('aria-invalid');
    content.scrollTop = 0;
  }
  host.style.display = 'none';
  document.body.append(host);
  return {
    draw,
    reset,
    restore,
    settings: () => ({
      target: target.value,
      kind: kind.value,
      multi: cross.checked,
      includeRead: includeRead.checked,
    }),
  };
};
