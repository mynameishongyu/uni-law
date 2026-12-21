'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { content } = require('../helpers/extension.cjs');

function start(t, readFlags, includeRead) {
  const { app, url } = content();
  const resolved = [],
    opened = [];
  const list = readFlags.map((_, index) => ({ innerText: '文章' + index, isConnected: true }));
  app.list.snapshot = () => ({
    page: '35',
    column: 'A',
    signature: 'articles',
    valid: true,
    list,
    readFlags: [...readFlags],
    count: readFlags.filter(Boolean).length,
  });
  app.list.getTarget = async h => {
    const id = list.indexOf(h);
    resolved.push(id);
    return new URL(app.platform.DETAIL + 'index?articleId=' + id, url).href;
  };
  app.runtime.request = async (kind, data) => {
    if (kind === 'status') return { pending: 0, confirmed: opened.length, missed: 0 };
    if (kind === 'open') opened.push(data.title);
    return true;
  };
  const runner = app.createRunner({ render() {}, repaint() {} });
  t.after(() => runner.reset());
  runner.control('idle', { target: '', kind: 'delta', multi: false, includeRead });
  const tick = async () => {
    runner.tick(app.list.snapshot());
    await new Promise(setImmediate);
  };
  return { runner, task: runner.state().task, resolved, opened, tick };
}

test('默认逐篇核对，包括已有已读标记的文章', async t => {
  const { opened, tick } = start(t, [true, false]);
  await tick();
  assert.deepEqual(opened, ['文章0']);
});

test('仅未读模式跳过整页已读，不触发标题点击或计入确认数', async t => {
  const { task, resolved, opened, tick } = start(t, [true, true], false);
  await tick();
  assert.equal(task.mode, 'done');
  assert.deepEqual(resolved, []);
  assert.deepEqual(opened, []);
  assert.equal(task.seen.size, 0);
  assert.equal(task.stats.confirmed, 0);
});

test('仅未读模式按列表顺序处理，暂停后沿用选择并重新检查已读标记', async t => {
  const flags = [true, false, true, false, false];
  const { task, runner, resolved, opened, tick } = start(t, flags, false);
  await tick();
  assert.deepEqual(resolved, [1]);
  runner.control('running');
  flags[1] = flags[3] = true;
  runner.control('paused', { includeRead: true });
  await tick();
  assert.deepEqual(resolved, [1, 4]);
  assert.deepEqual(opened, ['文章1', '文章4']);
  flags[4] = true;
  await tick();
  assert.equal(task.mode, 'done');
  assert.equal(task.stats.confirmed, 2);
});
