import { expect, test } from 'vitest';
import { historyView, type PanelTask, panelView } from '@/panel/view-model';
import { listSnapshot } from '../helpers/list';

const idle = { task: null, notice: '', inputError: false };
const page = {
  ...listSnapshot([1, 2, 3, 4]),
  page: '2',
  count: 2,
  readFlags: [false, true, false, true],
  columnLabel: '测试栏目',
};
const task: PanelTask = {
  page: page.page,
  pageChecks: { confirmedBefore: 0, seenBefore: 0, total: 2 },
  elapsedMs: 0,
  visited: new Set(),
  multi: false,
  size: 4,
  cursor: 1,
  mode: 'running',
  includeRead: false,
  stats: { confirmed: 1, missed: 0, pending: 0 },
  hint: '正在逐篇核对',
};
const view = (changes: Partial<PanelTask>) =>
  panelView(page, { ...idle, task: { ...task, ...changes } }, { ready: true });

test('历史按本地日历显示今天和昨天，跨年保留完整日期，零分和未查询区分展示', () => {
  const row = {
    column: '',
    page: '8',
    status: '中断',
    reason: '重新打开列表，已载入保存的进度。',
    confirmed: 1,
    missed: 0,
    outcomes: { reads: 1, likes: 0, points: 0 },
  };
  const now = new Date(2027, 0, 1, 0, 10);
  const entry = (at: Date) => historyView({ ...row, at: at.getTime() }, now);
  const current = entry(new Date(2027, 0, 1, 0, 4, 2));
  expect(current.position).toBe('第 8 页');
  expect(current.time.short).toBe('今天 00:04:02');
  expect(current.outcomes?.points).toBe('0');
  expect(current.note).toBe(row.reason);
  const last = entry(new Date(2026, 11, 31, 23, 59, 58));
  expect(last.time.short).toBe('昨天 23:59:58');
  expect(last.time.title).toBe('2026/12/31 23:59:58');
  expect(entry(new Date(2026, 11, 30)).time.short).toBe('2026/12/30 00:00:00');
  const older = historyView({ ...row, at: now.getTime() }, new Date(2027, 0, 5));
  expect(older.time.short).toBe('01/01 00:10:00');
});

test('后台仍在连接时不能启动，连接完成后显示临时进度说明', () => {
  const waiting = panelView(page, idle, { ready: false, message: '正在连接' });
  expect(waiting.disabled).toBe(true);
  expect(waiting.display.hint).toBe('正在连接');
  const temporary = panelView(page, idle, { ready: true, temporary: true });
  expect(temporary.disabled).toBe(false);
  expect(temporary.display.hint).toMatch(/仅保留在本标签页/);
  expect(temporary.display).toMatchObject({ value: 2, unit: '/ 4 篇已读' });
});

test('仅把本页成功回执计入核对进度，暂停保留，结束后显示平台已读', () => {
  const current = {
    pageChecks: { confirmedBefore: 9, seenBefore: 10, total: 4 },
    includeRead: true,
    cursor: 3,
    stats: { confirmed: 10, pending: 1, missed: 2 },
  };
  for (const mode of ['running', 'paused'] as const) {
    const { display } = view({ ...current, mode });
    expect(display).toMatchObject({ value: 1, done: 1, total: 4, unit: '/ 4 篇已核对', segmented: true });
    expect(display.summary).toContain('本页已核对 1 / 4 篇');
  }
  expect(view({ ...current, mode: 'done' }).display).toMatchObject({
    value: 2,
    done: 2,
    total: 4,
    unit: '/ 4 篇已读',
  });
});

test('跨栏目任务只显示当前栏目和页码，积分模式保留本页已读数', () => {
  const column = {
    multi: true,
    place: { section: '法治信息', label: '要闻热点' },
    visited: new Set(['first', 'second']),
  };
  const plain = view(column);
  expect(plain.display.position).toBe('要闻热点 · 第 2 页');
  expect(plain.context).toBeNull();
  expect(plain.display.summary).toContain('要闻热点');
  expect(plain.display.summary).not.toMatch(/法治信息|第 2 个栏目/);
  const scored = view({
    ...column,
    goal: { kind: 'total', total: null, target: 100, date: '2026-01-10', base: null },
  });
  expect(scored.context).toEqual({ text: '要闻热点 · 第 2 页', detail: '已读 2/4' });
});

test('仅未读模式从游标开始计算待办，暂停时按钮和摘要同步变化', () => {
  expect(view({ includeRead: true }).display.summary).toContain('本页待处理 3 篇');
  const paused = view({ mode: 'paused', hint: '手动暂停' });
  expect(paused.display.tone).toBe('warn');
  expect(paused.display.action).toBe('paused');
  expect(paused.button[1]).toBe('继续任务');
  expect(paused.display.summary).toMatch(/本页待处理 1 篇 · 后台 0 篇/);
});

test('积分基线未就绪时保留目标，达标后显示实际增量和未处理篇数', () => {
  const goal = { kind: 'delta' as const, total: null, target: 25, date: '2026-01-10', base: null };
  const initial = view({ goal }).display;
  expect(initial.value).toBe('—');
  expect(initial.scoreText).toMatch(/目标 25 分 · 等待起始分数/);
  const done = view({
    mode: 'done',
    reached: true,
    hint: '已达标',
    goal: { ...goal, base: 90, total: 117, range: { start: '2026-01-01', end: goal.date } },
  });
  expect(done.display.gap).toBe('超出 2 分');
  expect(done.display.period).toBe('01/01 – 01/10');
  expect(done.display.scoreText).toMatch(/新增 27 \/ 25 分 · 已达标/);
  expect(done.display.summary).toMatch(/本页剩余 1 篇未处理/);
  expect(done.outcomes?.points).toBe('+27');
});

test('成果区仅显示本任务的新增量，总分模式也取分差，缺少数据时不以确认数或估算值替代', () => {
  const stats = {
    ...task.stats,
    confirmed: 10,
    missed: 1,
    outcomes: { reads: 8, likes: 5, pendingReads: [] },
  };
  expect(view({ stats }).outcomes).toEqual({ reads: '8', likes: '5', points: '未获取' });
  expect(view({}).outcomes).toEqual({ reads: '—', likes: '—', points: '未获取' });
  const goal = { kind: 'total' as const, target: 200, date: '2026-01-10', base: 90, total: 170 };
  const paused = view({ stats, goal, mode: 'paused' });
  expect(paused.display.value).toBe('170');
  expect(paused.outcomes).toEqual({ reads: '8', likes: '5', points: '+80' });
  expect(view({ stats, goal: { ...goal, total: 90 } }).outcomes?.points).toBe('0');
  expect(view({ stats, goal: { ...goal, total: null, base: null } }).outcomes?.points).toBe('查询中');
  expect(view({ stats, goal: { ...goal, target: null, unavailable: true } }).outcomes?.points).toBe('未获取');
});

test('有未确认记录时保留文章标题和链接，并标记未能列出全部记录的情况', () => {
  const records = [{ title: '测试文章', url: 'https://example.org/article' }];
  const done = view({
    mode: 'done',
    stats: { ...task.stats, missed: 2, records },
  });
  expect(done.display.label).toBe('待核对');
  expect(done.display.tone).toBe('warn');
  expect(done.issues).toEqual(records);
  expect(done.issuesTruncated).toBe(true);
});

test('暂停来源取自事件类型，修改中文文案不会改变历史分类', () => {
  const row = {
    at: 1,
    status: '已暂停',
    reason: '已保留进度。',
    page: '1',
    column: '',
    confirmed: 0,
    missed: 0,
  };
  expect(historyView({ ...row, pauseKind: 'manual' }, new Date()).status).toBe('手动暂停');
  expect(historyView({ ...row, pauseKind: 'auto', reason: '手动暂停开关不可用' }, new Date()).status).toBe(
    '自动暂停'
  );
});
