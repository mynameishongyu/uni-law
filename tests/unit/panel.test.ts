import { expect, test } from 'vitest';
import { type PanelTask, panelView } from '@/panel/view-model';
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

test('后台仍在连接时不能启动，连接完成后显示临时进度说明', () => {
  const waiting = panelView(page, idle, { ready: false, message: '正在连接' });
  expect(waiting.disabled).toBe(true);
  expect(waiting.display.hint).toBe('正在连接');
  const temporary = panelView(page, idle, { ready: true, temporary: true });
  expect(temporary.disabled).toBe(false);
  expect(temporary.display.hint).toMatch(/仅保留在本标签页/);
  expect(temporary.display.mini).toBe('2/4 已读');
});

test('仅未读模式从游标开始计算待办，暂停时按钮和摘要同步变化', () => {
  expect(view({ includeRead: true }).stats!.left).toBe(3);
  const paused = view({ mode: 'paused', hint: '手动暂停' });
  expect(paused.stats!.left).toBe(1);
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
  expect(done.display.scoreText).toMatch(/本次新增 27 \/ 25 分 · 已达标/);
  expect(done.display.summary).toMatch(/本页剩余 1 篇未处理/);
  expect(done.stats!.leftLabel).toBe('本页剩余');
});

test('有未确认记录的遍历显示待核对，并标注截断的记录数', () => {
  const done = view({
    mode: 'done',
    stats: { ...task.stats, missed: 2, records: ['回执丢失'] },
  });
  expect(done.display.label).toBe('待核对');
  expect(done.display.tone).toBe('warn');
  expect(done.issues).toBe('仅显示最近 1 条\n回执丢失');
});
