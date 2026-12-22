import { expect, test } from 'vitest';
import { pageAction, turnAction } from '@/task/navigation';
import { confirmReads, mergeReceipts } from '@/task/receipts';
import { controlAction, nextWork, resumePosition } from '@/task/state';

test('核对只消耗已读行的回执，重复核对不会累加或修改原始数据', () => {
  const before = { reads: 1, likes: 2, pendingReads: [0, 2] };
  const flags = [false, true, true];
  const after = confirmReads(before, flags);
  expect(after).toEqual({ reads: 2, likes: 2, pendingReads: [0] });
  expect(confirmReads(after, flags)).toBe(after);
  expect(before.pendingReads).toEqual([0, 2]);
});

test('派发回执丢失时须核对文章集合和计数，确认后才能推进游标', () => {
  const stats = { confirmed: 0, missed: 0, pending: 0 };
  const task = { seen: new Set<string>(), goal: null, stats, uncertain: 'a', lastProgress: 10 };
  expect(mergeReceipts(task, stats, 20)).toBeNull();
  expect(mergeReceipts(task, { ...stats, seen: ['a'] }, 20)).toBeNull();
  const result = mergeReceipts(task, { ...stats, seen: ['a'], pending: 1 }, 20);
  expect(result).toMatchObject({ advanceRecovered: true, lastProgress: 20, seen: new Set(['a']) });
  expect(task.seen.size).toBe(0);
});

test('状态机忽略过期的面板操作，暂停后保留尚未到达的目标页', () => {
  expect(controlAction('paused', 'running')).toBe('ignore');
  expect(controlAction('paused', 'paused')).toBe('resume');
  const flip = { kind: 'flip', target: '3', at: 0, timedOut: true } as const;
  expect(resumePosition(flip, 20000, false, true)).toEqual({ kind: 'flip', target: '3', at: 20000 });
  expect(resumePosition(flip, 20000, true, true)).toEqual({ kind: 'ready' });
});

test('恢复查分优先于派发，跳过已读项不改变输入游标', () => {
  const t = { cursor: 0, size: 2, lastProgress: 1, includeRead: false, multi: false, stats: { pending: 1 } };
  expect(
    nextWork(
      { ...t, goal: { target: 10, base: 90, check: 'resume', checkedAt: 0 } },
      [true, false],
      false,
      12
    ).kind
  ).toBe('score');
  expect(nextWork(t, [true, false], false, 12)).toEqual({ kind: 'dispatch', cursor: 1 });
  expect(nextWork(t, [true, false], false, 46000).kind).toBe('timeout');
  expect(t.cursor).toBe(0);
});

test('先等待已读标记，翻页需同时确认页码与正文', () => {
  expect(pageAction({ count: 0, size: 1, empty: false, paged: true, last: true, canFlip: false }, true)).toBe(
    'refresh'
  );
  const page = { page: '1', signature: 'A', complete: true, paged: true };
  const flip = { kind: 'flip', target: '2', at: 0 } as const;
  expect(turnAction(page, flip, { ...page, page: '2' }, 17000)).toBe('timeout');
  expect(turnAction(page, flip, { ...page, page: '2', signature: 'B' }, 17000)).toBe('arrived');
});
