import type { createNavigation } from './navigation';
import type { Hooks, Render, Services, Task } from './types';

type Actions = Hooks &
  Pick<Render, 'repaint'> & {
    nav: ReturnType<typeof createNavigation>;
    owns: (t: Task) => boolean;
    scheduleNext: (t: Task, current: () => boolean) => void;
  };

import { platform } from '@/platform';
import { goals } from '@/task/goals';
import { nextWork } from '@/task/state';

// 单次推进只负责在当前快照上决定下一步。异步回执需区分任务归属和本轮是否仍在运行。
export function createStep(
  services: Services,
  { nav, pause, stop, finish, scheduleNext, repaint, owns }: Actions
) {
  const { list, runtime, recovery } = services;
  const { detailId } = platform;
  const { snapshot, name, getTarget } = list;
  const { typing, request } = runtime;
  const { samePage, changedColumn, incomplete, transition, waitColumn, identifyColumn, advance } = nav;

  async function checkGoal(t: Task, current: () => boolean) {
    const g = t.goal;
    if (!g) return;
    if (g.after > Date.now()) {
      t.hint = '等待积分入账后复查';
      return;
    }
    t.hint = g.base === null ? '正在查询起始分数' : '正在核对区间积分';
    repaint();
    const allowOpen = !g.triedOpen && (g.base === null || g.check === 'resume');
    g.triedOpen = true;
    const score = await request('score', {
      run: t.run,
      tabId: g.tabId,
      reloading: g.reloading,
      mode: g.kind,
      range: g.range,
      opening: g.opening,
      allowOpen,
    });
    if (!current()) return;
    if (!score || 'error' in score)
      return pause(t, score ? score.error : '积分页未响应，请检查积分页后继续。');
    if ('waiting' in score) {
      g.waitAt ||= Date.now();
      g.opening ||= score.opening;
      g.reloading ||= score.reloading;
      t.hint = '等待“我的积分”页面就绪';
      if (Date.now() - g.waitAt > 20000) pause(t, '等待积分页超时，请核对登录和页面状态后继续。');
      return;
    }
    g.waitAt = g.opening = g.reloading = undefined;
    const error = goals.updateGoal(g, score, Date.now());
    if (error) {
      pause(t, error);
      return;
    }
    g.tabId = score.tabId;
    if (!goals.remaining(g)) {
      finish(t);
      return;
    }
    // 恢复时的查分只能解锁在途文章，仍须在它返回后再查一次才能派发下一篇。
    if (t.stats.pending) g.check = 'article';
    g.fresh = true;
    t.hint = g.check ? '等待积分入账后复查' : '已核对积分，继续本次任务';
  }

  const connectionError = '无法确认后台状态，请检查扩展是否已重新加载，并刷新列表页。';
  async function dispatch(t: Task, h: HTMLElement, current: () => boolean) {
    const title = name(h);
    t.hint = `正在核对「${title}」`;
    const url = await getTarget(h);
    if (!current() || !h.isConnected || typing()) return;
    const live = snapshot();
    if (incomplete(t, live) || changedColumn(t, live) || !samePage(t, live) || live.list[t.cursor] !== h)
      return;
    if (!url) {
      pause(t, `无法安全取得「${title}」的详情地址。`, '无法安全取得当前条目的详情地址。');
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
      if (ok == null) {
        if (!owns(t)) return;
        t.uncertain = id;
        if (current()) pause(t, '未收到开页回执，继续时将核对派发记录。');
        return;
      }
      if (!ok) {
        if (current())
          pause(t, `未能在后台打开「${title}」，请检查扩展和详情页。`, '未能在后台打开当前条目。');
        return;
      }
      if (!owns(t)) return;
      t.seen.add(id);
      if (t.goal) t.goal.check = 'article';
      t.stats.pending++;
      t.lastProgress = Date.now();
    }
    t.cursor++;
    if (!current()) return;
    t.hint = t.cursor === t.size ? '等待后台返回核对结果' : '正在逐篇核对';
  }

  async function step(t: Task, current: () => boolean) {
    if (t.goal && t.goal.date !== goals.today(Date.now())) {
      pause(t, '已跨日，请停止任务并重新核对积分日期。');
      return;
    }
    if (t.position.kind === 'locate') {
      if (!typing()) await recovery.locate(t, snapshot(), nav, current, pause);
      return;
    }
    if (t.position.kind === 'switch') {
      if (!typing()) waitColumn(t, snapshot(), Date.now());
      return;
    }
    if (!t.registered) {
      const ok = await request('start', { run: t.run, goal: Boolean(t.goal), state: recovery.pack(t) });
      t.registered = ok === true;
      if (!current()) return;
      if (!t.registered) {
        pause(t, typeof ok === 'object' ? ok.error : connectionError);
        return;
      }
    }
    const stats = await request('status', { run: t.run, known: t.seen.size, uncertain: t.uncertain });
    if (!current()) return;
    // 只有异常路径同步编号。恢复游标前仍要核对实时列表，不能仅因一次超时重发。
    if (stats !== false && stats.seen) {
      t.seen = new Set(stats.seen);
      if (t.uncertain && t.seen.has(t.uncertain)) {
        t.advanceRecovered = true;
        if (t.goal && t.goal.check !== 'resume') t.goal.check = 'article';
      }
      t.uncertain = undefined;
    }
    if (!stats || t.uncertain || stats.pending + stats.confirmed + stats.missed !== t.seen.size) {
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
    if (t.position.kind !== 'ready') {
      transition(t, s, now);
      return;
    }
    if (incomplete(t, s)) {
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
    if (t.advanceRecovered) {
      t.cursor++;
      t.advanceRecovered = false;
    }
    const action = nextWork(t, s.readFlags, document.hidden, now);
    if (action.kind === 'timeout') {
      pause(t, '后台详情页等待超时，请检查未返回的页面。');
      return;
    }
    if (action.kind === 'score') {
      await checkGoal(t, current);
      return;
    }
    if (t.goal) t.goal.fresh = false;
    if (t.multi && !t.place && !identifyColumn(t)) return;
    t.cursor = action.cursor;
    if (action.kind === 'dispatch') {
      const header = s.list[t.cursor];
      if (!header) return pause(t, '文章列表已变化，请核对后继续。');
      await dispatch(t, header, current);
      if (current() && t.cursor < t.size) scheduleNext(t, current);
      return;
    }
    if (action.kind === 'wait') {
      t.hint = '等待后台返回核对结果';
      if (t.cursor < t.size) scheduleNext(t, current);
      // 等待回执没有操作页面，绘制时复用本轮查完后台状态后的快照。
      return s;
    }
    if (action.kind === 'foreground') {
      t.hint = '请回到列表页，继续核对和翻页';
      return s;
    }
    advance(t, s, now);
  }

  return step;
}
