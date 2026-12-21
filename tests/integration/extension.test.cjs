'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { appBase: base, content, worker } = require('../helpers/extension.cjs');

test('内容脚本和后台可独立启动，扩展失效时移除消息监听', () => {
  const { events, app } = content();
  assert.equal(typeof events.tick, 'function');
  assert.equal(typeof events.message, 'function');
  assert.equal(typeof app.points.queryScore, 'function');
  assert.equal(typeof worker().listeners.request, 'function');
  events.dispose();
  assert.equal(events.message, undefined);
});

test('后台连接尚未完成时重载扩展，卸载后的面板不会被旧请求重新创建', async () => {
  const calls = [];
  const { events } = content('#/publicityPage/more/index', () => {
    calls.push('mount');
    return { draw: () => calls.push('draw'), destroy: () => calls.push('destroy') };
  });
  // 旧脚本的 Chrome API 随扩展重载一起失效。
  chrome.runtime = undefined;
  events.dispose();
  events.tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ['mount', 'draw', 'destroy']);
});

test('只接受同站点、单一文章编号的详情地址', () => {
  const { platform } = content().app;
  const url = new URL(base + platform.DETAIL + 'index?articleId=a');
  assert.equal(platform.detailId(url), 'a');
  assert.equal(platform.detailId(new URL(url.href + '&articleId=b')), '');
  url.hostname = 'invalid.example';
  assert.equal(platform.detailId(url), '');
  assert.equal(platform.detailId(new URL(base + platform.LIST + 'index?articleId=a')), '');
});

test('直接进入文章页或积分页不会创建列表面板', () => {
  const { DETAIL, POINTS } = content().app.platform;
  for (const hash of [DETAIL + 'index?articleId=42', POINTS]) {
    const { events } = content(hash);
    assert.doesNotThrow(events.tick);
    assert.doesNotThrow(events.visibilitychange);
    assert.doesNotThrow(events.pagehide);
  }
});

test('任务暂停后保留游标，过期按钮和消息不能启动另一轮', () => {
  const { app } = content();
  const page = { page: '35', valid: true, list: [1, 2], signature: 'a', column: 'A' };
  app.list.snapshot = () => page;
  const runner = app.createRunner({ render() {}, repaint() {} });
  runner.control('idle', { target: '', kind: 'delta', multi: false });
  const { task } = runner.state();
  assert.equal(runner.authorize(task.run), 'running');
  task.cursor = 1;
  runner.control('running');
  assert.equal(runner.authorize(task.run), 'paused');
  runner.control('paused');
  assert.equal(runner.state().task.cursor, 1);
  page.signature = 'b';
  assert.equal(runner.authorize(task.run), 'paused');
  runner.reset();
  runner.control('paused');
  assert.equal(runner.state().task, null);
  assert.equal(runner.authorize(task.run), 'stopped');
});

test('后台拒绝外部消息和非顶层页面的任务请求', async () => {
  const { send } = worker();
  const msg = { kind: 'start', run: 'test' };
  const sender = { frameId: 0, id: 'test', tab: { id: 1 }, documentId: 'doc' };
  assert.equal(await send(msg, { ...sender, id: 'other' }), false);
  assert.equal(await send(msg, { ...sender, frameId: 1 }), false);
});

test('标签被接管后停止自动关闭，同一记录只结算一次', async () => {
  const { app, tabs, listeners, send, session } = worker();
  const { platform } = app;
  const sender = {
    frameId: 0,
    id: 'test',
    documentId: 'owner',
    tab: { id: 1, windowId: 8 },
    url: base + platform.LIST + 'index',
  };
  const url = base + platform.DETAIL + 'index?articleId=a';
  tabs.sendMessage = async () => 'running';
  tabs.create = async opts => ({ ...opts, id: 2 });
  const msg = { run: 'test', goal: false };
  assert.ok(await send({ kind: 'connect', account: 'sample' }, sender));
  assert.equal(await send({ ...msg, kind: 'start', state: { signature: 'test', visited: [] } }, sender), true);
  assert.equal(await send({ ...msg, kind: 'open', url, title: '文章', page: '35' }, sender), true);
  listeners.active({ tabId: 2 });
  listeners.removed(2);
  const result = await send({ ...msg, kind: 'status' }, sender);
  assert.equal(result.missed, 1);
  assert.equal(result.pending, 0);
  assert.equal(result.confirmed, 0);
  assert.equal(result.records.length, 1);
  assert.equal((await session.get('child:2'))['child:2'], undefined);
});
