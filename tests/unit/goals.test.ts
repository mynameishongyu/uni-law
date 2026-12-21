import { expect, test, vi } from 'vitest';
import { goals } from '@/entrypoints/assistant.content/task/goals';

function setup(kind:import('@/types/storage').Goal['kind'] = 'delta') {
  const goal = goals.newGoal('25', kind);
  if(!goal || 'error' in goal) throw new Error('无效的测试目标');
  const score = (total:number, start = goal.date) => ({
    total,
    date: goal.date,
    range: { start, end: goal.date },
  });
  return { goals, goal, score };
}

test('空目标不限制积分，允许千分位，拒绝非法目标', () => {
  const { goals } = setup();
  expect(goals.newGoal(' ', 'delta')).toBeNull();
  expect(goals.newGoal('30，000', 'range')).toMatchObject({target:30000});
  for (const value of ['0', '-10', '1.2', '1,00', '9007199254740992']) {
    expect(goals.newGoal(value, 'delta')).toHaveProperty('error');
  }
});

test('新增目标只按首次记录的分数计算差额', () => {
  const { goals, goal, score } = setup();
  expect(goals.updateGoal(goal, score(90))).toBe('');
  expect(goals.remaining(goal)).toBe(25);
  expect(goals.updateGoal(goal, score(110))).toBe('');
  expect(goals.remaining(goal)).toBe(5);
  expect(goals.updateGoal(goal, score(123))).toBe('');
  expect(goal.base).toBe(90);
  expect(goals.progress(goal)).toBe(33);
  expect(goals.remaining(goal)).toBe(0);
});

test('当日总分只接受同一天，区间总分锁定起止日期', () => {
  const prior = '2000-01-01';
  const day = setup('total');
  expect(day.goals.updateGoal(day.goal, day.score(45, prior))).toBeTruthy();
  expect(day.goal.base).toBeNull();
  expect(day.goals.updateGoal(day.goal, day.score(45))).toBe('');
  expect(day.goals.remaining(day.goal)).toBe(0);
  const { goals, goal, score } = setup('range');
  expect(goals.updateGoal(goal, score(15, prior))).toBe('');
  expect(goals.remaining(goal)).toBe(10);
  expect(goals.updateGoal(goal, score(28))).toBeTruthy();
  expect(goal.total).toBe(15);
});

test('分数未变化时只安排一次复查，分数倒退时保留上次结果', () => {
  const { goals, goal, score } = setup();
  goals.updateGoal(goal, score(90));
  goal.check = 'article';
  goals.updateGoal(goal, score(90));
  expect(goal.check).toBe('retry');
  goals.updateGoal(goal, score(90));
  expect(goal.check).toBe('');
  expect(goals.updateGoal(goal, score(89))).toBeTruthy();
  expect(goal.total).toBe(90);
});

test('北京时间跨日后拒绝沿用前一天的积分基线', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-31T15:59:59Z'));
  const { goal, score } = setup();
  expect(goal.date).toBe('2026-01-31');
  expect(goals.updateGoal(goal, score(90))).toBe('');
  vi.advanceTimersByTime(1000);
  expect(goals.today()).toBe('2026-02-01');
  expect(goals.updateGoal(goal, score(100))).toMatch(/日期已变化/);
  expect(goal.total).toBe(90);
});
