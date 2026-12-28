import { platform } from '@/platform';
import { goals } from '@/task/goals';
import { samePage } from '@/task/navigation';
import { goalAction, mergeReceipts } from '@/task/receipts';
import { maxRetries, nextRetry } from '@/task/retry';
import { nextWork, remainingArticles } from '@/task/state';
import { diagnostic, trace } from './diagnostics';
import { changedColumn, incomplete, matchesPage } from './list-state';
import type { createNavigation } from './navigation';
import type { Snapshot } from './pages/list';
import { createScoreCheck } from './scoring';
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
  const { snapshot, name } = list;
  const { typing, request } = runtime;
  const { transition, waitColumn, identifyColumn, advance } = nav;

  const checkGoal = createScoreCheck(services, { pause, finish, repaint });

  const connectionError = '无法确认后台状态，请检查扩展是否已重新加载，并刷新列表页。';
  function reconnect(t: Task) {
    t.connectionRetry = nextRetry(t.connectionRetry);
    if (!t.connectionRetry) return pause(t, connectionError);
    trace(t, '重连任务后台');
    t.hint = `正在重新连接任务后台（${t.connectionRetry.attempt}/${maxRetries}）`;
  }
  function retryArticle(t: Task) {
    t.articleRetry = nextRetry(t.articleRetry);
    if (t.articleRetry) {
      trace(t, '重试文章');
      const row = snapshot().list[t.cursor];
      t.hint = `${row ? `「${name(row)}」` : '文章'}暂不可用，准备重试（${t.articleRetry.attempt}/${maxRetries}）`;
      return;
    }
    const id = t.pageIds?.[t.cursor];
    t.cursor++;
    if (id) t.missingIds = [...new Set([...(t.missingIds ?? []), id])];
    else t.skipped = (t.skipped ?? 0) + 1;
    t.failedInRow = (t.failedInRow ?? 0) + 1;
    trace(t, '跳过异常文章');
    t.hint = '文章无法打开，已记为未确认';
  }

  async function dispatch(t: Task, h: HTMLElement, unread: boolean, current: () => boolean) {
    trace(t, '打开详情');
    if (t.articleRetry && Date.now() < t.articleRetry.at) return;
    const known = t.pageIds?.[t.cursor];
    if (known && t.seen.has(known)) {
      t.cursor++;
      return;
    }
    const title = name(h);
    t.hint = `正在核对「${title}」`;
    const url = await list.getTarget(h);
    if (!current() || !h.isConnected || typing()) return;
    const live = snapshot();
    if (!matchesPage(t, live) || live.list[t.cursor] !== h) return;
    if (!url || !URL.canParse(url)) return retryArticle(t);
    const id = detailId(new URL(url));
    if (!id || (live.pageIds[t.cursor] && live.pageIds[t.cursor] !== id)) return retryArticle(t);
    if (t.pageIds) t.pageIds[t.cursor] = id;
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
        trace(t, '核对开页结果');
        t.hint = '正在核对开页结果';
        return;
      }
      if (!ok) {
        if (current()) retryArticle(t);
        return;
      }
      t.seen.add(id);
      if (goals.hasTarget(t.goal)) t.goal.check = 'article';
      t.stats.pending++;
      t.lastProgress = Date.now();
      trace(t, '已派发');
    }
    t.articleRetry = undefined;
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
    if (t.position.kind === 'locate' && !t.expirePending) {
      if (!typing()) await recovery.locate(t, observed, nav, current, pause);
      return;
    }
    if (t.position.kind === 'switch') {
      if (!typing()) waitColumn(t, observed, Date.now());
      return;
    }
    if (t.connectionRetry && t.connectionRetry.at > Date.now()) return;
    if (t.registration !== 'active') {
      t.registration = 'unconfirmed';
      const ok = await request('start', {
        run: t.run,
        state: { ...recovery.pack(t), diagnostic: diagnostic(t) },
      });
      if (ok === true) t.registration = 'active';
      if (!current()) return;
      if (ok !== true) {
        if (typeof ok === 'object') pause(t, ok.error);
        else reconnect(t);
        return;
      }
    }
    const stats = await request('status', {
      run: t.run,
      known: t.seen.size,
      expire: t.expirePending,
      uncertain: t.uncertain,
      readFlags: nav.verifiedReads(t, observed),
    });
    if (!current()) return;
    const now = Date.now();
    const updated = mergeReceipts(t, stats, now);
    if (!updated) {
      trace(t, stats ? '回执校验失败' : '未取得后台状态');
      return stats ? pause(t, connectionError) : reconnect(t);
    }
    t.connectionRetry = undefined;
    t.expirePending = undefined;
    if (t.uncertain && !updated.advanceRecovered) retryArticle(t);
    if (updated.advanceRecovered) t.articleRetry = undefined;
    if (updated.stats.confirmed > t.stats.confirmed) t.failedInRow = 0;
    else if (updated.stats.missed > t.stats.missed)
      t.failedInRow = (t.failedInRow ?? 0) + updated.stats.missed - t.stats.missed;
    const { settled, ...changes } = updated;
    Object.assign(t, changes);
    if (settled) trace(t, '收到回执');
    if (t.position.kind === 'locate') return;
    const s = snapshot();
    const change = changedColumn(t, s);
    if (change) return stop(change);
    // 达标后只等原列表的回执。页面加载或焦点停在输入框不应无限期阻塞归档。
    const next = goalAction(t.goal, t.stats, now);
    if (next === 'wait') return;
    if (next === 'finish') return finish(t);
    if ((t.failedInRow ?? 0) >= 5) return pause(t, '连续多篇文章无法确认，请检查平台登录和详情页后继续。');
    if (typing()) {
      trace(t, '等待输入结束');
      t.hint = '输入中，暂缓列表操作';
      t.ready = 0;
      return;
    }
    if (t.position.kind !== 'ready') {
      transition(t, s, now);
      return;
    }
    if (incomplete(t, s)) {
      trace(t, '等待列表加载');
      if (!t.invalidAt) t.invalidAt = now;
      t.hint = '等待文章和页码加载';
      if (now - t.invalidAt >= 20000 && !nav.waitForDetails(t, now))
        nav.reloadOrPause(t, '没有识别到完整的文章或页码。');
      return;
    }
    t.invalidAt = 0;
    if (!samePage(t, s)) {
      if (nav.reconcile(t, s, now)) return;
      if (s.page !== t.page) return stop(`页码从第 ${t.page} 页变为第 ${s.page} 页，原任务已停止。`);
      if (s.list.length !== t.size)
        return stop(`本页文章从 ${t.size} 篇变为 ${s.list.length} 篇，原任务已停止。`);
      return stop('本页文章的标题、链接或顺序有变化，原任务已停止。');
    }
    t.listChange = undefined;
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
    const action = nextWork(t, s.readFlags, now);
    if (action.kind === 'timeout') {
      nav.waitForDetails(t, now);
      return;
    }
    if (action.kind === 'score') {
      await checkGoal(t, current);
      return;
    }
    if (t.goal) t.goal.fresh = false;
    if (t.multi && !t.place && !identifyColumn(t)) return;
    if (action.cursor !== t.cursor) t.articleRetry = undefined;
    t.cursor = action.cursor;
    if (action.kind === 'dispatch') {
      const header = s.list[t.cursor];
      if (!header) return pause(t, '文章列表已变化，请核对后继续。');
      await dispatch(t, header, s.readFlags[t.cursor] === false, current);
      if (current() && !t.uncertain && !t.articleRetry && t.cursor < t.size) scheduleNext(t, current);
      return;
    }
    if (action.kind === 'wait') {
      trace(t, '等待详情回执');
      t.hint = '等待后台返回核对结果';
      if (t.cursor < t.size) scheduleNext(t, current);
      return s;
    }
    advance(t, s, now);
  }

  return step;
}
