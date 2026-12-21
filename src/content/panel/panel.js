'use strict';

// 只负责面板显示和用户操作。任务状态由 runner 传入。
globalThis.UniLaw.createPanel = function createPanel(
  { name, short_name: shortName = name, version },
  { controlTask, stopTask, clearInputError, historyRequest }
) {
  const {
    panelTemplate: { icon, markup },
    goals,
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
  const auto = byId('auto'),
    end = byId('end'),
    issues = byId('issues');
  const content = root.querySelector('.content');
  const score = byId('score'),
    options = byId('options'),
    help = byId('help');
  const target = byId('target'),
    kind = byId('kind'),
    cross = byId('cross'),
    includeRead = byId('includeRead');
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
  root.querySelector('.brand').title = name + ' v' + version;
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
  const types = { delta: '本次新增', total: '当日总分', range: '区间总分' };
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
  const fmt = n => n.toLocaleString('zh-CN');
  function goalView(g, progress, remaining) {
    const type = types[g.kind],
      ready = g.base !== null,
      limit = fmt(g.target);
    const gap = !ready ? '等待起始分数' : remaining ? '还差 ' + fmt(remaining) + ' 分' : '已达标';
    const when = ready && g.range.start !== g.date ? g.range.start + ' 至 ' + g.date : g.date;
    const totals = ready ? '起始 ' + fmt(g.base) + ' 分 · 当前 ' + fmt(g.total) + ' 分' : '';
    put(
      score,
      ready
        ? type + ' ' + fmt(progress) + ' / ' + limit + ' 分 · ' + gap + '\n' + when + '\n' + totals
        : type + '目标 ' + limit + ' 分 · ' + gap
    );
    const short = date => date.slice(5).replace('-', '/');
    const period =
      !ready || g.range.start === g.date || g.range.start.slice(0, 4) !== g.date.slice(0, 4)
        ? when
        : short(g.range.start) + ' – ' + short(g.date);
    return {
      caption: type,
      gap: ready && !remaining ? (progress > g.target ? '超出 ' + fmt(progress - g.target) + ' 分' : '') : gap,
      value: ready ? fmt(progress) : '—',
      unit: '/ ' + limit + ' 分',
      done: ready ? progress : 0,
      total: g.target,
      subline: totals,
      period,
      periodTitle: when,
      mini: !ready
        ? '查询中'
        : remaining > 999999
          ? '已完成 ' + Math.floor((100 * progress) / g.target) + '%'
          : remaining
            ? gap
            : fmt(progress) + ' 分',
    };
  }
  function list({ s, t, summary, label, notice, hint, progress, remaining, left, inputError }) {
    const mode = t?.mode || 'idle';
    const action = mode === 'running' || mode === 'paused' ? mode : '';
    auto.dataset.mode = mode;
    auto.disabled = !action && !s.valid;
    button(
      auto,
      mode === 'running' ? 'Pause' : mode === 'done' ? 'RotateCcw' : 'Play',
      mode === 'running'
        ? '暂停自动化'
        : mode === 'paused'
          ? '继续任务'
          : mode === 'done'
            ? '从当前页重新开始'
            : '开启自动化'
    );
    end.hidden = !action;
    issues.hidden = !t?.stats.missed;
    if (issues.hidden) {
      issues.open = false;
      put(issues.querySelector('div'), '');
    } else {
      const { missed, records = [] } = t.stats;
      const prefix = missed > records.length ? '仅显示最近 ' + records.length + ' 条\n' : '';
      put(issues.querySelector('div'), prefix + records.join('\n'));
    }
    const warn = t ? Boolean(t.stats.missed || t.mode === 'paused' || t.reached === false) : Boolean(notice);
    const column = t?.place?.label || s.columnLabel;
    const page = s.page ? '第 ' + s.page + ' 页' : '读取中';
    const position = column ? column + ' · ' + page : page;
    const n = s.list.length;
    const plain = n
      ? {
          value: s.count,
          unit: '/ ' + n + ' 篇已读',
          done: s.count,
          total: n,
          segmented: true,
          position,
          mini: t ? '已确认 ' + fmt(t.stats.confirmed) + ' 篇' : s.count + '/' + n + ' 已读',
        }
      : { value: s.empty ? '暂无文章' : '正在读取列表', phrase: true, position, mini: page };
    configure.hidden = t?.mode !== 'done';
    if (configure.hidden) configure.setAttribute('aria-expanded', 'false');
    showOptions(!t || configure.getAttribute('aria-expanded') === 'true');
    help.hidden = options.hidden ? !(t?.goal && t.mode === 'paused') : !target.value.trim();
    score.hidden = !t?.goal;
    if (inputError) target.setAttribute('aria-invalid', 'true');
    else target.removeAttribute('aria-invalid');
    const context = byId('context');
    context.hidden = !t?.goal && !t?.place;
    if (!context.hidden) {
      const order = '第 ' + t.visited.size + ' 个栏目';
      const text = t.goal ? position : t.place.section;
      put(context.firstElementChild, text);
      context.firstElementChild.title = t.place ? order + ' · ' + t.place.section + ' › ' + position : text;
      put(context.lastElementChild, t.goal ? '已读 ' + s.count + '/' + n : order);
    }
    byId('stats').hidden = !t;
    if (t) {
      set('leftLabel', t.mode === 'done' ? '本页剩余' : '本页待办');
      set('left', left);
      for (const id of ['pending', 'confirmed', 'missed']) set(id, fmt(t.stats[id]));
      byId('missed').classList.toggle('hasIssues', Boolean(t.stats.missed));
    }
    show({
      label,
      summary,
      action,
      tone: warn ? 'warn' : t ? 'good' : '',
      hint,
      caution: warn,
      ...(t?.goal ? goalView(t.goal, progress, remaining) : plain),
    });
  }
  function draw(s, { task: t, notice, inputError }, connection) {
    byId('history').disabled = !!connection && !connection.ready;
    byId('history').title = connection?.temporary ? '历史记录（仅本标签页）' : '历史记录';
    const lines = [
      (s.page ? '第 ' + s.page + ' 页 · ' : '') + '当前页 ' + s.list.length + ' 篇 · 已读 ' + s.count + ' 篇',
    ];
    if (t) {
      const { pending, confirmed, missed } = t.stats;
      const left = t.includeRead
        ? Math.max(0, t.size - t.cursor)
        : s.readFlags.slice(t.cursor, t.size).filter(read => !read).length;
      const label =
        t.mode === 'paused'
          ? '已暂停'
          : t.mode === 'done'
            ? t.goal
              ? t.reached
                ? '已达标'
                : '未达标'
              : missed
                ? '待核对'
                : '已完成'
            : '运行中';
      if (t.place)
        lines.unshift(t.place.section + ' › ' + t.place.label + ' · 第 ' + t.visited.size + ' 个栏目');
      if (t.mode === 'done' && t.reached) {
        if (left) lines.push('已停止，本页剩余 ' + left + ' 篇未处理。');
      } else lines.push('本页待处理 ' + left + ' 篇 · 后台 ' + pending + ' 篇');
      lines.push('累计确认 ' + confirmed + ' 篇 · 未确认 ' + missed + ' 篇', t.hint);
      list({
        s,
        t,
        left,
        summary: lines.join('\n'),
        label,
        hint: t.hint,
        progress: t.goal && goals.progress(t.goal),
        remaining: t.goal && goals.remaining(t.goal),
      });
    } else {
      const hint =
        connection?.message ||
        notice ||
        (!s.valid
          ? '等待文章和页码加载'
          : s.empty
            ? '本栏目暂无文章，可开启自动切换栏目。'
            : connection?.temporary
              ? '暂未识别账号，进度仅保留在本标签页。'
              : '');
      if (hint) lines.push(hint);
      list({ s, label: '未运行', summary: lines.join('\n'), hint, notice, inputError });
      if (connection && !connection.ready) auto.disabled = true;
    }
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
