import { expect, test, vi } from 'vitest';
import { goals } from '@/task/goals';
import { goalAction } from '@/task/receipts';

function setup(kind: import('@/types/storage').Goal['kind'] = 'delta') {
  const goal = goals.newGoal('25', kind, Date.now());
  if (!goal || 'error' in goal) throw new Error('无效的测试目标');
  const score = (total: number, start = goal.date) => ({
    total,
    date: goal.date,
    range: { start, end: goal.date },
  });
  return { goals, goal, score };
}

test('达标后只为未核对的阅读等待，满三秒即可归档', () => {
  const { goal, score } = setup('total');
  const stats = { confirmed: 1, pending: 0, missed: 0, outcomes: { reads: 0, likes: 1, pendingReads: [0] } };
  const now = Date.now();
  expect(goalAction(goal, stats, now)).toBe('continue');
  expect(goals.updateGoal(goal, score(25), now)).toBe('');
  expect(goalAction(goal, stats, now + 2999)).toBe('wait');
  expect(goalAction(goal, stats, now + 3000)).toBe('finish');
  stats.outcomes.pendingReads = [];
  expect(goalAction(goal, stats, now)).toBe('finish');
});

test('空目标不限制积分，允许千分位，拒绝非法目标', () => {
  const { goals } = setup();
  expect(goals.newGoal(' ', 'delta', Date.now())).toMatchObject({ target: null, check: 'initial' });
  expect(goals.newGoal('30，000', 'total', Date.now())).toMatchObject({ target: 30000 });
  for (const value of ['0', '-10', '1.2', '1,00', '9007199254740992']) {
    expect(goals.newGoal(value, 'delta', Date.now())).toHaveProperty('error');
  }
});

test('新增目标只按首次记录的分数计算差额', () => {
  const { goals, goal, score } = setup();
  expect(goals.updateGoal(goal, score(90), Date.now())).toBe('');
  expect(goals.remaining(goal)).toBe(25);
  expect(goals.updateGoal(goal, score(110), Date.now())).toBe('');
  expect(goals.remaining(goal)).toBe(5);
  expect(goals.updateGoal(goal, score(123), Date.now())).toBe('');
  expect(goal.base).toBe(90);
  expect(goals.progress(goal)).toBe(33);
  expect(goals.remaining(goal)).toBe(0);
});

test('总分按选定的单日或多日积分达标，开始后锁定起止日期', () => {
  const prior = '2000-01-01';
  const day = setup('total');
  expect(day.goals.updateGoal(day.goal, day.score(45, '9999-01-01'), Date.now())).toBeTruthy();
  expect(day.goal.base).toBeNull();
  expect(day.goals.updateGoal(day.goal, day.score(45), Date.now())).toBe('');
  expect(day.goals.remaining(day.goal)).toBe(0);
  const { goals, goal, score } = setup('total');
  expect(goals.updateGoal(goal, score(15, prior), Date.now())).toBe('');
  expect(goals.remaining(goal)).toBe(10);
  expect(goals.updateGoal(goal, score(28), Date.now())).toBeTruthy();
  expect(goal.total).toBe(15);
  expect(goals.updateGoal(goal, score(28, prior), Date.now())).toBe('');
  expect(goals.remaining(goal)).toBe(0);
});

test('分数未变化时只安排一次复查，分数倒退时保留上次结果', () => {
  const { goals, goal, score } = setup();
  goals.updateGoal(goal, score(90), Date.now());
  goal.check = 'article';
  goals.updateGoal(goal, score(90), Date.now());
  expect(goal.check).toBe('retry');
  goals.updateGoal(goal, score(90), Date.now());
  expect(goal.check).toBe('');
  expect(goals.updateGoal(goal, score(89), Date.now())).toBeTruthy();
  expect(goal.total).toBe(90);
});

test('北京时间跨日后拒绝沿用前一天的积分基线', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-31T15:59:59Z'));
  const { goal, score } = setup();
  expect(goal.date).toBe('2026-01-31');
  expect(goals.updateGoal(goal, score(90), Date.now())).toBe('');
  vi.advanceTimersByTime(1000);
  expect(goals.today(Date.now())).toBe('2026-02-01');
  expect(goals.updateGoal(goal, score(100), Date.now())).toMatch(/日期已变化/);
  expect(goal.total).toBe(90);
});
