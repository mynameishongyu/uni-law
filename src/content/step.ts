import { platform } from '@/platform';
import { goals } from '@/task/goals';
import { goalAction, mergeReceipts } from '@/task/receipts';
import { nextWork, remainingArticles } from '@/task/state';
import type { createNavigation } from './navigation';
import type { Snapshot } from './pages/list';
import type { Hooks, Render, Services, Task } from './types';

type Actions = Hooks &
  Pick<Render, 'repaint'> & {
    nav: ReturnType<typeof createNavigation>;
    owns: (t: Task) => boolean;
    scheduleNext: (t: Task, current: () => boolean) => void;
  };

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
    const failed = (reason: string) => {
      if (goals.hasTarget(g)) return pause(t, reason);
      g.unavailable = true;
      g.check = '';
      g.waitAt = g.opening = g.reloading = undefined;
      t.hint = '积分未获取，继续核对文章。';
    };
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
      range: g.range,
      opening: g.opening,
      allowOpen,
    });
    if (!current()) return;
    if (!score || 'error' in score) return failed(score ? score.error : '积分页未响应，请检查积分页后继续。');
    if ('waiting' in score) {
      g.waitAt ||= Date.now();
      g.opening ||= score.opening;
      g.reloading ||= score.reloading;
      t.hint = '等待“我的积分”页面就绪';
      if (Date.now() - g.waitAt > (goals.hasTarget(g) ? 20000 : 5000))
        failed(score.reason || '无法连接“我的积分”，请刷新同一窗口的积分页后继续。');
      return;
    }
    g.waitAt = g.opening = g.reloading = undefined;
    const error = goals.updateGoal(g, score, Date.now());
    if (error) return failed(error);
    g.tabId = score.tabId;
    const next = goalAction(g, t.stats, Date.now());
    if (next !== 'continue') {
      // 查分期间原列表可能刚变为已读。下一轮用新快照核对，达标后不再派发。
      if (next === 'wait') t.hint = '积分已达标，正在核对阅读记录。';
      else finish(t);
      return;
    }
    if (t.stats.pending && goals.hasTarget(g)) g.check = 'article';
    g.fresh = true;
    t.hint = g.check ? '等待积分入账后复查' : '已核对积分，继续本次任务';
  }

  const connectionError = '无法确认后台状态，请检查扩展是否已重新加载，并刷新列表页。';
  async function dispatch(t: Task, h: HTMLElement, unread: boolean, current: () => boolean) {
    const title = name(h);
    t.hint = `正在核对「${title}」`;
    const url = await getTarget(h);
    if (!current() || !h.isConnected || typing()) return;
    const live = snapshot();
    if (incomplete(t, live) || changedColumn(t, live) || !samePage(t, live) || live.list[t.cursor] !== h)
      return;
    if (!url) {
      pause(t, `无法安全取得「${title}」的详情地址。`, { historyReason: '无法安全取得当前条目的详情地址。' });
      return;
    }
    const id = detailId(new URL(url));
    if (!id) {
      pause(t, '未识别到有效文章编号，请核对详情地址。');
      return;
    }
    if (!t.seen.has(id)) {
      const ok = await request('open', {
        run: t.run,
        url,
        title,
        unreadIndex: unread ? t.cursor : undefined,
      });
      if (ok == null) {
        if (!owns(t)) return;
        t.uncertain = id;
        if (current()) pause(t, '未收到开页回执，继续时将核对派发记录。');
        return;
      }
      if (!ok) {
        if (current())
          pause(t, `未能在后台打开「${title}」，请检查扩展和详情页。`, {
            historyReason: '未能在后台打开当前条目。',
          });
        return;
      }
      if (!owns(t)) return;
      t.seen.add(id);
      if (goals.hasTarget(t.goal)) t.goal.check = 'article';
      t.stats.pending++;
      t.lastProgress = Date.now();
    }
    t.cursor++;
    if (!current()) return;
    t.hint = t.cursor === t.size ? '等待后台返回核对结果' : '正在逐篇核对';
  }

  async function step(t: Task, current: () => boolean, observed: Snapshot) {
    if (t.goal && t.goal.date !== goals.today(Date.now())) {
      if (goals.hasTarget(t.goal)) return pause(t, '已跨日，请停止任务并重新核对积分日期。');
      t.goal.unavailable = true;
      t.goal.check = '';
    }
    if (t.position.kind === 'locate') {
      if (!typing()) await recovery.locate(t, snapshot(), nav, current, pause);
      return;
    }
    if (t.position.kind === 'switch') {
      if (!typing()) waitColumn(t, snapshot(), Date.now());
      return;
    }
    if (t.registration !== 'active') {
      t.registration = 'unconfirmed';
      const ok = await request('start', { run: t.run, state: recovery.pack(t) });
      if (ok === true) t.registration = 'active';
      if (!current()) return;
      if (ok !== true) {
        pause(t, typeof ok === 'object' ? ok.error : connectionError);
        return;
      }
    }
    const stats = await request('status', {
      run: t.run,
      known: t.seen.size,
      uncertain: t.uncertain,
      readFlags: nav.verifiedReads(t, observed),
    });
    if (!current()) return;
    const now = Date.now();
    const updated = mergeReceipts(t, stats, now);
    if (!updated) return pause(t, connectionError);
    Object.assign(t, updated);
    const s = snapshot();
    if (changedColumn(t, s)) {
      stop('栏目已切换，原任务已停止。');
      return;
    }
    // 达标后只等原列表的回执。页面加载或焦点停在输入框不应无限期阻塞归档。
    const next = goalAction(t.goal, t.stats, now);
    if (next === 'wait') return;
    if (next === 'finish') return finish(t);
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
    if (t.pageChecks && !goals.hasTarget(t.goal)) {
      const sent = t.seen.size - t.pageChecks.seenBefore;
      const total = Math.min(t.size, sent + remainingArticles(t, s.readFlags));
      if (total !== t.pageChecks.total) t.pageChecks = { ...t.pageChecks, total };
    }
    // 若请求期间已读标记刚更新，下一轮先结算这些行，再翻页或结束任务。
    if (t.stats.outcomes?.pendingReads.some(index => s.readFlags[index])) return;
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
      await dispatch(t, header, s.readFlags[t.cursor] === false, current);
      if (current() && t.cursor < t.size) scheduleNext(t, current);
      return;
    }
    if (action.kind === 'wait') {
      t.hint = '等待后台返回核对结果';
      if (t.cursor < t.size) scheduleNext(t, current);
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
