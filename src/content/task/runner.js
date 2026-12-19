'use strict';

// 任务和定时器属于原列表文档。刷新视图与调度下一步分开，避免异步回执重入。
globalThis.LawCheck.createRunner = function createRunner({ render, repaint }) {
  const { platform, list, runtime, goals, createNavigation } = globalThis.LawCheck;
  const { LIST, detailId, maxPending } = platform;
  const { snapshot, name, getTarget } = list;
  const { typing, request } = runtime;
  const { samePage, changedColumn, bindPage, transition, waitColumn, identifyColumn, advance } = createNavigation({
    pause,
    stop,
    finish,
  });
  let task = null;
  let notice = '',
    inputError = false;

  function reset(message = '') {
    if (task) stop(message);
    inputError = false;
    notice = message;
  }

  function clearInputError() {
    if (!inputError) return;
    inputError = false;
    notice = '';
    repaint();
  }

  // 一个任务只属于启动时的列表文档。暂停保留游标，停止才释放所有权。
  const running = t =>
    task === t && t.mode === 'running' && (t.url === location.href || (t.move && location.hash.startsWith(LIST)));
  function start(s, settings) {
    if (!s.valid) {
      notice = '列表或页码尚未就绪，请等加载完成后再试。';
      return;
    }
    const { target, kind, multi } = settings;
    const goal = goals.newGoal(target, kind);
    inputError = Boolean(goal?.error);
    if (inputError) {
      notice = goal.error;
      task = null;
      return;
    }
    notice = '';
    task = {
      run: crypto.getRandomValues(new Uint32Array(4)).join('-'),
      url: location.href,
      column: s.column,
      mode: 'running',
      epoch: 0,
      goal,
      multi,
      includeRead: settings.includeRead !== false,
      selected: s.selected,
      visited: new Set(),
      place: null,
      move: null,
      seen: new Set(),
      registered: false,
      busy: false,
      stats: { pending: 0, confirmed: 0, missed: 0 },
      lastProgress: Date.now(),
      timer: 0,
      invalidAt: 0,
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
      else {
        t.move.at = Date.now();
        t.move.stable = 0;
        t.move.jumped = false;
      }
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
      void request('end', { run: old.run });
    }
    notice = reason;
  }
  function finish(t) {
    t.mode = 'done';
    if (t.goal) {
      t.reached = goals.remaining(t.goal) === 0;
      t.hint = t.reached
        ? '积分已达标，已停止后续操作。'
        : t.multi
          ? '已到最后一个栏目，仍未达标。'
          : '本栏目已遍历，仍未达标。';
    } else t.hint = t.stats.missed ? '遍历结束，仍有未确认的详情页' : '自动化已完成';
    void request('end', { run: t.run });
  }
  function authorize(run) {
    if (!task || run !== task.run || task.mode === 'done') return 'stopped';
    if (task.move) return 'paused';
    if (task.url !== location.href) return 'stopped';
    const s = snapshot();
    if (changedColumn(task, s)) return 'stopped';
    if (task.goal && task.goal.date !== goals.today()) return 'paused';
    return running(task) && s.valid && samePage(task, s) && !task.transition ? 'running' : 'paused';
  }

  async function checkGoal(t, current) {
    const g = t.goal;
    if (g.after > Date.now()) {
      t.hint = '等待积分入账后复查';
      return;
    }
    t.hint = g.base === null ? '正在查询起始分数' : '正在核对区间积分';
    repaint();
    const allowOpen = !g.triedOpen && g.base === null;
    g.triedOpen = true;
    const score = await request('score', {
      run: t.run,
      source: g.source,
      mode: g.kind,
      range: g.range,
      opening: g.opening,
      allowOpen,
    });
    if (!current()) return;
    if (score?.waiting) {
      g.waitAt ||= Date.now();
      g.opening ||= score.opening;
      t.hint = '等待“我的积分”页面就绪';
      if (Date.now() - g.waitAt > 20000) pause(t, '等待积分页超时，请核对登录和页面状态后继续。');
      return;
    }
    g.waitAt = g.opening = null;
    const error = goals.updateGoal(g, score);
    if (error) {
      pause(t, error);
      return;
    }
    g.source = score.source;
    if (!goals.remaining(g)) {
      finish(t);
      return;
    }
    g.fresh = true;
    t.hint = g.check ? '等待积分入账后复查' : '已核对积分，继续本次任务';
  }

  const connectionError = '无法确认后台状态，请检查扩展是否已重新加载，并刷新列表页。';
  async function dispatch(t, h, current) {
    const title = name(h);
    t.hint = '正在核对「' + title + '」';
    const url = await getTarget(h);
    if (!current() || !h.isConnected || typing()) return;
    const live = snapshot();
    if (!live.valid || changedColumn(t, live) || !samePage(t, live) || live.list[t.cursor] !== h) return;
    if (!url) {
      pause(t, '无法安全取得「' + title + '」的详情地址。');
      return;
    }
    const id = detailId(new URL(url));
    if (!id) {
      pause(t, '未识别到有效文章编号，请核对详情地址。');
      return;
    }
    // 以文章 ID 去重，同名不同文仍可独立核对。收到后台回执后才移动游标。
    if (!t.seen.has(id)) {
      const ok = await request('open', { run: t.run, page: t.page, column: t.place?.label, url, title });
      if (!ok) {
        if (current()) pause(t, '未能在后台打开「' + title + '」，请检查扩展和详情页。');
        return;
      }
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
    if (t.goal && t.goal.date !== goals.today()) {
      pause(t, '已跨日，请停止任务并重新核对积分日期。');
      return;
    }
    if (t.move) {
      if (!typing()) waitColumn(t, snapshot(), Date.now());
      return;
    }
    if (!t.registered) {
      const ok = await request('start', { run: t.run, goal: Boolean(t.goal) });
      t.registered = ok === true;
      if (!current()) return;
      if (!t.registered) {
        pause(t, ok?.error || connectionError);
        return;
      }
    }
    const stats = await request('status', { run: t.run });
    if (!current()) return;
    if (!stats || stats.pending + stats.confirmed + stats.missed !== t.seen.size) {
      pause(t, connectionError);
      return;
    }
    const now = Date.now(),
      s = snapshot();
    if (stats.pending !== t.stats.pending) t.lastProgress = now;
    t.stats = stats;
    if (changedColumn(t, s)) {
      stop('栏目已切换，原任务已停止。');
      return;
    }
    if (typing()) {
      t.hint = '输入中，暂缓列表操作';
      t.ready = 0;
      return;
    }
    if (t.transition) {
      transition(t, s, now);
      return;
    }
    if (!s.valid) {
      if (!t.invalidAt) t.invalidAt = now;
      t.hint = '等待文章和页码加载';
      if (now - t.invalidAt >= 20000) pause(t, '没有识别到完整的文章或页码。');
      return;
    }
    t.invalidAt = 0;
    if (!samePage(t, s)) {
      stop('页码或文章列表已改变，原任务已停止。');
      return;
    }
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
    // 保留原列表索引。解析链接可能触发标题点击，须在此之前跳过已读项。
    if (!t.includeRead) {
      while (t.cursor < t.size && s.readFlags[t.cursor]) t.cursor++;
    }
    if (t.cursor < t.size && stats.pending < maxPending(t.goal)) {
      await dispatch(t, s.list[t.cursor], current);
      if (current() && t.cursor < t.size) scheduleNext(t, current);
      return;
    }
    if (stats.pending) {
      t.hint = '等待后台返回核对结果';
      if (t.cursor < t.size) scheduleNext(t, current);
      return;
    }
    if (document.hidden && !t.goal && !t.multi) {
      t.hint = '请回到列表页，继续核对和翻页';
      return;
    }
    advance(t, s, now);
  }
  function drive(t) {
    if (t.busy || t.timer || !running(t)) return;
    const epoch = t.epoch,
      current = () => running(t) && t.epoch === epoch;
    t.busy = true;
    step(t, current)
      .catch(error => {
        console.warn('[law-check]', error.message);
        if (current()) pause(t, '页面结构或扩展状态异常，请核对后继续。');
      })
      .finally(() => {
        t.busy = false;
        repaint();
      });
  }

  // 消息或定时器可能刚刚改变任务状态，只响应画面上对应的操作。
  function control(expected, settings) {
    if ((task?.mode || 'idle') !== expected) return;
    if (expected === 'running') pause(task, '已保留当前进度。');
    else if (expected === 'paused') resume(task, snapshot());
    else start(snapshot(), settings);
  }
  function tick(s) {
    if (task && changedColumn(task, s)) stop('栏目已切换，原任务已停止。');
    repaint(s);
    if (task) drive(task);
  }

  return {
    control,
    tick,
    stop,
    reset,
    authorize,
    clearInputError,
    isMoving: () => Boolean(task?.move),
    isActive: () => Boolean(task && task.mode !== 'done'),
    state: () => ({ task, notice, inputError }),
  };
};
