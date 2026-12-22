import type { Snapshot } from '@/content/pages/list';
import { columnAction, pageAction, samePage, turnAction } from '@/task/navigation';
import type { Column } from '@/types/storage';
import type { Hooks, Services, Task } from './types';
export function createNavigation({ list, runtime }: Services, { pause, stop, finish }: Hooks) {
  const { disabled, visible, spinning } = runtime;
  const { gotoPage, menu: readMenu, queryButton, matchesBreadcrumb } = list;

  const incomplete = (t: Task, s: Snapshot) =>
    !s.valid || (t.paged && !s.bar) || (t.column && !s.column) || (t.selected && !s.selected);
  const changedColumn = (t: Task, s: Snapshot) =>
    t.position.kind !== 'switch' &&
    (t.url !== location.href ||
      (!incomplete(t, s) &&
        ((t.column && t.column !== s.column) || (t.selected && t.selected !== s.selected))));

  function verifiedReads(t: Task, s: Snapshot) {
    if (t.position.kind !== 'ready' || incomplete(t, s) || changedColumn(t, s) || !samePage(t, s)) return;
    if (t.account === runtime.account() && s.readFlags.length === t.size) return s.readFlags;
  }

  function pageState(
    s: Snapshot,
    { includeRead = true, stats, seen }: Partial<Pick<Task, 'includeRead' | 'stats' | 'seen'>>
  ) {
    return {
      page: s.page,
      paged: !!s.bar,
      columnLabel: s.columnLabel,
      signature: s.signature,
      size: s.list.length,
      cursor: 0,
      pageChecks: {
        confirmedBefore: stats?.confirmed ?? 0,
        seenBefore: seen?.size ?? 0,
        total: includeRead ? s.list.length : s.list.length - s.count,
      },
      ready: 0,
      waitRead: 0,
      nextQuery: 0,
      position: { kind: 'ready' as const },
      hint: `正在核对第 ${s.page} 页`,
    };
  }
  function bindPage(t: Task, s: Snapshot, column?: Column) {
    Object.assign(t, pageState(s, t));
    if (!column) return;
    t.url = location.href;
    t.column = s.column;
    t.selected = s.selected;
    t.place = column;
    t.visited.add(column.key);
    t.expanding = '';
    t.invalidAt = 0;
  }

  function transition(t: Task, s: Snapshot, now: number) {
    const p = t.position;
    if (p.kind !== 'flip' && p.kind !== 'query') return;
    const action = turnAction(
      t,
      p,
      { page: s.page, signature: s.signature, complete: !incomplete(t, s), paged: !!s.bar },
      now
    );
    if (action === 'arrived') return bindPage(t, s);
    if (action === 'refreshed') {
      t.position = { kind: 'ready' };
      t.hint = `已更新第 ${t.page} 页`;
    } else if (action === 'timeout') {
      p.timedOut = true;
      pause(t, p.kind === 'flip' ? '翻页未确认，请检查页码和列表。' : '刷新或恢复页码超时，请检查列表。');
    } else if (p.kind === 'query' && (action === 'failed' || action === 'jump')) {
      if (action === 'failed' || !gotoPage(s.bar, t.page))
        return pause(t, `无法恢复到第 ${t.page} 页，请检查分页控件。`);
      p.tries++;
      p.last = now;
      t.hint = `正在恢复第 ${t.page} 页`;
    }
  }
  function refresh(t: Task, now: number) {
    if (!t.waitRead) {
      t.waitRead = now;
      t.nextQuery = now + 10000;
    }
    if (now - t.waitRead >= 45000) {
      pause(t, '已读标记仍未更新，请核对列表。继续时只核对结果。');
      return;
    }
    if (now < t.nextQuery) {
      t.hint = `等待已读标记更新，${Math.ceil((t.nextQuery - now) / 1000)} 秒后查询`;
      return;
    }
    const q = queryButton();
    if (!q) {
      pause(t, '没有找到可用的查询按钮。');
      return;
    }
    t.position = { kind: 'query', at: now, tries: 0, last: 0 };
    t.nextQuery = now + 10000;
    t.hint = `正在刷新第 ${t.page} 页`;
    q.click();
  }
  function expandGroup(t: Task, section: string, btn?: HTMLElement) {
    if (!btn) return false;
    if (t.expanding === section) {
      if (Date.now() - (t.expandAt ?? 0) > 6000) pause(t, `无法展开「${section}」，请检查左侧栏目。`);
      return true;
    }
    t.expanding = section;
    t.expandAt = Date.now();
    t.hint = `正在展开「${section}」`;
    btn.click();
    return true;
  }
  function identifyColumn(t: Task) {
    const menu = readMenu();
    if (menu.error) {
      pause(t, menu.error);
      return false;
    }
    if (!menu.current) {
      if (menu.hidden && expandGroup(t, menu.hidden.section, menu.hidden.expand)) return false;
      pause(t, '没有识别到当前选中的栏目，请核对左侧红色选中项。');
      return false;
    }
    const { section, label, key } = menu.current;
    t.place = { section, label, key };
    t.visited.add(t.place.key);
    t.selected = t.place.key;
    t.expanding = '';
    return true;
  }

  function nextColumn(t: Task, s: Snapshot, now: number) {
    const menu = readMenu();
    if (menu.error) {
      pause(t, menu.error);
      return;
    }
    if (!menu.current || menu.current.key !== t.place?.key) {
      stop('所选栏目已改变，原任务已停止。');
      return;
    }
    const { next, current } = menu;
    if (next?.section !== current.section && expandGroup(t, current.section, current.expand)) return;
    t.expanding = '';
    if (!next) {
      finish(t);
      return;
    }
    if (t.visited.has(next.key)) {
      pause(t, `栏目顺序已变化，已阻止重复进入「${next.label}」。`);
      return;
    }
    if (!t.ready) t.ready = now;
    if (now - t.ready < 1500) {
      t.hint = `本栏目已核对，下一栏目「${next.label}」`;
      return;
    }
    t.hint = `正在切换至「${next.label}」`;
    const { section, label, key } = next;
    t.position = { kind: 'switch', target: { section, label, key }, at: now, previous: s.firstRow };
    next.el.click();
  }

  function waitColumn(t: Task, s: Snapshot, now: number) {
    const m = t.position;
    if (m.kind !== 'switch') return;
    const dest = m.target;
    const action = columnAction(
      t,
      m,
      {
        paged: !!s.bar,
        loaded: s.valid && !spinning(),
        selected: s.selected,
        page: s.page,
        column: s.column,
        empty: s.empty,
        firstRow: s.firstRow,
        signature: s.signature,
        url: location.href,
        breadcrumb: matchesBreadcrumb(dest.section, dest.label),
      },
      now
    );
    switch (action.kind) {
      case 'timeout':
        m.timedOut = true;
        return pause(t, `未确认「${dest.label}」第 1 页，请检查栏目和页码。`);
      case 'stop':
        return stop('已切换到其他栏目，原任务已停止。');
      case 'loading':
        m.loaded = true;
        m.stable = 0;
        return;
      case 'expand': {
        const group = readMenu().groups?.find(g => g.section === dest.section);
        if (group?.expand) expandGroup(t, dest.section, group.expand);
        m.stable = 0;
        return;
      }
      case 'jump':
        m.jumped = gotoPage(s.bar, '1');
        m.stable = 0;
        return;
      case 'wait':
        m.stable = 0;
        return;
      case 'observe':
        m.stamp = action.stamp;
        m.stable = now;
        return;
      case 'settling':
        return;
      case 'arrived':
        break;
    }
    bindPage(t, s, dest);
    if (t.goal) t.goal.check = 'column';
  }

  function advance(t: Task, s: Snapshot, now: number) {
    const action = pageAction(
      {
        count: s.count,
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
    if (action === 'unknown') return pause(t, '无法确认下一页是否可用，请核对分页控件。');
    if (!t.ready) t.ready = now;
    if (now - t.ready < 2000) {
      t.hint = '本页已核对，即将翻页';
      return;
    }
    t.position = { kind: 'flip', target: String(Number(t.page) + 1), at: now };
    t.hint = `正在等待第 ${t.position.target} 页加载`;
    s.arrow?.click();
  }

  return {
    pageState,
    samePage,
    changedColumn,
    verifiedReads,
    incomplete,
    bindPage,
    transition,
    waitColumn,
    identifyColumn,
    advance,
  };
}
