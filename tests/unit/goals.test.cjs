'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { model } = require('../helpers/extension.cjs');

function setup(kind = 'delta') {
  const { goals } = model('src/content/task/goals.js');
  const goal = goals.newGoal('25', kind);
  const score = (total, start = goal.date) => ({
    total,
    date: goal.date,
    range: { start, end: goal.date },
  });
  return { goals, goal, score };
}

test('空目标不限制积分，允许千分位，拒绝非法目标', () => {
  const { goals } = setup();
  assert.equal(goals.newGoal(' ', 'delta'), null);
  assert.equal(goals.newGoal('30，000', 'range').target, 30000);
  for (const value of ['0', '-10', '1.2', '1,00', '9007199254740992']) {
    assert.ok(goals.newGoal(value, 'delta').error);
  }
});

test('新增目标只按首次记录的分数计算差额', () => {
  const { goals, goal, score } = setup();
  assert.equal(goals.updateGoal(goal, score(90)), '');
  assert.equal(goals.remaining(goal), 25);
  assert.equal(goals.updateGoal(goal, score(110)), '');
  assert.equal(goals.remaining(goal), 5);
  assert.equal(goals.updateGoal(goal, score(123)), '');
  assert.equal(goal.base, 90);
  assert.equal(goals.progress(goal), 33);
  assert.equal(goals.remaining(goal), 0);
});

test('当日总分只接受同一天，区间总分锁定起止日期', () => {
  const prior = '2000-01-01';
  const day = setup('total');
  assert.ok(day.goals.updateGoal(day.goal, day.score(45, prior)));
  assert.equal(day.goal.base, null);
  assert.equal(day.goals.updateGoal(day.goal, day.score(45)), '');
  assert.equal(day.goals.remaining(day.goal), 0);
  const { goals, goal, score } = setup('range');
  assert.equal(goals.updateGoal(goal, score(15, prior)), '');
  assert.equal(goals.remaining(goal), 10);
  assert.ok(goals.updateGoal(goal, score(28)));
  assert.equal(goal.total, 15);
});

test('分数未变化时只安排一次复查，分数倒退时保留上次结果', () => {
  const { goals, goal, score } = setup();
  goals.updateGoal(goal, score(90));
  goal.check = 'article';
  goals.updateGoal(goal, score(90));
  assert.equal(goal.check, 'retry');
  goals.updateGoal(goal, score(90));
  assert.equal(goal.check, '');
  assert.ok(goals.updateGoal(goal, score(89)));
  assert.equal(goal.total, 90);
});
