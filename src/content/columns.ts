import type { Snapshot } from '@/content/pages/list';
import { columnAction, samePage } from '@/task/navigation';
import { trace } from './diagnostics';
import { bindPage, incomplete, sameColumn, takeNavigationRetry } from './list-state';
import type { Hooks, Services, Task } from './types';

export function createColumns({ list, runtime }: Services, { pause, stop, finish }: Hooks) {
  const { gotoPage, menu: readMenu, matchesBreadcrumb } = list;
  const { spinning } = runtime;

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
    const { current } = menu;
    const next = t.bypassed?.length
      ? menu.entries.slice(menu.entries.indexOf(current) + 1).find(entry => !t.bypassed?.includes(entry.key))
      : menu.next;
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
    trace(t, '切换栏目');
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
      case 'timeout': {
        if (sameColumn(t, s) && samePage(t, s) && !incomplete(t, s)) {
          const entry = readMenu().entries?.find(e => e.key === dest.key);
          if (entry && takeNavigationRetry(t)) {
            t.position = { kind: 'switch', target: dest, at: now, previous: s.firstRow };
            trace(t, '重试切栏');
            entry.el.click();
            return;
          }
          if (entry && (t.bypassed?.length ?? 0) < 2) {
            t.bypassed = [...(t.bypassed ?? []), dest.key];
            t.skippedColumns = (t.skippedColumns ?? 0) + 1;
            t.position = { kind: 'ready' };
            t.ready = t.navigationRetries = 0;
            trace(t, '跳过异常栏目');
            t.hint = '栏目未响应，已记录并跳过';
            return;
          }
        }
        m.timedOut = true;
        return pause(t, `未确认「${dest.label}」第 1 页，请检查栏目和页码。`);
      }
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
    t.bypassed = undefined;
    if (t.goal) t.goal.check = 'column';
  }

  return { identifyColumn, nextColumn, waitColumn };
}
