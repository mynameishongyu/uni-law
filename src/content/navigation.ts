import type { Snapshot } from '@/content/pages/list';
import { pageAction, samePage, turnAction } from '@/task/navigation';
import { maxRetries } from '@/task/retry';
import { detailTimeoutMs, type Turn } from '@/task/state';
import { createColumns } from './columns';
import { trace } from './diagnostics';
import { bindPage, incomplete, matchesPage, sameColumn, takeNavigationRetry } from './list-state';
import type { Hooks, Services, Task } from './types';

export function createNavigation(services: Services, hooks: Hooks) {
  const { pause, finish } = hooks;
  const { disabled, visible } = services.runtime;
  const { gotoPage, queryButton } = services.list;
  const { identifyColumn, nextColumn, waitColumn } = createColumns(services, hooks);

  function verifiedReads(t: Task, s: Snapshot) {
    if (t.position.kind !== 'ready' || !matchesPage(t, s)) return;
    if (t.account === services.runtime.account() && s.readFlags.length === t.size) return s.readFlags;
  }

  function waitForDetails(t: Task, now: number) {
    if (!t.stats.pending) return false;
    if (now - t.lastProgress >= detailTimeoutMs) {
      t.expirePending = t.stats.pending;
      trace(t, '释放超时详情');
    }
    t.hint = '等待原文核对结果';
    return true;
  }

  // 只有同一栏目、同一页且有明确编号交集才接纳新的排列。动态链接无编号时保持保守。
  function reconcile(t: Task, s: Snapshot, now: number) {
    if (
      incomplete(t, s) ||
      !sameColumn(t, s) ||
      s.page !== t.page ||
      !s.pageIds.every(Boolean) ||
      new Set(s.pageIds).size !== s.list.length ||
      !s.pageIds.some(id => t.pageIds?.includes(id))
    )
      return false;
    if (t.listChange?.signature !== s.signature) {
      const since = t.listChange?.since ?? now;
      if (now - since >= 20000) {
        pause(t, '文章列表持续变化，请等待列表稳定后继续。');
        return true;
      }
      t.listChange = { signature: s.signature, since, stable: now };
      t.hint = '列表有变化，正在核对文章';
      return true;
    }
    if (now - t.listChange.stable < 1500) return true;
    // 旧的行号不再可信。先等待已发出的操作返回，不给新行记功。
    if (waitForDetails(t, now)) return true;
    const missing = t.pageIds?.filter(
      (id, index) =>
        id &&
        index >= t.cursor &&
        !t.seen.has(id) &&
        !s.pageIds.includes(id) &&
        (t.includeRead || t.readAtStart?.[index] === false)
    );
    if (missing?.length) {
      t.missingIds = [...new Set([...(t.missingIds ?? []), ...missing])];
      trace(t, '待处理文章移出本页');
    }
    bindPage(t, s);
    trace(t, '按文章编号重新核对');
    return true;
  }

  function reloadOrPause(t: Task, reason: string) {
    if (!t.reloadTried && t.registration === 'active' && t.url === location.href && !t.stats.pending) {
      t.reloadTried = true;
      t.reloadRequested = true;
      t.hint = '正在保存进度并重新加载列表';
      trace(t, '重新加载列表');
      return;
    }
    pause(t, reason);
  }

  function describe(t: Task, s: Snapshot, match?: boolean) {
    const page = /^[1-9]\d*$/.test(s.page) ? `第 ${s.page} 页` : '无页码';
    const target =
      t.position.kind === 'locate' && typeof t.position.target === 'string' ? t.position.target : t.page;
    t.verification = [
      `目标第 ${target} 页，实际${page}`,
      sameColumn(t, s) ? '栏目一致' : '栏目未匹配',
      s.loading ? '加载中' : '未显示加载标志',
      t.paged && !s.bar ? '分页缺失' : '',
      !s.valid || match === undefined ? '文章待核对' : match ? '文章一致' : '文章不符',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  function query(t: Task, now: number) {
    const p = t.position;
    const q = queryButton();
    if (!q) {
      const since = p.kind === 'locate' ? p.since : p.kind === 'query' ? p.at : t.nextQuery;
      if (now - since >= 20_000 && p.kind === 'ready') {
        deferReadChecks(t);
        return;
      }
      if (now - since >= 20_000)
        return pause(t, `未找到唯一可用的查询按钮，请检查列表后继续核对第 ${t.page} 页。`);
      t.hint = '正在等待查询按钮可用';
      return;
    }
    if (p.kind === 'locate') {
      // 恢复阶段仍需用保存的指纹核对文章。查询后只允许重新定位一次。
      p.retry = false;
      p.since = now;
      p.stable = 0;
      p.stamp = undefined;
      p.jumped = false;
    } else {
      t.position = { kind: 'query', at: now, tries: 0, last: 0 };
      t.nextQuery = now + 10000;
      if (p.kind === 'query') t.waitRead = now;
    }
    t.hint = `正在刷新第 ${t.page} 页`;
    trace(t, p.kind === 'ready' ? '刷新列表' : '重新查询');
    t.readQueries = (t.readQueries ?? 0) + 1;
    q.click();
  }

  function handleTurnTimeout(t: Task, s: Snapshot, p: Turn, now: number) {
    p.timedOut = true;
    if (p.kind === 'flip') {
      if (
        samePage(t, s) &&
        !incomplete(t, s) &&
        sameColumn(t, s) &&
        visible(s.arrow) &&
        !disabled(s.arrow) &&
        s.arrow.getAttribute('aria-disabled') === 'false' &&
        takeNavigationRetry(t)
      ) {
        p.at = now;
        p.timedOut = false;
        trace(t, '重试翻页');
        t.hint = `正在重试翻页（${t.navigationRetries}/${maxRetries}）`;
        s.arrow.click();
        return;
      }
      return reloadOrPause(t, '翻页未确认，请检查页码和列表。');
    }
    if (sameColumn(t, s) && (s.loading || !s.bar || s.page !== t.page)) {
      if (!s.loading && queryButton() && takeNavigationRetry(t)) {
        return query(t, now);
      }
      if (t.registration === 'active') return reloadOrPause(t, '无法恢复原页，请检查列表后继续。');
    }
    if (s.loading) return pause(t, `第 ${t.page} 页加载超时，请等列表加载完成后继续。`);
    if (t.paged && !s.bar) return pause(t, `未找到分页控件，请恢复原筛选后继续核对第 ${t.page} 页。`);
    if (!incomplete(t, s) && s.page === t.page)
      return pause(t, `第 ${t.page} 页文章或顺序已变化，请恢复原筛选和排序后继续。`);
    pause(t, `未能恢复第 ${t.page} 页，请检查列表后继续，将重新查询。`);
  }

  function transition(t: Task, s: Snapshot, now: number) {
    const p = t.position;
    if (p.kind !== 'flip' && p.kind !== 'query') return;
    if (p.kind === 'query') {
      describe(t, s, s.signature === t.signature);
      if (s.signature !== t.signature && reconcile(t, s, now)) return;
      t.listChange = undefined;
      if (p.retry && s.valid && sameColumn(t, s)) {
        if (!incomplete(t, s) && samePage(t, s) && s.count === t.size) {
          t.position = { kind: 'ready' };
          trace(t, '确认原列表');
          return;
        }
        return query(t, now);
      }
    }
    const action = turnAction(
      t,
      p,
      { page: s.page, signature: s.signature, complete: !incomplete(t, s), paged: !!s.bar },
      now
    );
    if (action === 'timeout') return handleTurnTimeout(t, s, p, now);
    if (action === 'arrived') return bindPage(t, s);
    if (action === 'refreshed') {
      t.position = { kind: 'ready' };
      trace(t, '确认原列表');
      t.hint = `已更新第 ${t.page} 页`;
    } else if (p.kind === 'query' && (action === 'failed' || action === 'jump')) {
      if (action === 'failed' || !gotoPage(s.bar, t.page)) {
        p.timedOut = true;
        return reloadOrPause(t, `无法恢复到第 ${t.page} 页，请检查分页控件。`);
      }
      if (!p.tries) p.at = now;
      p.tries++;
      p.last = now;
      trace(t, '恢复页码');
      t.hint = `正在恢复第 ${t.page} 页`;
    }
  }
  function deferReadChecks(t: Task) {
    trace(t, '延后核对已读');
    t.deferReads = true;
    t.waitRead = 0;
    t.hint = '部分已读状态待核对，继续处理';
  }
  function refresh(t: Task, now: number) {
    if (!t.waitRead) {
      t.waitRead = now;
      trace(t, '等待已读标记');
      t.readQueries = 0;
      t.nextQuery = now + 10000;
    }
    if (now - t.waitRead >= 45000 || ((t.readQueries ?? 0) >= maxRetries && now >= t.nextQuery)) {
      return deferReadChecks(t);
    }
    if (now < t.nextQuery) {
      t.hint = `等待已读标记更新，${Math.ceil((t.nextQuery - now) / 1000)} 秒后查询`;
      return;
    }
    query(t, now);
  }
  function advance(t: Task, s: Snapshot, now: number) {
    const action = pageAction(
      {
        count: t.deferReads ? s.list.length : s.count,
        size: s.list.length,
        empty: s.empty,
        paged: !!s.bar,
        last: !!s.arrow && disabled(s.arrow),
        canFlip: visible(s.arrow) && s.arrow?.getAttribute('aria-disabled') === 'false',
      },
      t.multi
    );
    if (action === 'refresh') {
      t.ready = 0;
      return refresh(t, now);
    }
    if (action === 'nextColumn') return nextColumn(t, s, now);
    if (action === 'finish') return finish(t);
    if (action === 'unknown') return reloadOrPause(t, '无法确认下一页是否可用，请核对分页控件。');
    if (!t.ready) t.ready = now;
    if (now - t.ready < 2000) {
      t.hint = '本页已核对，即将翻页';
      return;
    }
    t.position = { kind: 'flip', target: String(Number(t.page) + 1), at: now };
    trace(t, '翻页');
    t.hint = `正在等待第 ${t.position.target} 页加载`;
    s.arrow?.click();
  }

  return {
    verifiedReads,
    reconcile,
    waitForDetails,
    reloadOrPause,
    query,
    describe,
    transition,
    waitColumn,
    identifyColumn,
    advance,
  };
}
