'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { model } = require('../helpers/extension.cjs');
const { panelView } = model('src/content/task/goals.js', 'src/content/panel/view-model.js');

const page = {
  page: '2', valid: true, list: [1, 2, 3, 4], count: 2,
  readFlags: [false, true, false, true], columnLabel: '测试栏目',
};
const task = {
  size: 4, cursor: 1, mode: 'running', includeRead: false,
  stats: { confirmed: 1, missed: 0, pending: 0 }, hint: '正在逐篇核对',
};
const view = changes => panelView(page, { task: { ...task, ...changes } });

test('后台仍在连接时不能启动，连接完成后显示临时进度说明', () => {
  const waiting = panelView(page, {}, { ready: false, message: '正在连接' });
  assert.equal(waiting.disabled, true);
  assert.equal(waiting.display.hint, '正在连接');
  const temporary = panelView(page, {}, { ready: true, temporary: true });
  assert.equal(temporary.disabled, false);
  assert.match(temporary.display.hint, /仅保留在本标签页/);
  assert.equal(temporary.display.mini, '2/4 已读');
});

test('仅未读模式从游标开始计算待办，暂停时按钮和摘要同步变化', () => {
  assert.equal(view({ includeRead: true }).stats.left, 3);
  const paused = view({ mode: 'paused', hint: '手动暂停' });
  assert.equal(paused.stats.left, 1);
  assert.equal(paused.display.tone, 'warn');
  assert.equal(paused.display.action, 'paused');
  assert.equal(paused.button[1], '继续任务');
  assert.match(paused.display.summary, /本页待处理 1 篇 · 后台 0 篇/);
});

test('积分基线未就绪时保留目标，达标后显示实际增量和未处理篇数', () => {
  const goal = { kind: 'delta', target: 25, date: '2026-01-10', base: null };
  const initial = view({ goal }).display;
  assert.equal(initial.value, '—');
  assert.match(initial.scoreText, /目标 25 分 · 等待起始分数/);
  const done = view({
    mode: 'done', reached: true, hint: '已达标',
    goal: { ...goal, base: 90, total: 117, range: { start: '2026-01-01', end: goal.date } },
  });
  assert.equal(done.display.gap, '超出 2 分');
  assert.equal(done.display.period, '01/01 – 01/10');
  assert.match(done.display.scoreText, /本次新增 27 \/ 25 分 · 已达标/);
  assert.match(done.display.summary, /本页剩余 1 篇未处理/);
  assert.equal(done.stats.leftLabel, '本页剩余');
});

test('有未确认记录的遍历显示待核对，并标注截断的记录数', () => {
  const done = view({
    mode: 'done', stats: { ...task.stats, missed: 2, records: ['回执丢失'] },
  });
  assert.equal(done.display.label, '待核对');
  assert.equal(done.display.tone, 'warn');
  assert.equal(done.issues, '仅显示最近 1 条\n回执丢失');
});
