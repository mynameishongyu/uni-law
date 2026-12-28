import type { Snapshot } from '@/content/pages/list';
import { samePage } from '@/task/navigation';
import { maxRetries } from '@/task/retry';
import type { Column } from '@/types/storage';
import { trace } from './diagnostics';
import type { Task } from './types';

export const incomplete = (t: Task, s: Snapshot) =>
  !s.valid || (t.paged && !s.bar) || (t.column && !s.column) || (t.selected && !s.selected);
export function changedColumn(t: Task, s: Snapshot) {
  if (t.position.kind === 'switch') return;
  if (t.url !== location.href) return '列表地址已变化，原任务已停止。';
  if (incomplete(t, s)) return;
  if (t.selected && t.selected !== s.selected) return '左侧选中的栏目已变化，原任务已停止。';
  if (t.column && t.column !== s.column) return '页面顶部的栏目路径已变化，原任务已停止。';
}

export function pageState(
  s: Snapshot,
  { includeRead = true, stats, seen }: Partial<Pick<Task, 'includeRead' | 'stats' | 'seen'>>
) {
  return {
    page: s.page,
    paged: !!s.bar,
    columnLabel: s.columnLabel,
    signature: s.signature,
    size: s.list.length,
    pageIds: [...s.pageIds],
    readAtStart: includeRead ? undefined : [...s.readFlags],
    deferReads: false,
    advanceRecovered: false,
    expirePending: undefined,
    articleRetry: undefined,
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
export function bindPage(t: Task, s: Snapshot, column?: Column) {
  // 被挤到下一页的文章重新进入正常队列，避免既计待核对又计成果。
  if (t.missingIds?.length) t.missingIds = t.missingIds.filter(id => !s.pageIds.includes(id));
  Object.assign(t, pageState(s, t));
  t.navigationRetries = 0;
  t.listChange = undefined;
  t.reloadTried = undefined;
  trace(t, '列表就绪');
  if (!column) return;
  t.url = location.href;
  t.column = s.column;
  t.selected = s.selected;
  t.place = column;
  t.visited.add(column.key);
  t.expanding = '';
  t.invalidAt = 0;
}

export const sameColumn = (t: Task, s: Snapshot) =>
  t.url === location.href &&
  (!t.selected || t.selected === s.selected) &&
  (!t.column || t.column === s.column);

export function matchesPage(t: Task, s: Snapshot) {
  return !incomplete(t, s) && !changedColumn(t, s) && samePage(t, s);
}

export function takeNavigationRetry(t: Task) {
  const attempts = t.navigationRetries ?? 0;
  if (attempts >= maxRetries) return false;
  t.navigationRetries = attempts + 1;
  return true;
}
